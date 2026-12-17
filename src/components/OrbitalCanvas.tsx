import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COLOR_PALETTES,
  isReviewableNode,
  type AgentPresence,
  type AnchoredComment,
  type CanvasEdge,
  type CanvasNode,
  type CanvasTool,
  type MindViewMode,
  type NodeId,
  type Vec2,
  type ViewportTransform,
  type VisualSettings,
} from '../domain/types';
import { sanitizeMockupHtml } from '../domain/security';
import { Model3DViewer } from './Model3DViewer';

export interface OrbitalCanvasProps {
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
  readonly comments: readonly AnchoredComment[];
  readonly agents?: readonly AgentPresence[];
  readonly viewport: ViewportTransform;
  readonly settings: VisualSettings;
  readonly viewMode: MindViewMode;
  readonly selectedNodeId: NodeId | null;
  readonly activeTool: CanvasTool;
  readonly connectSourceId: NodeId | null;
  readonly showFloatingCards: boolean;
  readonly onViewportChange: (next: ViewportTransform) => void;
  readonly onSelectNode: (nodeId: NodeId | null) => void;
  readonly onMoveNodeLive: (nodeId: NodeId, pos: Vec2) => void;
  readonly onCommitNodeMove: (nodeId: NodeId, pos: Vec2) => void;
  readonly onConnectNodes: (sourceId: NodeId, targetId: NodeId) => void;
  readonly onSetConnectSource: (nodeId: NodeId | null) => void;
  readonly onQuickCommentNode: (nodeId: NodeId, anchor: Vec2) => void;
  readonly onFpsUpdate?: (fps: number) => void;
}

interface Star {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly phase: number;
  readonly alpha: number;
}

interface OrbitalRingDef {
  readonly radius: number;
  readonly tiltX: number;
  readonly tiltZ: number;
  readonly opacityScale: number;
}

interface CometDef {
  readonly radius: number;
  readonly tiltX: number;
  readonly tiltZ: number;
  readonly angleOffset: number;
  readonly speed: number;
  readonly arcLen: number;
}

interface ProjectedPoint {
  readonly sx: number;
  readonly sy: number;
  readonly depth: number; // camera-space z (higher = further away)
  readonly scale: number;
  readonly visible: boolean;
}

interface HoverState {
  readonly node: CanvasNode;
  readonly sx: number;
  readonly sy: number;
}

const FOV = 920;
const BASE_CAM_DIST = 920;

function rotate3D(x: number, y: number, z: number, yaw: number, pitch: number): [number, number, number] {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;

  return [x1, y2, z2];
}

function project3D(
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  vp: ViewportTransform,
  width: number,
  height: number,
): ProjectedPoint {
  const [rx, ry, rz] = rotate3D(x, y, z, yaw, pitch);
  const camDist = BASE_CAM_DIST / Math.max(0.14, vp.zoom);
  const depth = camDist + rz;
  if (depth < 40) {
    return { sx: -9999, sy: -9999, depth, scale: 0, visible: false };
  }
  const persp = FOV / depth;
  const sx = width * 0.5 + (rx + vp.x) * persp;
  const sy = height * 0.5 + (ry + vp.y) * persp;
  return { sx, sy, depth, scale: persp, visible: true };
}

