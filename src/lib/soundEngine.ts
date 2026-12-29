import type { SoundMode } from "./types";

/**
 * Pure procedural Web Audio soundscape engine — zero MP3 downloads!
 * Generates cozy hearth crackle, gently undulating drizzle, and mechanical key ticks.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseSources: AudioBufferSourceNode[] = [];
  private lfos: OscillatorNode[] = [];
  private crackleTimer: number | null = null;
  private mode: SoundMode = "off";

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.25;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMode(next: SoundMode) {
    if (this.mode === next) return;
    this.stopAmbient();
    this.mode = next;
    if (next === "off") return;

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (next === "rain") {
      // Soft undulating drizzle: gentle volume & filter swells so it never sounds monotone
      this.startNoiseBed(ctx, 1850, "bandpass", 0.11, 0.72, {
        freqLfoHz: 0.08,
        freqLfoDepth: 520,
        gainLfoHz: 0.13,
        gainLfoDepth: 0.055,
      });
      this.startNoiseBed(ctx, 3500, "highpass", 0.022, 0.7, {
        gainLfoHz: 0.07,
        gainLfoDepth: 0.015,
      });
    } else if (next === "hearth") {
      this.startNoiseBed(ctx, 210, "lowpass", 0.42);
      this.scheduleCrackle();
    }
  }

  private startNoiseBed(
    ctx: AudioContext,
    cutoff: number,
    filterType: BiquadFilterType,
    volume: number,
    q = 0.7,
    mod?: {
      freqLfoHz?: number;
      freqLfoDepth?: number;
      gainLfoHz?: number;
      gainLfoDepth?: number;
    }
  ) {
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.02) * 0.85;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = cutoff;
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    if (mod?.freqLfoHz && mod?.freqLfoDepth) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.value = mod.freqLfoHz;
      lfoGain.gain.value = mod.freqLfoDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfos.push(lfo);
    }

    if (mod?.gainLfoHz && mod?.gainLfoDepth) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "sine";
      lfo.frequency.value = mod.gainLfoHz;
      lfoGain.gain.value = mod.gainLfoDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start();
      this.lfos.push(lfo);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);
    src.start();
    this.noiseSources.push(src);
  }

  private scheduleCrackle() {
    if (this.mode !== "hearth" || !this.ctx || !this.masterGain) return;
    const delay = 160 + Math.random() * 580;
    this.crackleTimer = window.setTimeout(() => {
      this.playPop();
      this.scheduleCrackle();
    }, delay);
  }

  private playPop() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(600 + Math.random() * 1400, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.025);

    const peak = 0.035 + Math.random() * 0.075;
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  playKeyClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(340 + Math.random() * 120, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.018);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.022);
  }

  playChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime(0.0001, now + i * 0.06);
      gain.gain.linearRampToValueAtTime(0.06, now + i * 0.06 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.36);
    });
  }

  private stopAmbient() {
    for (const lfo of this.lfos) {
      try {
        lfo.stop();
      } catch {
        // ignore
      }
      lfo.disconnect();
    }
    this.lfos = [];
    for (const src of this.noiseSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
      src.disconnect();
    }
    this.noiseSources = [];
    if (this.crackleTimer !== null) {
      clearTimeout(this.crackleTimer);
      this.crackleTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
