import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  asClusterId,
  asEdgeId,
  asNodeId,
  asStrokeId,
  asTimestampMs,
  BOARD_COLORS,
  isBoardVisibleNode,
  isReviewableNode,
  type AgentPresence,
  type AnchoredComment,
  type BoardColorToken,
  type CanvasEdge,
  type CanvasNode,
  type CanvasTool,
  type EdgeId,
  type EdgeRoutingStyle,
  type FreehandStroke,
  type HiveState,
  type HiveVoteStance,
  type NodeId,
  type PortSide,
  type ShapeVariant,
  type StrokeId,
  type Vec2,
  type ViewportTransform,
} from '../domain/types';
import {
  isAllowedLocalEmbedUrl,
  sanitizeMockupHtml,
  sanitizeSvgText,
} from '../domain/security';
import { Model3DViewer } from './Model3DViewer';

export interface MiroBoardCanvasProps {
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
  readonly comments: readonly AnchoredComment[];
  readonly strokes: readonly FreehandStroke[];
  readonly agents: readonly AgentPresence[];
  readonly hive?: HiveState;
  readonly viewport: ViewportTransform;
  readonly activeTool: CanvasTool;
  readonly activeShape: ShapeVariant;
  readonly activeColor: BoardColorToken;
  readonly penWidth: number;
  readonly selectedNodeId: NodeId | null;
  readonly selectedEdgeId: EdgeId | null;
  readonly onViewportChange: (next: ViewportTransform) => void;
  readonly onAnimateViewportTo?: (next: ViewportTransform) => void;
  readonly onSelectNode: (id: NodeId | null) => void;
  readonly onSelectEdge: (id: EdgeId | null) => void;
  readonly onOpenReviewStudio: (id: NodeId) => void;
  readonly onUpsertNode: (node: CanvasNode, recordHistory?: boolean) => void;
  readonly onMoveNodeLive: (id: NodeId, pos: Vec2) => void;
  readonly onCommitNodeMove: (id: NodeId, pos: Vec2) => void;
  readonly onMoveGroupLive?: (moves: ReadonlyArray<{ readonly nodeId: NodeId; readonly position: Vec2 }>) => void;
  readonly onCommitGroupMove?: (moves: ReadonlyArray<{ readonly nodeId: NodeId; readonly position: Vec2 }>) => void;
  readonly onResizeNode: (id: NodeId, width: number, height: number, recordHistory?: boolean) => void;
  readonly onDeleteNode: (id: NodeId) => void;
  readonly onDeleteNodes?: (ids: readonly NodeId[]) => void;
  readonly onUpsertEdge: (edge: CanvasEdge) => void;
  readonly onDeleteEdge: (id: EdgeId) => void;
  readonly onAddStroke: (stroke: FreehandStroke) => void;
  readonly onDeleteStroke: (id: StrokeId) => void;
  readonly onAnswerQuestion: (id: NodeId, selectedOption?: string, customAnswer?: string) => void;
  readonly onQuickCommentNode: (id: NodeId, anchor: Vec2) => void;
  readonly onVoteNode?: (id: NodeId, stance: HiveVoteStance) => void;
  readonly onToolComplete?: () => void;
}

function getNodeSize(node: CanvasNode): { w: number; h: number } {
  if (node.kind === 'question_card') {
    const w = node.width ?? 360;
    // Account for header + prompt + option chips + custom input so ports & frames match real DOM height
    const promptLines = Math.max(1, Math.ceil(node.prompt.length / 42));
    const optHeight = node.options.reduce(
      (sum, opt) => sum + (opt.length > 42 ? 52 : 38),
      0,
    );
    const computedH = 128 + promptLines * 20 + optHeight;
    return { w, h: Math.max(node.height ?? 240, computedH) };
  }
  if (node.kind === 'sticky_note') {
    const w = node.width ?? 196;
    const bodyLines = Math.max(2, Math.ceil(node.body.length / 24));
    return { w, h: Math.max(node.height ?? 160, 72 + bodyLines * 20) };
  }
  if (node.kind === 'text_item') {
    const charW = node.fontSize === 'lg' ? 15.5 : node.fontSize === 'md' ? 11.5 : 8.5;
    const estW = Math.max(160, Math.min(920, Math.round(node.text.length * charW + 24)));
    return { w: node.width ?? estW, h: node.fontSize === 'lg' ? 48 : node.fontSize === 'md' ? 38 : 30 };
  }
  if (node.width && node.height) return { w: node.width, h: node.height };
  switch (node.kind) {
    case 'frame':
      return { w: node.width || 560, h: node.height || 440 };
    case 'shape':
      if (node.shape === 'circle') return { w: 150, h: 150 };
      if (node.shape === 'diamond') return { w: 184, h: 136 };
      if (node.shape === 'pill') return { w: 196, h: 68 };
      return { w: 192, h: 98 };
    case 'mockup_artifact':
    case 'model_3d':
    case 'image_artifact':
      return { w: 300, h: 268 };
    case 'live_embed':
      return { w: 360, h: 274 };
    default:
      return { w: 236, h: 136 };
  }
}

function getPortPosition(node: CanvasNode, side: PortSide): Vec2 {
  const { w, h } = getNodeSize(node);
  const { x, y } = node.position;
  switch (side) {
    case 'top':
      return { x, y: y - h * 0.5 };
    case 'right':
      return { x: x + w * 0.5, y };
    case 'bottom':
      return { x, y: y + h * 0.5 };
    case 'left':
      return { x: x - w * 0.5, y };
  }
}

function autoPorts(src: CanvasNode, dst: CanvasNode): { s: PortSide; t: PortSide } {
  const dx = dst.position.x - src.position.x;
  const dy = dst.position.y - src.position.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { s: 'right', t: 'left' } : { s: 'left', t: 'right' };
  }
  return dy >= 0 ? { s: 'bottom', t: 'top' } : { s: 'top', t: 'bottom' };
}

function portNormal(side: PortSide): Vec2 {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}

