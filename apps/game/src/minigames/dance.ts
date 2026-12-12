import * as Phaser from 'phaser';
import { chip } from '../audio';
import { GAME_THEME, num, UI } from '../theme';

const T = GAME_THEME.dance;
import { Minigame, TEXT, VH, VW, sceneKey } from './base';

const LANES = ['left', 'down', 'up', 'right'] as const;
const LANE_COLORS = T.arrows.map(num);
const LANE_X = LANES.map((_, i) => 84 + i * 28);
const HIT_Y = 124;
/** How long an arrow takes to fall to the line; it shrinks as the song goes on. */
export function travelS(t: number) {
  return 1.4 - 0.5 * Math.min(1, Math.max(0, (t - 12) / 33));
}
const PERFECT = 0.08;
const GOOD = 0.16;
const LENGTH_S = 45;
const BEAT = 60 / 112;

interface Note {
  lane: number;
  t: number;
  travel: number;
  sprite: Phaser.GameObjects.Graphics;
  done: boolean;
}

function arrow(g: Phaser.GameObjects.Graphics, lane: number, color: number, fill: boolean) {
  g.clear();
  const pts: Record<(typeof LANES)[number], number[]> = {
    left: [-7, 0, 1, -7, 1, 7],
    right: [7, 0, -1, -7, -1, 7],
    up: [0, -7, -7, 1, 7, 1],
    down: [0, 7, -7, -1, 7, -1],
  };
  const p = pts[LANES[lane]!];
  if (fill) {
    g.fillStyle(color, 1);
    g.fillTriangle(p[0]!, p[1]!, p[2]!, p[3]!, p[4]!, p[5]!);
    g.fillStyle(num(UI.shine), 0.35);
    g.fillTriangle(p[0]! * 0.5, p[1]! * 0.5, p[2]! * 0.5, p[3]! * 0.5, p[4]! * 0.5, p[5]! * 0.5);
  }
  g.lineStyle(1, fill ? num(UI.outline) : color, 1);
  g.strokeTriangle(p[0]!, p[1]!, p[2]!, p[3]!, p[4]!, p[5]!);
}

/** Dance-off: hit the arrows as they reach the line. 30 seconds; combos add a bonus. */
export class DanceScene extends Minigame {
  readonly title = 'DANCE-OFF';
  readonly howTo =
    'Hit the arrows as they cross the line.\nIt starts easy and gets faster. Two arrows at once? Hit both!\nArrow keys / D F J K, or the big buttons below.';
  private notes: Note[] = [];
  private start = 0;
  private score = 0;
  private combo = 0;
  private best = 0;
  private hits = 0;
  private scoreText!: Phaser.GameObjects.Text;
  private feedback!: Phaser.GameObjects.Text;
  private dancer!: Phaser.GameObjects.Image;
  private targets: Phaser.GameObjects.Graphics[] = [];

  constructor() {
    super(sceneKey('dance'));
  }

  override buttons() {
    return [
      { id: '0', label: '←', name: 'Left' },
      { id: '1', label: '↓', name: 'Down' },
      { id: '2', label: '↑', name: 'Up' },
      { id: '3', label: '→', name: 'Right' },
    ];
  }

  override button(id: string, down: boolean) {
    if (down) this.press(Number(id));
  }

  private clock() {
    return this.time.now / 1000 - this.start;
  }

