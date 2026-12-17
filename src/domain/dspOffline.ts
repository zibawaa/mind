/**
 * Offline DSP Verification Mirror (TypeScript)
 * Mirrors the Rust `mind_core::dsp` math (HPF, brickwall peak limiter, LUFS meter,
 * deterministic sample-rate conversion, WAV PCM16 encoder) so frontend/Node test suites
 * can also empirically verify DSP invariants alongside `cargo check` / `cargo test`.
 */

export const PIPELINE_SAMPLE_RATE = 48_000;

export function processHighPassAndSuppressor(
  input: Float32Array,
  sampleRate = PIPELINE_SAMPLE_RATE,
  cutoffHz = 80,
  noiseFloor = 0.015,
): Float32Array {
  const omega = (2 * Math.PI * cutoffHz) / Math.max(8000, sampleRate);
  const cosW = Math.cos(omega);
  const sinW = Math.sin(omega);
  const alpha = sinW / (2 * 0.70710678);
  const a0 = 1 + alpha;
  const b0 = ((1 + cosW) * 0.5) / a0;
  const b1 = -(1 + cosW) / a0;
  const b2 = ((1 + cosW) * 0.5) / a0;
  const a1 = (-2 * cosW) / a0;
  const a2 = (1 - alpha) / a0;

  let z1 = 0;
  let z2 = 0;
  let env = 0;
  let gateGain = 0;
  const attack = Math.exp(-1 / (0.005 * sampleRate));
  const release = Math.exp(-1 / (0.06 * sampleRate));

  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const raw = input[i] ?? 0;
    const x = Number.isFinite(raw) ? raw : 0;
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;

    const absY = Math.abs(y);
    const coeff = absY > env ? attack : release;
    env = coeff * env + (1 - coeff) * absY;
    const target = env >= noiseFloor ? 1 : (env / noiseFloor) ** 2;
    gateGain += (target - gateGain) * 0.005;
    out[i] = y * gateGain;
  }
  return out;
}

export function applyBrickwallLimiterAndLufs(
  input: Float32Array,
  sampleRate = PIPELINE_SAMPLE_RATE,
): { readonly output: Float32Array; readonly peakDbfs: number; readonly momentaryLufs: number } {
  const ceiling = 0.96605; // -0.3 dBFS
  const release = Math.exp(-1 / (0.04 * sampleRate));
  const energyAlpha = 1 - Math.exp(-1 / (0.4 * sampleRate));

  let gr = 1.0;
  let dcX1 = 0;
  let dcY1 = 0;
  let energy = 1e-10;
  let peak = 0;

  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const raw = input[i] ?? 0;
    const x = Number.isFinite(raw) ? raw : 0;
    const clean = x - dcX1 + 0.9992 * dcY1;
    dcX1 = x;
    dcY1 = clean;

    const absVal = Math.abs(clean);
    const needed = absVal > ceiling ? ceiling / absVal : 1.0;
    gr = needed < gr ? needed : release * gr + (1 - release) * needed;
    const limited = Math.max(-ceiling, Math.min(ceiling, clean * gr));
    output[i] = limited;
    peak = Math.max(peak, Math.abs(limited));
    energy += energyAlpha * (limited * limited - energy);
  }

  const peakDbfs = 20 * Math.log10(Math.max(1e-6, peak));
  const momentaryLufs = -0.691 + 10 * Math.log10(Math.max(1e-12, energy));
  return { output, peakDbfs, momentaryLufs };
}

export function convertSampleRateDeterministic(
  input: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (input.length === 0 || fromRate <= 0 || toRate <= 0) return new Float32Array(0);
  if (fromRate === toRate) return new Float32Array(input);
  const ratio = fromRate / toRate;
  const outLen = Math.round((input.length * toRate) / fromRate);
  const out = new Float32Array(outLen);
  const last = input.length - 1;
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx0 = Math.min(last, Math.floor(pos));
    const idx1 = Math.min(last, idx0 + 1);
    const frac = pos - idx0;
    const s = (input[idx0] ?? 0) * (1 - frac) + (input[idx1] ?? 0) * frac;
    out[i] = Number.isFinite(s) ? s : 0;
  }
  return out;
}

export function encodeWavPcm16(samples: Float32Array, sampleRate = PIPELINE_SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i] ?? 0;
    const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}
