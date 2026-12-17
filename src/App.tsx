import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Box,
  ChevronDown,
  Download,
  Eraser,
  Frame,
  Globe,
  Hand,
  HelpCircle,
  ImagePlus,
  LayoutTemplate,
  MessageSquarePlus,
  MoreHorizontal,
  MousePointer2,
  PenTool,
  Plug,
  Redo2,
  Shapes,
  StickyNote,
  Type,
  Undo2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CommandPalette } from './components/CommandPalette';
import { CustomizePanel } from './components/CustomizePanel';
import { HiveCortexPanel } from './components/HiveCortexPanel';
import { MiroBoardCanvas } from './components/MiroBoardCanvas';
import { NodeReviewDrawer } from './components/NodeReviewDrawer';
import { OnboardingGuide, type GuideStepId } from './components/OnboardingGuide';
import { OrbitalCanvas } from './components/OrbitalCanvas';
import { VirtualizedNodeInspector } from './components/VirtualizedNodeInspector';
import { boardReducer, createInitialHistory } from './domain/boardReducer';
import { NetworkInterestGrid } from './domain/interestGrid';
import { isAllowedLocalEmbedUrl } from './domain/security';
import {
  createCombatHudMockupHtml,
  createSeedBoard,
} from './domain/seedBoard';
import { compileBoardToSpec, exportBoardToSvg } from './domain/specCompiler';
import {
  asAgentId,
  asClusterId,
  asCommentId,
  asEdgeId,
  asNodeId,
  asTimestampMs,
  AGENT_PROVIDER_STYLES,
  BOARD_COLORS,
  createDefaultHiveState,
  DEFAULT_VISUAL_SETTINGS,
  isReviewableNode,
  type AgentPresence,
  type BoardColorToken,
  type BoardDocument,
  type BoardLoadState,
  type BoardSummary,
  type CanvasEdge,
  type CanvasNode,
  type CanvasTool,
  type CommentId,
  type EdgeId,
  type HivePhase,
  type HivePulseKind,
  type HiveRole,
  type HiveState,
  type HiveTask,
  type HiveVoteStance,
  type MindViewMode,
  type NodeId,
  type ReviewVerdict,
  type ShapeVariant,
  type ThoughtCardNode,
  type TransportState,
  type Vec2,
  type ViewportTransform,
  type VisualSettings,
} from './domain/types';
import { diegeticAudio } from './services/audioSynth';
import { loadBoardLocal, LocalBridgeClient, saveBoardLocal } from './services/bridgeClient';

const ORBIT_VIEWPORT: ViewportTransform = { x: 0, y: 0, zoom: 1.16, yaw: 0, pitch: 0.14 };
const BOARD_VIEWPORT: ViewportTransform = { x: 0, y: 0, zoom: 0.78, yaw: 0, pitch: 0 };
const DEFAULT_BRIDGE_URL = 'ws://127.0.0.1:47821';

const TOOL_SHAPES: readonly { readonly id: ShapeVariant; readonly label: string }[] = [
  { id: 'rectangle', label: 'Box' },
  { id: 'pill', label: 'Pill' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'circle', label: 'Circle' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'triangle', label: 'Triangle' },
];

const PALETTE_SWATCHES: readonly BoardColorToken[] = [
  'amber',
  'cyan',
  'emerald',
  'lavender',
  'rose',
  'obsidian',
  'white',
];

const ONBOARDING_STORAGE_KEY = 'mind_onboarding_done_v1';
const HIVE_MODE_STORAGE_KEY = 'mind_hive_mode_v1';

const TOOL_HINTS: Record<CanvasTool, string> = {
  select: 'Drag cards or frames to move · Double-click to edit · Hover any card to connect arrows',
  pan: 'Drag anywhere to pan the board · Scroll wheel to zoom in & out',
  sticky: 'Click anywhere on the board to drop a sticky note',
  shape: 'Choose a shape on the left, then click the board to place it',
  connect: 'Drag from one card to another to connect them with an arrow',
  text: 'Click anywhere on the board to place a heading or label',
  draw: 'Click and drag to sketch freehand · Press E to erase strokes',
  eraser: 'Click any freehand ink stroke to erase it cleanly',
  frame: 'Click the board to add a section frame that groups everything inside it',
  comment: 'Click any mockup or card to pin feedback for your AI',
};

export interface AppProps {
  readonly initialBoard?: BoardDocument;
  readonly initialLoadState?: BoardLoadState;
  readonly initialViewMode?: MindViewMode;
  readonly initialHiveMode?: boolean;
  readonly showGuideInitially?: boolean;
  readonly disableAutoBridge?: boolean;
}

