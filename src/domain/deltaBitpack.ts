/**
 * Delta Bitpacking & Quantization (strict constraints):
 * - Fixed-point quantization of world coordinates [-8192, 8192] at 0.25-unit precision (16-bit signed).
 * - Bitpacked delta presence flags (1 byte header per record):
 *   bit 0 = dx present (int8 delta if |dx| <= 127, else bit 1 = int16 absolute)
 *   bit 2 = dy present (int8 delta if |dy| <= 127, else bit 3 = int16 absolute)
 *   bit 4 = radius changed (uint8 quantized 0..255)
 * - Strict bounds clamping, magic byte validation, and zero unsafe casts.
 */

export const QUANT_SCALE = 4; // 0.25 world-unit resolution
export const WORLD_MIN = -8192;
export const WORLD_MAX = 8191.75;
const PACKET_MAGIC = 0x4d; // 'M'
const PACKET_VERSION = 0x01;

export interface QuantizedNodeTransform {
  readonly nodeIndex: number;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export function clampWorldCoord(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(WORLD_MIN, Math.min(WORLD_MAX, v));
}

export function quantizeCoord(v: number): number {
  const clamped = clampWorldCoord(v);
  return Math.round(clamped * QUANT_SCALE);
}

export function dequantizeCoord(q: number): number {
  return q / QUANT_SCALE;
}

export function encodeTransformDeltas(
  prev: readonly QuantizedNodeTransform[],
  next: readonly QuantizedNodeTransform[],
): Uint8Array {
  const prevByIndex = new Map<number, QuantizedNodeTransform>();
  for (const item of prev) {
    prevByIndex.set(item.nodeIndex, item);
  }

  // Worst-case size: 4 header bytes + count * (2 index + 1 flags + 2 x + 2 y + 1 r)
  const buf = new Uint8Array(4 + next.length * 8);
  const view = new DataView(buf.buffer);
  let offset = 0;

  buf[offset++] = PACKET_MAGIC;
  buf[offset++] = PACKET_VERSION;
  const countOffset = offset;
  offset += 2;

  let writtenCount = 0;

  for (const item of next) {
    if (item.nodeIndex < 0 || item.nodeIndex > 0xffff) {
      throw new RangeError(`nodeIndex out of uint16 bounds: ${item.nodeIndex}`);
    }
    const qx = quantizeCoord(item.x);
    const qy = quantizeCoord(item.y);
    const qr = Math.max(0, Math.min(255, Math.round(item.radius)));

    const old = prevByIndex.get(item.nodeIndex);
    const oldQx = old ? quantizeCoord(old.x) : null;
    const oldQy = old ? quantizeCoord(old.y) : null;
    const oldQr = old ? Math.max(0, Math.min(255, Math.round(old.radius))) : null;

    let flags = 0;
    let dx = 0;
    let dy = 0;
    let xAbs = false;
    let yAbs = false;

    if (oldQx === null) {
      flags |= 0b0000_0011; // x present + absolute int16
      xAbs = true;
    } else if (qx !== oldQx) {
      dx = qx - oldQx;
      if (dx >= -128 && dx <= 127) {
        flags |= 0b0000_0001; // x present + delta int8
      } else {
        flags |= 0b0000_0011; // x present + absolute int16
        xAbs = true;
      }
    }

    if (oldQy === null) {
      flags |= 0b0000_1100; // y present + absolute int16
      yAbs = true;
    } else if (qy !== oldQy) {
      dy = qy - oldQy;
      if (dy >= -128 && dy <= 127) {
        flags |= 0b0000_0100; // y present + delta int8
      } else {
        flags |= 0b0000_1100; // y present + absolute int16
        yAbs = true;
      }
    }

    if (oldQr === null || qr !== oldQr) {
      flags |= 0b0001_0000;
    }

    if (flags === 0) continue; // Unchanged — skip completely

    view.setUint16(offset, item.nodeIndex, true);
    offset += 2;
    buf[offset++] = flags;

    if ((flags & 0b0000_0001) !== 0) {
      if (xAbs) {
        view.setInt16(offset, qx, true);
        offset += 2;
      } else {
        view.setInt8(offset, dx);
        offset += 1;
      }
    }
    if ((flags & 0b0000_0100) !== 0) {
      if (yAbs) {
        view.setInt16(offset, qy, true);
        offset += 2;
      } else {
        view.setInt8(offset, dy);
        offset += 1;
      }
    }
    if ((flags & 0b0001_0000) !== 0) {
      buf[offset++] = qr;
    }
    writtenCount++;
  }

  view.setUint16(countOffset, writtenCount, true);
  return buf.slice(0, offset);
}

export function decodeTransformDeltas(
  baseline: readonly QuantizedNodeTransform[],
  packet: Uint8Array,
): QuantizedNodeTransform[] {
  if (packet.byteLength < 4) {
    throw new Error('Delta packet too short');
  }
  if (packet[0] !== PACKET_MAGIC || packet[1] !== PACKET_VERSION) {
    throw new Error('Invalid delta packet header');
  }
  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const count = view.getUint16(2, true);
  let offset = 4;

  const state = new Map<number, QuantizedNodeTransform>();
  for (const item of baseline) {
    state.set(item.nodeIndex, { ...item });
  }

  for (let i = 0; i < count; i++) {
    if (offset + 3 > packet.byteLength) {
      throw new Error('Truncated delta packet record');
    }
    const nodeIndex = view.getUint16(offset, true);
    offset += 2;
    const flags = packet[offset++] ?? 0;

    const existing = state.get(nodeIndex);
    let qx = existing ? quantizeCoord(existing.x) : 0;
    let qy = existing ? quantizeCoord(existing.y) : 0;
    let radius = existing ? existing.radius : 24;

    if ((flags & 0b0000_0001) !== 0) {
      const isAbs = (flags & 0b0000_0010) !== 0;
      if (isAbs) {
        qx = view.getInt16(offset, true);
        offset += 2;
      } else {
        qx += view.getInt8(offset);
        offset += 1;
      }
    }
    if ((flags & 0b0000_0100) !== 0) {
      const isAbs = (flags & 0b0000_1000) !== 0;
      if (isAbs) {
        qy = view.getInt16(offset, true);
        offset += 2;
      } else {
        qy += view.getInt8(offset);
        offset += 1;
      }
    }
    if ((flags & 0b0001_0000) !== 0) {
      radius = packet[offset++] ?? radius;
    }

    state.set(nodeIndex, {
      nodeIndex,
      x: dequantizeCoord(qx),
      y: dequantizeCoord(qy),
      radius,
    });
  }

  return Array.from(state.values()).sort((a, b) => a.nodeIndex - b.nodeIndex);
}
