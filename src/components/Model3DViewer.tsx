import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { AnchoredComment, Model3DPreset, Vec2 } from '../domain/types';

export interface Model3DViewerProps {
  readonly preset: Model3DPreset;
  readonly objData?: string;
  readonly glbDataBase64?: string;
  readonly accentHex: string;
  readonly polyCountLabel?: string;
  readonly comments: readonly AnchoredComment[];
  readonly pendingAnchor: Vec2 | null;
  readonly compact?: boolean;
  readonly onPlacePin?: (anchor: Vec2, anchor3d?: { x: number; y: number; z: number }) => void;
}

const MAX_MESH_VERTICES = 15_000;
const MAX_MESH_FACES = 20_000;

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Face3D {
  readonly indices: readonly number[];
  readonly emissive?: boolean;
  readonly tint?: number; // 0 = dark armor, 1 = mid metal, 2 = bright highlight
}

interface Mesh3D {
  readonly vertices: readonly Vec3[];
  readonly faces: readonly Face3D[];
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [147, 197, 253];
  const n = Number.parseInt(clean, 16);
  if (!Number.isFinite(n)) return [147, 197, 253];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function appendBox(
  vertices: Vec3[],
  faces: Face3D[],
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  opts?: { emissive?: boolean; tint?: number; taperTop?: number },
): void {
  const base = vertices.length;
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const top = opts?.taperTop ?? 1;

  vertices.push(
    { x: cx - hx, y: cy + hy, z: cz - hz }, // 0 bottom back left
    { x: cx + hx, y: cy + hy, z: cz - hz }, // 1 bottom back right
    { x: cx + hx, y: cy + hy, z: cz + hz }, // 2 bottom front right
    { x: cx - hx, y: cy + hy, z: cz + hz }, // 3 bottom front left
    { x: cx - hx * top, y: cy - hy, z: cz - hz * top }, // 4 top back left
    { x: cx + hx * top, y: cy - hy, z: cz - hz * top }, // 5 top back right
    { x: cx + hx * top, y: cy - hy, z: cz + hz * top }, // 6 top front right
    { x: cx - hx * top, y: cy - hy, z: cz + hz * top }, // 7 top front left
  );

  const quads: readonly (readonly [number, number, number, number])[] = [
    [3, 2, 6, 7], // front
    [1, 0, 4, 5], // back
    [0, 3, 7, 4], // left
    [2, 1, 5, 6], // right
    [7, 6, 5, 4], // top
    [0, 1, 2, 3], // bottom
  ];

  for (const q of quads) {
    faces.push({
      indices: [base + q[0], base + q[1], base + q[2], base + q[3]],
      emissive: opts?.emissive,
      tint: opts?.tint ?? 1,
    });
  }
}

function buildPresetMesh(preset: Model3DPreset): Mesh3D {
  const v: Vec3[] = [];
  const f: Face3D[] = [];

  if (preset === 'hover_drone') {
    // Central sleek spherical-octagonal fuselage
    appendBox(v, f, 0, -4, 0, 62, 34, 72, { tint: 1, taperTop: 0.78 });
    appendBox(v, f, 0, -24, 2, 36, 14, 42, { tint: 2, taperTop: 0.65 });
    // Glowing sensor eye front
    appendBox(v, f, 0, -4, 38, 22, 14, 10, { emissive: true });
    // Twin swept wings
    appendBox(v, f, -66, -2, -4, 76, 8, 34, { tint: 1, taperTop: 0.85 });
    appendBox(v, f, 66, -2, -4, 76, 8, 34, { tint: 1, taperTop: 0.85 });
    // Stabilizer fins
    appendBox(v, f, -98, -14, -10, 10, 30, 26, { tint: 2, taperTop: 0.5 });
    appendBox(v, f, 98, -14, -10, 10, 30, 26, { tint: 2, taperTop: 0.5 });
    // Twin rear vectored thrusters
    appendBox(v, f, -22, 2, -44, 18, 18, 22, { tint: 0 });
    appendBox(v, f, 22, 2, -44, 18, 18, 22, { tint: 0 });
    appendBox(v, f, -22, 2, -56, 12, 12, 6, { emissive: true });
    appendBox(v, f, 22, 2, -56, 12, 12, 6, { emissive: true });
    return { vertices: v, faces: f };
  }

  if (preset === 'plasma_blade') {
    // Hilt grip
    appendBox(v, f, 0, 78, 0, 12, 54, 14, { tint: 0 });
    // Crossguard
    appendBox(v, f, 0, 46, 0, 56, 14, 20, { tint: 2, taperTop: 0.85 });
    // Core emitter
    appendBox(v, f, 0, 36, 0, 22, 12, 16, { emissive: true });
    // Main chamfered obsidian blade spine
    appendBox(v, f, 0, -34, 0, 18, 130, 8, { tint: 1, taperTop: 0.45 });
    // Luminous plasma edge
    appendBox(v, f, 10, -36, 0, 5, 134, 4, { emissive: true, taperTop: 0.35 });
    appendBox(v, f, -10, -36, 0, 5, 134, 4, { emissive: true, taperTop: 0.35 });
    // Tip
    appendBox(v, f, 0, -112, 0, 10, 28, 6, { emissive: true, taperTop: 0.1 });
    return { vertices: v, faces: f };
  }

  // Default: Sentinel Mech (heavy patrol walker with tapered pauldrons & glowing chest reactor)
  // Core torso chassis
  appendBox(v, f, 0, -28, 0, 68, 66, 48, { tint: 1, taperTop: 1.12 });
  // Waist pelvis
  appendBox(v, f, 0, 16, 0, 48, 24, 34, { tint: 0, taperTop: 0.9 });
  // Armored head + glowing optical visor
  appendBox(v, f, 0, -74, 4, 30, 24, 30, { tint: 2, taperTop: 0.78 });
  appendBox(v, f, 0, -75, 20, 20, 7, 5, { emissive: true });
  // Chest reactor core (high-luminance emissive weak-point)
  appendBox(v, f, 0, -32, 26, 22, 22, 10, { emissive: true, taperTop: 0.82 });
  // Dorsal thruster pack
  appendBox(v, f, 0, -32, -32, 46, 46, 20, { tint: 0, taperTop: 0.88 });
  appendBox(v, f, -12, -16, -44, 10, 12, 6, { emissive: true });
  appendBox(v, f, 12, -16, -44, 10, 12, 6, { emissive: true });
  // Tapered shoulder pauldrons
  appendBox(v, f, -52, -46, 0, 34, 30, 42, { tint: 2, taperTop: 0.68 });
  appendBox(v, f, 52, -46, 0, 34, 30, 42, { tint: 2, taperTop: 0.68 });
  // Arms + forearm rail mounts
  appendBox(v, f, -54, -10, 4, 20, 44, 22, { tint: 0 });
  appendBox(v, f, 54, -10, 4, 20, 44, 22, { tint: 0 });
  appendBox(v, f, -54, 18, 14, 16, 24, 36, { tint: 1, taperTop: 0.85 });
  appendBox(v, f, 54, 18, 14, 16, 24, 36, { tint: 1, taperTop: 0.85 });
  // Upper thighs
  appendBox(v, f, -20, 48, 2, 22, 44, 26, { tint: 1 });
  appendBox(v, f, 20, 48, 2, 22, 44, 26, { tint: 1 });
  // Lower shins & armored feet
  appendBox(v, f, -22, 92, -4, 24, 48, 28, { tint: 2, taperTop: 0.85 });
  appendBox(v, f, 22, 92, -4, 24, 48, 28, { tint: 2, taperTop: 0.85 });
  appendBox(v, f, -22, 118, 8, 28, 12, 42, { tint: 0, taperTop: 0.8 });
  appendBox(v, f, 22, 118, 8, 28, 12, 42, { tint: 0, taperTop: 0.8 });

  return { vertices: v, faces: f };
}

function normalizeAndCenterMesh(rawVerts: Vec3[], faces: Face3D[]): Mesh3D | null {
  if (rawVerts.length < 3 || faces.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of rawVerts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const extent = Math.max(1e-4, maxX - minX, maxY - minY, maxZ - minZ);
  const scale = 190 / extent;
  const vertices = rawVerts.map((p) => ({
    x: (p.x - cx) * scale,
    y: (p.y - cy) * scale,
    z: (p.z - cz) * scale,
  }));
  return { vertices, faces };
}

/** Zero-dependency binary glTF 2.0 (.glb) mesh extractor with hard vertex/face DoS caps */
function parseGlbMesh(base64Data: string): Mesh3D | null {
  try {
    const clean = base64Data.includes(',') ? base64Data.slice(base64Data.indexOf(',') + 1) : base64Data;
    const binStr = atob(clean);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    if (bytes.byteLength < 28) return null;

    const view = new DataView(bytes.buffer);
    if (view.getUint32(0, true) !== 0x46546c67) return null; // "glTF"

    let offset = 12;
    let jsonChunk: Record<string, unknown> | null = null;
    let binChunk: Uint8Array | null = null;

    while (offset + 8 <= bytes.byteLength) {
      const chunkLen = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      offset += 8;
      if (offset + chunkLen > bytes.byteLength) break;
      if (chunkType === 0x4e4f534a) {
        const text = new TextDecoder().decode(bytes.subarray(offset, offset + chunkLen));
        jsonChunk = JSON.parse(text) as Record<string, unknown>;
      } else if (chunkType === 0x004e4942) {
        binChunk = bytes.subarray(offset, offset + chunkLen);
      }
      offset += chunkLen;
    }

    if (!jsonChunk || !binChunk) return null;
    const meshes = (jsonChunk.meshes as Array<{ primitives?: Array<{ attributes?: { POSITION?: number }; indices?: number }> }>) ?? [];
    const accessors = (jsonChunk.accessors as Array<{ bufferView?: number; byteOffset?: number; count?: number; componentType?: number }>) ?? [];
    const bufferViews = (jsonChunk.bufferViews as Array<{ byteOffset?: number; byteStride?: number }>) ?? [];

    const rawVerts: Vec3[] = [];
    const faces: Face3D[] = [];
    const binView = new DataView(binChunk.buffer, binChunk.byteOffset, binChunk.byteLength);

    for (const m of meshes) {
      for (const prim of m.primitives ?? []) {
        const posIdx = prim.attributes?.POSITION;
        if (posIdx === undefined) continue;
        const posAcc = accessors[posIdx];
        if (!posAcc || posAcc.bufferView === undefined || !posAcc.count) continue;
        const posBv = bufferViews[posAcc.bufferView];
        if (!posBv) continue;

        const baseVertex = rawVerts.length;
        const stride = posBv.byteStride || 12;
        const posStart = (posBv.byteOffset || 0) + (posAcc.byteOffset || 0);
        const vertCount = Math.min(posAcc.count, MAX_MESH_VERTICES - rawVerts.length);

        for (let i = 0; i < vertCount; i++) {
          const o = posStart + i * stride;
          if (o + 12 > binChunk.byteLength) break;
          rawVerts.push({
            x: binView.getFloat32(o, true),
            y: -binView.getFloat32(o + 4, true),
            z: binView.getFloat32(o + 8, true),
          });
        }

        if (prim.indices !== undefined) {
          const idxAcc = accessors[prim.indices];
          const idxBv = idxAcc?.bufferView !== undefined ? bufferViews[idxAcc.bufferView] : undefined;
          if (idxAcc && idxBv && idxAcc.count) {
            const idxStart = (idxBv.byteOffset || 0) + (idxAcc.byteOffset || 0);
            const comp = idxAcc.componentType;
            const elemSize = comp === 5125 ? 4 : comp === 5123 ? 2 : 1;
            const triCount = Math.min(Math.floor(idxAcc.count / 3), MAX_MESH_FACES - faces.length);
            for (let t = 0; t < triCount; t++) {
              const readIdx = (k: number) => {
                const o = idxStart + (t * 3 + k) * elemSize;
                if (o + elemSize > binChunk.byteLength) return 0;
                return comp === 5125 ? binView.getUint32(o, true) : comp === 5123 ? binView.getUint16(o, true) : binView.getUint8(o);
              };
              const a = baseVertex + readIdx(0);
              const b = baseVertex + readIdx(1);
              const c = baseVertex + readIdx(2);
              if (a < rawVerts.length && b < rawVerts.length && c < rawVerts.length) {
                faces.push({ indices: [a, b, c], tint: 1 });
              }
            }
          }
        } else {
          const triCount = Math.min(Math.floor(vertCount / 3), MAX_MESH_FACES - faces.length);
          for (let t = 0; t < triCount; t++) {
            faces.push({ indices: [baseVertex + t * 3, baseVertex + t * 3 + 1, baseVertex + t * 3 + 2], tint: 1 });
          }
        }
        if (rawVerts.length >= MAX_MESH_VERTICES || faces.length >= MAX_MESH_FACES) break;
      }
    }

    return normalizeAndCenterMesh(rawVerts, faces);
  } catch {
    return null;
  }
}

function parseObjMesh(objData: string): Mesh3D | null {
  const rawVerts: Vec3[] = [];
  const faces: Face3D[] = [];
  const lines = objData.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('v ') && rawVerts.length < MAX_MESH_VERTICES) {
      const parts = line.split(/\s+/);
      const x = Number(parts[1]);
      const y = Number(parts[2]);
      const z = Number(parts[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        rawVerts.push({ x, y: -y, z });
      }
    } else if (line.startsWith('f ') && faces.length < MAX_MESH_FACES) {
      const parts = line.split(/\s+/).slice(1);
      const indices: number[] = [];
      for (const p of parts) {
        const idx = Number.parseInt(p.split('/')[0] ?? '', 10);
        if (Number.isFinite(idx)) {
          indices.push(idx > 0 ? idx - 1 : rawVerts.length + idx);
        }
      }
      if (indices.length >= 3) {
        faces.push({ indices, tint: 1 });
      }
    }
  }

  return normalizeAndCenterMesh(rawVerts, faces);
}

export const Model3DViewer: React.FC<Model3DViewerProps> = ({
  preset,
  objData,
  glbDataBase64,
  accentHex,
  polyCountLabel,
  comments,
  pendingAnchor,
  compact = false,
  onPlacePin,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const [interaction, setInteraction] = useState<'rotate' | 'pin'>('rotate');
  const [renderStyle, setRenderStyle] = useState<'hybrid' | 'wireframe' | 'shaded'>('hybrid');
  const [autoSpin, setAutoSpin] = useState(true);
  const [pinFrameTick, setPinFrameTick] = useState(0);

  const camRef = useRef({ yaw: 0.55, pitch: 0.22, zoom: 1.0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; yaw0: number; pitch0: number }>({
    active: false,
    startX: 0,
    startY: 0,
    yaw0: 0,
    pitch0: 0,
  });

  const mesh = useMemo<Mesh3D>(() => {
    if (glbDataBase64) {
      const parsed = parseGlbMesh(glbDataBase64);
      if (parsed) return parsed;
    }
    if (objData) {
      const parsed = parseObjMesh(objData);
      if (parsed) return parsed;
    }
    return buildPresetMesh(preset);
  }, [glbDataBase64, objData, preset]);

  const liveRef = useRef({ mesh, accentHex, renderStyle, autoSpin, compact });
  liveRef.current = { mesh, accentHex, renderStyle, autoSpin, compact };

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) * 0.001));
      last = now;
      const { mesh: m, accentHex: hex, renderStyle: style, autoSpin: spin, compact: isCompact } = liveRef.current;

