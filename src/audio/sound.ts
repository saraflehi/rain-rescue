import type { Hits } from '../sim/world.ts';
import type { SimEvent } from '../sim/types.ts';

/** D minor pentatonic, as steps from the root. Any two notes sit well together. */
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17];
const hz = (step: number, root = 146.83): number => root * 2 ** (step / 12);

type Voice = 'umbrella' | 'awning' | 'barrel' | 'garden' | 'roof';

/**
 * Every sound is synthesised. Rain on each surface plays its own instrument on a
 * shared sixteenth-note grid, so the defences the player builds write the music.
 */
export class Sound {
  muted = false;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private rain!: GainNode;
  private noise!: AudioBuffer;
  private next = 0;
  private beat = 0;
  private level: Record<Voice, number> = { umbrella: 0, awning: 0, barrel: 0, garden: 0, roof: 0 };

  /** Browsers only allow audio after a click or key press. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.7;
    const squash = ctx.createDynamicsCompressor();
    this.master.connect(squash).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const tone = ctx.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 2600;
    tone.Q.value = 0.4;
    this.rain = ctx.createGain();
    this.rain.gain.value = 0;
    src.connect(tone).connect(this.rain).connect(this.master);
    src.start();
    this.next = ctx.currentTime + 0.1;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05);
  }

  /** Called every frame with what the rain has hit since the last frame. */
  update(hits: Hits, dt: number): void {
    const ctx = this.ctx;
    if (!ctx || dt <= 0) return;
    const all = hits.ground + hits.roof + hits.umbrella + hits.awning + hits.barrel + hits.garden;
    this.rain.gain.setTargetAtTime(Math.min(0.1, (all / dt) * 0.014), ctx.currentTime, 0.4);
    const ease = Math.min(1, dt * 3);
    for (const v of Object.keys(this.level) as Voice[]) this.level[v] += (hits[v] / dt - this.level[v]) * ease;
    if (this.next < ctx.currentTime - 0.3) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.12) {
      this.sixteenth(this.next);
      this.next += 0.135;
      this.beat++;
    }
  }

  private sixteenth(t: number): void {
    const bar = Math.floor(this.beat / 16) % 4;
    const shift = [0, 0, 3, -2][bar]!;
    const chance = (v: Voice, max: number): boolean => this.level[v] > 0.02 && Math.random() < Math.min(max, 0.12 + this.level[v] * 0.5);
    const note = (lo: number, n: number): number => hz(SCALE[lo + Math.floor(Math.random() * n)]! + shift);
    if (chance('umbrella', 0.6)) this.pluck(t, note(2, 5), 0.07, 0.35, 'triangle');
    if (this.beat % 2 === 0 && chance('awning', 0.7)) this.pluck(t, note(0, 4) * 2, 0.035, 0.18, 'square');
    if (this.beat % 4 === 0 && chance('barrel', 0.9)) this.pluck(t, note(0, 2) / 2, 0.16, 0.7, 'sine');
    if (this.beat % 4 === 2 && chance('garden', 0.9)) this.pluck(t, note(4, 4) * 2, 0.045, 1.1, 'sine');
    if (this.beat % 8 === 4 && chance('roof', 0.8)) this.hiss(t, 0.05, 0.06, 900);
  }

  private pluck(t: number, f: number, gain: number, len: number, type: OscillatorType): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  private hiss(t: number, gain: number, len: number, freq: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.2), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random());
    s.stop(t + len);
  }

  click(): void {
    if (this.ctx) this.pluck(this.ctx.currentTime, 520, 0.05, 0.07, 'triangle');
  }

  event(e: SimEvent): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const run = (steps: number[], gap: number, gain: number, type: OscillatorType = 'triangle'): void =>
      steps.forEach((s, i) => this.pluck(t + i * gap, hz(s) * 2, gain, 0.4, type));
    switch (e.type) {
      case 'place': return this.pluck(t, hz(0), 0.16, 0.18, 'triangle');
      case 'repair': return run([0, 7], 0.07, 0.08);
      case 'sell': return run([7, 0], 0.07, 0.06);
      case 'bank': return run([0, 5, 12], 0.06, 0.1, 'sine');
      case 'grow': return run([0, 7, 12, 15], 0.09, 0.07, 'sine');
      case 'break': return this.hiss(t, 0.3, 0.25, 3000);
      case 'burst': return this.hiss(t, 0.5, 0.8, 1400);
      case 'drown': return run([3, 0, -5], 0.12, 0.07);
      case 'strike': return this.hiss(t, 0.7, 1.6, 700);
      case 'lost': return run([0, -4, -9], 0.2, 0.12);
      case 'storm': return this.hiss(t, 0.35, 2, 300);
      case 'clear': return run([0, 5, 7, 12], 0.12, 0.09);
      case 'end': return e.won ? run([0, 5, 7, 12, 15, 17], 0.14, 0.11) : run([0, -2, -5, -9], 0.25, 0.1);
    }
  }
}
