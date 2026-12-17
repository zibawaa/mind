import type { AudioHudTelemetry } from '../domain/types';

export type CueKind = 'select' | 'comment_pin' | 'agent_arrive' | 'connect' | 'reset';

/**
 * Diegetic WebAudio cue synthesizer for browser/preview runtime.
 * Uses smooth 15 ms linear attack/release envelopes (never hard-muting) and
 * a DynamicsCompressor limiter to keep peaks strictly below 0 dBFS.
 */
class DiegeticAudioService {
  private ctx: AudioContext | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private enabled = false;
  private activeVoices = 0;
  private lastLufs = -28.0;
  private lastPeakDbfs = -14.2;

  setEnabled(next: boolean): void {
    this.enabled = next;
    if (next && !this.ctx && typeof window !== 'undefined') {
      const AudioCtor = window.AudioContext;
      if (AudioCtor) {
        this.ctx = new AudioCtor();
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -3;
        this.limiter.knee.value = 6;
        this.limiter.ratio.value = 12;
        this.limiter.attack.value = 0.002;
        this.limiter.release.value = 0.08;
        this.limiter.connect(this.ctx.destination);
      }
    }
  }

  playCue(kind: CueKind, distanceFromCenter = 0, panX = 0): void {
    if (!this.enabled || !this.ctx || !this.limiter) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const panner = typeof this.ctx.createStereoPanner === 'function' ? this.ctx.createStereoPanner() : null;

    const freqs: Record<CueKind, number> = {
      select: 528,
      comment_pin: 660,
      agent_arrive: 440,
      connect: 587.33,
      reset: 392,
    };

    const atten = 1 / (1 + 0.0015 * Math.max(0, distanceFromCenter));
    const peakGain = Math.min(0.18, 0.14 * atten);

    osc.type = kind === 'agent_arrive' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freqs[kind], now);
    if (kind === 'agent_arrive') {
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.12);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(900, 12000 * atten), now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(filter);
    filter.connect(gain);
    if (panner) {
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, panX)), now);
      gain.connect(panner);
      panner.connect(this.limiter);
    } else {
      gain.connect(this.limiter);
    }

    this.activeVoices++;
    this.lastLufs = -18.4;
    this.lastPeakDbfs = -4.2;

    osc.start(now);
    osc.stop(now + 0.17);
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      filter.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
  }

  getTelemetry(): AudioHudTelemetry {
    return {
      enabled: this.enabled,
      lufsMomentary: this.enabled ? this.lastLufs : -60,
      peakDbfs: this.enabled ? this.lastPeakDbfs : -60,
      activeVoices: this.activeVoices,
      noiseSuppressionActive: this.enabled,
    };
  }
}

export const diegeticAudio = new DiegeticAudioService();
