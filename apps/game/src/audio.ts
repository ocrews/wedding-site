/**
 * Tiny sound engine (G4): an original ragtime tune on a synthesized parlor piano, plus 8-bit
 * sound effects, all made with Web Audio (no audio files). Off until the player turns sound on; the page remembers the choice.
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

/**
 * A looping tune: 16 steps (sixteenth notes) per bar, one chord per bar. Played on a synthesized
 * honky-tonk parlor piano: stride left hand (bass note, chord, bass note, chord), right hand on
 * the melody. All original.
 */
export interface Tune {
  bpm: number;
  chords: number[][];
  melody: (number | null)[];
  /** 'stride' = ragtime oom-pah; 'waltz' = gentle three-feel broken chords. */
  feel: 'stride' | 'waltz';
}

// 8 bars of a bouncy saloon rag: C, C, A7, A7, D7, G7, C, G7. Written for this site.
const RAG_CHORDS = [
  [48, 52, 55],
  [48, 52, 55],
  [45, 49, 52, 55],
  [45, 49, 52, 55],
  [50, 54, 57, 60],
  [43, 47, 50, 53],
  [48, 52, 55],
  [43, 47, 50, 53],
];
const _ = null;
// prettier-ignore
const RAG_MELODY: (number | null)[] = [
  76, _, _, 79, _, _, 76, _, 77, 78, 79, _, 76, _, 72, _,
  74, _, 72, _, 69, _, 72, _, 76, _, _, 72, _, _, _, _,
  73, _, _, 76, _, _, 73, _, 79, _, 76, _, 73, _, 69, _,
  72, _, 73, _, 76, _, 79, _, 81, _, _, 79, _, _, _, _,
  78, _, _, 81, _, _, 78, _, 74, 75, 76, _, 74, _, 72, _,
  71, _, 74, _, 77, _, 74, _, 79, _, 77, _, 74, _, 71, _,
  72, _, 76, _, 79, _, 84, _, 83, _, 81, _, 79, _, 76, _,
  74, _, 77, _, 79, _, _, 77, _, _, 74, _, 71, _, _, _,
];
const PARTY: Tune = { bpm: 104, chords: RAG_CHORDS, melody: RAG_MELODY, feel: 'stride' };

/** A slow parlor-piano lullaby for "Our story" (F, C, Dm, Bb). */
export const FIRESIDE: Tune = {
  bpm: 66,
  chords: [
    [41, 45, 48],
    [36, 40, 43],
    [38, 41, 45],
    [34, 38, 41],
  ],
  // prettier-ignore
  melody: [
    72, _, _, _, 69, _, 72, _, 74, _, _, _, 72, _, _, _,
    67, _, _, _, 64, _, 67, _, 72, _, _, _, 67, _, _, _,
    69, _, _, _, 65, _, 69, _, 74, _, 72, _, 69, _, _, _,
    70, _, _, _, 74, _, 72, _, 70, _, 69, _, 65, _, _, _,
  ],
  feel: 'waltz',
};

export class Chip {
  private readonly stepS: number;
  constructor(private readonly tune: Tune = PARTY) {
    this.stepS = 60 / tune.bpm / 4;
    // Leaving the tab or app: phones throttle timers in the background, which made the music
    // stutter on. So it pauses while hidden and picks up again on return (if it was on).
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('pagehide', this.onVisibility);
    }
  }

  private readonly onVisibility = () => {
    if (document.hidden) {
      this.stopMusic();
      void this.ctx?.suspend();
    } else if (this.on) {
      void this.ctx?.resume();
      this.startMusic();
    }
  };

  /** Stop listening (when the owner goes away). */
  dispose() {
    this.setEnabled(false);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
      window.removeEventListener('pagehide', this.onVisibility);
    }
    void this.ctx?.close();
  }

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private piano: GainNode | null = null;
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
    // The piano gets its own warmer bus (a soft low-pass, like an old upright in a room).
    const warm = this.ctx.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 3200;
    this.piano = this.ctx.createGain();
    this.piano.gain.value = 0.16;
    this.piano.connect(warm).connect(this.ctx.destination);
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
    if (!this.ctx || this.timer || (typeof document !== 'undefined' && document.hidden)) return;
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

  /**
   * One piano note: a struck string decaying away. Two slightly detuned strings (the honky-tonk
   * shimmer) plus a quieter octave partial, with a fast attack and a long exponential fade.
   */
  private key(midi: number, at: number, dur: number, vol = 1) {
    if (!this.ctx || !this.piano) return;
    const f = NOTE(midi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, at + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(this.piano);
    const parts: [number, OscillatorType, number][] = [
      [f * 0.998, 'triangle', 0.55],
      [f * 1.004, 'triangle', 0.55],
      [f * 2, 'sine', 0.22],
      [f * 3.01, 'sine', 0.06],
    ];
    for (const [freq, type, amp] of parts) {
      const o = this.ctx.createOscillator();
      const a = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      a.gain.value = amp;
      o.connect(a).connect(g);
      o.start(at);
      o.stop(at + dur + 0.05);
    }
  }

  private playStep(i: number, at: number) {
    const t = this.tune;
    const step = this.stepS;
    const bar = Math.floor(i / 16);
    const s = i % 16;
    const chord = t.chords[bar % t.chords.length]!;
    const swing = s % 2 === 1 ? step * 0.12 : 0; // a little lilt on the off-sixteenths
    const m = t.melody[i];
    if (m)
      this.key(
        m,
        at + swing,
        step * (t.feel === 'waltz' ? 6 : 3.2),
        t.feel === 'waltz' ? 0.8 : 0.7,
      );
    if (t.feel === 'stride') {
      // Oom-pah: bass on 1 and 3 (root, then fifth), the chord on 2 and 4.
      if (s === 0) this.key(chord[0]! - 12, at, step * 3.5, 0.75);
      if (s === 8) this.key((chord[2] ?? chord[0]!) - 12, at, step * 3.5, 0.7);
      if (s === 4 || s === 12)
        for (const n of chord.slice(0, 3)) this.key(n + 12, at, step * 2.4, 0.32);
    } else {
      // Gentle broken chords under the tune.
      if (s === 0) this.key(chord[0]! - 12, at, step * 10, 0.6);
      if (s % 4 === 2) this.key(chord[(s >> 2) % chord.length]! + 12, at, step * 6, 0.28);
    }
  }

  /** Stop everything (used when a player closes). */
  stop() {
    this.stopMusic();
    this.on = false;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.piano = null;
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
