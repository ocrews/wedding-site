/**
 * Sound for the cinema intro: a hand-cranked projector's clatter and an old-time piano, both made
 * in the browser with Web Audio (no audio files, an original little tune). Nothing plays until
 * the guest turns sound on (browser autoplay rules): `new CinemaSound()` must run inside that tap.
 */

const NOTE: Record<string, number> = {};
['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].forEach((n, i) => {
  for (let o = 1; o <= 6; o++) NOTE[`${n}${o}`] = 440 * 2 ** ((i - 9) / 12 + (o - 4));
});

/** One bar = 8 eighth notes. Left hand: oom-pah. Right hand: a bouncy, syncopated line. */
const BASS: string[][] = [
  ['C3', '', 'E3 G3 C4', '', 'G2', '', 'E3 G3 C4', ''],
  ['F2', '', 'F3 A3 C4', '', 'C3', '', 'F3 A3 C4', ''],
  ['G2', '', 'F3 G3 B3', '', 'D3', '', 'F3 G3 B3', ''],
  ['C3', '', 'E3 G3 C4', '', 'G2', '', 'E3 G3 C4', ''],
];
const TUNE: string[][] = [
  ['E5', 'G5', '', 'E5', 'C5', '', 'D5', 'E5'],
  ['F5', '', 'A5', 'F5', '', 'C5', 'D5', 'E5'],
  ['D5', 'F5', '', 'D5', 'B4', '', 'C5', 'D5'],
  ['E5', 'C5', '', 'G4', 'C5', '', '', ''],
];
const EIGHTH = 0.27;

export class CinemaSound {
  private ctx: AudioContext;
  private master: GainNode;
  private clatter: GainNode;
  private piano: GainNode;
  private timer: number | null = null;
  private nextBar = 0;
  private bar = 0;
  private stopped = false;

  constructor() {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.clatter = this.ctx.createGain();
    this.clatter.gain.value = 0;
    this.clatter.connect(this.master);
    this.piano = this.ctx.createGain();
    this.piano.gain.value = 0.32;
    this.piano.connect(this.master);
    this.buildClatter();
    this.nextBar = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 200);
  }

  /** Projector clatter: noise chopped ~18 times a second through a mid band. */
  private buildClatter() {
    const c = this.ctx;
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const band = c.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800;
    band.Q.value = 0.9;
    const gate = c.createGain();
    gate.gain.value = 0;
    const lfo = c.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 18;
    const depth = c.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(gate.gain);
    src.connect(band).connect(gate).connect(this.clatter);
    src.start();
    lfo.start();
  }

  private note(freq: number, at: number, len: number, vol: number) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    g.connect(this.piano);
    // a slightly out-of-tune pair, like an old upright
    for (const detune of [-6, 7]) {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(g);
      o.start(at);
      o.stop(at + len + 0.05);
    }
  }

  private schedule() {
    if (this.stopped) return;
    while (this.nextBar < this.ctx.currentTime + 1.2) {
      const b = this.bar % 4;
      for (let i = 0; i < 8; i++) {
        const at = this.nextBar + i * EIGHTH + (i % 2 ? 0.03 : 0); // a little swing
        for (const n of (BASS[b]![i] ?? '').split(' ').filter(Boolean))
          this.note(NOTE[n]!, at, 0.45, n.endsWith('2') || n.endsWith('3') ? 0.22 : 0.12);
        const m = TUNE[b]![i];
        if (m) this.note(NOTE[m]!, at, 0.6, 0.2);
      }
      this.nextBar += 8 * EIGHTH;
      this.bar++;
    }
  }

  /** The projector runs during the intro; it fades out once the picture is up. */
  setClatter(on: boolean) {
    const t = this.ctx.currentTime;
    this.clatter.gain.cancelScheduledValues(t);
    this.clatter.gain.linearRampToValueAtTime(on ? 0.16 : 0, t + (on ? 0.2 : 1.2));
  }

  /** Mute/unmute everything (pause, sound off, or a video with its own sound). */
  setEnabled(on: boolean) {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.linearRampToValueAtTime(on ? 0.55 : 0, t + 0.25);
  }

  stop() {
    this.stopped = true;
    if (this.timer) window.clearInterval(this.timer);
    void this.ctx.close().catch(() => {});
  }
}