  protected build() {
    this.cameras.main.setBackgroundColor(T.bg);
    const floor = this.add.graphics();
    for (let y = 0; y < VH; y += 16)
      for (let x = 0; x < VW; x += 16) {
        floor.fillStyle(num(T.tiles[((x + y) / 16) % 2]!), 1);
        floor.fillRect(x, y, 16, 16);
      }
    const lanes = this.add.graphics();
    LANE_X.forEach((x) => {
      lanes.fillStyle(num(T.lane), 0.55);
      lanes.fillRect(x - 11, 0, 22, VH);
    });
    lanes.lineStyle(1, num(T.line), 0.5);
    lanes.lineBetween(70, HIT_Y, 196, HIT_Y);
    this.targets = LANE_X.map((x, i) => {
      const g = this.add.graphics({ x, y: HIT_Y });
      arrow(g, i, LANE_COLORS[i]!, false);
      return g;
    });

    this.heroTextures();
    this.dancer = this.add.image(36, 120, 'mg-hero-down-0').setScale(2).setOrigin(0.5, 1);
    this.scoreText = this.hud(4, 4);
    this.feedback = this.add
      .text(133, 96, '', { ...TEXT, fontSize: '10px' })
      .setOrigin(0.5)
      .setDepth(800)
      .setResolution(4);
    this.updateHud();

    const kb = this.input.keyboard!;
    const bind = (keys: string[], lane: number) =>
      keys.forEach((k) => kb.on(`keydown-${k}`, () => this.press(lane)));
    bind(['LEFT', 'D'], 0);
    bind(['DOWN', 'F'], 1);
    bind(['UP', 'J'], 2);
    bind(['RIGHT', 'K'], 3);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.phase !== 'play' || p.worldY < 60) return;
      const lane = LANE_X.findIndex((x) => Math.abs(p.worldX - x) <= 14);
      if (lane >= 0) this.press(lane);
    });
  }

  protected begin() {
    this.start = this.time.now / 1000;
    // Three parts: a warm-up on the beat, then off-beats, then fast with two-arrow chords.
    const rnd = new Phaser.Math.RandomDataGenerator([String(Date.now())]);
    let last = -1;
    const add = (lane: number, t: number) => {
      const g = this.add.graphics({ x: LANE_X[lane]!, y: -10 });
      arrow(g, lane, LANE_COLORS[lane]!, true);
      this.notes.push({ lane, t, travel: travelS(t), sprite: g, done: false });
    };
    for (let t = 2; t < LENGTH_S; t += BEAT / 2) {
      const onBeat = Math.round((t - 2) / (BEAT / 2)) % 2 === 0;
      const part = t < 15 ? 0 : t < 30 ? 1 : 2;
      const offChance = [0, 0.35, 0.65][part]!;
      const skipOn = [0.3, 0.12, 0.05][part]!;
      if (!onBeat && rnd.frac() > offChance) continue;
      if (onBeat && rnd.frac() < skipOn) continue;
      let lane = rnd.between(0, 3);
      if (lane === last && rnd.frac() > 0.4) lane = (lane + 1) % 4;
      last = lane;
      add(lane, t);
      if (part === 2 && onBeat && rnd.frac() < 0.22) add((lane + 2) % 4, t); // chord
    }
  }

  private press(lane: number) {
    if (this.phase !== 'play') return;
    const now = this.clock();
    const t = this.targets[lane]!;
    t.setScale(1.3);
    this.tweens.add({ targets: t, scale: 1, duration: 120 });
    const n = this.notes.find((x) => !x.done && x.lane === lane && Math.abs(x.t - now) <= GOOD);
    if (!n) {
      this.combo = 0; // mashing breaks your combo
      this.updateHud();
      return;
    }
    n.done = true;
    n.sprite.destroy();
    const perfect = Math.abs(n.t - now) <= PERFECT;
    this.combo++;
    this.hits++;
    this.best = Math.max(this.best, this.combo);
    this.score += (perfect ? 50 : 25) + Math.min(this.combo, 20);
    this.say(perfect ? 'Perfect!' : 'Good', perfect ? UI.great : UI.good);
    chip.sfx('hit');
    this.dancer.setTexture(
      `mg-hero-${['left', 'down', 'up', 'right'][lane]}-${1 + (this.hits % 2)}`,
    );
    this.tweens.add({ targets: this.dancer, y: 116, duration: 80, yoyo: true });
    this.updateHud();
  }

  private say(msg: string, color: string) {
    this.feedback.setText(msg).setColor(color).setAlpha(1);
    this.tweens.killTweensOf(this.feedback);
    this.tweens.add({ targets: this.feedback, alpha: 0, delay: 250, duration: 300 });
  }

  private updateHud() {
    this.scoreText.setText(`Score ${this.score}\nCombo ${this.combo}`);
  }

  override update() {
    if (this.phase !== 'play') return;
    const now = this.clock();
    for (const n of this.notes) {
      if (n.done) continue;
      const y = HIT_Y - ((n.t - now) / n.travel) * (HIT_Y + 10);
      n.sprite.y = y;
      if (now - n.t > GOOD) {
        n.done = true;
        n.sprite.destroy();
        this.combo = 0;
        this.say('Miss', UI.bad);
        chip.sfx('miss');
        this.updateHud();
      }
    }
    if (now > LENGTH_S + 1) {
      const total = this.notes.length;
      this.finish(this.score, `Hit ${this.hits} of ${total} · best combo ${this.best}`);
    }
  }
}
