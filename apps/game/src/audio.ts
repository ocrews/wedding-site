/**
 * Tiny chiptune engine (G4): an original looping tune and a few sound effects, synthesized with
 * Web Audio (no audio files). Off until the player turns sound on; the page remembers the choice.
 */

type Sfx =
  | 'blip'
  | 'pickup'
  | 'success'
  | 'fail'
  | 'splash'
  | 'hit'
  | 'miss'
  | 'throw'
  | 'unlock'
  | 'party'
  | 'pop';

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12); // MIDI → Hz

/** A looping tune: 16 steps per bar, one chord per bar. All original. */
export interface Tune {
  bpm: number;
  chords: number[][];
  melody: (number | null)[];
  /** Melody voice and how much of the arpeggio/hats to play (0 = none). */
  lead: OscillatorType;
  arp: number;
  hats: number;
}

// 4 bars × 16 steps. Chords C, Am, F, G; the melody and bass are written for this game.
const CHORDS = [
  [60, 64, 67],
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
];
const MELODY: (number | null)[] = [
  72,
  null,
  76,
  null,
  79,
  null,
  76,
  74,
  72,
  null,
  67,
  null,
  69,
  null,
  72,
  null,
  69,
  null,
  72,
  null,
  76,
  null,
  74,
  72,
  69,
  null,
  67,
  null,
  64,
  null,
  67,
  null,
  65,
  null,
  69,
  null,
  72,
  null,
  74,
  72,
  69,
  null,
  72,
  null,
  77,
  null,
  76,
  null,
  74,
  null,
  71,
  null,
  67,
  null,
  71,
  74,
  79,
  null,
  77,
  null,
  76,
  null,
  74,
  null,
];
const PARTY: Tune = {
  bpm: 112,
  chords: CHORDS,
  melody: MELODY,
  lead: 'square',
  arp: 0.12,
  hats: 0.25,
};

/** A slow, warm fireside waltz-ish loop for "Our story" (F, C, Dm, Bb). */
export const FIRESIDE: Tune = {
  bpm: 66,
  chords: [
    [53, 57, 60],
    [48, 52, 55],
    [50, 53, 57],
    [46, 50, 53],
  ],
  // prettier-ignore
  melody: [
    72, null, null, null, 69, null, 72, null, 74, null, null, null, 72, null, null, null,
    67, null, null, null, 64, null, 67, null, 72, null, null, null, 67, null, null, null,
    69, null, null, null, 65, null, 69, null, 74, null, 72, null, 69, null, null, null,
    70, null, null, null, 74, null, 72, null, 70, null, 69, null, 65, null, null, null,
  ],
  lead: 'triangle',
  arp: 0.08,
  hats: 0,
};

export class Chip {
  private readonly stepS: number;
  constructor(private readonly tune: Tune = PARTY) {
    this.stepS = 60 / tune.bpm / 4;
  }

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private on = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextAt = 0;

  get enabled() {
    return this.on;
  }

  /** Turn sound on/off. Must be called from a user gesture the first time (autoplay rules). */
  setEnabled(on: boolean) {
    this.on = on;
    if (on) {
      this.ensure();
      void this.ctx?.resume();
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  private ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.07;
    this.master.connect(this.ctx.destination);
  }

  private tone(
    freq: number,
    at: number,
    dur: number,
    type: OscillatorType = 'square',
    vol = 1,
    slideTo?: number,
  ) {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(this.master);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private noise(at: number, dur: number, vol = 0.5) {
    if (!this.ctx || !this.master) return;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    src.connect(g).connect(this.master);
    src.start(at);
  }

  private startMusic() {
    if (!this.ctx || this.timer) return;
    this.nextAt = this.ctx.currentTime + 0.05;
    // Schedule a little ahead on a coarse timer (smooth even if the tab is busy).
    this.timer = setInterval(() => {
      const ctx = this.ctx!;
      while (this.nextAt < ctx.currentTime + 0.2) {
        this.playStep(this.step, this.nextAt);
        this.step = (this.step + 1) % this.tune.melody.length;
        this.nextAt += this.stepS;
      }
    }, 50);
  }

  private stopMusic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private playStep(i: number, at: number) {
    const t = this.tune;
    const step = this.stepS;
    const bar = Math.floor(i / 16);
    const s = i % 16;
    const chord = t.chords[bar % t.chords.length]!;
    const m = t.melody[i];
    if (m)
      this.tone(
        NOTE(m),
        at,
        step * (t.lead === 'triangle' ? 3 : 1.6),
        t.lead,
        t.lead === 'triangle' ? 0.8 : 0.35,
      );
    if (s % 4 === 0) this.tone(NOTE(chord[0]! - 24), at, step * 3, 'triangle', 0.9);
    if (t.arp && s % 2 === 1)
      this.tone(
        NOTE(chord[(s >> 1) % 3]! - 12),
        at,
        step * 0.8,
        t.lead === 'triangle' ? 'sine' : 'square',
        t.arp,
      );
    if (t.hats && s % 4 === 2) this.noise(at, 0.04, t.hats);
  }

  /** Stop everything (used when a player closes). */
  stop() {
    this.stopMusic();
    this.on = false;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  /** Beat clock for the dance-off: seconds of audio time (falls back to performance.now). */
  now(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  /** Play a sound effect. `force` plays it even with music off (the website's easter eggs). */
  sfx(kind: Sfx, force = false) {
    if (!this.on && !force) return;
    void this.ctx?.resume();
    this.ensure();
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    switch (kind) {
      case 'blip':
        return this.tone(880, t, 0.06, 'square', 0.5);
      case 'hit':
        return this.tone(1046, t, 0.08, 'square', 0.5);
      case 'miss':
        return this.tone(196, t, 0.12, 'triangle', 0.8, 150);
      case 'throw':
        return this.tone(300, t, 0.25, 'triangle', 0.7, 700);
      case 'splash':
        return this.noise(t, 0.3, 0.6);
      case 'fail':
        this.tone(330, t, 0.15, 'square', 0.4);
        return this.tone(247, t + 0.15, 0.3, 'square', 0.4);
      case 'pickup':
        [72, 76, 79, 84].forEach((n, i) => this.tone(NOTE(n), t + i * 0.06, 0.1, 'square', 0.45));
        return;
      case 'success':
        [67, 72, 76, 79].forEach((n, i) => this.tone(NOTE(n), t + i * 0.09, 0.16, 'square', 0.45));
        return;
      case 'party':
        [60, 64, 67, 72, 67, 72, 76, 79, 84].forEach((n, i) =>
          this.tone(NOTE(n), t + i * 0.07, 0.12, 'square', 0.5),
        );
        this.noise(t + 0.63, 0.25, 0.4);
        return;
      case 'pop':
        this.noise(t, 0.12, 0.35);
        return this.tone(NOTE(84 + Math.floor(Math.random() * 12)), t, 0.25, 'triangle', 0.6, 400);
      case 'unlock':
        [72, 79, 84, 88, 91].forEach((n, i) =>
          this.tone(NOTE(n), t + i * 0.08, 0.2, 'triangle', 0.8),
        );
        return;
    }
  }
}

export const chip = new Chip();
export type { Sfx };