function createGlowSprite(r: number, g: number, b: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const sprite = document.createElement('canvas');
  sprite.width = 96;
  sprite.height = 96;
  const sctx = sprite.getContext('2d');
  if (!sctx) return null;
  const grad = sctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.16, 'rgba(255,255,255,0.88)');
  grad.addColorStop(0.38, `rgba(${r},${g},${b},0.34)`);
  grad.addColorStop(0.7, `rgba(${r},${g},${b},0.08)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 96, 96);
  return sprite;
}

export const OrbitalCanvas: React.FC<OrbitalCanvasProps> = ({
  nodes,
  edges,
  comments,
  agents = [],
  viewport,
  settings,
  viewMode,
  selectedNodeId,
  activeTool,
  connectSourceId,
  showFloatingCards,
  onViewportChange,
  onSelectNode,
  onMoveNodeLive,
  onCommitNodeMove,
  onConnectNodes,
  onSetConnectSource,
  onQuickCommentNode,
  onFpsUpdate,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 1280, height: 800 });
  const [hovered, setHovered] = useState<HoverState | null>(null);

  // Smooth internal 3D auto-spin accumulator & projected hit-test map kept in refs
  const spinAngleRef = useRef(0);
  const projectedMapRef = useRef<Map<NodeId, ProjectedPoint>>(new Map());
  const fpsAccumRef = useRef({ frames: 0, lastReport: performance.now() });

  const liveRef = useRef({
    nodes,
    edges,
    comments,
    agents,
    viewport,
    settings,
    viewMode,
    selectedNodeId,
    connectSourceId,
    size,
    onFpsUpdate,
  });
  liveRef.current = {
    nodes,
    edges,
    comments,
    agents,
    viewport,
    settings,
    viewMode,
    selectedNodeId,
    connectSourceId,
    size,
    onFpsUpdate,
  };

  const dragRef = useRef<
    | { mode: 'none' }
    | { mode: 'orbit'; startX: number; startY: number; startYaw: number; startPitch: number; moved: boolean }
    | { mode: 'pan'; startX: number; startY: number; startVpX: number; startVpY: number; moved: boolean }
    | { mode: 'node'; nodeId: NodeId; startX: number; startY: number; origPos: Vec2; lastPos: Vec2; scale: number; moved: boolean }
  >({ mode: 'none' });

  const stars = useMemo<readonly Star[]>(() => {
    const out: Star[] = [];
    for (let i = 0; i < 420; i++) {
      const s1 = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const s2 = Math.sin(i * 39.3468 + 11.135) * 24634.6345;
      const s3 = Math.sin(i * 93.1234 + 41.213) * 19532.1234;
      out.push({
        x: s1 - Math.floor(s1),
        y: s2 - Math.floor(s2),
        size: 0.45 + (s3 - Math.floor(s3)) * 1.35,
        phase: (i * 0.81) % (Math.PI * 2),
        alpha: 0.1 + ((i * 17) % 45) / 100,
      });
    }
    return out;
  }, []);

  const orbitalRings = useMemo<readonly OrbitalRingDef[]>(
    () => [
      { radius: 145, tiltX: 0.36, tiltZ: 0.22, opacityScale: 0.85 },
      { radius: 248, tiltX: -0.28, tiltZ: -0.35, opacityScale: 0.92 },
      { radius: 342, tiltX: 0.22, tiltZ: 0.44, opacityScale: 1.0 },
      { radius: 425, tiltX: -0.38, tiltZ: 0.16, opacityScale: 0.95 },
      { radius: 488, tiltX: 0.14, tiltZ: -0.22, opacityScale: 0.82 },
    ],
    [],
  );

  const comets = useMemo<readonly CometDef[]>(
    () => [
      { radius: 378, tiltX: 0.24, tiltZ: 0.14, angleOffset: 0.35, speed: 0.26, arcLen: 1.48 },
      { radius: 428, tiltX: -0.32, tiltZ: -0.26, angleOffset: 2.15, speed: -0.19, arcLen: 1.35 },
      { radius: 468, tiltX: 0.18, tiltZ: 0.42, angleOffset: 4.05, speed: 0.16, arcLen: 1.62 },
      { radius: 326, tiltX: -0.22, tiltZ: 0.31, angleOffset: 5.15, speed: -0.28, arcLen: 1.18 },
      { radius: 498, tiltX: 0.44, tiltZ: -0.12, angleOffset: 1.42, speed: 0.13, arcLen: 1.45 },
      { radius: 402, tiltX: -0.1, tiltZ: 0.54, angleOffset: 3.12, speed: 0.22, arcLen: 1.32 },
      { radius: 356, tiltX: 0.38, tiltZ: -0.45, angleOffset: 0.95, speed: -0.24, arcLen: 1.24 },
    ],
    [],
  );

  // Cached glow sprite per color swatch for ultra-fast additive bloom
  const glowSprite = useMemo(() => {
    const [r, g, b] = COLOR_PALETTES[settings.color].rgb;
    return createGlowSprite(r, g, b);
  }, [settings.color]);

  const glowSpriteRef = useRef<HTMLCanvasElement | null>(null);
  glowSpriteRef.current = glowSprite;

  // ResizeObserver for zero-CLS responsive canvas sizing
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextW = Math.max(320, Math.floor(entry.contentRect.width));
      const nextH = Math.max(320, Math.floor(entry.contentRect.height));
      setSize((prev) => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Main 3D perspective + additive bloom render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      const {
        nodes: curNodes,
        edges: curEdges,
        agents: curAgents,
        viewport: vp,
        settings: cfg,
        viewMode: mode,
        selectedNodeId: selId,
        connectSourceId: connId,
        size: dim,
        onFpsUpdate: reportFps,
      } = liveRef.current;

      if (cfg.saveGpuInBackground && typeof document !== 'undefined' && document.hidden) {
        rafId = requestAnimationFrame(render);
        return;
      }

      // Measure real FPS without causing per-frame React updates (once per 500ms)
      fpsAccumRef.current.frames += 1;
      if (now - fpsAccumRef.current.lastReport >= 500) {
        const fps = Math.round((fpsAccumRef.current.frames * 1000) / (now - fpsAccumRef.current.lastReport));
        fpsAccumRef.current.frames = 0;
        fpsAccumRef.current.lastReport = now;
        reportFps?.(fps);
      }

      const dprCap = cfg.quality === 'fast' ? 1 : cfg.quality === 'high' ? 1.5 : 2;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const targetW = Math.floor(dim.width * dpr);
      const targetH = Math.floor(dim.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      const t = (now - startTime) * 0.001;
      if (mode === 'orbit') {
        spinAngleRef.current += dt * cfg.spin * 0.095;
      }

      const yaw = mode === 'board' ? 0 : (vp.yaw ?? 0) + spinAngleRef.current;
      const pitch = mode === 'board' ? 0 : (vp.pitch ?? 0.14);
      const [r, g, b] = COLOR_PALETTES[cfg.color].rgb;

      // 1. Pitch-black cosmos void (#000000 matching TikTok frames)
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, dim.width, dim.height);

      const centerProj = project3D(0, 0, 0, yaw, pitch, vp, dim.width, dim.height);

      // 2. Wide, ultra-soft atmospheric radial halo (dramatic when zoomed out, like step_53_shot_6)
      if (centerProj.visible && cfg.glow > 0.02) {
        const atmoRadius = Math.max(dim.width, dim.height) * 0.56 * Math.min(1.4, Math.max(0.55, cfg.glowSize));
        const atmo = ctx.createRadialGradient(
          centerProj.sx,
          centerProj.sy,
          0,
          centerProj.sx,
          centerProj.sy,
          atmoRadius,
        );
        const atmoStrength = Math.min(0.24, 0.068 * cfg.glow);
        atmo.addColorStop(0, `rgba(${r},${g},${b},${atmoStrength.toFixed(3)})`);
        atmo.addColorStop(0.35, `rgba(${r},${g},${b},${(atmoStrength * 0.42).toFixed(3)})`);
        atmo.addColorStop(0.7, `rgba(${r},${g},${b},${(atmoStrength * 0.1).toFixed(3)})`);
        atmo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = atmo;
        ctx.fillRect(0, 0, dim.width, dim.height);
      }

      // 3. Deep-space starfield dust
      if (cfg.stars) {
        const starLimit = cfg.quality === 'fast' ? 140 : cfg.quality === 'high' ? 280 : stars.length;
        for (let i = 0; i < starLimit; i++) {
          const st = stars[i]!;
          const twinkle = cfg.pulse ? 0.62 + 0.38 * Math.sin(t * 1.5 + st.phase) : 1;
          ctx.fillStyle = `rgba(${r},${g},${b},${(st.alpha * twinkle).toFixed(3)})`;
          ctx.fillRect(st.x * dim.width, st.y * dim.height, st.size, st.size);
        }
      }

      // Project all nodes (true 3D spherical in Orbit mode; flat infinite plane in Board mode)
      const projMap = new Map<NodeId, ProjectedPoint>();
      const nodeMap = new Map<NodeId, CanvasNode>();
      for (const n of curNodes) {
        nodeMap.set(n.id, n);
        const nz = mode === 'board' ? 0 : (n.position.z ?? 0);
        projMap.set(
          n.id,
          project3D(n.position.x, n.position.y, nz, yaw, pitch, vp, dim.width, dim.height),
        );
      }
      projectedMapRef.current = projMap;

      // Switch to additive HDR blending for cosmic filaments, rings, comets, core, and luminous orbs!
      ctx.globalCompositeOperation = 'lighter';

      // 4. 3D inclined orbital rings
      if (cfg.rings > 0.002) {
        const segs = cfg.quality === 'fast' ? 40 : 72;
        ctx.lineWidth = 0.85;
        for (const ring of orbitalRings) {
          const alpha = Math.min(0.42, (0.06 + cfg.rings * 0.65) * ring.opacityScale);
          ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
          ctx.beginPath();
          let started = false;
          for (let s = 0; s <= segs; s++) {
            const ang = (s / segs) * Math.PI * 2;
            const lx = Math.cos(ang) * ring.radius;
            const ly = Math.sin(ang) * ring.radius;
            // Apply ring plane inclination
            const y1 = ly * Math.cos(ring.tiltX);
            const z1 = ly * Math.sin(ring.tiltX);
            const x2 = lx * Math.cos(ring.tiltZ) - y1 * Math.sin(ring.tiltZ);
            const y2 = lx * Math.sin(ring.tiltZ) + y1 * Math.cos(ring.tiltZ);
            const pt = project3D(x2, y2, z1, yaw, pitch, vp, dim.width, dim.height);
            if (!pt.visible) {
              started = false;
              continue;
            }
            if (!started) {
              ctx.moveTo(pt.sx, pt.sy);
              started = true;
            } else {
              ctx.lineTo(pt.sx, pt.sy);
            }
          }
          ctx.stroke();
        }
      }

      // 5. 3D sweeping comets with long, razor-sleek curved luminous arc trails
      if (cfg.comets) {
        const segs = cfg.quality === 'fast' ? 18 : 34;
        const sprite = glowSpriteRef.current;
        for (const cm of comets) {
          const headAngle = cm.angleOffset + t * cm.speed * (0.28 + cfg.spin * 0.3);
          const dir = cm.speed >= 0 ? -1 : 1;

          const sampleComet = (ang: number): ProjectedPoint => {
            const lx = Math.cos(ang) * cm.radius;
            const ly = Math.sin(ang) * cm.radius;
            const y1 = ly * Math.cos(cm.tiltX);
            const z1 = ly * Math.sin(cm.tiltX);
            const x2 = lx * Math.cos(cm.tiltZ) - y1 * Math.sin(cm.tiltZ);
            const y2 = lx * Math.sin(cm.tiltZ) + y1 * Math.cos(cm.tiltZ);
            return project3D(x2, y2, z1, yaw, pitch, vp, dim.width, dim.height);
          };

          let prevPt = sampleComet(headAngle);
          for (let s = 1; s <= segs; s++) {
            const frac = s / segs;
            const nextPt = sampleComet(headAngle + dir * frac * cm.arcLen);
            if (prevPt.visible && nextPt.visible) {
              const fade = Math.pow(1 - frac, 1.75);
              const depthFade = Math.max(0.32, Math.min(1.15, prevPt.scale));
              ctx.strokeStyle = `rgba(${r},${g},${b},${(fade * 0.72 * depthFade * Math.min(1.5, 0.45 + cfg.glow * 0.45)).toFixed(3)})`;
              ctx.lineWidth = Math.max(0.45, (1 - frac) * 2.1 * Math.min(1.3, prevPt.scale));
              ctx.beginPath();
              ctx.moveTo(prevPt.sx, prevPt.sy);
              ctx.lineTo(nextPt.sx, nextPt.sy);
              ctx.stroke();
            }
            prevPt = nextPt;
          }

          const headPt = sampleComet(headAngle);
          if (headPt.visible && sprite) {
            const hs = Math.max(10, 26 * cfg.glowSize * Math.min(1.8, headPt.scale));
            ctx.globalAlpha = Math.min(1, 0.92 * Math.min(1.3, 0.5 + cfg.glow * 0.4));
            ctx.drawImage(sprite, headPt.sx - hs * 0.5, headPt.sy - hs * 0.5, hs, hs);
            ctx.globalAlpha = 1;
          }
        }
      }

      // 6. Crisp luminous geometric spider-web filaments + directional arrowheads + streaming light beads
      if (cfg.links > 0.01) {
        const linkOpacityBase = Math.min(0.62, 0.25 * cfg.links);
        for (const edge of curEdges) {
          const p1 = projMap.get(edge.source);
          const p2 = projMap.get(edge.target);
          if (!p1 || !p2 || !p1.visible || !p2.visible) continue;

          const isHighlighted = selId === edge.source || selId === edge.target || edge.label.length > 0;
          const depthFactor = Math.max(0.28, Math.min(1.18, (p1.scale + p2.scale) * 0.5));
          const alpha = isHighlighted
            ? Math.min(0.88, 0.42 * cfg.links * depthFactor)
            : Math.min(0.44, linkOpacityBase * edge.weight * depthFactor);

          ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
          ctx.lineWidth = isHighlighted ? 1.15 : 0.72;
          ctx.beginPath();
          ctx.moveTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.stroke();

          // Directional arrowhead for semantic agent/prompter links
          if (edge.label.length > 0 || isHighlighted) {
            const dx = p2.sx - p1.sx;
            const dy = p2.sy - p1.sy;
            const len = Math.hypot(dx, dy);
            if (len > 34) {
              const ux = dx / len;
              const uy = dy / len;
              const tipX = p2.sx - ux * Math.min(len * 0.3, 14 * p2.scale);
              const tipY = p2.sy - uy * Math.min(len * 0.3, 14 * p2.scale);
              ctx.fillStyle = `rgba(255,255,255,${Math.min(0.92, alpha + 0.35).toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(tipX, tipY);
              ctx.lineTo(tipX - ux * 7 - uy * 3.5, tipY - uy * 7 + ux * 3.5);
              ctx.lineTo(tipX - ux * 7 + uy * 3.5, tipY - uy * 7 - ux * 3.5);
              ctx.closePath();
              ctx.fill();
            }
          }
        }

        // Animated synaptic light beads zipping along edges
        const qualityBeadScale = cfg.quality === 'fast' ? 0.35 : cfg.quality === 'high' ? 0.7 : 1;
        const beadCount = Math.min(curEdges.length, Math.floor((cfg.lightBeads * qualityBeadScale) / 1.8));
        const sprite = glowSpriteRef.current;
        if (curEdges.length > 0 && beadCount > 0) {
          for (let i = 0; i < beadCount; i++) {
            const edge = curEdges[(i * 11) % curEdges.length]!;
            const p1 = projMap.get(edge.source);
            const p2 = projMap.get(edge.target);
            if (!p1 || !p2 || !p1.visible || !p2.visible) continue;
            const phase = ((t * (0.075 * cfg.beadSpeed + 0.03) + i * 0.2137) % 1 + 1) % 1;
            const bx = p1.sx + (p2.sx - p1.sx) * phase;
            const by = p1.sy + (p2.sy - p1.sy) * phase;
            const bScale = (p1.scale + p2.scale) * 0.5;
            const bAlpha = (0.28 + 0.65 * Math.sin(phase * Math.PI)) * Math.min(1, bScale);
            if (sprite && cfg.quality !== 'fast') {
              const bs = Math.max(3.2, (3.2 + cfg.nodeSize * 0.9) * Math.min(1.5, bScale));
              ctx.globalAlpha = Math.min(0.9, bAlpha);
              ctx.drawImage(sprite, bx - bs * 0.5, by - bs * 0.5, bs, bs);
            } else {
              ctx.fillStyle = `rgba(255,255,255,${bAlpha.toFixed(3)})`;
              ctx.fillRect(bx - 0.8, by - 0.8, 1.6, 1.6);
            }
          }
          ctx.globalAlpha = 1;
        }
      }

      // 7. Blinding multi-layered HDR singularity core (scales seamlessly into giant glowing sun on close-up!)
      if (centerProj.visible) {
        const pulseScale = cfg.pulse ? 1 + 0.065 * Math.sin(t * 2.5) : 1;
        const coreR = Math.max(28, 118 * cfg.glowSize * pulseScale * Math.min(3.8, centerProj.scale));
        const coreGrad = ctx.createRadialGradient(
          centerProj.sx,
          centerProj.sy,
          0,
          centerProj.sx,
          centerProj.sy,
          coreR,
        );
        coreGrad.addColorStop(0, 'rgba(255,255,255,1)');
        coreGrad.addColorStop(0.2, 'rgba(255,255,255,0.96)');
        coreGrad.addColorStop(0.35, `rgba(255,255,255,${Math.min(0.95, 0.42 * cfg.glow).toFixed(3)})`);
        coreGrad.addColorStop(0.62, `rgba(${r},${g},${b},${Math.min(0.55, 0.15 * cfg.glow).toFixed(3)})`);
        coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(centerProj.sx, centerProj.sy, coreR, 0, Math.PI * 2);
        ctx.fill();

        // Tight white-hot inner photosphere disk (sharp bright orb like step_53_shot_7!)
        const innerDiskR = Math.max(7, 25 * cfg.glowSize * pulseScale * Math.min(3.8, centerProj.scale));
        const diskGrad = ctx.createRadialGradient(
          centerProj.sx,
          centerProj.sy,
          0,
          centerProj.sx,
          centerProj.sy,
          innerDiskR,
        );
        diskGrad.addColorStop(0, 'rgba(255,255,255,1)');
        diskGrad.addColorStop(0.72, 'rgba(255,255,255,0.95)');
        diskGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = diskGrad;
        ctx.beginPath();
        ctx.arc(centerProj.sx, centerProj.sy, innerDiskR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 8. Delicate pinpoint star-nodes -> luminous haloed orbs + pulsing Awaiting Review beacons
      const sprite = glowSpriteRef.current;
      const closeUpBoost = Math.max(1, Math.pow(Math.max(1, vp.zoom), 1.35));
      for (const node of curNodes) {
        const pt = projMap.get(node.id);
        if (!pt || !pt.visible) continue;

        const isSelected = node.id === selId || node.id === connId;
        const reviewable = isReviewableNode(node);
        const awaitingReview = reviewable && node.reviewStatus === 'awaiting_review';
        const isApproved = reviewable && node.reviewStatus === 'approved';
        const depthAlpha = Math.max(0.18, Math.min(0.95, pt.scale * 0.78));

        const baseNodeScale = (cfg.nodeSize / 3) * pt.scale;
        const coreDot = Math.max(
          0.7,
          (reviewable ? 3.5 : node.kind === 'cluster_hub' ? 1.55 : 0.95) *
            baseNodeScale *
            Math.min(2.1, closeUpBoost * 0.85),
        );
        const haloSize = Math.max(
          4,
          coreDot * (reviewable ? 7.6 : 5.4) * cfg.glowSize * Math.min(1.5, 0.42 + cfg.glow * 0.28),
        );

        if (sprite) {
          ctx.globalAlpha = Math.min(1, depthAlpha * (isSelected || reviewable ? 0.98 : 0.56));
          ctx.drawImage(sprite, pt.sx - haloSize * 0.5, pt.sy - haloSize * 0.5, haloSize, haloSize);
          ctx.globalAlpha = 1;
        }

        ctx.fillStyle = awaitingReview
          ? '#fde68a'
          : isApproved
            ? '#86efac'
            : isSelected
              ? '#ffffff'
              : `rgba(255,255,255,${Math.min(0.95, depthAlpha + 0.08).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, coreDot, 0, Math.PI * 2);
        ctx.fill();

        // Pulsing sonar beacon for AI mockups / artifacts waiting on user review!
        if (awaitingReview) {
          const wave = (t * 0.85) % 1;
          const waveR = Math.max(10, coreDot * 2.6) + wave * 24;
          ctx.strokeStyle = `rgba(253,186,116,${((1 - wave) * 0.82).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, waveR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(253,186,116,0.9)';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, Math.max(9, coreDot * 2.8), 0, Math.PI * 2);
          ctx.stroke();
        } else if (reviewable || isSelected) {
          const ringPulse = 1 + 0.12 * Math.sin(t * 2.8);
          ctx.strokeStyle = isSelected
            ? 'rgba(255,255,255,0.92)'
            : isApproved
              ? 'rgba(74,222,128,0.75)'
              : `rgba(${r},${g},${b},0.68)`;
          ctx.lineWidth = isSelected ? 1.4 : 1.0;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, Math.max(8, coreDot * 3.2) * ringPulse, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 8b. Orbiting 3D Hive Mind LLM Sentinel Beacons linked by live synaptic beams to the singularity core!
      if (curAgents.length > 0 && centerProj.visible) {
        const sentinelPts: Array<{ agent: AgentPresence; pt: ProjectedPoint }> = [];
        for (let i = 0; i < curAgents.length; i++) {
          const ag = curAgents[i]!;
          const orbitAngle = (i / curAgents.length) * Math.PI * 2 + t * 0.24;
          const orbitR = 310 + (i % 2) * 58;
          const ax = Math.cos(orbitAngle) * orbitR;
          const ay = Math.sin(orbitAngle) * orbitR * 0.68;
          const az = Math.sin(orbitAngle * 1.4 + i) * 140;
          const pt = project3D(ax, ay, az, yaw, pitch, vp, dim.width, dim.height);
          if (!pt.visible) continue;
          sentinelPts.push({ agent: ag, pt });

          // Synaptic energy tether into central Hive Singularity Core
          ctx.strokeStyle = ag.color;
          ctx.globalAlpha = 0.42;
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.moveTo(centerProj.sx, centerProj.sy);
          ctx.lineTo(pt.sx, pt.sy);
          ctx.stroke();

          // Travelling synaptic pulse bead along the LLM -> Core tether
          const pulseFrac = ((t * 0.65 + i * 0.27) % 1 + 1) % 1;
          const px = pt.sx + (centerProj.sx - pt.sx) * pulseFrac;
          const py = pt.sy + (centerProj.sy - pt.sy) * pulseFrac;
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = ag.color;
          ctx.beginPath();
          ctx.arc(px, py, 2.8 * Math.min(1.4, pt.scale), 0, Math.PI * 2);
          ctx.fill();

          // Optional tether to agent's active node in 3D space
          if (ag.activeNodeId) {
            const targetPt = projMap.get(ag.activeNodeId);
            if (targetPt && targetPt.visible) {
              ctx.globalAlpha = 0.34;
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(pt.sx, pt.sy);
              ctx.lineTo(targetPt.sx, targetPt.sy);
              ctx.stroke();
            }
          }

          // Luminous LLM Sentinel Orb + pulsing sonar ring
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = ag.color;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, Math.max(4.5, 6 * pt.scale), 0, Math.PI * 2);
          ctx.fill();

          const ringWave = (t * 0.7 + i * 0.3) % 1;
          ctx.globalAlpha = (1 - ringWave) * 0.65;
          ctx.strokeStyle = ag.color;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, Math.max(8, 8 * pt.scale) + ringWave * 18, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Crisp source-over LLM sentinel labels
        ctx.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowBlur = 8;
        for (const { agent: ag, pt } of sentinelPts) {
          ctx.font = '600 11px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillStyle = ag.color;
          ctx.fillText(ag.name, pt.sx, pt.sy - 13);
          ctx.font = '400 9.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillStyle = 'rgba(225,228,240,0.78)';
          ctx.fillText(ag.action.slice(0, 32), pt.sx, pt.sy + 18);
        }
        ctx.restore();
      }

      // Switch back to crisp source-over for readable folder labels
      ctx.globalCompositeOperation = 'source-over';

      // 9. Clean floating cluster/folder labels with soft dark halo for crisp contrast
      if (cfg.folderNames && vp.zoom > 0.38) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.92)';
        ctx.shadowBlur = 7;
        for (const node of curNodes) {
          if (node.kind !== 'cluster_hub') continue;
          const pt = projMap.get(node.id);
          if (!pt || !pt.visible) continue;
          const labelAlpha = Math.max(0.32, Math.min(0.96, pt.scale * 0.88));
          ctx.font = '600 11.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillStyle = `rgba(255,255,255,${labelAlpha.toFixed(3)})`;
          ctx.fillText(node.title, pt.sx, pt.sy - 8);
          ctx.font = '400 9.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillStyle = `rgba(176,180,192,${(labelAlpha * 0.72).toFixed(3)})`;
          ctx.fillText(node.subtitle, pt.sx, pt.sy + 5);
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [stars, orbitalRings, comets]);

  const visibleCards = useMemo(() => {
    if (viewMode !== 'board' && !showFloatingCards) return [];
    return nodes.filter(
      (n): n is Extract<CanvasNode, { kind: 'model_3d' | 'mockup_artifact' | 'image_artifact' | 'thought_card' }> =>
        n.kind === 'model_3d' ||
        n.kind === 'mockup_artifact' ||
        n.kind === 'image_artifact' ||
        (n.kind === 'thought_card' && n.radius >= 18),
    );
  }, [nodes, showFloatingCards, viewMode]);

  const commentsByNode = useMemo(() => {
    const map = new Map<NodeId, AnchoredComment[]>();
    for (const c of comments) {
      const list = map.get(c.nodeId) ?? [];
      list.push(c);
      map.set(c.nodeId, list);
    }
    return map;
  }, [comments]);

  const hitTestNodeAt = (sx: number, sy: number): { node: CanvasNode; pt: ProjectedPoint } | null => {
    let best: { node: CanvasNode; pt: ProjectedPoint; dist: number } | null = null;
    for (const node of nodes) {
      const pt = projectedMapRef.current.get(node.id);
      if (!pt || !pt.visible) continue;
      const d = Math.hypot(pt.sx - sx, pt.sy - sy);
      const hitThreshold = node.kind === 'image_artifact' ? 22 : 15;
      if (d <= hitThreshold && (!best || d < best.dist)) {
        best = { node, pt, dist: d };
      }
    }
    return best ? { node: best.node, pt: best.pt } : null;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && e.target !== canvasRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Right-drag or pan tool or Shift+drag -> Pan camera
    if (e.button === 2 || e.button === 1 || activeTool === 'pan' || e.shiftKey) {
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        startVpX: viewport.x,
        startVpY: viewport.y,
        moved: false,
      };
      return;
    }

    const hit = hitTestNodeAt(sx, sy);
    if (hit) {
      if (activeTool === 'connect') {
        if (!connectSourceId) {
          onSetConnectSource(hit.node.id);
        } else if (connectSourceId !== hit.node.id) {
          onConnectNodes(connectSourceId, hit.node.id);
          onSetConnectSource(null);
        }
        return;
      }
      if (activeTool === 'comment') {
        onQuickCommentNode(hit.node.id, { x: 0.5, y: 0.5 });
        return;
      }
      onSelectNode(hit.node.id);
      dragRef.current = {
        mode: 'node',
        nodeId: hit.node.id,
        startX: e.clientX,
        startY: e.clientY,
        origPos: hit.node.position,
        lastPos: hit.node.position,
        scale: Math.max(0.25, hit.pt.scale),
        moved: false,
      };
      return;
    }

    // In Board mode, left-drag on empty space pans smoothly like an infinite whiteboard;
    // in Orbit mode, left-drag orbits the 3D sphere!
    if (viewMode === 'board') {
      dragRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        startVpX: viewport.x,
        startVpY: viewport.y,
        moved: false,
      };
      return;
    }

    dragRef.current = {
      mode: 'orbit',
      startX: e.clientX,
      startY: e.clientY,
      startYaw: viewport.yaw ?? 0,
      startPitch: viewport.pitch ?? 0.14,
      moved: false,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (drag.mode === 'none') {
      const hit = hitTestNodeAt(sx, sy);
      if (hit) {
        setHovered({ node: hit.node, sx: hit.pt.sx, sy: hit.pt.sy });
      } else if (hovered) {
        setHovered(null);
      }
      return;
    }

    if (hovered) setHovered(null);

    if (drag.mode === 'orbit') {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      const nextYaw = drag.startYaw + dx * 0.0055;
      const nextPitch = Math.max(-1.42, Math.min(1.42, drag.startPitch + dy * 0.0055));
      onViewportChange({
        ...viewport,
        yaw: nextYaw,
        pitch: nextPitch,
      });
    } else if (drag.mode === 'pan') {
      const dx = (e.clientX - drag.startX) / Math.max(0.2, viewport.zoom);
      const dy = (e.clientY - drag.startY) / Math.max(0.2, viewport.zoom);
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) drag.moved = true;
      onViewportChange({
        ...viewport,
        x: drag.startVpX + dx,
        y: drag.startVpY + dy,
      });
    } else if (drag.mode === 'node') {
      const dx = (e.clientX - drag.startX) / drag.scale;
      const dy = (e.clientY - drag.startY) / drag.scale;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) drag.moved = true;
      const nextPos: Vec2 = {
        x: Math.round(drag.origPos.x + dx),
        y: Math.round(drag.origPos.y + dy),
        z: drag.origPos.z ?? 0,
      };
      drag.lastPos = nextPos;
      onMoveNodeLive(drag.nodeId, nextPos);
    }
  };

  const handleCanvasPointerUp = () => {
    const drag = dragRef.current;
    if (drag.mode === 'node' && drag.moved) {
      onCommitNodeMove(drag.nodeId, drag.lastPos);
    } else if (drag.mode === 'orbit' && !drag.moved) {
      onSelectNode(null);
    }
    dragRef.current = { mode: 'none' };
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    // Wide zoom range: deep miniature cosmos (0.18) straight inside the blazing core (4.5)
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.18, Math.min(4.5, viewport.zoom * factor));
    onViewportChange({ ...viewport, zoom: nextZoom });
  };

  const startCardDrag = (e: React.PointerEvent, node: CanvasNode) => {
    e.stopPropagation();
    if (activeTool === 'connect') {
      if (!connectSourceId) {
        onSetConnectSource(node.id);
      } else if (connectSourceId !== node.id) {
        onConnectNodes(connectSourceId, node.id);
        onSetConnectSource(null);
      }
      return;
    }

    if (activeTool === 'comment') {
      const rect = e.currentTarget.getBoundingClientRect();
      const ax = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ay = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / Math.max(1, rect.height)));
      onQuickCommentNode(node.id, { x: Number(ax.toFixed(2)), y: Number(ay.toFixed(2)) });
      return;
    }

    onSelectNode(node.id);
    const pt = projectedMapRef.current.get(node.id);
    dragRef.current = {
      mode: 'node',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origPos: node.position,
      lastPos: node.position,
      scale: Math.max(0.3, pt?.scale ?? 1),
      moved: false,
    };
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  const currentYaw = viewMode === 'board' ? 0 : (viewport.yaw ?? 0) + spinAngleRef.current;
  const currentPitch = viewMode === 'board' ? 0 : (viewport.pitch ?? 0.14);

  return (
    <div
      ref={containerRef}
      className={`mind-canvas-stage mode-${viewMode} tool-${activeTool}`}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerLeave={() => setHovered(null)}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={handleWheel}
      role="application"
      aria-label="Mind 3D infinite orbital canvas whiteboard"
      tabIndex={0}
    >
      <canvas ref={canvasRef} className="mind-webgl-canvas" aria-hidden="true" />

      {/* Exact TikTok-style Node Hover Tooltip Pill */}
      {hovered && (
        <div
          className="mind-hover-tooltip"
          style={{
            transform: `translate3d(${Math.min(size.width - 230, hovered.sx + 14)}px, ${Math.max(12, hovered.sy - 14)}px, 0)`,
          }}
          role="tooltip"
        >
          {hovered.node.kind === 'image_artifact' && (
            <img src={hovered.node.imageUrl} alt="" className="mind-tooltip-thumb" />
          )}
          {hovered.node.kind === 'model_3d' && (
            <div className="mind-tooltip-mockup-badge">
              3D MODEL · v{hovered.node.revision} · CLICK TO INSPECT IN 3D
            </div>
          )}
          {hovered.node.kind === 'mockup_artifact' && (
            <div className="mind-tooltip-mockup-badge">
              LIVE MOCKUP · v{hovered.node.revision}
              {hovered.node.reviewStatus === 'awaiting_review' ? ' · AWAITING REVIEW' : ''}
            </div>
          )}
          {hovered.node.kind === 'live_embed' && (
            <div className="mind-tooltip-mockup-badge">LIVE LOCALHOST APP · {hovered.node.embedUrl}</div>
          )}
          <div className="mind-tooltip-title">{hovered.node.title}</div>
          <div className="mind-tooltip-sub">{String(hovered.node.clusterId)}</div>
        </div>
      )}

      {/* Projected interactive Mockup, Image Artifact & Agent Note cards (always visible in Board mode) */}
      {visibleCards.length > 0 && (
        <div className="mind-card-layer" aria-label="Pinned mockups, artifacts, and agent notes">
          {visibleCards.map((node) => {
            const nz = viewMode === 'board' ? 0 : (node.position.z ?? 0);
            const pt =
              projectedMapRef.current.get(node.id) ??
              project3D(
                node.position.x,
                node.position.y,
                nz,
                currentYaw,
                currentPitch,
                viewport,
                size.width,
                size.height,
              );
            if (!pt.visible) return null;

            const isSelected = selectedNodeId === node.id;
            const isConnectSource = connectSourceId === node.id;
            const nodeComments = commentsByNode.get(node.id) ?? [];
            const reviewable = isReviewableNode(node);
            const awaiting = reviewable && node.reviewStatus === 'awaiting_review';
            const approved = reviewable && node.reviewStatus === 'approved';
            const cardScale = Math.max(0.58, Math.min(1.12, pt.scale));

            return (
              <div
                key={node.id}
                className={`mind-floating-card ${node.kind} ${isSelected ? 'selected' : ''} ${isConnectSource ? 'connect-source' : ''} ${awaiting ? 'awaiting-review' : ''}`}
                style={{
                  transform: `translate3d(${pt.sx}px, ${pt.sy}px, 0) translate(-50%, -50%) scale(${cardScale})`,
                }}
                onPointerDown={(e) => startCardDrag(e, node)}
                role="button"
                tabIndex={0}
                aria-label={`${node.title} (${node.kind.replace('_', ' ')})`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectNode(node.id);
                  }
                }}
              >
                <div className="mind-card-header">
                  <span className="mind-card-badge">
                    {node.kind === 'model_3d'
                      ? `3D MODEL · v${node.revision}`
                      : node.kind === 'mockup_artifact'
                        ? `MOCKUP · v${node.revision}`
                        : node.kind === 'image_artifact'
                          ? `VISUAL · v${node.revision ?? 1}`
                          : 'AGENT NOTE'}
                  </span>
                  {awaiting ? (
                    <span className="mind-comment-pill">Waiting</span>
                  ) : approved ? (
                    <span className="mind-approved-pill">Approved</span>
                  ) : nodeComments.length > 0 ? (
                    <span className="mind-count-pill">{nodeComments.length} pins</span>
                  ) : null}
                </div>

                <div className="mind-card-title">{node.title}</div>

                {node.kind === 'model_3d' ? (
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
                ) : node.kind === 'mockup_artifact' ? (
                  <div className="mind-artifact-frame mockup-preview">
                    <iframe
                      title={`${node.title} preview`}
                      sandbox=""
                      srcDoc={sanitizeMockupHtml(node.mockupHtml, true)}
                      className="mind-card-mockup-iframe"
                    />
                    {nodeComments.map((c, idx) => (
                      <span
                        key={c.id}
                        className={`mind-anchor-pin verdict-${c.verdict} ${c.resolved ? 'resolved' : ''}`}
                        style={{ left: `${c.anchor.x * 100}%`, top: `${c.anchor.y * 100}%` }}
                      >
                        {idx + 1}
                      </span>
                    ))}
                  </div>
                ) : node.kind === 'image_artifact' ? (
                  <div className="mind-artifact-frame">
                    <img src={node.imageUrl} alt={node.title} draggable={false} />
                    {nodeComments.map((c, idx) => (
                      <span
                        key={c.id}
                        className={`mind-anchor-pin verdict-${c.verdict} ${c.resolved ? 'resolved' : ''}`}
                        style={{ left: `${c.anchor.x * 100}%`, top: `${c.anchor.y * 100}%` }}
                        title={`${c.authorName}: ${c.body}`}
                      >
                        {idx + 1}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mind-thought-excerpt">{node.content}</p>
                )}

                {(node.kind === 'mockup_artifact' || node.kind === 'model_3d') && (
                  <p className="mind-card-notes-mini">{node.designNotes}</p>
                )}

                <div className="mind-card-footer">
                  <span>
                    {node.kind === 'model_3d'
                      ? 'Click to spin in 3D'
                      : node.kind === 'mockup_artifact'
                        ? 'Click to review & pin'
                        : node.kind === 'image_artifact'
                          ? node.modelFormat ?? 'Image'
                          : `Conf ${Math.round((node.confidence ?? 0.85) * 100)}%`}
                  </span>
                  <span>by {String(node.createdBy)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