      if (spin && !dragRef.current.active) {
        camRef.current.yaw += dt * (isCompact ? 0.45 : 0.32);
      }

      const rect = wrap.getBoundingClientRect();
      const w = Math.max(180, Math.floor(rect.width));
      const h = Math.max(120, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const [ar, ag, ab] = hexToRgb(hex);

      // Clean architectural studio backdrop (no cheap radial spotlight bloom)
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#13161d');
      bg.addColorStop(1, '#0c0e13');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const { yaw, pitch, zoom } = camRef.current;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      // Auto-frame mesh comfortably so compact cards & full turntable both fill ~68% cleanly
      const fov = Math.min(w, h) * (isCompact ? 1.82 : 1.56) * zoom;
      const camZ = 335;

      const project = (p: Vec3): { sx: number; sy: number; z: number } => {
        const x1 = p.x * cy + p.z * sy;
        const z1 = -p.x * sy + p.z * cy;
        const y2 = p.y * cp - z1 * sp;
        const z2 = p.y * sp + z1 * cp;
        const d = Math.max(80, camZ + z2);
        const s = fov / d;
        return { sx: w * 0.5 + x1 * s, sy: h * 0.5 + y2 * s, z: z2 };
      };

      // Subtle Blender/CAD studio perspective plinth grid underneath the 3D model
      const floorY = 112;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
      ctx.lineWidth = 0.85;
      const gridHalf = 135;
      const gridStep = 45;
      for (let g = -gridHalf; g <= gridHalf; g += gridStep) {
        const a = project({ x: g, y: floorY, z: -gridHalf });
        const b = project({ x: g, y: floorY, z: gridHalf });
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();

        const c = project({ x: -gridHalf, y: floorY, z: g });
        const dPt = project({ x: gridHalf, y: floorY, z: g });
        ctx.beginPath();
        ctx.moveTo(c.sx, c.sy);
        ctx.lineTo(dPt.sx, dPt.sy);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let s = 0; s <= 48; s++) {
        const a = (s / 48) * Math.PI * 2;
        const pt = project({ x: Math.cos(a) * 116, y: floorY, z: Math.sin(a) * 116 });
        if (s === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();
      ctx.restore();

      // Transform vertices
      const transformed = m.vertices.map((p) => {
        const x1 = p.x * cy + p.z * sy;
        const z1 = -p.x * sy + p.z * cy;
        const y2 = p.y * cp - z1 * sp;
        const z2 = p.y * sp + z1 * cp;
        const d = Math.max(80, camZ + z2);
        const s = fov / d;
        return { x: x1, y: y2, z: z2, sx: w * 0.5 + x1 * s, sy: h * 0.5 + y2 * s };
      });

      // Painter's depth sort & lighting
      const drawList: Array<{ face: Face3D; depth: number; diffuse: number; rim: number }> = [];
      for (const face of m.faces) {
        const i0 = face.indices[0];
        const i1 = face.indices[1];
        const i2 = face.indices[2];
        if (i0 === undefined || i1 === undefined || i2 === undefined) continue;
        const p0 = transformed[i0];
        const p1 = transformed[i1];
        const p2 = transformed[i2];
        if (!p0 || !p1 || !p2) continue;

        const ux = p1.x - p0.x;
        const uy = p1.y - p0.y;
        const uz = p1.z - p0.z;
        const vx = p2.x - p0.x;
        const vy = p2.y - p0.y;
        const vz = p2.z - p0.z;

        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;

        // Back-face cull in solid/hybrid mode
        if (style !== 'wireframe' && nz > 0) continue;

        const nLen = Math.hypot(nx, ny, nz) || 1;
        const nnx = nx / nLen;
        const nny = ny / nLen;
        const nnz = nz / nLen;

        // Key light top-left-front + subtle rim light
        const diffuse = Math.max(0.12, -(nnx * 0.42 + nny * -0.58 + nnz * 0.7));
        const rim = Math.pow(Math.max(0, 1 - Math.abs(nnz)), 2.2);

        let depthSum = 0;
        for (const idx of face.indices) {
          depthSum += transformed[idx]?.z ?? 0;
        }
        drawList.push({ face, depth: depthSum / face.indices.length, diffuse, rim });
      }

      drawList.sort((a, b) => b.depth - a.depth);

      for (const item of drawList) {
        const { face, diffuse, rim } = item;
        ctx.beginPath();
        for (let k = 0; k < face.indices.length; k++) {
          const pt = transformed[face.indices[k]!];
          if (!pt) continue;
          if (k === 0) ctx.moveTo(pt.sx, pt.sy);
          else ctx.lineTo(pt.sx, pt.sy);
        }
        ctx.closePath();

        if (style !== 'wireframe') {
          if (face.emissive) {
            ctx.fillStyle = `rgb(${Math.min(255, Math.round(ar * 0.45 + 145))},${Math.min(255, Math.round(ag * 0.45 + 145))},${Math.min(255, Math.round(ab * 0.45 + 145))})`;
            ctx.shadowColor = `rgba(${ar},${ag},${ab},0.55)`;
            ctx.shadowBlur = isCompact ? 4 : 10;
            ctx.fill();
            ctx.shadowBlur = 0;
          } else {
            // Crisp Blender-inspired clay/metal 3-point studio shading
            const baseL = face.tint === 2 ? 64 : face.tint === 0 ? 34 : 48;
            const key = diffuse * 86;
            const r = Math.min(238, Math.round(baseL + key + rim * ar * 0.22));
            const g = Math.min(240, Math.round(baseL + 2 + key + rim * ag * 0.22));
            const b = Math.min(246, Math.round(baseL + 6 + key * 1.04 + rim * ab * 0.26));
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fill();
          }
        }

        if (style === 'wireframe' || style === 'hybrid') {
          ctx.strokeStyle = face.emissive
            ? 'rgba(255,255,255,0.9)'
            : style === 'wireframe'
              ? `rgba(${ar},${ag},${ab},0.72)`
              : 'rgba(255,255,255,0.12)';
          ctx.lineWidth = style === 'wireframe' ? 0.95 : 0.65;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (compact) return;
    if (interaction === 'pin' && onPlacePin) {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.max(0.04, Math.min(0.96, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const y = Math.max(0.04, Math.min(0.96, (e.clientY - rect.top) / Math.max(1, rect.height)));
      // Unproject onto 3D model front hemisphere so the pin orbits WITH the 3D mesh!
      const nx = (x - 0.5) * 180;
      const ny = (y - 0.5) * 180;
      const nz = -Math.sqrt(Math.max(100, 110 * 110 - Math.min(105 * 105, nx * nx + ny * ny)));
      const { yaw, pitch } = camRef.current;
      // Inverse pitch then inverse yaw
      const cp = Math.cos(-pitch);
      const sp = Math.sin(-pitch);
      const y1 = ny * cp - nz * sp;
      const z1 = ny * sp + nz * cp;
      const cy = Math.cos(-yaw);
      const sy = Math.sin(-yaw);
      const wx = nx * cy + z1 * sy;
      const wz = -nx * sy + z1 * cy;
      onPlacePin(
        { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) },
        { x: Number(wx.toFixed(1)), y: Number(y1.toFixed(1)), z: Number(wz.toFixed(1)) },
      );
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      yaw0: camRef.current.yaw,
      pitch0: camRef.current.pitch,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    camRef.current.yaw = dragRef.current.yaw0 + dx * 0.01;
    camRef.current.pitch = Math.max(-1.1, Math.min(1.1, dragRef.current.pitch0 + dy * 0.008));
    setPinFrameTick((n) => (n + 1) % 1000);
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (compact) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    camRef.current.zoom = Math.max(0.55, Math.min(2.2, camRef.current.zoom * factor));
  };

  return (
    <div
      ref={wrapRef}
      className={`mind-3d-stage ${compact ? 'compact' : ''} mode-${interaction}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={handleWheel}
      role={compact ? undefined : 'application'}
      aria-label={compact ? undefined : 'Interactive 3D model turntable viewer'}
    >
      <canvas ref={canvasRef} className="mind-3d-canvas" />

      {/* Spatial comment pins (true 3D orbiting pins when anchor3d is present!) */}
      {comments.map((c, idx) => {
        let leftPct = c.anchor.x * 100;
        let topPct = c.anchor.y * 100;
        let occluded = false;
        if (c.anchor3d && !compact) {
          void pinFrameTick;
          const { yaw, pitch, zoom } = camRef.current;
          const cy = Math.cos(yaw);
          const sy = Math.sin(yaw);
          const x1 = c.anchor3d.x * cy + c.anchor3d.z * sy;
          const z1 = -c.anchor3d.x * sy + c.anchor3d.z * cy;
          const cp = Math.cos(pitch);
          const sp = Math.sin(pitch);
          const y2 = c.anchor3d.y * cp - z1 * sp;
          const z2 = c.anchor3d.y * sp + z1 * cp;
          const s = (1.38 * zoom) / Math.max(0.4, (420 + z2) / 300);
          leftPct = Math.max(4, Math.min(96, 50 + (x1 * s) / 3.4));
          topPct = Math.max(4, Math.min(96, 50 + (y2 * s) / 2.2));
          occluded = z2 > 18;
        }
        return (
          <span
            key={c.id}
            className={`mind-anchor-pin verdict-${c.verdict} ${c.resolved || occluded ? 'resolved' : ''}`}
            style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            title={`${c.authorName}: ${c.body}`}
          >
            {idx + 1}
          </span>
        );
      })}
      {!compact && interaction === 'pin' && pendingAnchor && (
        <span
          className="mind-anchor-pin draft-pin"
          style={{ left: `${pendingAnchor.x * 100}%`, top: `${pendingAnchor.y * 100}%` }}
        >
          +
        </span>
      )}

      {!compact && (
        <>
          {polyCountLabel && <div className="mind-3d-corner-meta">{polyCountLabel}</div>}
          <div className="mind-3d-controls" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={`mind-stage-pill ${interaction === 'rotate' ? 'active' : ''}`}
              onClick={() => setInteraction('rotate')}
            >
              Rotate 3D
            </button>
            <button
              type="button"
              className={`mind-stage-pill ${interaction === 'pin' ? 'active' : ''}`}
              onClick={() => setInteraction('pin')}
            >
              Drop Pin
            </button>
            <span className="mind-stage-sep" />
            <button
              type="button"
              className={`mind-stage-pill ${renderStyle === 'wireframe' ? 'active' : ''}`}
              onClick={() =>
                setRenderStyle((s) => (s === 'hybrid' ? 'wireframe' : s === 'wireframe' ? 'shaded' : 'hybrid'))
              }
            >
              {renderStyle === 'hybrid' ? 'Shaded + Wire' : renderStyle === 'wireframe' ? 'Wireframe' : 'Solid'}
            </button>
            <button
              type="button"
              className={`mind-stage-pill ${autoSpin ? 'active' : ''}`}
              onClick={() => setAutoSpin((v) => !v)}
            >
              {autoSpin ? 'Spin On' : 'Spin Off'}
            </button>
            <button
              type="button"
              className="mind-stage-pill"
              onClick={() => {
                camRef.current = { yaw: 0.55, pitch: 0.22, zoom: 1.0 };
              }}
            >
              Reset
            </button>
          </div>
        </>
      )}
    </div>
  );
};