export const App: React.FC<AppProps> = ({
  initialBoard,
  initialLoadState,
  initialViewMode = 'board',
  initialHiveMode,
  showGuideInitially,
  disableAutoBridge = false,
}) => {
  const [history, dispatch] = useReducer(
    boardReducer,
    undefined,
    () => createInitialHistory(initialBoard ?? createSeedBoard()),
  );
  const board = history.present;

  const [loadState, setLoadState] = useState<BoardLoadState>(
    initialLoadState ?? (board.nodes.length === 0 ? { status: 'empty' } : { status: 'ready' }),
  );
  const [transport, setTransport] = useState<TransportState>({
    status: 'offline',
    reason: 'Local-first mode',
  });
  const [viewMode, setViewMode] = useState<MindViewMode>(initialViewMode);
  const [viewport, setViewport] = useState<ViewportTransform>(
    initialViewMode === 'orbit' ? ORBIT_VIEWPORT : BOARD_VIEWPORT,
  );
  const [settings, setSettings] = useState<VisualSettings>(DEFAULT_VISUAL_SETTINGS);

  // Miro Tool State
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');
  const [activeShape, setActiveShape] = useState<ShapeVariant>('rectangle');
  const [activeColor, setActiveColor] = useState<BoardColorToken>('cyan');
  const [penWidth, setPenWidth] = useState<number>(3);

  const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<EdgeId | null>(null);
  const [studioNodeId, setStudioNodeId] = useState<NodeId | null>(null);
  const [connectSourceId, setConnectSourceId] = useState<NodeId | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<Vec2 | null>(null);

  const [showCustomize, setShowCustomize] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [showReviewQueue, setShowReviewQueue] = useState(false);
  const [showInsertPopover, setShowInsertPopover] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [hiveModeEnabled, setHiveModeEnabled] = useState<boolean>(() => {
    if (typeof initialHiveMode === 'boolean') return initialHiveMode;
    try {
      return localStorage.getItem(HIVE_MODE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [guideStep, setGuideStep] = useState<GuideStepId | null>(() => {
    if (showGuideInitially === true) return 'welcome';
    if (showGuideInitially === false || initialBoard || initialLoadState) return null;
    try {
      return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1' ? null : 'welcome';
    } catch {
      return 'welcome';
    }
  });
  const [showHiveCortex, setShowHiveCortex] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showBoardMenu, setShowBoardMenu] = useState(false);
  const [newBoardName, setNewBoardName] = useState('');
  const [boards, setBoards] = useState<readonly BoardSummary[]>(() => [
    { boardId: board.boardId, name: board.name, nodeCount: board.nodes.length },
  ]);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [fps, setFps] = useState(120);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [reviewToast, setReviewToast] = useState<string | null>(null);
  const [liveAgents, setLiveAgents] = useState<readonly AgentPresence[]>([]);
  const [demoCursorsActive, setDemoCursorsActive] = useState(false);

  const bridgeRef = useRef<LocalBridgeClient | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const boardRef = useRef<BoardDocument>(board);
  boardRef.current = board;
  const viewportRef = useRef<ViewportTransform>(viewport);
  viewportRef.current = viewport;
  const cameraAnimRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setReviewToast(msg);
    window.setTimeout(() => setReviewToast((cur) => (cur === msg ? null : cur)), 3500);
  }, []);

  const handleSetHiveMode = useCallback(
    (enabled: boolean) => {
      setHiveModeEnabled(enabled);
      try {
        localStorage.setItem(HIVE_MODE_STORAGE_KEY, enabled ? '1' : '0');
      } catch {
        // ignore
      }
      if (!enabled) {
        setShowHiveCortex(false);
        setDemoCursorsActive(false);
        showToast('Solo AI mode — clean 2D workspace.');
      } else {
        showToast('Hive Mind enabled — multi-LLM cortex, tasks & synaptic beams ready.');
      }
    },
    [showToast],
  );

  const handleCloseGuide = useCallback(() => {
    setGuideStep(null);
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const cancelCameraGlide = useCallback(() => {
    if (cameraAnimRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(cameraAnimRef.current);
      cameraAnimRef.current = null;
    }
  }, []);

  const handleManualViewportChange = useCallback(
    (next: ViewportTransform) => {
      cancelCameraGlide();
      setViewport(next);
    },
    [cancelCameraGlide],
  );

  // Smooth 260ms cubic ease-out spring camera glide (respecting prefers-reduced-motion)
  const animateViewportTo = useCallback(
    (target: ViewportTransform) => {
      cancelCameraGlide();
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced || typeof requestAnimationFrame !== 'function') {
        setViewport(target);
        return;
      }
      const start = viewportRef.current;
      const startTime = performance.now();
      const durationMs = 260;

      const tick = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const t = 1 - Math.pow(1 - rawT, 3);
        const lerp = (a: number, b: number) => a + (b - a) * t;
        setViewport({
          x: lerp(start.x, target.x),
          y: lerp(start.y, target.y),
          zoom: lerp(start.zoom, target.zoom),
          yaw: target.yaw !== undefined ? lerp(start.yaw ?? 0, target.yaw) : start.yaw,
          pitch: target.pitch !== undefined ? lerp(start.pitch ?? 0, target.pitch) : start.pitch,
        });
        if (rawT < 1) {
          cameraAnimRef.current = requestAnimationFrame(tick);
        } else {
          cameraAnimRef.current = null;
        }
      };
      cameraAnimRef.current = requestAnimationFrame(tick);
    },
    [cancelCameraGlide],
  );

  useEffect(() => () => cancelCameraGlide(), [cancelCameraGlide]);

  // Keep active board count synced in local board list
  useEffect(() => {
    setBoards((prev) => {
      const idx = prev.findIndex((b) => b.boardId === board.boardId);
      const entry: BoardSummary = {
        boardId: board.boardId,
        name: board.name,
        nodeCount: board.nodes.length,
      };
      if (idx === -1) return [...prev, entry];
      const existing = prev[idx]!;
      if (existing.name === entry.name && existing.nodeCount === entry.nodeCount) return prev;
      return prev.map((b, i) => (i === idx ? entry : b));
    });
  }, [board.boardId, board.name, board.nodes.length]);

  const computePanX = useCallback((pos: Vec2): number => {
    const vp = viewportRef.current;
    return Math.max(-1, Math.min(1, ((pos.x + vp.x) * vp.zoom) / 640));
  }, []);

  // Bidirectional User -> Bridge live sync wrappers (inbound WS uses raw dispatch to prevent echo loops)
  const upsertNodeAndSync = useCallback((node: CanvasNode, recordHistory = true) => {
    dispatch({ type: 'UPSERT_NODE', node, recordHistory });
    bridgeRef.current?.sendNodeUpsert(node);
  }, []);

  const commitNodeMoveAndSync = useCallback((nodeId: NodeId, position: Vec2) => {
    dispatch({ type: 'MOVE_NODE', nodeId, position, recordHistory: true });
    const existing = boardRef.current.nodes.find((n) => n.id === nodeId);
    if (existing) {
      bridgeRef.current?.sendNodeUpsert({
        ...existing,
        position,
        updatedAt: asTimestampMs(Date.now()),
      });
    }
  }, []);

  const moveGroupLive = useCallback(
    (moves: ReadonlyArray<{ readonly nodeId: NodeId; readonly position: Vec2 }>) => {
      dispatch({ type: 'MOVE_NODES_DELTA', moves, recordHistory: false });
    },
    [],
  );

  const commitGroupMoveAndSync = useCallback(
    (moves: ReadonlyArray<{ readonly nodeId: NodeId; readonly position: Vec2 }>) => {
      dispatch({ type: 'MOVE_NODES_DELTA', moves, recordHistory: true });
      const byId = new Map(boardRef.current.nodes.map((n) => [n.id, n]));
      const now = asTimestampMs(Date.now());
      for (const m of moves) {
        const existing = byId.get(m.nodeId);
        if (existing) {
          bridgeRef.current?.sendNodeUpsert({ ...existing, position: m.position, updatedAt: now });
        }
      }
    },
    [],
  );

  const resizeNodeAndSync = useCallback(
    (nodeId: NodeId, width: number, height: number, recordHistory = true) => {
      dispatch({ type: 'RESIZE_NODE', nodeId, width, height, recordHistory });
      if (recordHistory) {
        const existing = boardRef.current.nodes.find((n) => n.id === nodeId);
        if (existing) {
          bridgeRef.current?.sendNodeUpsert({
            ...existing,
            width: Math.max(80, Math.min(2000, Math.round(width))),
            height: Math.max(56, Math.min(1600, Math.round(height))),
            updatedAt: asTimestampMs(Date.now()),
          });
        }
      }
    },
    [],
  );

  const deleteNodeAndSync = useCallback((nodeId: NodeId) => {
    dispatch({ type: 'DELETE_NODE', nodeId });
    bridgeRef.current?.sendNodeDelete(nodeId);
  }, []);

  const deleteNodesAndSync = useCallback((nodeIds: readonly NodeId[]) => {
    dispatch({ type: 'DELETE_NODES', nodeIds });
    for (const id of nodeIds) bridgeRef.current?.sendNodeDelete(id);
  }, []);

  const upsertEdgeAndSync = useCallback((edge: CanvasEdge) => {
    dispatch({ type: 'UPSERT_EDGE', edge });
    bridgeRef.current?.sendEdgeUpsert(edge);
  }, []);

  const deleteEdgeAndSync = useCallback((edgeId: EdgeId) => {
    dispatch({ type: 'DELETE_EDGE', edgeId });
    bridgeRef.current?.sendEdgeDelete(edgeId);
  }, []);

  // Network Relevancy / Interest Grid tracks nodes for viewport/agent sync relevancy
  const interestGrid = useMemo(() => {
    const grid = new NetworkInterestGrid(512);
    grid.rebuild(board.nodes);
    return grid;
  }, [board.nodes]);

  const relevantNodeCount = useMemo(() => {
    return interestGrid.queryRelevantIds({
      center: { x: -viewport.x, y: -viewport.y },
      halfWidth: 780 / Math.max(0.2, viewport.zoom),
      halfHeight: 520 / Math.max(0.2, viewport.zoom),
    }).size;
  }, [interestGrid, viewport]);

  const awaitingReviewNodes = useMemo(
    () => board.nodes.filter((n) => isReviewableNode(n) && n.reviewStatus === 'awaiting_review'),
    [board.nodes],
  );

  // Hydrate local-first board on mount
  useEffect(() => {
    if (initialBoard || initialLoadState) return;
    const loaded = loadBoardLocal();
    if (loaded.status === 'ok' && loaded.board.nodes.length > 0) {
      dispatch({ type: 'LOAD_BOARD', board: loaded.board });
      setLoadState({ status: 'ready' });
    } else if (loaded.status === 'error') {
      setLoadState({
        status: 'partial',
        warnings: [`Recovered with starter board after local storage error: ${loaded.error}`],
      });
    }
  }, [initialBoard, initialLoadState]);

  // Persist board changes atomically to local storage
  useEffect(() => {
    if (loadState.status === 'loading' || loadState.status === 'error') return;
    const res = saveBoardLocal(board);
    if (!res.ok) {
      setStorageWarning(res.error);
    } else if (storageWarning) {
      setStorageWarning(null);
    }
  }, [board, loadState.status, storageWarning]);

  // Connect to Local WebSocket Bridge (zero-key local-first)
  useEffect(() => {
    if (disableAutoBridge) return;
    const client = new LocalBridgeClient(DEFAULT_BRIDGE_URL, {
      onTransportChange: setTransport,
      onBoardSnapshot: (snap) => {
        dispatch({ type: 'LOAD_BOARD', board: snap });
        setLoadState(snap.nodes.length === 0 ? { status: 'empty' } : { status: 'ready' });
      },
      onNodeUpserted: (node) => {
        dispatch({ type: 'UPSERT_NODE', node, recordHistory: false });
        setLoadState({ status: 'ready' });
        diegeticAudio.playCue('agent_arrive', Math.hypot(node.position.x, node.position.y), computePanX(node.position));
      },
      onNodeDeleted: (nodeId) => dispatch({ type: 'DELETE_NODE', nodeId }),
      onEdgeUpserted: (edge) => dispatch({ type: 'UPSERT_EDGE', edge }),
      onStrokeAdded: (stroke) => dispatch({ type: 'ADD_STROKE', stroke }),
      onCommentAdded: (comment) => dispatch({ type: 'ADD_COMMENT', comment }),
      onCommentAck: (commentId, status) =>
        dispatch({ type: 'UPDATE_COMMENT_DELIVERY', commentId, status }),
      onReviewStatusChanged: (nodeId, status) =>
        dispatch({ type: 'SET_NODE_REVIEW_STATUS', nodeId, status }),
      onAgentPresence: (agents) => setLiveAgents(agents),
      onBoardsList: (list) => {
        if (list.length > 0) setBoards(list);
      },
      onHiveUpdated: (nextHive) => dispatch({ type: 'SET_HIVE_STATE', hive: nextHive }),
    });
    bridgeRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      bridgeRef.current = null;
    };
  }, [computePanX, disableAutoBridge]);

  const hive = useMemo<HiveState>(
    () => board.hive ?? createDefaultHiveState(board.name),
    [board.hive, board.name],
  );

  const syncHive = useCallback((nextHive: HiveState) => {
    dispatch({ type: 'SET_HIVE_STATE', hive: nextHive });
    bridgeRef.current?.sendHiveSync(nextHive);
  }, []);

  const handleBroadcastDirective = useCallback(
    (goal: string, phase: HivePhase) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      const pulse = {
        id: `pulse-dir-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        fromName: 'You (Hive Lead)',
        fromProvider: 'prompter' as const,
        toTarget: 'hive',
        kind: 'directive' as const,
        message: `Phase → ${phase.toUpperCase()}: ${goal}`,
        createdAt: Date.now(),
      };
      syncHive({
        ...cur,
        goal,
        phase,
        pulses: [pulse, ...cur.pulses].slice(0, 60),
      });
      showToast('Hive Directive broadcast to all connected LLMs.');
      diegeticAudio.playCue('agent_arrive');
    },
    [showToast, syncHive],
  );

  const handleChangeHivePhase = useCallback(
    (phase: HivePhase) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      syncHive({ ...cur, phase });
      showToast(`Hive phase shifted → ${phase}`);
      diegeticAudio.playCue('select');
    },
    [showToast, syncHive],
  );

  const handleAddHiveMemory = useCallback(
    (fact: string) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      const item = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        fact,
        addedBy: 'You',
        provider: 'prompter' as const,
        pinned: true,
        votes: 1,
        createdAt: Date.now(),
      };
      syncHive({ ...cur, memory: [item, ...cur.memory].slice(0, 48) });
      showToast('Pinned axiom to Collective Hive Memory.');
    },
    [showToast, syncHive],
  );

  const handleUpvoteHiveMemory = useCallback(
    (factId: string) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      syncHive({
        ...cur,
        memory: cur.memory.map((m) => (m.id === factId ? { ...m, votes: m.votes + 1 } : m)),
      });
    },
    [syncHive],
  );

  const handleRemoveHiveMemory = useCallback(
    (factId: string) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      syncHive({ ...cur, memory: cur.memory.filter((m) => m.id !== factId) });
    },
    [syncHive],
  );

  const handleAddHiveTask = useCallback(
    (title: string, role: HiveRole) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      const task: HiveTask = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title,
        role,
        status: 'open',
        updatedAt: Date.now(),
      };
      syncHive({ ...cur, tasks: [...cur.tasks, task].slice(-64) });
      showToast(`Added open Hive task (${role}): "${title.slice(0, 42)}"`);
    },
    [showToast, syncHive],
  );

  const handleToggleHiveTask = useCallback(
    (task: HiveTask) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      const nextStatus = task.status === 'done' ? 'open' : 'done';
      syncHive({
        ...cur,
        tasks: cur.tasks.map((t) =>
          t.id === task.id ? { ...t, status: nextStatus, updatedAt: Date.now() } : t,
        ),
      });
    },
    [syncHive],
  );

  const handleSendHivePulse = useCallback(
    (toTarget: string, kind: HivePulseKind, message: string) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      const pulse = {
        id: `pulse-u-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        fromName: 'You',
        fromProvider: 'prompter' as const,
        toTarget,
        kind,
        message,
        nodeId: selectedNodeId ?? undefined,
        createdAt: Date.now(),
      };
      syncHive({ ...cur, pulses: [pulse, ...cur.pulses].slice(0, 60) });
      showToast(`Synaptic pulse sent → @${toTarget}`);
      diegeticAudio.playCue('comment_pin');
    },
    [selectedNodeId, showToast, syncHive],
  );

  const handleVoteNode = useCallback(
    (nodeId: NodeId, stance: HiveVoteStance) => {
      const cur = boardRef.current.hive ?? createDefaultHiveState(boardRef.current.name);
      const vote = {
        nodeId,
        voterId: 'prompter',
        voterName: 'You',
        provider: 'prompter' as const,
        stance,
        updatedAt: Date.now(),
      };
      const exists = cur.votes.some((v) => v.nodeId === nodeId && v.voterId === 'prompter');
      const votes = exists
        ? cur.votes.map((v) => (v.nodeId === nodeId && v.voterId === 'prompter' ? vote : v))
        : [...cur.votes, vote];
      syncHive({ ...cur, votes });
      showToast(stance === 'endorse' ? '✦ Endorsed in Hive Mind consensus' : '! Challenged for Hive critique');
      diegeticAudio.playCue('select');
    },
    [showToast, syncHive],
  );

  // Live 4-LLM Hive Mind Simulation (Claude Architect, ChatGPT UI, Gemini 3D, DeepSeek Critic)
  useEffect(() => {
    if (!demoCursorsActive) return;
    const waypoints: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      readonly provider: 'claude' | 'chatgpt' | 'gemini' | 'deepseek';
      readonly role: string;
      readonly steps: readonly { readonly x: number; readonly y: number; readonly action: string }[];
    }> = [
      {
        id: 'demo-claude',
        name: 'Claude · Architect',
        provider: 'claude',
        role: 'architect',
        steps: [
          { x: -480, y: -130, action: 'synthesizing vision stickies' },
          { x: 30, y: -20, action: 'wiring decision diamond' },
          { x: -490, y: 150, action: 'waiting on your probe answer' },
        ],
      },
      {
        id: 'demo-chatgpt',
        name: 'ChatGPT · UI',
        provider: 'chatgpt',
        role: 'designer',
        steps: [
          { x: 520, y: -115, action: 'refining Combat HUD v1' },
          { x: 460, y: -60, action: 'checking contrast ratios' },
          { x: 550, y: -140, action: 'ready for review pins' },
        ],
      },
      {
        id: 'demo-gemini',
        name: 'Gemini · 3D',
        provider: 'gemini',
        role: '3d',
        steps: [
          { x: 520, y: 175, action: 'sculpting Sentinel Mech v2' },
          { x: 135, y: 185, action: 'syncing lock-free audio cue' },
          { x: 510, y: 160, action: 'turntable ready to spin' },
        ],
      },
      {
        id: 'demo-deepseek',
        name: 'DeepSeek · Critic',
        provider: 'deepseek',
        role: 'critic',
        steps: [
          { x: 40, y: 175, action: 'auditing audio ducking timing' },
          { x: 495, y: -90, action: 'verifying HUD center 70% clearance' },
          { x: 500, y: 155, action: 'cross-checking 3D silhouette' },
        ],
      },
    ];

    const hivePulsesCycle: ReadonlyArray<{
      readonly fromName: string;
      readonly fromProvider: 'claude' | 'chatgpt' | 'gemini' | 'deepseek';
      readonly toTarget: string;
      readonly kind: HivePulseKind;
      readonly message: string;
    }> = [
      {
        fromName: 'Claude · Architect',
        fromProvider: 'claude',
        toTarget: 'chatgpt',
        kind: 'handoff',
        message: 'Decision branch locked: trigger threat radar flare only on reactor overdrive.',
      },
      {
        fromName: 'DeepSeek · Critic',
        fromProvider: 'deepseek',
        toTarget: 'gemini',
        kind: 'critique',
        message: 'Mech silhouette reads well — bevel top pauldrons 8° for cleaner top-down profile.',
      },
      {
        fromName: 'ChatGPT · UI',
        fromProvider: 'chatgpt',
        toTarget: 'hive',
        kind: 'consensus',
        message: 'HUD v1 adheres to all 3 locked Hive Memory axioms. Ready for human pin review.',
      },
      {
        fromName: 'Gemini · 3D',
        fromProvider: 'gemini',
        toTarget: 'claude',
        kind: 'insight',
        message: 'Synced audio ducking cue with chest core glow ramp (15ms smooth envelope).',
      },
    ];

    let tick = 0;
    const emit = () => {
      const now = asTimestampMs(Date.now());
      const simulated: AgentPresence[] = waypoints.map((w) => {
        const s = w.steps[tick % w.steps.length]!;
        return {
          id: asAgentId(w.id),
          name: w.name,
          provider: w.provider,
          role: w.role,
          color: AGENT_PROVIDER_STYLES[w.provider].color,
          position: { x: s.x, y: s.y },
          action: s.action,
          lastSeenAt: now,
        };
      });
      setLiveAgents(simulated);
      if (tick > 0) {
        const p = hivePulsesCycle[(tick - 1) % hivePulsesCycle.length]!;
        dispatch({
          type: 'ADD_HIVE_PULSE',
          pulse: {
            id: `sim-pulse-${tick}-${Date.now()}`,
            fromName: p.fromName,
            fromProvider: p.fromProvider,
            toTarget: p.toTarget,
            kind: p.kind,
            message: p.message,
            createdAt: Date.now(),
          },
        });
      }
      tick++;
    };

    emit();
    const id = window.setInterval(emit, 2600);
    return () => {
      window.clearInterval(id);
      setLiveAgents((prev) => prev.filter((a) => !String(a.id).startsWith('demo-')));
    };
  }, [demoCursorsActive]);

  const handleFollowAgent = useCallback(
    (agent: AgentPresence) => {
      setViewMode('board');
      animateViewportTo({
        ...viewportRef.current,
        x: -agent.position.x,
        y: -agent.position.y,
        zoom: Math.max(0.85, viewportRef.current.zoom),
      });
      diegeticAudio.playCue('select', 0, computePanX(agent.position));
    },
    [animateViewportTo, computePanX],
  );

  const studioNode = useMemo<CanvasNode | null>(
    () => board.nodes.find((n) => n.id === studioNodeId) ?? null,
    [board.nodes, studioNodeId],
  );

  const studioNodeComments = useMemo(
    () => (studioNodeId ? board.comments.filter((c) => c.nodeId === studioNodeId) : []),
    [board.comments, studioNodeId],
  );

  const linkedThoughts = useMemo<readonly ThoughtCardNode[]>(() => {
    if (!studioNodeId) return [];
    const connectedIds = new Set<NodeId>();
    for (const edge of board.edges) {
      if (edge.source === studioNodeId) connectedIds.add(edge.target);
      if (edge.target === studioNodeId) connectedIds.add(edge.source);
    }
    return board.nodes.filter(
      (n): n is ThoughtCardNode => n.kind === 'thought_card' && connectedIds.has(n.id),
    );
  }, [board.edges, board.nodes, studioNodeId]);

  const switchViewMode = useCallback((next: MindViewMode) => {
    setViewMode(next);
    setViewport(next === 'orbit' ? ORBIT_VIEWPORT : BOARD_VIEWPORT);
    setShowInsertPopover(false);
  }, []);

  const handleResetView = useCallback(() => {
    animateViewportTo(viewMode === 'orbit' ? ORBIT_VIEWPORT : BOARD_VIEWPORT);
    diegeticAudio.playCue('reset');
  }, [animateViewportTo, viewMode]);

  const handleFocusNode = useCallback(
    (nodeId?: NodeId | null, openStudio = true) => {
      const target =
        board.nodes.find((n) => n.id === (nodeId ?? selectedNodeId)) ??
        awaitingReviewNodes[0] ??
        board.nodes.find((n) => isReviewableNode(n)) ??
        board.nodes[0];
      if (!target) {
        animateViewportTo(viewMode === 'orbit' ? ORBIT_VIEWPORT : BOARD_VIEWPORT);
        return;
      }
      setSelectedNodeId(target.id);
      if (
        openStudio &&
        (target.kind === 'model_3d' ||
          target.kind === 'mockup_artifact' ||
          target.kind === 'image_artifact' ||
          target.kind === 'live_embed')
      ) {
        setStudioNodeId(target.id);
      }
      setShowCustomize(false);
      setShowReviewQueue(false);
      animateViewportTo({
        ...viewportRef.current,
        x: -target.position.x * (viewMode === 'orbit' ? 0.45 : 1),
        y: -target.position.y * (viewMode === 'orbit' ? 0.45 : 1),
        zoom: viewMode === 'orbit' ? 1.48 : 0.96,
      });
      diegeticAudio.playCue(
        'select',
        Math.hypot(target.position.x, target.position.y),
        computePanX(target.position),
      );
    },
    [animateViewportTo, awaitingReviewNodes, board.nodes, computePanX, selectedNodeId, viewMode],
  );

  const handleAddComment = useCallback(
    (
      nodeId: NodeId,
      body: string,
      verdict: ReviewVerdict,
      anchor: Vec2,
      anchor3d?: { readonly x: number; readonly y: number; readonly z: number },
    ) => {
      const commentId = asCommentId(`comment-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      const comment = {
        id: commentId,
        nodeId,
        author: 'prompter' as const,
        authorName: 'You',
        body,
        verdict,
        anchor,
        anchor3d,
        createdAt: asTimestampMs(Date.now()),
        resolved: false,
        deliveryStatus: 'pending' as const,
      };
      dispatch({ type: 'ADD_COMMENT', comment });
      bridgeRef.current?.sendPrompterComment(comment);
      dispatch({ type: 'UPDATE_COMMENT_DELIVERY', commentId, status: 'delivered' });
      setPendingAnchor(null);
      diegeticAudio.playCue('comment_pin');
    },
    [],
  );

  const handleSubmitReviewDecision = useCallback(
    (nodeId: NodeId, decision: 'approved' | 'changes_requested', summary: string) => {
      dispatch({ type: 'SET_NODE_REVIEW_STATUS', nodeId, status: decision });
      const nodeComments = board.comments.filter((c) => c.nodeId === nodeId);
      bridgeRef.current?.submitReviewDecision({
        nodeId,
        decision,
        summary,
        comments: nodeComments,
        submittedAt: asTimestampMs(Date.now()),
      });
      setReviewToast(
        decision === 'approved'
          ? 'Approved — verdict streamed back to waiting agent.'
          : 'Changes requested — pins & notes sent to agent.',
      );
      diegeticAudio.playCue(decision === 'approved' ? 'agent_arrive' : 'comment_pin');
      window.setTimeout(() => setReviewToast(null), 3500);
    },
    [board.comments],
  );

  const handleAnswerQuestion = useCallback(
    (nodeId: NodeId, selectedOption?: string, customAnswer?: string) => {
      dispatch({ type: 'ANSWER_QUESTION', nodeId, selectedOption, customAnswer });
      const summary = [selectedOption, customAnswer].filter(Boolean).join(' — ');
      bridgeRef.current?.submitReviewDecision({
        nodeId,
        decision: 'approved',
        summary,
        comments: [],
        submittedAt: asTimestampMs(Date.now()),
      });
      setReviewToast(`Answer locked in & streamed to AI agent: "${summary.slice(0, 48)}"`);
      diegeticAudio.playCue('agent_arrive');
      window.setTimeout(() => setReviewToast(null), 3500);
    },
    [],
  );

  const spawnAtCenter = useCallback(
    (offsetX = 0, offsetY = 0): Vec2 => ({
      x: Math.round(-viewport.x + offsetX),
      y: Math.round(-viewport.y + offsetY),
      z: 60,
    }),
    [viewport.x, viewport.y],
  );

  const handleInsert3DModel = useCallback(() => {
    const now = asTimestampMs(Date.now());
    const count = board.nodes.filter((n) => n.kind === 'model_3d').length;
    const presets = ['hover_drone', 'plasma_blade', 'sentinel_mech'] as const;
    const preset = presets[count % presets.length]!;
    const titles = {
      hover_drone: `Recon Hover Drone Mk.${count + 1} — 3D Model`,
      plasma_blade: `Aegis Plasma Blade Mk.${count + 1} — 3D Model`,
      sentinel_mech: `Sentinel Mech Variant ${count + 1} — 3D Model`,
    };
    const id = asNodeId(`model3d-${now}`);
    upsertNodeAndSync({
      id,
      kind: 'model_3d',
      title: titles[preset],
      clusterId: asClusterId('reference'),
      position: spawnAtCenter(40, 20),
      radius: 28,
      width: 310,
      height: 258,
      createdBy: asAgentId('agent-mesh-architect'),
      createdAt: now,
      updatedAt: now,
      tags: ['3d-model', 'awaiting-review'],
      preset,
      accentHex: count % 2 === 0 ? '#67e8f9' : '#c084fc',
      designNotes: 'Interactive 3D blockout pushed to Mind. Spin 360°, drop 3D pins, or approve.',
      polyCountLabel: '9.4k tris · PBR · 3D Mesh',
      revision: count + 1,
      reviewStatus: 'awaiting_review',
    });
    setLoadState({ status: 'ready' });
    setSelectedNodeId(id);
    setStudioNodeId(id);
    setShowInsertPopover(false);
    diegeticAudio.playCue('agent_arrive');
  }, [board.nodes, spawnAtCenter, upsertNodeAndSync]);

  const handleInsertMockup = useCallback(() => {
    const now = asTimestampMs(Date.now());
    const idx = board.nodes.filter((n) => n.kind === 'mockup_artifact').length + 1;
    const id = asNodeId(`mockup-${now}`);
    upsertNodeAndSync({
      id,
      kind: 'mockup_artifact',
      title: `Loadout & HUD UI — v${idx} Mockup`,
      clusterId: asClusterId('cards'),
      position: spawnAtCenter(-30, -20),
      radius: 28,
      width: 310,
      height: 252,
      createdBy: asAgentId('agent-ui-designer'),
      createdAt: now,
      updatedAt: now,
      tags: ['mockup', 'awaiting-review'],
      mockupHtml: createCombatHudMockupHtml(`Loadout UI v${idx}`, idx % 2 === 0 ? '#4ade80' : '#c084fc'),
      designNotes: `UI mockup iteration v${idx} waiting for your spatial review pins before implementation.`,
      revision: idx,
      reviewStatus: 'awaiting_review',
      aspectRatio: 16 / 10,
    });
    setLoadState({ status: 'ready' });
    setSelectedNodeId(id);
    setStudioNodeId(id);
    setShowInsertPopover(false);
    diegeticAudio.playCue('agent_arrive');
  }, [board.nodes, spawnAtCenter, upsertNodeAndSync]);

  const handleInsertBrainDiveProbe = useCallback(() => {
    const now = asTimestampMs(Date.now());
    const id = asNodeId(`question-${now}`);
    upsertNodeAndSync({
      id,
      kind: 'question_card',
      title: 'AI Deep-Dive Probe',
      prompt: 'Which aspect of this product should we prototype next on the board?',
      options: ['Onboarding & first 60s', 'Core interactive workspace', 'Visual polish & 3D assets'],
      reviewStatus: 'awaiting_review',
      width: 340,
      height: 245,
      clusterId: asClusterId('decisions'),
      position: spawnAtCenter(0, 0),
      radius: 24,
      createdBy: asAgentId('agent-product-mind'),
      createdAt: now,
      updatedAt: now,
      tags: ['brain-dive'],
    });
    setLoadState({ status: 'ready' });
    setSelectedNodeId(id);
    setShowInsertPopover(false);
    diegeticAudio.playCue('agent_arrive');
  }, [spawnAtCenter, upsertNodeAndSync]);

  const handleInsertLiveEmbed = useCallback(() => {
    const raw =
      typeof window !== 'undefined' && typeof window.prompt === 'function'
        ? window.prompt('Local dev-server URL (strictly localhost or 127.0.0.1):', 'http://localhost:3000')
        : 'http://localhost:3000';
    if (!raw) return;
    const url = raw.trim();
    if (!isAllowedLocalEmbedUrl(url)) {
      showToast('Blocked: Live App Embeds only allow http://localhost or http://127.0.0.1 URLs.');
      return;
    }
    const now = asTimestampMs(Date.now());
    const id = asNodeId(`embed-${now}`);
    upsertNodeAndSync({
      id,
      kind: 'live_embed',
      title: `Live App · ${new URL(url).host}`,
      embedUrl: url,
      notes: 'Mounted localhost dev server inside Mind board.',
      width: 360,
      height: 274,
      clusterId: asClusterId('reference'),
      position: spawnAtCenter(24, 24),
      radius: 26,
      createdBy: 'prompter',
      createdAt: now,
      updatedAt: now,
      tags: ['live-embed', 'localhost'],
    });
    setLoadState({ status: 'ready' });
    setSelectedNodeId(id);
    setShowInsertPopover(false);
    showToast(`Mounted live localhost embed: ${url}`);
    diegeticAudio.playCue('agent_arrive');
  }, [showToast, spawnAtCenter, upsertNodeAndSync]);

  const downloadBlob = useCallback((filename: string, content: string, mime: string) => {
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // jsdom / restricted environment fallback
    }
  }, []);

  const handleExportSpec = useCallback(() => {
    const { markdown } = compileBoardToSpec(boardRef.current);
    downloadBlob(`${boardRef.current.boardId}-SPEC.md`, markdown, 'text/markdown;charset=utf-8');
    showToast('Exported executable SPEC.md');
  }, [downloadBlob, showToast]);

  const handleExportTasks = useCallback(() => {
    const { tasksJson } = compileBoardToSpec(boardRef.current);
    downloadBlob(`${boardRef.current.boardId}-TASKS.json`, tasksJson, 'application/json;charset=utf-8');
    showToast('Exported TASKS.json');
  }, [downloadBlob, showToast]);

  const handleExportSvg = useCallback(() => {
    const svg = exportBoardToSvg(boardRef.current);
    downloadBlob(`${boardRef.current.boardId}.svg`, svg, 'image/svg+xml;charset=utf-8');
    showToast('Exported crisp vector SVG');
  }, [downloadBlob, showToast]);

  const handleExportJson = useCallback(() => {
    downloadBlob(
      `${boardRef.current.boardId}.mind.json`,
      JSON.stringify(boardRef.current, null, 2),
      'application/json;charset=utf-8',
    );
    showToast('Exported full Mind board JSON backup');
  }, [downloadBlob, showToast]);

  const handleSwitchBoard = useCallback(
    (boardId: string, name?: string) => {
      const safeId = boardId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase() || 'mind-default-board';
      const label = name?.trim() || safeId;
      saveBoardLocal(boardRef.current);
      const loaded = loadBoardLocal(safeId);
      const nextDoc: BoardDocument =
        loaded.status === 'ok'
          ? loaded.board
          : {
              version: 1,
              boardId: safeId,
              name: label,
              nodes: [],
              edges: [],
              comments: [],
              strokes: [],
            };
      dispatch({ type: 'LOAD_BOARD', board: nextDoc });
      setLoadState(nextDoc.nodes.length === 0 ? { status: 'empty' } : { status: 'ready' });
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setStudioNodeId(null);
      setShowBoardMenu(false);
      bridgeRef.current?.switchBoard(safeId, label);
      showToast(`Switched to board "${nextDoc.name}"`);
    },
    [showToast],
  );

  const handleCreateBoard = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      const label = newBoardName.trim();
      if (!label) return;
      const slug = label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `board-${Date.now()}`;
      setNewBoardName('');
      handleSwitchBoard(slug, label);
    },
    [handleSwitchBoard, newBoardName],
  );

  const handleUploadImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:image/')) return;
      const now = asTimestampMs(Date.now());
      const id = asNodeId(`img-${now}`);
      upsertNodeAndSync({
        id,
        kind: 'image_artifact',
        title: file.name.replace(/\.[^.]+$/, ''),
        imageUrl: dataUrl,
        caption: 'Uploaded image reference pinned onto Mind board.',
        aspectRatio: 1.5,
        revision: 1,
        reviewStatus: 'draft',
        width: 300,
        height: 240,
        clusterId: asClusterId('reference'),
        position: spawnAtCenter(0, 0),
        radius: 24,
        createdBy: 'prompter',
        createdAt: now,
        updatedAt: now,
        tags: ['image', 'reference'],
      });
      setLoadState({ status: 'ready' });
      setSelectedNodeId(id);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
    setShowInsertPopover(false);
  };

  const handleLoadSeedBoard = useCallback(() => {
    const seed = createSeedBoard();
    dispatch({ type: 'LOAD_BOARD', board: seed });
    setLoadState({ status: 'ready' });
    animateViewportTo(viewMode === 'orbit' ? ORBIT_VIEWPORT : BOARD_VIEWPORT);
  }, [animateViewportTo, viewMode]);

  // Miro-standard keyboard shortcuts + Ctrl+K Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        setShowBoardMenu(false);
        return;
      }

      const target = e.target as HTMLElement | null;
      const inEditable =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) dispatch({ type: 'REDO' });
        else dispatch({ type: 'UNDO' });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'REDO' });
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'v') setActiveTool('select');
      else if (key === 'h') setActiveTool('pan');
      else if (key === 'n') setActiveTool('sticky');
      else if (key === 's') setActiveTool('shape');
      else if (key === 't') setActiveTool('text');
      else if (key === 'a') setActiveTool('connect');
      else if (key === 'p') setActiveTool('draw');
      else if (key === 'e') setActiveTool('eraser');
      else if (key === 'c') setActiveTool('comment');
      else if (key === 'b') switchViewMode(viewMode === 'board' ? 'orbit' : 'board');
      else if (key === 'f') {
        e.preventDefault();
        handleFocusNode();
      } else if (key === 'r') {
        e.preventDefault();
        handleResetView();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !studioNodeId) {
        if (selectedNodeId) {
          deleteNodeAndSync(selectedNodeId);
          setSelectedNodeId(null);
        } else if (selectedEdgeId) {
          deleteEdgeAndSync(selectedEdgeId);
          setSelectedEdgeId(null);
        }
      } else if (e.key === 'Escape') {
        setGuideStep(null);
        setShowMoreMenu(false);
        setShowCommandPalette(false);
        setShowBoardMenu(false);
        setShowHiveCortex(false);
        setStudioNodeId(null);
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setConnectSourceId(null);
        setShowCustomize(false);
        setShowInspector(false);
        setShowReviewQueue(false);
        setShowInsertPopover(false);
        setActiveTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deleteEdgeAndSync,
    deleteNodeAndSync,
    handleFocusNode,
    handleResetView,
    selectedEdgeId,
    selectedNodeId,
    studioNodeId,
    switchViewMode,
    viewMode,
  ]);

  const toggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    diegeticAudio.setEnabled(next);
    if (next) diegeticAudio.playCue('select');
  };

  return (
    <div className="mind-app-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleUploadImage}
      />

      {/* Main Canvas Stage: Default Miro Infinite Board OR 3D Orbital Mind Constellation */}
      {loadState.status === 'loading' ? (
        <div className="mind-state-overlay" role="status" aria-live="polite">
          <div className="mind-loader-orb" />
          <h1>Loading Mind Constellation…</h1>
          <p>Restoring local-first board state and interest grid.</p>
        </div>
      ) : loadState.status === 'error' ? (
        <div className="mind-state-overlay" role="alert">
          <h1>Unable to load board</h1>
          <p>{loadState.message}</p>
          <div className="mind-state-actions">
            <button type="button" className="mind-primary-btn" onClick={handleLoadSeedBoard}>
              Recover with Default Board
            </button>
            <button
              type="button"
              className="mind-hud-pill"
              onClick={() => bridgeRef.current?.connect()}
            >
              Retry Local Bridge
            </button>
          </div>
        </div>
      ) : loadState.status === 'empty' || board.nodes.length === 0 ? (
        <div className="mind-state-overlay" role="region" aria-label="Empty board state">
          <div className="mind-empty-core" />
          <h1>Your Mind board is empty</h1>
          <p>
            Start drawing, drop sticky notes, connect shapes, or let an AI agent deep-dive into your idea with live mockups and 3D models.
          </p>
          <div className="mind-state-actions">
            <button type="button" className="mind-primary-btn" onClick={handleLoadSeedBoard}>
              Load Starter Constellation
            </button>
            <button type="button" className="mind-hud-pill" onClick={handleInsertBrainDiveProbe}>
              + Start AI Brain-Dive
            </button>
          </div>
        </div>
      ) : viewMode === 'board' ? (
        <MiroBoardCanvas
          nodes={board.nodes}
          edges={board.edges}
          comments={board.comments}
          strokes={board.strokes ?? []}
          agents={liveAgents}
          hive={hiveModeEnabled ? hive : undefined}
          viewport={viewport}
          activeTool={activeTool}
          activeShape={activeShape}
          activeColor={activeColor}
          penWidth={penWidth}
          selectedNodeId={selectedNodeId}
          selectedEdgeId={selectedEdgeId}
          onViewportChange={handleManualViewportChange}
          onAnimateViewportTo={animateViewportTo}
          onSelectNode={setSelectedNodeId}
          onSelectEdge={setSelectedEdgeId}
          onOpenReviewStudio={(id) => {
            setSelectedNodeId(id);
            setStudioNodeId(id);
            setShowCustomize(false);
          }}
          onUpsertNode={upsertNodeAndSync}
          onMoveNodeLive={(nodeId, position) =>
            dispatch({ type: 'MOVE_NODE', nodeId, position, recordHistory: false })
          }
          onCommitNodeMove={commitNodeMoveAndSync}
          onMoveGroupLive={moveGroupLive}
          onCommitGroupMove={commitGroupMoveAndSync}
          onResizeNode={resizeNodeAndSync}
          onDeleteNode={deleteNodeAndSync}
          onDeleteNodes={deleteNodesAndSync}
          onUpsertEdge={upsertEdgeAndSync}
          onDeleteEdge={deleteEdgeAndSync}
          onAddStroke={(stroke) => {
            dispatch({ type: 'ADD_STROKE', stroke });
            bridgeRef.current?.sendStroke(stroke);
          }}
          onDeleteStroke={(strokeId) => dispatch({ type: 'DELETE_STROKE', strokeId })}
          onAnswerQuestion={handleAnswerQuestion}
          onQuickCommentNode={(id, anchor) => {
            setSelectedNodeId(id);
            setStudioNodeId(id);
            setPendingAnchor(anchor);
          }}
          onVoteNode={hiveModeEnabled ? handleVoteNode : undefined}
          onToolComplete={() => setActiveTool('select')}
        />
      ) : (
        <OrbitalCanvas
          nodes={board.nodes}
          edges={board.edges}
          comments={board.comments}
          agents={liveAgents}
          viewport={viewport}
          settings={settings}
          viewMode="orbit"
          selectedNodeId={selectedNodeId}
          activeTool={activeTool === 'pan' || activeTool === 'comment' || activeTool === 'connect' ? activeTool : 'select'}
          connectSourceId={connectSourceId}
          showFloatingCards={false}
          onViewportChange={handleManualViewportChange}
          onSelectNode={(id) => {
            setSelectedNodeId(id);
            if (id) {
              setStudioNodeId(id);
              setShowCustomize(false);
              diegeticAudio.playCue('select');
            }
          }}
          onMoveNodeLive={(nodeId, pos) =>
            dispatch({ type: 'MOVE_NODE', nodeId, position: pos, recordHistory: false })
          }
          onCommitNodeMove={commitNodeMoveAndSync}
          onConnectNodes={(source, target) =>
            upsertEdgeAndSync({
              id: asEdgeId(`edge-${source}-${target}-${Date.now()}`),
              source,
              target,
              label: 'linked',
              kind: 'reasoning',
              weight: 1.4,
            })
          }
          onSetConnectSource={setConnectSourceId}
          onQuickCommentNode={(nodeId, anchor) => {
            setSelectedNodeId(nodeId);
            setStudioNodeId(nodeId);
            setPendingAnchor(anchor);
          }}
          onFpsUpdate={setFps}
        />
      )}

      {/* Left Vertical Miro Tool Rail (visible in Board mode) */}
      {viewMode === 'board' && loadState.status !== 'loading' && loadState.status !== 'error' && (
        <aside className="mind-miro-rail" aria-label="Whiteboard creation tools">
          <ToolButton
            icon={<MousePointer2 size={17} />}
            label="Select (V)"
            active={activeTool === 'select'}
            onClick={() => setActiveTool('select')}
          />
          <ToolButton
            icon={<Hand size={17} />}
            label="Pan Canvas (H)"
            active={activeTool === 'pan'}
            onClick={() => setActiveTool('pan')}
          />
          <span className="mind-rail-sep" />
          <ToolButton
            icon={<StickyNote size={17} />}
            label="Sticky Note (N)"
            active={activeTool === 'sticky'}
            onClick={() => setActiveTool('sticky')}
          />
          <ToolButton
            icon={<Shapes size={17} />}
            label="Shapes (S)"
            active={activeTool === 'shape'}
            onClick={() => setActiveTool('shape')}
          />
          <ToolButton
            icon={<ArrowUpRight size={17} />}
            label="Connect Arrow (A)"
            active={activeTool === 'connect'}
            onClick={() => setActiveTool('connect')}
          />
          <ToolButton
            icon={<Type size={17} />}
            label="Text (T)"
            active={activeTool === 'text'}
            onClick={() => setActiveTool('text')}
          />
          <ToolButton
            icon={<PenTool size={17} />}
            label="Draw Pen (P)"
            active={activeTool === 'draw'}
            onClick={() => setActiveTool('draw')}
          />
          <ToolButton
            icon={<Eraser size={17} />}
            label="Erase Ink (E)"
            active={activeTool === 'eraser'}
            onClick={() => setActiveTool('eraser')}
          />
          <ToolButton
            icon={<Frame size={17} />}
            label="Section Frame"
            active={activeTool === 'frame'}
            onClick={() => setActiveTool('frame')}
          />
          <ToolButton
            icon={<MessageSquarePlus size={17} />}
            label="Comment Pin (C)"
            active={activeTool === 'comment'}
            onClick={() => setActiveTool('comment')}
          />

          <span className="mind-rail-sep" />

          <ToolButton
            icon={<LayoutTemplate size={17} />}
            label="Insert AI Mockup, 3D Model, Image or Probe"
            active={showInsertPopover}
            onClick={() => setShowInsertPopover((v) => !v)}
          />

          <span className="mind-rail-sep" />

          <ToolButton
            icon={<Undo2 size={16} />}
            label="Undo (Ctrl+Z)"
            disabled={history.past.length === 0}
            onClick={() => dispatch({ type: 'UNDO' })}
          />
          <ToolButton
            icon={<Redo2 size={16} />}
            label="Redo (Ctrl+Shift+Z)"
            disabled={history.future.length === 0}
            onClick={() => dispatch({ type: 'REDO' })}
          />
          <ToolButton
            icon={audioEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            label={audioEnabled ? 'DSP Audio On' : 'DSP Audio Off'}
            active={audioEnabled}
            onClick={toggleAudio}
          />
        </aside>
      )}

      {/* Sub-Picker Popover when Shape / Sticky / Draw / Insert is selected */}
      {viewMode === 'board' &&
        (activeTool === 'shape' || activeTool === 'sticky' || activeTool === 'draw') && (
          <div className="mind-tool-subpicker" role="region" aria-label="Tool options">
            {activeTool === 'shape' && (
              <div className="mind-subpicker-row">
                {TOOL_SHAPES.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    className={`mind-stage-pill ${activeShape === sh.id ? 'active' : ''}`}
                    onClick={() => setActiveShape(sh.id)}
                  >
                    {sh.label}
                  </button>
                ))}
              </div>
            )}
            {activeTool === 'draw' && (
              <div className="mind-subpicker-row">
                {[
                  { w: 2, label: 'Fine' },
                  { w: 4, label: 'Pen' },
                  { w: 12, label: 'Highlight' },
                ].map((p) => (
                  <button
                    key={p.w}
                    type="button"
                    className={`mind-stage-pill ${penWidth === p.w ? 'active' : ''}`}
                    onClick={() => setPenWidth(p.w)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
            <div className="mind-subpicker-swatches">
              {PALETTE_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`mind-ctx-swatch ${activeColor === c ? 'active' : ''}`}
                  style={{ backgroundColor: BOARD_COLORS[c].swatch }}
                  title={BOARD_COLORS[c].label}
                  onClick={() => setActiveColor(c)}
                />
              ))}
            </div>
            <span className="mind-subpicker-hint">
              {activeTool === 'draw' ? 'Drag anywhere to sketch' : 'Click canvas to place'}
            </span>
          </div>
        )}

      {/* Insert AI / Media Menu Popover */}
      {viewMode === 'board' && showInsertPopover && (
        <div className="mind-insert-popover" role="menu" aria-label="Insert AI & media artifacts">
          <button type="button" className="mind-insert-item" onClick={handleInsertBrainDiveProbe}>
            <HelpCircle size={15} />
            <span>
              <strong>AI Brain-Dive Question</strong>
              <small>Probe deeper into user vision with options</small>
            </span>
          </button>
          <button type="button" className="mind-insert-item" onClick={handleInsertMockup}>
            <LayoutTemplate size={15} />
            <span>
              <strong>Live UI Mockup</strong>
              <small>Interactive HTML/CSS mockup + review gate</small>
            </span>
          </button>
          <button type="button" className="mind-insert-item" onClick={handleInsert3DModel}>
            <Box size={15} />
            <span>
              <strong>Interactive 3D Model</strong>
              <small>360° turntable viewer + wireframe & pins</small>
            </span>
          </button>
          <button type="button" className="mind-insert-item" onClick={handleInsertLiveEmbed}>
            <Globe size={15} />
            <span>
              <strong>Live Localhost App</strong>
              <small>Embed running localhost dev server inside canvas</small>
            </span>
          </button>
          <button
            type="button"
            className="mind-insert-item"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={15} />
            <span>
              <strong>Upload Image</strong>
              <small>Pin local PNG / JPG / SVG (or drag .OBJ / .GLB)</small>
            </span>
          </button>
          <button
            type="button"
            className="mind-insert-item"
            onClick={() => {
              handleExportSpec();
              setShowInsertPopover(false);
            }}
          >
            <Download size={15} />
            <span>
              <strong>Export SPEC.md</strong>
              <small>Compile decisions, flows & pins into agent spec</small>
            </span>
          </button>
          <button
            type="button"
            className="mind-insert-item"
            onClick={() => {
              if (!demoCursorsActive && !hiveModeEnabled) handleSetHiveMode(true);
              setDemoCursorsActive((v) => !v);
              setShowInsertPopover(false);
            }}
          >
            <Users size={15} />
            <span>
              <strong>{demoCursorsActive ? 'Stop Demo Multi-LLM Cursors' : 'Preview Multi-LLM Cursors'}</strong>
              <small>Watch Claude, ChatGPT, Gemini &amp; DeepSeek live</small>
            </span>
          </button>
        </div>
      )}

      {/* Top-Left Brand + Multi-Board Project Switcher + Awaiting Review Queue Beacon */}
      <div className="mind-top-left-cluster">
        {viewMode === 'orbit' ? (
          <div className="mind-fps-counter" aria-hidden="true">
            {fps} fps
          </div>
        ) : (
          <div className="mind-board-switcher-wrap">
            <button
              type="button"
              className="mind-board-switcher-btn"
              aria-haspopup="menu"
              aria-expanded={showBoardMenu}
              onClick={() => setShowBoardMenu((v) => !v)}
            >
              <span className="mind-core-dot" />
              <span>Mind</span>
              <span className="mind-board-switcher-name">· {board.name}</span>
              <ChevronDown size={13} />
            </button>

            {showBoardMenu && (
              <div className="mind-board-menu" role="menu" aria-label="Switch or create Mind board">
                {boards.map((b) => (
                  <button
                    key={b.boardId}
                    type="button"
                    role="menuitem"
                    className={`mind-board-menu-item ${b.boardId === board.boardId ? 'active' : ''}`}
                    onClick={() => handleSwitchBoard(b.boardId, b.name)}
                  >
                    <span>{b.name}</span>
                    <small>{b.nodeCount}</small>
                  </button>
                ))}
                <div className="mind-board-menu-sep" />
                <form className="mind-board-new-row" onSubmit={handleCreateBoard}>
                  <input
                    type="text"
                    value={newBoardName}
                    onChange={(e) => setNewBoardName(e.target.value)}
                    placeholder="New project board..."
                    aria-label="New board name"
                  />
                  <button type="submit" className="mind-mini-send-btn" disabled={!newBoardName.trim()}>
                    + New
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {awaitingReviewNodes.length > 0 && (
          <button
            type="button"
            className={`mind-awaiting-pill ${showReviewQueue ? 'active' : ''}`}
            onClick={() => setShowReviewQueue((v) => !v)}
          >
            <span className="mind-pulse-dot" />
            {awaitingReviewNodes.length} awaiting review
          </button>
        )}
      </div>

      {/* Quick Review Queue Popover */}
      {showReviewQueue && awaitingReviewNodes.length > 0 && (
        <aside className="mind-review-queue-popover" aria-label="Agent items awaiting review">
          <div className="mind-panel-header">
            <h2>Waiting for Your Input</h2>
            <button
              type="button"
              className="mind-icon-close"
              onClick={() => setShowReviewQueue(false)}
              aria-label="Close review queue"
            >
              ×
            </button>
          </div>
          <ul className="mind-queue-list">
            {awaitingReviewNodes.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="mind-queue-item"
                  onClick={() => handleFocusNode(n.id, n.kind !== 'question_card')}
                >
                  <span className="mind-pulse-dot" />
                  <span className="mind-queue-text">
                    <strong>{n.title}</strong>
                    <span>
                      {n.kind === 'model_3d'
                        ? `Interactive 3D Model v${n.revision}`
                        : n.kind === 'mockup_artifact'
                          ? `Live UI Mockup v${n.revision}`
                          : n.kind === 'question_card'
                            ? 'Brain-Dive Question'
                            : 'Visual Artifact'}{' '}
                      · by {String(n.createdBy)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      )}

      {reviewToast && (
        <div className="mind-review-toast" role="status">
          {reviewToast}
        </div>
      )}

      {(loadState.status === 'partial' || storageWarning) && (
        <div className="mind-warning-banner" role="status">
          <span>
            {loadState.status === 'partial' ? loadState.warnings.join(' · ') : storageWarning}
          </span>
          <button
            type="button"
            className="mind-link-btn"
            onClick={() => {
              setLoadState({ status: 'ready' });
              setStorageWarning(null);
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top-Right Minimalist Beginner-Friendly HUD */}
      <nav className="mind-hud-top-right" aria-label="Workspace controls">
        {liveAgents.length > 0 && (
          <div className="mind-presence-bar" aria-label="Active AI agents on board">
            {liveAgents.map((agent) => (
              <button
                key={agent.id}
                type="button"
                className="mind-presence-avatar"
                style={{
                  borderColor: agent.color,
                  backgroundColor: AGENT_PROVIDER_STYLES[agent.provider].bg,
                  color: agent.color,
                }}
                title={`${agent.name} (${agent.action}) — click to jump to cursor`}
                onClick={() => handleFollowAgent(agent)}
              >
                <span className="mind-presence-dot" style={{ backgroundColor: agent.color }} />
                <span>{agent.name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        )}

        {viewMode === 'orbit' && (
          <>
            <button
              type="button"
              className="mind-hud-pill active"
              onClick={() => switchViewMode('board')}
            >
              ← 2D Board
            </button>
            <button
              type="button"
              className={`mind-hud-pill ${showCustomize ? 'active' : ''}`}
              onClick={() => {
                setShowCustomize((s) => !s);
                setShowInspector(false);
              }}
            >
              Customize
            </button>
          </>
        )}

        <button
          type="button"
          className={`mind-connect-pill status-${transport.status}`}
          onClick={() => setGuideStep('connect')}
        >
          <Plug size={12} />
          <span>{transport.status === 'connected' ? 'AI Connected' : 'Connect AI'}</span>
        </button>

        <button
          type="button"
          className="mind-hud-pill"
          onClick={() => setGuideStep('welcome')}
          aria-label="Open getting started guide"
        >
          <BookOpen size={12} style={{ marginRight: 5, verticalAlign: -1 }} />
          Guide
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={hiveModeEnabled}
          className={`mind-hive-toggle-pill ${hiveModeEnabled ? 'on' : 'off'}`}
          onClick={() => handleSetHiveMode(!hiveModeEnabled)}
          title="Turn on when connecting multiple AIs together as a Hive Mind"
        >
          <span className="mind-hive-hex-dot" aria-hidden="true" />
          <span>Hive Mind: {hiveModeEnabled ? 'On' : 'Off'}</span>
        </button>

        {hiveModeEnabled && (
          <button
            type="button"
            className={`mind-hive-pill ${showHiveCortex ? 'active' : ''}`}
            onClick={() => {
              setShowHiveCortex((v) => !v);
              setShowCustomize(false);
              setShowInspector(false);
              setShowMoreMenu(false);
            }}
            aria-label="Open Hive Mind Cortex"
          >
            Cortex ({liveAgents.length > 0 ? liveAgents.length : hive.tasks.length})
          </button>
        )}

        <div className="mind-more-wrap">
          <button
            type="button"
            className={`mind-hud-pill ${showMoreMenu ? 'active' : ''}`}
            aria-haspopup="menu"
            aria-expanded={showMoreMenu}
            aria-label="More workspace options"
            onClick={() => setShowMoreMenu((v) => !v)}
          >
            <MoreHorizontal size={14} />
          </button>

          {showMoreMenu && (
            <div className="mind-more-menu" role="menu" aria-label="More workspace options">
              <button
                type="button"
                role="menuitem"
                className="mind-more-item"
                onClick={() => {
                  handleResetView();
                  setShowMoreMenu(false);
                }}
              >
                <span>Reset View</span>
                <kbd>R</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="mind-more-item"
                onClick={() => {
                  handleFocusNode();
                  setShowMoreMenu(false);
                }}
              >
                <span>Focus Next Review</span>
                <kbd>F</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="mind-more-item"
                onClick={() => {
                  setShowInspector((s) => !s);
                  setShowCustomize(false);
                  setShowMoreMenu(false);
                }}
              >
                <span>All Board Items (Nodes)</span>
                <small>{relevantNodeCount}</small>
              </button>
              <button
                type="button"
                role="menuitem"
                className="mind-more-item"
                onClick={() => {
                  setShowCommandPalette(true);
                  setShowMoreMenu(false);
                }}
              >
                <span>Quick Search</span>
                <kbd>Ctrl+K</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                className="mind-more-item"
                onClick={() => {
                  handleExportSpec();
                  setShowMoreMenu(false);
                }}
              >
                <span>Export SPEC.md</span>
                <small>.md</small>
              </button>
              <div className="mind-board-menu-sep" />
              <button
                type="button"
                role="menuitem"
                className="mind-more-item"
                onClick={() => {
                  switchViewMode(viewMode === 'board' ? 'orbit' : 'board');
                  setShowMoreMenu(false);
                }}
              >
                <span>{viewMode === 'board' ? 'Experimental: 3D Constellation' : 'Switch to 2D Board'}</span>
                <kbd>B</kbd>
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* Bottom-Left Calm Connection Pill (Click to Connect AI) */}
      <footer className="mind-hud-bottom-left" aria-label="AI connection status">
        <button
          type="button"
          className={`mind-quiet-bridge status-${transport.status}`}
          onClick={() => setGuideStep('connect')}
          role="status"
        >
          <span className="mind-status-dot" />
          {transport.status === 'connected'
            ? hiveModeEnabled
              ? `Hive Connected (${transport.connectedAgents})`
              : 'AI Connected'
            : transport.status === 'connecting'
              ? 'Connecting to your AI…'
              : 'Ready to connect your AI'}
        </button>
      </footer>

      {/* Bottom-Center Gentle 1-Line Contextual Tool Helper (Board Mode Only) */}
      {viewMode === 'board' && loadState.status !== 'loading' && loadState.status !== 'error' && board.nodes.length > 0 && (
        <div className="mind-tool-whisper" aria-live="polite">
          {TOOL_HINTS[activeTool]}
        </div>
      )}

      {viewMode === 'orbit' && (
        <div className="mind-hud-bottom-right" aria-hidden="true">
          Left-drag to orbit · Right-drag to pan · Scroll to zoom · Click a node to open
        </div>
      )}

      {/* Floating Panels */}
      {showCustomize && viewMode === 'orbit' && (
        <CustomizePanel
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowCustomize(false)}
        />
      )}

      {showInspector && (
        <VirtualizedNodeInspector
          nodes={board.nodes}
          selectedNodeId={selectedNodeId}
          onSelectAndFocus={(id) => handleFocusNode(id)}
          onClose={() => setShowInspector(false)}
        />
      )}

      {studioNode && !showCustomize && (
        <NodeReviewDrawer
          node={studioNode}
          linkedThoughts={linkedThoughts}
          comments={studioNodeComments}
          pendingAnchor={pendingAnchor}
          onSetPendingAnchor={setPendingAnchor}
          onAddComment={handleAddComment}
          onSubmitReviewDecision={handleSubmitReviewDecision}
          onToggleResolve={(commentId: CommentId) =>
            dispatch({ type: 'TOGGLE_RESOLVE_COMMENT', commentId })
          }
          onSelectLinkedNode={(id) => handleFocusNode(id)}
          onDeleteNode={(nodeId) => {
            deleteNodeAndSync(nodeId);
            setStudioNodeId(null);
            setSelectedNodeId(null);
          }}
          onClose={() => setStudioNodeId(null)}
        />
      )}

      {hiveModeEnabled && showHiveCortex && (
        <HiveCortexPanel
          hive={hive}
          agents={liveAgents}
          simulationActive={demoCursorsActive}
          onToggleSimulation={() => setDemoCursorsActive((v) => !v)}
          onBroadcastDirective={handleBroadcastDirective}
          onChangePhase={handleChangeHivePhase}
          onAddMemory={handleAddHiveMemory}
          onUpvoteMemory={handleUpvoteHiveMemory}
          onRemoveMemory={handleRemoveHiveMemory}
          onAddTask={handleAddHiveTask}
          onToggleTaskStatus={handleToggleHiveTask}
          onSendPulse={handleSendHivePulse}
          onFocusNode={(id) => handleFocusNode(id, false)}
          onFollowAgent={handleFollowAgent}
          onClose={() => setShowHiveCortex(false)}
        />
      )}

      {guideStep && (
        <OnboardingGuide
          initialStep={guideStep}
          transport={transport}
          hiveModeEnabled={hiveModeEnabled}
          simulationActive={demoCursorsActive}
          onSetHiveMode={handleSetHiveMode}
          onToggleSimulation={() => {
            if (!demoCursorsActive && !hiveModeEnabled) handleSetHiveMode(true);
            setDemoCursorsActive((v) => !v);
          }}
          onSelectTool={(tool) => {
            setViewMode('board');
            setActiveTool(tool);
            showToast(`Tool selected: ${tool}`);
          }}
          onRetryConnect={() => bridgeRef.current?.connect()}
          onOpenHiveCortex={() => {
            handleSetHiveMode(true);
            setShowHiveCortex(true);
          }}
          onClose={handleCloseGuide}
        />
      )}

      {showCommandPalette && (
        <CommandPalette
          nodes={board.nodes}
          agents={liveAgents}
          boards={boards}
          activeBoardId={board.boardId}
          viewMode={viewMode}
          onJumpToNode={(id) => handleFocusNode(id, false)}
          onFollowAgent={handleFollowAgent}
          onSwitchBoard={handleSwitchBoard}
          onToggleViewMode={() => switchViewMode(viewMode === 'board' ? 'orbit' : 'board')}
          onToggleHiveCortex={() => {
            if (!hiveModeEnabled) handleSetHiveMode(true);
            setShowHiveCortex((v) => !v);
          }}
          onToggleHiveSimulation={() => {
            if (!demoCursorsActive && !hiveModeEnabled) handleSetHiveMode(true);
            setDemoCursorsActive((v) => !v);
          }}
          onInsertMockup={handleInsertMockup}
          onInsert3DModel={handleInsert3DModel}
          onInsertProbe={handleInsertBrainDiveProbe}
          onInsertLiveEmbed={handleInsertLiveEmbed}
          onExportSpec={handleExportSpec}
          onExportTasks={handleExportTasks}
          onExportSvg={handleExportSvg}
          onExportJson={handleExportJson}
          onClose={() => setShowCommandPalette(false)}
        />
      )}
    </div>
  );
};

const ToolButton: React.FC<{
  readonly icon: React.ReactNode;
  readonly label: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}> = ({ icon, label, active, disabled, onClick }) => (
  <button
    type="button"
    className={`mind-rail-btn ${active ? 'active' : ''}`}
    title={label}
    aria-label={label}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
  >
    {icon}
  </button>
);

export default App;