function buildEdgePath(
  p1: Vec2,
  p2: Vec2,
  sPort: PortSide,
  tPort: PortSide,
  style: EdgeRoutingStyle,
): { d: string; mid: Vec2 } {
  if (style === 'straight') {
    return {
      d: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`,
      mid: { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 },
    };
  }
  if (style === 'elbow') {
    const mx = (p1.x + p2.x) * 0.5;
    const my = (p1.y + p2.y) * 0.5;
    if (sPort === 'left' || sPort === 'right') {
      return {
        d: `M ${p1.x} ${p1.y} L ${mx} ${p1.y} L ${mx} ${p2.y} L ${p2.x} ${p2.y}`,
        mid: { x: mx, y: my },
      };
    }
    return {
      d: `M ${p1.x} ${p1.y} L ${p1.x} ${my} L ${p2.x} ${my} L ${p2.x} ${p2.y}`,
      mid: { x: mx, y: my },
    };
  }
  // Smooth, kink-free Miro curved Bezier: scale control arms tightly on short spans
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const totalDist = Math.hypot(dx, dy);
  const isVert = sPort === 'top' || sPort === 'bottom';
  const spanAlongAxis = isVert ? Math.abs(dy) : Math.abs(dx);
  const arm = Math.max(18, Math.min(140, Math.min(totalDist * 0.42, Math.max(spanAlongAxis * 0.55, 22))));
  const n1 = portNormal(sPort);
  const n2 = portNormal(tPort);
  const c1 = { x: p1.x + n1.x * arm, y: p1.y + n1.y * arm };
  const c2 = { x: p2.x + n2.x * arm, y: p2.y + n2.y * arm };
  const mid = {
    x: 0.125 * p1.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x,
    y: 0.125 * p1.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y,
  };
  return {
    d: `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`,
    mid,
  };
}

function buildStrokePath(points: readonly Vec2[]): string {
  if (points.length < 2) return '';
  const first = points[0]!;
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const mx = (curr.x + next.x) * 0.5;
    const my = (curr.y + next.y) * 0.5;
    d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1]!;
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

const SHAPE_OPTIONS: readonly ShapeVariant[] = [
  'rectangle',
  'pill',
  'diamond',
  'circle',
  'hexagon',
  'triangle',
];

const COLOR_OPTIONS: readonly BoardColorToken[] = [
  'obsidian',
  'amber',
  'cyan',
  'emerald',
  'lavender',
  'rose',
  'white',
];

const PORTS: readonly PortSide[] = ['top', 'right', 'bottom', 'left'];

export const MiroBoardCanvas: React.FC<MiroBoardCanvasProps> = ({
  nodes,
  edges,
  comments,
  strokes,
  agents,
  hive,
  viewport,
  activeTool,
  activeShape,
  activeColor,
  penWidth,
  selectedNodeId,
  selectedEdgeId,
  onViewportChange,
  onAnimateViewportTo,
  onSelectNode,
  onSelectEdge,
  onOpenReviewStudio,
  onUpsertNode,
  onMoveNodeLive,
  onCommitNodeMove,
  onMoveGroupLive,
  onCommitGroupMove,
  onResizeNode,
  onDeleteNode,
  onDeleteNodes,
  onUpsertEdge,
  onDeleteEdge,
  onAddStroke,
  onDeleteStroke,
  onAnswerQuestion,
  onQuickCommentNode,
  onVoteNode,
  onToolComplete,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 1280, height: 800 });
  const [editingNodeId, setEditingNodeId] = useState<NodeId | null>(null);
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [liveStroke, setLiveStroke] = useState<Vec2[] | null>(null);
  const [liveConnect, setLiveConnect] = useState<{
    sourceId: NodeId;
    sourcePort: PortSide;
    from: Vec2;
    to: Vec2;
  } | null>(null);
  const [showMinimap, setShowMinimap] = useState(false);
  const [selectedNodeIds, setSelectedNodeIds] = useState<ReadonlySet<NodeId>>(() => new Set());
  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number } | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Keep brief fading world-space trail points behind active multiplayer LLM cursors
  const cursorTrailsRef = useRef<Map<string, Vec2[]>>(new Map());
  useEffect(() => {
    const map = cursorTrailsRef.current;
    const activeIds = new Set<string>();
    for (const a of agents) {
      const key = String(a.id);
      activeIds.add(key);
      const trail = map.get(key) ?? [];
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(last.x - a.position.x, last.y - a.position.y) > 12) {
        const next = [...trail, a.position].slice(-5);
        map.set(key, next);
      }
    }
    for (const k of Array.from(map.keys())) {
      if (!activeIds.has(k)) map.delete(k);
    }
  }, [agents]);

  // Keep single-select prop synced cleanly when cleared externally
  useEffect(() => {
    if (!selectedNodeId) {
      setSelectedNodeIds((prev) => (prev.size > 0 ? new Set() : prev));
    } else {
      setSelectedNodeIds((prev) => (prev.size <= 1 ? new Set([selectedNodeId]) : prev));
    }
  }, [selectedNodeId]);

  const dragRef = useRef<
    | { mode: 'none' }
    | { mode: 'pan'; startX: number; startY: number; vpX: number; vpY: number }
    | { mode: 'move'; nodeId: NodeId; startX: number; startY: number; origX: number; origY: number; lastPos: Vec2; moved: boolean }
    | {
        mode: 'move_group';
        startX: number;
        startY: number;
        items: ReadonlyArray<{ readonly nodeId: NodeId; readonly origX: number; readonly origY: number; readonly z: number }>;
        lastMoves: ReadonlyArray<{ readonly nodeId: NodeId; readonly position: Vec2 }>;
        moved: boolean;
      }
    | { mode: 'marquee'; startWorld: Vec2 }
    | { mode: 'resize'; nodeId: NodeId; startX: number; startY: number; origW: number; origH: number; lastW: number; lastH: number }
    | { mode: 'draw'; points: Vec2[] }
    | { mode: 'connect'; sourceId: NodeId; sourcePort: PortSide; from: Vec2 }
  >({ mode: 'none' });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setSize({
        width: Math.max(320, Math.floor(entry.contentRect.width)),
        height: Math.max(320, Math.floor(entry.contentRect.height)),
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const boardNodes = useMemo(() => nodes.filter(isBoardVisibleNode), [nodes]);
  const frames = useMemo(() => boardNodes.filter((n) => n.kind === 'frame'), [boardNodes]);
  const foregroundNodes = useMemo(() => boardNodes.filter((n) => n.kind !== 'frame'), [boardNodes]);

  const nodeMap = useMemo(() => {
    const m = new Map<NodeId, CanvasNode>();
    for (const n of boardNodes) m.set(n.id, n);
    return m;
  }, [boardNodes]);

  const visibleEdges = useMemo(
    () => edges.filter((e) => nodeMap.has(e.source) && nodeMap.has(e.target)),
    [edges, nodeMap],
  );

  const commentsByNode = useMemo(() => {
    const m = new Map<NodeId, AnchoredComment[]>();
    for (const c of comments) {
      const list = m.get(c.nodeId) ?? [];
      list.push(c);
      m.set(c.nodeId, list);
    }
    return m;
  }, [comments]);

  const votesByNode = useMemo(() => {
    const m = new Map<NodeId, { endorse: number; challenge: number }>();
    for (const v of hive?.votes ?? []) {
      const cur = m.get(v.nodeId) ?? { endorse: 0, challenge: 0 };
      if (v.stance === 'endorse') cur.endorse += 1;
      else if (v.stance === 'challenge') cur.challenge += 1;
      m.set(v.nodeId, cur);
    }
    return m;
  }, [hive?.votes]);

  const screenToWorld = (clientX: number, clientY: number): Vec2 => {
    const rect = stageRef.current?.getBoundingClientRect();
    const safeX = Number.isFinite(clientX) ? clientX : size.width * 0.5;
    const safeY = Number.isFinite(clientY) ? clientY : size.height * 0.5;
    const sx = safeX - (rect?.left ?? 0);
    const sy = safeY - (rect?.top ?? 0);
    return {
      x: (sx - size.width * 0.5) / viewport.zoom - viewport.x,
      y: (sy - size.height * 0.5) / viewport.zoom - viewport.y,
    };
  };

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId
    ? visibleEdges.find((e) => e.id === selectedEdgeId) ?? null
    : null;

  const createItemAt = (world: Vec2) => {
    const now = asTimestampMs(Date.now());
    const id = asNodeId(`${activeTool}-${now}-${Math.random().toString(36).slice(2, 5)}`);
    const base = {
      id,
      clusterId: asClusterId('cards'),
      position: { x: Math.round(world.x), y: Math.round(world.y), z: 0 },
      radius: 22,
      createdBy: 'prompter' as const,
      createdAt: now,
      updatedAt: now,
      tags: ['user-created'],
    };

    if (activeTool === 'sticky') {
      onUpsertNode({
        ...base,
        kind: 'sticky_note',
        title: 'Sticky Note',
        body: 'Double-click to type an idea...',
        color: activeColor === 'obsidian' ? 'amber' : activeColor,
        width: 196,
        height: 164,
      });
      onSelectNode(id);
      setEditingNodeId(id);
      onToolComplete?.();
      return;
    }

    if (activeTool === 'shape') {
      onUpsertNode({
        ...base,
        kind: 'shape',
        title: activeShape.charAt(0).toUpperCase() + activeShape.slice(1),
        shape: activeShape,
        body: activeShape === 'diamond' ? 'Decision?' : 'Step / Concept',
        color: activeColor,
      });
      onSelectNode(id);
      setEditingNodeId(id);
      onToolComplete?.();
      return;
    }

    if (activeTool === 'text') {
      onUpsertNode({
        ...base,
        kind: 'text_item',
        title: 'Heading',
        text: 'Double-click to edit text',
        fontSize: 'lg',
        color: 'white',
      });
      onSelectNode(id);
      setEditingNodeId(id);
      onToolComplete?.();
      return;
    }

    if (activeTool === 'frame') {
      onUpsertNode({
        ...base,
        kind: 'frame',
        title: 'New Section Frame',
        subtitle: 'Drag stickies, shapes, or agent mockups here',
        width: 580,
        height: 420,
        color: activeColor,
      });
      onSelectNode(id);
      onToolComplete?.();
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('.mind-context-bar') || target.closest('.mind-zoom-minimap')) return;

    // Right/middle drag or Hand tool always pans
    if (e.button === 1 || e.button === 2 || activeTool === 'pan') {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        vpX: viewport.x,
        vpY: viewport.y,
      };
      return;
    }

    const isBackground =
      target === e.currentTarget ||
      target.classList.contains('mind-miro-world') ||
      target.classList.contains('mind-miro-svg');

    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = screenToWorld(e.clientX, e.clientY);
      dragRef.current = { mode: 'draw', points: [pt] };
      setLiveStroke([pt]);
      return;
    }

    if (activeTool === 'eraser') {
      const pt = screenToWorld(e.clientX, e.clientY);
      const hit = strokes.find((s) =>
        s.points.some((p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 18 / viewport.zoom),
      );
      if (hit) onDeleteStroke(hit.id);
      return;
    }

    if (
      isBackground &&
      (activeTool === 'sticky' || activeTool === 'shape' || activeTool === 'text' || activeTool === 'frame')
    ) {
      createItemAt(screenToWorld(e.clientX, e.clientY));
      return;
    }

    if (isBackground) {
      onSelectNode(null);
      onSelectEdge(null);
      setSelectedNodeIds(new Set());
      setEditingNodeId(null);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (e.shiftKey && activeTool === 'select') {
        const startWorld = screenToWorld(e.clientX, e.clientY);
        dragRef.current = { mode: 'marquee', startWorld };
        setMarqueeRect({ x1: startWorld.x, y1: startWorld.y, x2: startWorld.x, y2: startWorld.y });
        return;
      }
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        vpX: viewport.x,
        vpY: viewport.y,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.mode === 'none') return;

    if (drag.mode === 'pan') {
      onViewportChange({
        ...viewport,
        x: drag.vpX + (e.clientX - drag.startX) / viewport.zoom,
        y: drag.vpY + (e.clientY - drag.startY) / viewport.zoom,
      });
    } else if (drag.mode === 'marquee') {
      const cur = screenToWorld(e.clientX, e.clientY);
      setMarqueeRect({
        x1: drag.startWorld.x,
        y1: drag.startWorld.y,
        x2: cur.x,
        y2: cur.y,
      });
    } else if (drag.mode === 'move_group') {
      const dx = (e.clientX - drag.startX) / viewport.zoom;
      const dy = (e.clientY - drag.startY) / viewport.zoom;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) drag.moved = true;
      const moves = drag.items.map((it) => ({
        nodeId: it.nodeId,
        position: { x: Math.round(it.origX + dx), y: Math.round(it.origY + dy), z: it.z },
      }));
      drag.lastMoves = moves;
      if (onMoveGroupLive) {
        onMoveGroupLive(moves);
      } else {
        for (const m of moves) onMoveNodeLive(m.nodeId, m.position);
      }
    } else if (drag.mode === 'move') {
      const dx = (e.clientX - drag.startX) / viewport.zoom;
      const dy = (e.clientY - drag.startY) / viewport.zoom;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) drag.moved = true;
      let nx = Math.round(drag.origX + dx);
      let ny = Math.round(drag.origY + dy);

      // Magnetic alignment snap guides (7px threshold against neighboring foreground cards)
      const dragged = nodeMap.get(drag.nodeId);
      let guideX: number | undefined;
      let guideY: number | undefined;
      if (dragged && dragged.kind !== 'frame' && !e.altKey) {
        const SNAP = 7;
        const { w: dw, h: dh } = getNodeSize(dragged);
        for (const other of foregroundNodes) {
          if (other.id === drag.nodeId) continue;
          const { w: ow, h: oh } = getNodeSize(other);
          if (guideX === undefined) {
            if (Math.abs(nx - other.position.x) <= SNAP) {
              nx = other.position.x;
              guideX = other.position.x;
            } else if (Math.abs(nx - dw * 0.5 - (other.position.x - ow * 0.5)) <= SNAP) {
              nx = Math.round(other.position.x - ow * 0.5 + dw * 0.5);
              guideX = Math.round(other.position.x - ow * 0.5);
            } else if (Math.abs(nx + dw * 0.5 - (other.position.x + ow * 0.5)) <= SNAP) {
              nx = Math.round(other.position.x + ow * 0.5 - dw * 0.5);
              guideX = Math.round(other.position.x + ow * 0.5);
            }
          }
          if (guideY === undefined) {
            if (Math.abs(ny - other.position.y) <= SNAP) {
              ny = other.position.y;
              guideY = other.position.y;
            } else if (Math.abs(ny - dh * 0.5 - (other.position.y - oh * 0.5)) <= SNAP) {
              ny = Math.round(other.position.y - oh * 0.5 + dh * 0.5);
              guideY = Math.round(other.position.y - oh * 0.5);
            } else if (Math.abs(ny + dh * 0.5 - (other.position.y + oh * 0.5)) <= SNAP) {
              ny = Math.round(other.position.y + oh * 0.5 - dh * 0.5);
              guideY = Math.round(other.position.y + oh * 0.5);
            }
          }
          if (guideX !== undefined && guideY !== undefined) break;
        }
      }
      setSnapGuides(guideX !== undefined || guideY !== undefined ? { x: guideX, y: guideY } : null);

      const nextPos: Vec2 = { x: nx, y: ny, z: dragged?.position.z ?? 0 };
      drag.lastPos = nextPos;
      onMoveNodeLive(drag.nodeId, nextPos);
    } else if (drag.mode === 'resize') {
      const dw = (e.clientX - drag.startX) / viewport.zoom;
      const dh = (e.clientY - drag.startY) / viewport.zoom;
      drag.lastW = Math.max(100, drag.origW + dw);
      drag.lastH = Math.max(64, drag.origH + dh);
      onResizeNode(drag.nodeId, drag.lastW, drag.lastH, false);
    } else if (drag.mode === 'draw') {
      const pt = screenToWorld(e.clientX, e.clientY);
      const last = drag.points[drag.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 3) {
        drag.points.push(pt);
        setLiveStroke([...drag.points]);
      }
    } else if (drag.mode === 'connect') {
      const pt = screenToWorld(e.clientX, e.clientY);
      setLiveConnect({
        sourceId: drag.sourceId,
        sourcePort: drag.sourcePort,
        from: drag.from,
        to: pt,
      });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    setSnapGuides(null);
    if (drag.mode === 'move' && drag.moved) {
      onCommitNodeMove(drag.nodeId, drag.lastPos);
    } else if (drag.mode === 'move_group' && drag.moved) {
      if (onCommitGroupMove) {
        onCommitGroupMove(drag.lastMoves);
      } else {
        for (const m of drag.lastMoves) onCommitNodeMove(m.nodeId, m.position);
      }
    } else if (drag.mode === 'marquee') {
      const endWorld = screenToWorld(e.clientX, e.clientY);
      const minX = Math.min(drag.startWorld.x, endWorld.x);
      const maxX = Math.max(drag.startWorld.x, endWorld.x);
      const minY = Math.min(drag.startWorld.y, endWorld.y);
      const maxY = Math.max(drag.startWorld.y, endWorld.y);
      const picked = new Set<NodeId>();
      for (const n of foregroundNodes) {
        if (n.position.x >= minX && n.position.x <= maxX && n.position.y >= minY && n.position.y <= maxY) {
          picked.add(n.id);
        }
      }
      setSelectedNodeIds(picked);
      const first = picked.values().next().value as NodeId | undefined;
      onSelectNode(first ?? null);
      setMarqueeRect(null);
    } else if (drag.mode === 'resize') {
      onResizeNode(drag.nodeId, drag.lastW, drag.lastH, true);
    } else if (drag.mode === 'draw') {
      if (drag.points.length >= 2) {
        onAddStroke({
          id: asStrokeId(`stroke-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`),
          points: drag.points,
          color: BOARD_COLORS[activeColor].swatch,
          width: penWidth,
          opacity: penWidth >= 10 ? 0.35 : 0.92,
          createdBy: 'prompter',
          createdAt: asTimestampMs(Date.now()),
        });
      }
      setLiveStroke(null);
    } else if (drag.mode === 'connect') {
      const dropWorld = screenToWorld(e.clientX, e.clientY);
      // Find target node under cursor
      const target = foregroundNodes.find((n) => {
        if (n.id === drag.sourceId) return false;
        const { w, h } = getNodeSize(n);
        return (
          Math.abs(dropWorld.x - n.position.x) <= w * 0.5 + 18 &&
          Math.abs(dropWorld.y - n.position.y) <= h * 0.5 + 18
        );
      });
      if (target) {
        const srcNode = nodeMap.get(drag.sourceId);
        const targetPort = srcNode ? autoPorts(srcNode, target).t : 'left';
        onUpsertEdge({
          id: asEdgeId(`edge-${drag.sourceId}-${target.id}-${Date.now()}`),
          source: drag.sourceId,
          target: target.id,
          sourcePort: drag.sourcePort,
          targetPort,
          label: '',
          kind: 'flow',
          style: 'curved',
          color: activeColor,
          weight: 1.4,
        });
      }
      setLiveConnect(null);
    }
    dragRef.current = { mode: 'none' };
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    const nextZoom = Math.max(0.22, Math.min(2.6, viewport.zoom * factor));
    const rect = stageRef.current?.getBoundingClientRect();
    const sx = e.clientX - (rect?.left ?? 0);
    const sy = e.clientY - (rect?.top ?? 0);
    const before = {
      x: (sx - size.width * 0.5) / viewport.zoom - viewport.x,
      y: (sy - size.height * 0.5) / viewport.zoom - viewport.y,
    };
    const nextX = (sx - size.width * 0.5) / nextZoom - before.x;
    const nextY = (sy - size.height * 0.5) / nextZoom - before.y;
    onViewportChange({ ...viewport, x: nextX, y: nextY, zoom: nextZoom });
  };

  const startNodeDrag = (e: React.PointerEvent, node: CanvasNode) => {
    if (activeTool === 'draw' || activeTool === 'eraser' || activeTool === 'pan') return;
    const target = e.target as HTMLElement;
    if (
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'INPUT' ||
      target.closest('button')
    ) {
      return;
    }
    e.stopPropagation();

    if (activeTool === 'comment') {
      onQuickCommentNode(node.id, { x: 0.5, y: 0.5 });
      return;
    }

    if (activeTool === 'connect') {
      const from = getPortPosition(node, 'right');
      dragRef.current = { mode: 'connect', sourceId: node.id, sourcePort: 'right', from };
      setLiveConnect({ sourceId: node.id, sourcePort: 'right', from, to: from });
      stageRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    onSelectEdge(null);

    // Shift+Click toggles node in multi-selection without dragging immediately
    if (e.shiftKey) {
      setSelectedNodeIds((prev) => {
        const next = new Set(prev);
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        const first = next.values().next().value as NodeId | undefined;
        onSelectNode(first ?? null);
        return next;
      });
      return;
    }

    // Group move when dragging a node that belongs to a multi-selection
    if (selectedNodeIds.size > 1 && selectedNodeIds.has(node.id)) {
      const items = Array.from(selectedNodeIds)
        .map((id) => nodeMap.get(id))
        .filter((n): n is CanvasNode => Boolean(n))
        .map((n) => ({ nodeId: n.id, origX: n.position.x, origY: n.position.y, z: n.position.z ?? 0 }));
      dragRef.current = {
        mode: 'move_group',
        startX: e.clientX,
        startY: e.clientY,
        items,
        lastMoves: items.map((it) => ({ nodeId: it.nodeId, position: { x: it.origX, y: it.origY, z: it.z } })),
        moved: false,
      };
      stageRef.current?.setPointerCapture(e.pointerId);
      return;
    }

    onSelectNode(node.id);
    setSelectedNodeIds(new Set([node.id]));

    // True Frame Grouping: dragging a Frame moves every card whose center sits inside it!
    if (node.kind === 'frame') {
      const halfW = node.width * 0.5;
      const halfH = node.height * 0.5;
      const children = foregroundNodes.filter(
        (child) =>
          child.position.x >= node.position.x - halfW &&
          child.position.x <= node.position.x + halfW &&
          child.position.y >= node.position.y - halfH &&
          child.position.y <= node.position.y + halfH,
      );
      if (children.length > 0) {
        const items = [node, ...children].map((n) => ({
          nodeId: n.id,
          origX: n.position.x,
          origY: n.position.y,
          z: n.position.z ?? 0,
        }));
        dragRef.current = {
          mode: 'move_group',
          startX: e.clientX,
          startY: e.clientY,
          items,
          lastMoves: items.map((it) => ({ nodeId: it.nodeId, position: { x: it.origX, y: it.origY, z: it.z } })),
          moved: false,
        };
        stageRef.current?.setPointerCapture(e.pointerId);
        return;
      }
    }

    dragRef.current = {
      mode: 'move',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.position.x,
      origY: node.position.y,
      lastPos: node.position,
      moved: false,
    };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  // Native File Drag-and-Drop + Clipboard Paste (PNG/JPG/WebP/SVG, .obj, .glb, .md/.txt)
  const ingestDroppedFiles = (files: FileList | File[], worldPos: Vec2) => {
    const arr = Array.from(files);
    arr.forEach((file, idx) => {
      const now = asTimestampMs(Date.now() + idx);
      const pos: Vec2 = { x: Math.round(worldPos.x + idx * 36), y: Math.round(worldPos.y + idx * 28), z: 0 };
      const name = file.name || 'dropped-file';
      const lower = name.toLowerCase();
      const title = name.replace(/\.[^.]+$/, '') || 'Dropped Asset';

      if (lower.endsWith('.obj')) {
        const reader = new FileReader();
        reader.onload = () => {
          const objData = typeof reader.result === 'string' ? reader.result : '';
          if (!objData) return;
          const id = asNodeId(`model3d-drop-${now}`);
          onUpsertNode({
            id,
            kind: 'model_3d',
            title,
            clusterId: asClusterId('reference'),
            position: pos,
            radius: 28,
            width: 310,
            height: 258,
            createdBy: 'prompter',
            createdAt: now,
            updatedAt: now,
            tags: ['3d-model', 'dropped-obj'],
            preset: 'sentinel_mech',
            objData,
            accentHex: '#67e8f9',
            designNotes: `Dropped Wavefront OBJ mesh (${name}). Spin 360° or drop 3D pins.`,
            polyCountLabel: 'OBJ Mesh',
            revision: 1,
            reviewStatus: 'draft',
          });
          onSelectNode(id);
        };
        reader.readAsText(file);
        return;
      }

      if (lower.endsWith('.glb')) {
        const reader = new FileReader();
        reader.onload = () => {
          if (!(reader.result instanceof ArrayBuffer)) return;
          const bytes = new Uint8Array(reader.result);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
          const glbDataBase64 = btoa(bin);
          const id = asNodeId(`model3d-glb-${now}`);
          onUpsertNode({
            id,
            kind: 'model_3d',
            title,
            clusterId: asClusterId('reference'),
            position: pos,
            radius: 28,
            width: 310,
            height: 258,
            createdBy: 'prompter',
            createdAt: now,
            updatedAt: now,
            tags: ['3d-model', 'dropped-glb'],
            preset: 'sentinel_mech',
            glbDataBase64,
            accentHex: '#c084fc',
            designNotes: `Dropped binary glTF 2.0 model (${name}). Spin 360° or drop 3D surface pins.`,
            polyCountLabel: 'GLB Mesh',
            revision: 1,
            reviewStatus: 'draft',
          });
          onSelectNode(id);
        };
        reader.readAsArrayBuffer(file);
        return;
      }

      if (lower.endsWith('.svg') || file.type === 'image/svg+xml') {
        const reader = new FileReader();
        reader.onload = () => {
          const rawSvg = typeof reader.result === 'string' ? reader.result : '';
          if (!rawSvg) return;
          const cleanSvg = sanitizeSvgText(rawSvg);
          const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
          const id = asNodeId(`img-svg-${now}`);
          onUpsertNode({
            id,
            kind: 'image_artifact',
            title,
            imageUrl: dataUrl,
            caption: `Sanitized SVG dropped onto board (${name}).`,
            aspectRatio: 1.5,
            revision: 1,
            reviewStatus: 'draft',
            width: 300,
            height: 240,
            clusterId: asClusterId('reference'),
            position: pos,
            radius: 24,
            createdBy: 'prompter',
            createdAt: now,
            updatedAt: now,
            tags: ['image', 'svg'],
          });
          onSelectNode(id);
        };
        reader.readAsText(file);
        return;
      }

      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lower)) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl.startsWith('data:image/')) return;
          const id = asNodeId(`img-drop-${now}`);
          onUpsertNode({
            id,
            kind: 'image_artifact',
            title,
            imageUrl: dataUrl,
            caption: `Dropped image (${name}).`,
            aspectRatio: 1.5,
            revision: 1,
            reviewStatus: 'draft',
            width: 300,
            height: 240,
            clusterId: asClusterId('reference'),
            position: pos,
            radius: 24,
            createdBy: 'prompter',
            createdAt: now,
            updatedAt: now,
            tags: ['image', 'dropped'],
          });
          onSelectNode(id);
        };
        reader.readAsDataURL(file);
        return;
      }

      if (lower.endsWith('.md') || lower.endsWith('.txt') || file.type.startsWith('text/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const txt = typeof reader.result === 'string' ? reader.result.trim() : '';
          if (!txt) return;
          const id = asNodeId(`sticky-drop-${now}`);
          onUpsertNode({
            id,
            kind: 'sticky_note',
            title,
            body: txt.slice(0, 480),
            color: activeColor === 'obsidian' ? 'cyan' : activeColor,
            width: 224,
            height: 180,
            clusterId: asClusterId('cards'),
            position: pos,
            radius: 22,
            createdBy: 'prompter',
            createdAt: now,
            updatedAt: now,
            tags: ['dropped-note'],
          });
          onSelectNode(id);
        };
        reader.readAsText(file);
      }
    });
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        ingestDroppedFiles(files, { x: -viewport.x, y: -viewport.y });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  // Multi-select bulk layout helpers
  const multiSelectedNodes = useMemo(
    () =>
      selectedNodeIds.size > 1
        ? Array.from(selectedNodeIds)
            .map((id) => nodeMap.get(id))
            .filter((n): n is CanvasNode => Boolean(n))
        : [],
    [nodeMap, selectedNodeIds],
  );

  const alignSelected = (mode: 'left' | 'center' | 'distribute_h') => {
    if (multiSelectedNodes.length < 2) return;
    let moves: Array<{ nodeId: NodeId; position: Vec2 }> = [];
    if (mode === 'left') {
      const targetLeft = Math.min(...multiSelectedNodes.map((n) => n.position.x - getNodeSize(n).w * 0.5));
      moves = multiSelectedNodes.map((n) => ({
        nodeId: n.id,
        position: { x: Math.round(targetLeft + getNodeSize(n).w * 0.5), y: n.position.y, z: n.position.z ?? 0 },
      }));
    } else if (mode === 'center') {
      const avgX = Math.round(
        multiSelectedNodes.reduce((s, n) => s + n.position.x, 0) / multiSelectedNodes.length,
      );
      moves = multiSelectedNodes.map((n) => ({
        nodeId: n.id,
        position: { x: avgX, y: n.position.y, z: n.position.z ?? 0 },
      }));
    } else if (mode === 'distribute_h' && multiSelectedNodes.length >= 3) {
      const sorted = [...multiSelectedNodes].sort((a, b) => a.position.x - b.position.x);
      const firstX = sorted[0]!.position.x;
      const lastX = sorted[sorted.length - 1]!.position.x;
      const step = (lastX - firstX) / (sorted.length - 1);
      moves = sorted.map((n, i) => ({
        nodeId: n.id,
        position: { x: Math.round(firstX + step * i), y: n.position.y, z: n.position.z ?? 0 },
      }));
    }
    if (moves.length === 0) return;
    if (onCommitGroupMove) onCommitGroupMove(moves);
    else for (const m of moves) onCommitNodeMove(m.nodeId, m.position);
  };

  const wrapSelectionInFrame = () => {
    if (multiSelectedNodes.length < 2) return;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of multiSelectedNodes) {
      const { w, h } = getNodeSize(n);
      minX = Math.min(minX, n.position.x - w * 0.5);
      maxX = Math.max(maxX, n.position.x + w * 0.5);
      minY = Math.min(minY, n.position.y - h * 0.5);
      maxY = Math.max(maxY, n.position.y + h * 0.5);
    }
    const now = asTimestampMs(Date.now());
    const id = asNodeId(`frame-wrap-${now}`);
    onUpsertNode({
      id,
      kind: 'frame',
      title: 'Grouped Section',
      subtitle: `${multiSelectedNodes.length} items grouped together`,
      position: { x: Math.round((minX + maxX) * 0.5), y: Math.round((minY + maxY) * 0.5 - 12), z: 0 },
      width: Math.max(360, Math.round(maxX - minX + 96)),
      height: Math.max(280, Math.round(maxY - minY + 120)),
      color: activeColor,
      radius: 26,
      clusterId: asClusterId('cards'),
      createdBy: 'prompter',
      createdAt: now,
      updatedAt: now,
      tags: ['frame', 'grouped'],
    });
    setSelectedNodeIds(new Set([id]));
    onSelectNode(id);
  };

  const startPortConnect = (e: React.PointerEvent, node: CanvasNode, port: PortSide) => {
    e.stopPropagation();
    const from = getPortPosition(node, port);
    dragRef.current = { mode: 'connect', sourceId: node.id, sourcePort: port, from };
    setLiveConnect({ sourceId: node.id, sourcePort: port, from, to: from });
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const startResize = (e: React.PointerEvent, node: CanvasNode) => {
    e.stopPropagation();
    const { w, h } = getNodeSize(node);
    dragRef.current = {
      mode: 'resize',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origW: w,
      origH: h,
      lastW: w,
      lastH: h,
    };
    stageRef.current?.setPointerCapture(e.pointerId);
  };

  const fitAllContent = () => {
    const moveVp = onAnimateViewportTo ?? onViewportChange;
    if (boardNodes.length === 0) {
      moveVp({ ...viewport, x: 0, y: 0, zoom: 0.9 });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of boardNodes) {
      const { w, h } = getNodeSize(n);
      minX = Math.min(minX, n.position.x - w * 0.5);
      maxX = Math.max(maxX, n.position.x + w * 0.5);
      minY = Math.min(minY, n.position.y - h * 0.5);
      maxY = Math.max(maxY, n.position.y + h * 0.5);
    }
    const bw = Math.max(300, maxX - minX + 180);
    const bh = Math.max(240, maxY - minY + 180);
    const z = Math.max(0.28, Math.min(1.15, Math.min(size.width / bw, size.height / bh)));
    moveVp({
      ...viewport,
      x: -((minX + maxX) * 0.5),
      y: -((minY + maxY) * 0.5),
      zoom: Number(z.toFixed(2)),
    });
  };

  const duplicateSelected = () => {
    if (!selectedNode) return;
    const now = asTimestampMs(Date.now());
    const copyId = asNodeId(`${selectedNode.kind}-copy-${now}`);
    onUpsertNode({
      ...selectedNode,
      id: copyId,
      position: { x: selectedNode.position.x + 36, y: selectedNode.position.y + 36, z: 0 },
      createdAt: now,
      updatedAt: now,
    });
    onSelectNode(copyId);
  };

  const gridSpacing = Math.max(16, 28 * viewport.zoom);
  const gridOffsetX = (size.width * 0.5 + viewport.x * viewport.zoom) % gridSpacing;
  const gridOffsetY = (size.height * 0.5 + viewport.y * viewport.zoom) % gridSpacing;

  const worldTransform = `translate(${size.width * 0.5}px, ${size.height * 0.5}px) scale(${viewport.zoom}) translate(${viewport.x}px, ${viewport.y}px)`;
  const isLodOverview = viewport.zoom < 0.42;
  const activeAgentNodeIds = useMemo(
    () => new Set(agents.map((a) => a.activeNodeId).filter((id): id is NodeId => Boolean(id))),
    [agents],
  );

  return (
    <div
      ref={stageRef}
      className={`mind-miro-stage tool-${activeTool} ${isLodOverview ? 'lod-overview' : ''}`}
      style={{
        backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
        backgroundPosition: `${gridOffsetX}px ${gridOffsetY}px`,
      }}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          ingestDroppedFiles(e.dataTransfer.files, screenToWorld(e.clientX, e.clientY));
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={handleWheel}
      role="application"
      aria-label="Mind infinite collaborative Miro whiteboard"
      tabIndex={0}
    >
      {isDragOver && (
        <div className="mind-drop-overlay" aria-hidden="true">
          <div className="mind-drop-pill">
            Drop images (PNG/JPG/SVG), 3D meshes (.OBJ / .GLB), or notes (.MD/.TXT) onto Mind
          </div>
        </div>
      )}
      {/* Transformed Infinite World Layer */}
      <div className="mind-miro-world" style={{ transform: worldTransform }}>
        {/* 1. Background Section Frames */}
        {frames.map((frame) => {
          if (frame.kind !== 'frame') return null;
          const pal = BOARD_COLORS[frame.color];
          const isSelected = selectedNodeId === frame.id;
          return (
            <div
              key={frame.id}
              className={`mind-board-frame ${isSelected ? 'selected' : ''}`}
              style={{
                left: frame.position.x - frame.width * 0.5,
                top: frame.position.y - frame.height * 0.5,
                width: frame.width,
                height: frame.height,
              }}
              onPointerDown={(e) => startNodeDrag(e, frame)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingNodeId(frame.id);
              }}
            >
              <div className="mind-frame-header">
                <span className="mind-frame-title-group">
                  <span
                    className="mind-frame-dot"
                    style={{ backgroundColor: pal.swatch }}
                    aria-hidden="true"
                  />
                  {editingNodeId === frame.id ? (
                    <input
                      autoFocus
                      className="mind-inline-input"
                      value={frame.title}
                      onChange={(e) => onUpsertNode({ ...frame, title: e.target.value }, false)}
                      onBlur={() => setEditingNodeId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setEditingNodeId(null);
                      }}
                    />
                  ) : (
                    <span className="mind-frame-title">{frame.title}</span>
                  )}
                </span>
                {frame.subtitle && <span className="mind-frame-sub">{frame.subtitle}</span>}
              </div>
              <div
                className="mind-resize-handle frame-resize-handle"
                onPointerDown={(e) => startResize(e, frame)}
                title="Drag to resize frame"
              />
            </div>
          );
        })}

        {/* 2. Vector SVG Layer for Smart Arrows & Freehand Drawings */}
        <svg className="mind-miro-svg" overflow="visible">
          <defs>
            <marker
              id="mind-arrow-head"
              viewBox="0 0 10 10"
              refX="8.2"
              refY="5"
              markerWidth="6.2"
              markerHeight="6.2"
              orient="auto-start-reverse"
            >
              <path d="M 0.5 1.6 L 8.5 5 L 0.5 8.4 z" fill="rgba(161, 161, 170, 0.72)" />
            </marker>
            <marker
              id="mind-arrow-selected"
              viewBox="0 0 10 10"
              refX="8.2"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0.5 1.6 L 8.5 5 L 0.5 8.4 z" fill="#38bdf8" />
            </marker>
          </defs>

          {/* Smart Connector Arrows */}
          {visibleEdges.map((edge) => {
            const src = nodeMap.get(edge.source);
            const dst = nodeMap.get(edge.target);
            if (!src || !dst) return null;
            const auto = autoPorts(src, dst);
            const sPort = edge.sourcePort ?? auto.s;
            const tPort = edge.targetPort ?? auto.t;
            const p1 = getPortPosition(src, sPort);
            const p2 = getPortPosition(dst, tPort);
            const { d, mid } = buildEdgePath(p1, p2, sPort, tPort, edge.style ?? 'curved');
            const isSel = selectedEdgeId === edge.id;
            const strokeColor = isSel ? '#38bdf8' : 'rgba(161, 161, 170, 0.42)';

            const isSynapticActive =
              activeAgentNodeIds.has(src.id) || activeAgentNodeIds.has(dst.id);

            return (
              <g
                key={edge.id}
                className="mind-edge-group"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectNode(null);
                  onSelectEdge(edge.id);
                }}
              >
                {/* Wide invisible hit target for easy arrow clicking */}
                <path d={d} fill="none" stroke="transparent" strokeWidth={14} style={{ cursor: 'pointer' }} />
                <path
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSel ? 2 : 1.5}
                  strokeDasharray={edge.dashed ? '5 4' : undefined}
                  markerEnd={isSel ? 'url(#mind-arrow-selected)' : 'url(#mind-arrow-head)'}
                />
                {isSynapticActive && (
                  <path
                    d={d}
                    fill="none"
                    className="mind-edge-pulse"
                    stroke="#38bdf8"
                    strokeWidth={1.8}
                    pointerEvents="none"
                  />
                )}
                {edge.label && (
                  <g transform={`translate(${mid.x}, ${mid.y})`}>
                    <rect
                      x={-(edge.label.length * 3.3 + 9)}
                      y={-10}
                      width={edge.label.length * 6.6 + 18}
                      height={20}
                      rx={6}
                      fill="#111318"
                      stroke={isSel ? 'rgba(56, 189, 248, 0.65)' : 'rgba(255, 255, 255, 0.09)'}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#c8cbd4"
                      fontSize="11"
                      fontWeight="500"
                    >
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Live rubber-band connector while dragging from a port */}
          {liveConnect && (
            <path
              d={buildEdgePath(liveConnect.from, liveConnect.to, liveConnect.sourcePort, 'left', 'curved').d}
              fill="none"
              stroke="#67e8f9"
              strokeWidth={2}
              strokeDasharray="6 4"
              markerEnd="url(#mind-arrow-selected)"
            />
          )}

          {/* Freehand Ink / Highlighter Strokes */}
          {strokes.map((st) => (
            <path
              key={st.id}
              d={buildStrokePath(st.points)}
              fill="none"
              stroke={st.color}
              strokeWidth={st.width}
              strokeOpacity={st.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ cursor: activeTool === 'eraser' ? 'crosshair' : 'default' }}
              onClick={(e) => {
                if (activeTool === 'eraser') {
                  e.stopPropagation();
                  onDeleteStroke(st.id);
                }
              }}
            />
          ))}

          {liveStroke && liveStroke.length >= 2 && (
            <path
              d={buildStrokePath(liveStroke)}
              fill="none"
              stroke={BOARD_COLORS[activeColor].swatch}
              strokeWidth={penWidth}
              strokeOpacity={penWidth >= 10 ? 0.38 : 0.95}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Magnetic Alignment Snap Guides */}
          {snapGuides?.x !== undefined && (
            <line
              x1={snapGuides.x}
              y1={-4000}
              x2={snapGuides.x}
              y2={4000}
              className="mind-snap-guide"
            />
          )}
          {snapGuides?.y !== undefined && (
            <line
              x1={-4000}
              y1={snapGuides.y}
              x2={4000}
              y2={snapGuides.y}
              className="mind-snap-guide"
            />
          )}

          {/* Shift+Drag Marquee Multi-Selection Box */}
          {marqueeRect && (
            <rect
              x={Math.min(marqueeRect.x1, marqueeRect.x2)}
              y={Math.min(marqueeRect.y1, marqueeRect.y2)}
              width={Math.abs(marqueeRect.x2 - marqueeRect.x1)}
              height={Math.abs(marqueeRect.y2 - marqueeRect.y1)}
              className="mind-marquee-box"
            />
          )}
        </svg>

        {/* 3. Foreground Interactive Nodes: Stickies, Shapes, Text, Brain-Dive Questions, Mockups, Live Embeds & 3D Models */}
        {foregroundNodes.map((node) => {
          const { w, h } = getNodeSize(node);
          const isSelected = selectedNodeId === node.id || selectedNodeIds.has(node.id);
          const isEditing = editingNodeId === node.id;
          const nodeComments = commentsByNode.get(node.id) ?? [];
          const reviewable = isReviewableNode(node);
          const awaiting = reviewable && node.reviewStatus === 'awaiting_review';
          const approved = reviewable && node.reviewStatus === 'approved';

          return (
            <div
              key={node.id}
              className={`mind-board-item kind-${node.kind} ${isSelected ? 'selected' : ''} ${awaiting ? 'awaiting-review' : ''}`}
              style={{
                left: node.position.x - w * 0.5,
                top: node.position.y - h * 0.5,
                width: w,
                minHeight: h,
              }}
              onPointerDown={(e) => startNodeDrag(e, node)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (
                  node.kind === 'mockup_artifact' ||
                  node.kind === 'model_3d' ||
                  node.kind === 'image_artifact' ||
                  node.kind === 'live_embed'
                ) {
                  onOpenReviewStudio(node.id);
                } else {
                  setEditingNodeId(node.id);
                }
              }}
            >
              {/* 4 Magnetic Miro Connection Ports (appear cleanly on hover or selection) */}
              {PORTS.map((port) => (
                <button
                  key={port}
                  type="button"
                  className={`mind-port port-${port}`}
                  aria-label={`Connect from ${port} port`}
                  onPointerDown={(e) => startPortConnect(e, node, port)}
                />
              ))}

              {/* A. STICKY NOTE */}
              {node.kind === 'sticky_note' && (
                <div
                  className="mind-sticky-surface"
                  style={{
                    background: BOARD_COLORS[node.color].bg,
                    borderColor: isSelected ? 'rgba(255, 255, 255, 0.72)' : BOARD_COLORS[node.color].border,
                    color: BOARD_COLORS[node.color].text,
                  }}
                >
                  {isEditing ? (
                    <textarea
                      autoFocus
                      className="mind-inline-textarea"
                      value={node.body}
                      onChange={(e) => onUpsertNode({ ...node, body: e.target.value }, false)}
                      onBlur={() => setEditingNodeId(null)}
                    />
                  ) : (
                    <p className="mind-sticky-body">{node.body}</p>
                  )}
                  <div className="mind-sticky-foot">
                    <span className="mind-sticky-author">
                      <span
                        className="mind-sticky-swatch-dot"
                        style={{ backgroundColor: BOARD_COLORS[node.color].swatch }}
                        aria-hidden="true"
                      />
                      {node.createdBy === 'prompter' ? 'You' : 'AI'}
                    </span>
                    <button
                      type="button"
                      className={`mind-vote-btn ${(node.votes ?? 0) > 0 ? 'has-votes' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpsertNode({ ...node, votes: (node.votes ?? 0) + 1 });
                      }}
                      title="Upvote this idea"
                    >
                      ▲ {node.votes ?? 0}
                    </button>
                  </div>
                </div>
              )}

              {/* B. DIVERSE FLOWCHART / DIAGRAM SHAPES */}
              {node.kind === 'shape' && (
                <div className="mind-shape-surface" style={{ width: w, height: h }}>
                  <svg className="mind-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                    {node.shape === 'rectangle' && (
                      <rect
                        x="1.5"
                        y="1.5"
                        width="97"
                        height="97"
                        rx="10"
                        fill={BOARD_COLORS[node.color].bg}
                        stroke={isSelected ? '#ededf0' : BOARD_COLORS[node.color].border}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {node.shape === 'pill' && (
                      <rect
                        x="1.5"
                        y="4"
                        width="97"
                        height="92"
                        rx="46"
                        fill={BOARD_COLORS[node.color].bg}
                        stroke={isSelected ? '#ededf0' : BOARD_COLORS[node.color].border}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {node.shape === 'circle' && (
                      <ellipse
                        cx="50"
                        cy="50"
                        rx="48"
                        ry="48"
                        fill={BOARD_COLORS[node.color].bg}
                        stroke={isSelected ? '#ededf0' : BOARD_COLORS[node.color].border}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {node.shape === 'diamond' && (
                      <polygon
                        points="50,2 98,50 50,98 2,50"
                        fill={BOARD_COLORS[node.color].bg}
                        stroke={isSelected ? '#ededf0' : BOARD_COLORS[node.color].border}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {node.shape === 'hexagon' && (
                      <polygon
                        points="18,3 82,3 98,50 82,97 18,97 2,50"
                        fill={BOARD_COLORS[node.color].bg}
                        stroke={isSelected ? '#ededf0' : BOARD_COLORS[node.color].border}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    {node.shape === 'triangle' && (
                      <polygon
                        points="50,3 97,96 3,96"
                        fill={BOARD_COLORS[node.color].bg}
                        stroke={isSelected ? '#ededf0' : BOARD_COLORS[node.color].border}
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                  </svg>
                  <div
                    className={`mind-shape-label shape-${node.shape}`}
                    style={{ color: BOARD_COLORS[node.color].text }}
                  >
                    {isEditing ? (
                      <input
                        autoFocus
                        className="mind-inline-input centered"
                        value={node.body}
                        onChange={(e) => onUpsertNode({ ...node, body: e.target.value }, false)}
                        onBlur={() => setEditingNodeId(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') setEditingNodeId(null);
                        }}
                      />
                    ) : (
                      <span>{node.body || node.title}</span>
                    )}
                  </div>
                </div>
              )}

              {/* C. FREE TEXT */}
              {node.kind === 'text_item' && (
                <div
                  className={`mind-text-surface size-${node.fontSize}`}
                  style={{ color: BOARD_COLORS[node.color].swatch }}
                >
                  {isEditing ? (
                    <input
                      autoFocus
                      className="mind-inline-input"
                      value={node.text}
                      onChange={(e) => onUpsertNode({ ...node, text: e.target.value }, false)}
                      onBlur={() => setEditingNodeId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setEditingNodeId(null);
                      }}
                    />
                  ) : (
                    <span>{node.text}</span>
                  )}
                </div>
              )}

              {/* D. AI BRAIN-DIVE INTERACTIVE QUESTION CARD */}
              {node.kind === 'question_card' && (
                <div className="mind-question-card">
                  <div className="mind-card-header">
                    <span className="mind-card-badge">Brain-Dive Question</span>
                    {node.reviewStatus === 'approved' ? (
                      <span className="mind-status-inline approved">Answered</span>
                    ) : (
                      <span className="mind-status-inline waiting">Waiting</span>
                    )}
                  </div>
                  <div className="mind-question-prompt">{node.prompt}</div>
                  <div className="mind-question-options">
                    {node.options.map((opt) => {
                      const picked = node.selectedOption === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          className={`mind-question-chip ${picked ? 'picked' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onAnswerQuestion(node.id, opt, customAnswers[node.id]);
                          }}
                        >
                          {picked ? '✓ ' : ''}
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mind-question-custom">
                    <input
                      type="text"
                      value={customAnswers[node.id] ?? node.customAnswer ?? ''}
                      onChange={(e) =>
                        setCustomAnswers((prev) => ({ ...prev, [node.id]: e.target.value }))
                      }
                      placeholder="Or type your exact vision..."
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const val = (customAnswers[node.id] ?? '').trim();
                          if (val) onAnswerQuestion(node.id, node.selectedOption, val);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="mind-mini-send-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        const val = (customAnswers[node.id] ?? node.customAnswer ?? '').trim();
                        if (val || node.selectedOption) {
                          onAnswerQuestion(node.id, node.selectedOption, val);
                        }
                      }}
                    >
                      Send
                    </button>
                  </div>
                </div>
              )}

              {/* E. LIVE 3D MODEL, UI MOCKUP, IMAGE, LIVE LOCALHOST APP & AGENT THOUGHT CARDS */}
              {(node.kind === 'model_3d' ||
                node.kind === 'mockup_artifact' ||
                node.kind === 'image_artifact' ||
                node.kind === 'live_embed' ||
                node.kind === 'thought_card') && (
                <div className={`mind-artifact-board-card ${node.kind === 'live_embed' ? 'mind-live-embed-card' : ''}`}>
                  <div className="mind-card-header">
                    <span className="mind-card-badge">
                      {node.kind === 'model_3d'
                        ? `3D Model · v${node.revision}`
                        : node.kind === 'mockup_artifact'
                          ? `UI Mockup · v${node.revision}`
                          : node.kind === 'image_artifact'
                            ? `Visual · v${node.revision ?? 1}`
                            : node.kind === 'live_embed'
                              ? 'Localhost App'
                              : 'Note'}
                    </span>
                    {awaiting ? (
                      <span className="mind-status-inline waiting">Waiting</span>
                    ) : approved ? (
                      <span className="mind-status-inline approved">Approved</span>
                    ) : node.kind === 'live_embed' ? (
                      <span className="mind-status-inline approved">Live</span>
                    ) : nodeComments.length > 0 ? (
                      <span className="mind-status-inline neutral">{nodeComments.length} pins</span>
                    ) : null}
                  </div>

                  <div className="mind-card-title">{node.title}</div>

                  {node.kind === 'model_3d' && (
                    <div className="mind-artifact-frame model3d-preview">
                      <Model3DViewer
                        preset={node.preset}
                        objData={node.objData}
                        glbDataBase64={node.glbDataBase64}
                        accentHex={node.accentHex}
                        comments={nodeComments}
                        pendingAnchor={null}
                        compact
                      />
                    </div>
                  )}

                  {node.kind === 'mockup_artifact' && (
                    <div className="mind-artifact-frame mockup-preview">
                      <iframe
                        title={`${node.title} preview`}
                        sandbox=""
                        scrolling="no"
                        srcDoc={sanitizeMockupHtml(node.mockupHtml, true)}
                        className="mind-card-mockup-iframe"
                      />
                    </div>
                  )}

                  {node.kind === 'live_embed' && (
                    <div className="mind-artifact-frame mockup-preview">
                      {isAllowedLocalEmbedUrl(node.embedUrl) ? (
                        <iframe
                          title={`${node.title} localhost app`}
                          src={node.embedUrl}
                          sandbox="allow-scripts allow-same-origin allow-forms"
                          className="mind-card-mockup-iframe"
                        />
                      ) : (
                        <div className="mind-empty-inline">Blocked non-localhost embed URL</div>
                      )}
                    </div>
                  )}

                  {node.kind === 'image_artifact' && (
                    <div className="mind-artifact-frame">
                      <img src={node.imageUrl} alt={node.title} draggable={false} />
                    </div>
                  )}

                  {node.kind === 'thought_card' && (
                    <p className="mind-thought-excerpt">{node.content}</p>
                  )}

                  {(node.kind === 'model_3d' || node.kind === 'mockup_artifact') && (
                    <p className="mind-card-notes-mini">{node.designNotes}</p>
                  )}
                  {node.kind === 'live_embed' && (
                    <p className="mind-card-notes-mini">{node.embedUrl}{node.notes ? ` · ${node.notes}` : ''}</p>
                  )}

                  <div className="mind-card-footer">
                    <span className="mind-card-author-votes">
                      <span>by {String(node.createdBy)}</span>
                      {(() => {
                        const vt = votesByNode.get(node.id);
                        if (!vt || (vt.endorse === 0 && vt.challenge === 0)) return null;
                        return (
                          <span className="mind-hive-vote-badge" title="Hive Mind consensus votes">
                            {vt.endorse > 0 && <span className="endorse">✦ {vt.endorse}</span>}
                            {vt.challenge > 0 && <span className="challenge">! {vt.challenge}</span>}
                          </span>
                        );
                      })()}
                    </span>
                    {node.kind !== 'thought_card' && (
                      <button
                        type="button"
                        className="mind-open-studio-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenReviewStudio(node.id);
                        }}
                      >
                        {node.kind === 'model_3d'
                          ? 'Inspect 3D →'
                          : node.kind === 'live_embed'
                            ? 'Inspect Live →'
                            : 'Review →'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Resize handle on selected cards/shapes/stickies */}
              {isSelected && node.kind !== 'text_item' && (
                <div
                  className="mind-resize-handle"
                  onPointerDown={(e) => startResize(e, node)}
                  title="Drag to resize"
                />
              )}
            </div>
          );
        })}
      </div>

      {/* 4. Crisp 1:1 HiDPI Screen-Space Hive Synaptic Mesh, Beams & Multiplayer Agent Cursors */}
      <div className="mind-cursor-screen-layer" aria-label="Live multiplayer AI agent cursors">
        {/* Live Hive Mind Synaptic Web & Inter-LLM Pulse Beams */}
        {(agents.length >= 2 || (agents.length > 0 && (hive?.pulses.length ?? 0) > 0)) && (
          <svg className="mind-hive-synapse-svg" width={size.width} height={size.height} aria-hidden="true">
            {(() => {
              const agentPts = agents.map((a) => ({
                agent: a,
                sx: size.width * 0.5 + (a.position.x + viewport.x) * viewport.zoom,
                sy: size.height * 0.5 + (a.position.y + viewport.y) * viewport.zoom,
              }));
              const cx = agentPts.reduce((s, p) => s + p.sx, 0) / Math.max(1, agentPts.length);
              const cy = agentPts.reduce((s, p) => s + p.sy, 0) / Math.max(1, agentPts.length);

              const recentPulses = (hive?.pulses ?? []).slice(0, 3);
              return (
                <>
                  {/* Subtle collective Hive Mesh linking active LLMs to their shared centroid */}
                  {agentPts.length >= 2 && (
                    <>
                      <circle cx={cx} cy={cy} r={5} className="mind-hive-centroid-dot" />
                      {agentPts.map((p) => (
                        <line
                          key={`web-${p.agent.id}`}
                          x1={p.sx}
                          y1={p.sy}
                          x2={cx}
                          y2={cy}
                          stroke={p.agent.color}
                          className="mind-hive-web-line"
                        />
                      ))}
                    </>
                  )}

                  {/* Active inter-LLM & agent-to-node synaptic beams from latest Hive Pulses */}
                  {recentPulses.map((pulse) => {
                    const sender = agentPts.find(
                      (p) =>
                        p.agent.provider === pulse.fromProvider ||
                        p.agent.name.toLowerCase().includes(pulse.fromName.toLowerCase().split(' ')[0] ?? ''),
                    );
                    if (!sender) return null;
                    let tx = cx;
                    let ty = cy;
                    const receiver = agentPts.find(
                      (p) => p.agent.provider === pulse.toTarget.toLowerCase(),
                    );
                    if (receiver && receiver.agent.id !== sender.agent.id) {
                      tx = receiver.sx;
                      ty = receiver.sy;
                    } else if (pulse.nodeId) {
                      const targetNode = nodeMap.get(pulse.nodeId);
                      if (targetNode) {
                        tx = size.width * 0.5 + (targetNode.position.x + viewport.x) * viewport.zoom;
                        ty = size.height * 0.5 + (targetNode.position.y + viewport.y) * viewport.zoom;
                      }
                    }
                    const mx = (sender.sx + tx) * 0.5;
                    const my = (sender.sy + ty) * 0.5 - 38;
                    return (
                      <path
                        key={`beam-${pulse.id}`}
                        d={`M ${sender.sx} ${sender.sy} Q ${mx} ${my}, ${tx} ${ty}`}
                        stroke={sender.agent.color}
                        className="mind-hive-beam"
                      />
                    );
                  })}
                </>
              );
            })()}
          </svg>
        )}

        {(() => {
          const placed: Array<{ sx: number; sy: number }> = [];
          return agents.map((agent) => {
            const rawSx = size.width * 0.5 + (agent.position.x + viewport.x) * viewport.zoom;
            const rawSy = size.height * 0.5 + (agent.position.y + viewport.y) * viewport.zoom;
            // Anti-collision fan-out when multiple LLMs point at the same card
            let offsetY = 0;
            for (const p of placed) {
              if (Math.abs(p.sx - rawSx) < 160 && Math.abs(p.sy - (rawSy + offsetY)) < 32) {
                offsetY += 34;
              }
            }
            const sx = Math.round(rawSx);
            const sy = Math.round(rawSy + offsetY);
            placed.push({ sx, sy });

            const trail = cursorTrailsRef.current.get(String(agent.id)) ?? [];

            return (
              <React.Fragment key={agent.id}>
                {trail.slice(0, -1).map((pt, idx) => {
                  const tx = Math.round(size.width * 0.5 + (pt.x + viewport.x) * viewport.zoom);
                  const ty = Math.round(size.height * 0.5 + (pt.y + viewport.y) * viewport.zoom);
                  const frac = (idx + 1) / Math.max(1, trail.length);
                  return (
                    <span
                      key={`${agent.id}-trail-${idx}`}
                      className="mind-cursor-trail-dot"
                      style={{
                        transform: `translate3d(${tx}px, ${ty}px, 0)`,
                        backgroundColor: agent.color,
                        opacity: Number((frac * 0.42).toFixed(2)),
                      }}
                      aria-hidden="true"
                    />
                  );
                })}
                <div
                  className={`mind-agent-cursor provider-${agent.provider}`}
                  style={{
                    transform: `translate3d(${sx}px, ${sy}px, 0)`,
                  }}
                  aria-label={`${agent.name} cursor (${agent.action})`}
                >
                  <span
                    className="mind-cursor-tip-glow"
                    style={{ backgroundColor: agent.color }}
                    aria-hidden="true"
                  />
                  <svg
                    className="mind-cursor-arrow"
                    width="18"
                    height="20"
                    viewBox="0 0 18 20"
                    fill="none"
                    shapeRendering="geometricPrecision"
                  >
                    <path
                      d="M2.2 1.8L15.4 9.7L9.3 11.1L6.2 17.2L2.2 1.8Z"
                      fill={agent.color}
                      stroke="#ffffff"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <div
                    className="mind-cursor-pill"
                    style={{
                      borderColor: `${agent.color}99`,
                      boxShadow: `0 8px 24px rgba(0,0,0,0.72), 0 0 0 1px rgba(255,255,255,0.06), 0 0 18px ${agent.color}28`,
                    }}
                  >
                    <span
                      className="mind-cursor-dot"
                      style={{ backgroundColor: agent.color, boxShadow: `0 0 8px ${agent.color}` }}
                    />
                    <span className="mind-cursor-name">{agent.name}</span>
                    {agent.role && <span className="mind-cursor-role">{agent.role}</span>}
                    {agent.action && <span className="mind-cursor-action">{agent.action}</span>}
                  </div>
                </div>
              </React.Fragment>
            );
          });
        })()}
      </div>

      {/* Multi-Select Bulk Alignment & Grouping Bar */}
      {multiSelectedNodes.length > 1 && (
        <div className="mind-context-bar" role="toolbar" aria-label="Multi-selection actions">
          <span className="mind-ctx-count">{multiSelectedNodes.length} selected</span>
          <button type="button" className="mind-ctx-btn" onClick={() => alignSelected('left')}>
            Align Left
          </button>
          <button type="button" className="mind-ctx-btn" onClick={() => alignSelected('center')}>
            Align Center
          </button>
          {multiSelectedNodes.length >= 3 && (
            <button type="button" className="mind-ctx-btn" onClick={() => alignSelected('distribute_h')}>
              Distribute H
            </button>
          )}
          <button type="button" className="mind-ctx-btn accent" onClick={wrapSelectionInFrame}>
            Wrap in Frame
          </button>
          <div className="mind-ctx-group">
            {COLOR_OPTIONS.slice(0, 6).map((c) => (
              <button
                key={c}
                type="button"
                className="mind-ctx-swatch"
                style={{ backgroundColor: BOARD_COLORS[c].swatch }}
                title={`Recolor all to ${BOARD_COLORS[c].label}`}
                onClick={() => {
                  for (const n of multiSelectedNodes) {
                    if (n.kind === 'sticky_note' || n.kind === 'shape' || n.kind === 'frame' || n.kind === 'text_item') {
                      onUpsertNode({ ...n, color: c });
                    }
                  }
                }}
              />
            ))}
          </div>
          <button
            type="button"
            className="mind-ctx-btn danger"
            onClick={() => {
              const ids = multiSelectedNodes.map((n) => n.id);
              if (onDeleteNodes) onDeleteNodes(ids);
              else for (const id of ids) onDeleteNode(id);
              setSelectedNodeIds(new Set());
              onSelectNode(null);
            }}
          >
            Delete All
          </button>
        </div>
      )}

      {/* Contextual Floating Miro Properties Bar (appears ONLY when a single node or arrow is selected) */}
      {selectedNode && multiSelectedNodes.length <= 1 && (
        <div className="mind-context-bar" role="toolbar" aria-label="Selected item properties">
          {(selectedNode.kind === 'sticky_note' ||
            selectedNode.kind === 'shape' ||
            selectedNode.kind === 'frame' ||
            selectedNode.kind === 'text_item') && (
            <div className="mind-ctx-group">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`mind-ctx-swatch ${selectedNode.color === c ? 'active' : ''}`}
                  style={{ backgroundColor: BOARD_COLORS[c].swatch }}
                  title={BOARD_COLORS[c].label}
                  onClick={() => onUpsertNode({ ...selectedNode, color: c })}
                />
              ))}
            </div>
          )}

          {selectedNode.kind === 'shape' && (
            <div className="mind-ctx-group">
              {SHAPE_OPTIONS.map((sh) => (
                <button
                  key={sh}
                  type="button"
                  className={`mind-ctx-btn ${selectedNode.shape === sh ? 'active' : ''}`}
                  onClick={() => onUpsertNode({ ...selectedNode, shape: sh })}
                >
                  {sh}
                </button>
              ))}
            </div>
          )}

          {selectedNode.kind === 'text_item' && (
            <div className="mind-ctx-group">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`mind-ctx-btn ${selectedNode.fontSize === sz ? 'active' : ''}`}
                  onClick={() => onUpsertNode({ ...selectedNode, fontSize: sz })}
                >
                  {sz.toUpperCase()}
                </button>
              ))}
            </div>
          )}

          {(selectedNode.kind === 'model_3d' ||
            selectedNode.kind === 'mockup_artifact' ||
            selectedNode.kind === 'image_artifact' ||
            selectedNode.kind === 'live_embed') && (
            <button
              type="button"
              className="mind-ctx-btn accent"
              onClick={() => onOpenReviewStudio(selectedNode.id)}
            >
              Open Review Studio
            </button>
          )}

          {onVoteNode && selectedNode.kind !== 'frame' && (
            <div className="mind-ctx-group">
              <button
                type="button"
                className="mind-ctx-btn accent"
                title="Endorse this card in Hive Mind consensus"
                onClick={() => onVoteNode(selectedNode.id, 'endorse')}
              >
                ✦ Endorse
              </button>
              <button
                type="button"
                className="mind-ctx-btn"
                title="Challenge this card in Hive Mind consensus"
                onClick={() => onVoteNode(selectedNode.id, 'challenge')}
              >
                ! Challenge
              </button>
            </div>
          )}

          <button type="button" className="mind-ctx-btn" onClick={duplicateSelected}>
            Duplicate
          </button>
          <button
            type="button"
            className="mind-ctx-btn danger"
            onClick={() => {
              onDeleteNode(selectedNode.id);
              onSelectNode(null);
            }}
          >
            Delete
          </button>
        </div>
      )}

      {selectedEdge && (
        <div className="mind-context-bar" role="toolbar" aria-label="Selected connector properties">
          <div className="mind-ctx-group">
            {(['curved', 'elbow', 'straight'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`mind-ctx-btn ${(selectedEdge.style ?? 'curved') === st ? 'active' : ''}`}
                onClick={() => onUpsertEdge({ ...selectedEdge, style: st })}
              >
                {st}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`mind-ctx-btn ${selectedEdge.dashed ? 'active' : ''}`}
            onClick={() => onUpsertEdge({ ...selectedEdge, dashed: !selectedEdge.dashed })}
          >
            Dashed
          </button>
          <input
            type="text"
            className="mind-ctx-label-input"
            value={selectedEdge.label}
            placeholder="Arrow label..."
            onChange={(e) => onUpsertEdge({ ...selectedEdge, label: e.target.value })}
          />
          <button
            type="button"
            className="mind-ctx-btn danger"
            onClick={() => {
              onDeleteEdge(selectedEdge.id);
              onSelectEdge(null);
            }}
          >
            Delete
          </button>
        </div>
      )}

      {/* Bottom-Right Miro Zoom & Minimap Controls */}
      <div className="mind-zoom-minimap">
        {showMinimap && (
          <div
            className="mind-minimap"
            title="Board overview — click to re-center"
            onClick={() => fitAllContent()}
          >
            {boardNodes.map((n) => {
              const mx = 70 + n.position.x * 0.052;
              const my = 42 + n.position.y * 0.052;
              return (
                <span
                  key={n.id}
                  className={`mind-minimap-dot kind-${n.kind}`}
                  style={{
                    left: `${Math.max(4, Math.min(94, (mx / 140) * 100))}%`,
                    top: `${Math.max(4, Math.min(92, (my / 84) * 100))}%`,
                  }}
                />
              );
            })}
          </div>
        )}
        <div className="mind-zoom-bar">
          <button
            type="button"
            onClick={() => onViewportChange({ ...viewport, zoom: Math.max(0.25, viewport.zoom * 0.85) })}
            aria-label="Zoom out"
          >
            −
          </button>
          <button type="button" onClick={fitAllContent} title="Fit entire board">
            {Math.round(viewport.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => onViewportChange({ ...viewport, zoom: Math.min(2.5, viewport.zoom * 1.18) })}
            aria-label="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setShowMinimap((v) => !v)}
            title="Toggle minimap"
          >
            {showMinimap ? 'Map' : 'Map'}
          </button>
        </div>
      </div>
    </div>
  );
};
