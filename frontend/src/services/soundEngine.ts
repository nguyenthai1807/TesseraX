/**
 * TesseraX Procedural Web Audio Sound Engine
 * Synthesizes crisp, tactile, non-intrusive factory & UI acoustics
 * perfectly synchronized with JSON scanning, sliding, 180° rotation,
 * pocket snapping, CNC laser cutting, and 0.01 mm verification chimes.
 */

const STORAGE_KEY = 'tesserax_sound_enabled';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastSlideAt = 0;
  private lastSnapAt = 0;
  private lastCutAt = 0;

  constructor() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) this.enabled = saved === '1';
    } catch {
      this.enabled = true;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    if (next) {
      this.unlock();
      this.playStep();
    }
  }

  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getReadyCtx(): AudioContext | null {
    if (!this.enabled) return null;
    const ctx = this.unlock();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  /** Soft radar/laser sweep when loading & scanning pattern pieces */
  public playScan(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Soft fabric glide / whoosh when a pattern piece slides onto the table */
  public playSlide(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const tMs = performance.now();
    if (tMs - this.lastSlideAt < 45) return;
    this.lastSlideAt = tMs;

    const now = ctx.currentTime;
    const dur = 0.095;
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.floor(sampleRate * dur), sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / data.length);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2200, now + dur);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + dur);
  }

  /** Crisp mechanical servo flip sound when rotating a piece 0° ↔ 180° */
  public playRotate(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.065);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Precision magnetic lock / pocket-snap click (pitch scales with progress/efficiency) */
  public playSnap(ratio01 = 0.5): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const tMs = performance.now();
    if (tMs - this.lastSnapAt < 32) return;
    this.lastSnapAt = tMs;

    const now = ctx.currentTime;
    const baseFreq = 480 + Math.max(0, Math.min(1, ratio01)) * 340;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.04);

    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(baseFreq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.25;

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 0.085);
    overtone.stop(now + 0.085);
  }

  /** Subtle CNC textile laser / rotary-blade cut sound */
  public playCut(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const tMs = performance.now();
    if (tMs - this.lastCutAt < 55) return;
    this.lastCutAt = tMs;

    const now = ctx.currentTime;
    const dur = 0.075;
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, Math.floor(sampleRate * dur), sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);

    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.setValueAtTime(1400, now);
    tone.frequency.exponentialRampToValueAtTime(920, now + dur);

    const toneGain = ctx.createGain();
    toneGain.gain.setValueAtTime(0.018, now);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.05, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(hp);
    hp.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    tone.connect(toneGain);
    toneGain.connect(ctx.destination);

    noise.start(now);
    tone.start(now);
    noise.stop(now + dur);
    tone.stop(now + dur);
  }

  /** Soft tactile UI step click */
  public playStep(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Warm harmonious chord chime when nesting + 0.01 mm verification passes */
  public playComplete(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + idx * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.065, t0 + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  /** Soft low double-pulse warning */
  public playWarning(): void {
    const ctx = this.getReadyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.075, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    });
  }
}

export const soundEngine = new SoundEngine();
