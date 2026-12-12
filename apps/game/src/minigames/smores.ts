import * as Phaser from 'phaser';
import { chip } from '../audio';
import { GAME_THEME, num, UI } from '../theme';
import { Minigame, TEXT, VH, VW, sceneKey } from './base';

const T = GAME_THEME.smores;

// ---- tuning (one place)
export const LENGTH_S = 60;
/** Seconds to toast from raw to the middle of golden at normal heat. */
const TOAST_S = 1.7;
/**
 * The golden window is narrow and it moves: as the fire shifts, the "just right" point slides up
 * and down the meter, so you watch both the marshmallow and the target. Widths are fractions of
 * the meter (0 = raw, 1 = on fire).
 */
export const GOLD_W = 0.11;
export const OK_W = 0.11;
/** Where the golden window is centred at time t (seconds). Stays between ~0.42 and ~0.84. */
export function goldCenter(t: number) {
  return 0.63 + 0.14 * Math.sin(t * 0.9) + 0.07 * Math.sin(t * 2.3 + 1.1);
}
/** Flare-ups: every FLARE_EVERY_S (±40%) the fire roars for FLARE_S and toasts FLARE_HEAT× faster. */
const FLARE_EVERY_S = 4.5;
const FLARE_S = 1.3;
const FLARE_HEAT = 1.8;

export type Verdict = 'raw' | 'toasty' | 'perfect' | 'burnt';

/** How done a marshmallow is after `dt` seconds (pure; unit-tested). */
export function stepToast(level: number, dt: number, roasting: boolean, heat: number) {
  if (!roasting) return level;
  return Math.min(1, level + (dt * heat * 0.63) / TOAST_S);
}

/** What pulling it out of the fire at `level` gets you, with the golden window centred at `c`. */
export function judge(level: number, c: number): Verdict {
  if (level >= 1) return 'burnt';
  const d = level - c;
  if (Math.abs(d) <= GOLD_W / 2) return 'perfect';
  if (Math.abs(d) <= GOLD_W / 2 + OK_W) return 'toasty';
  return d < 0 ? 'raw' : 'toasty';
}

/** Marshmallow colour for a toast level: white → gold → brown → char. */
function toastColor(level: number) {
  const stops: [number, string][] = [
    [0, T.raw],
    [0.45, '#f3dfb0'],
    [0.7, T.golden],
    [0.92, '#7a4a22'],
    [1, T.burnt],
  ];
  let i = 0;
  while (i < stops.length - 2 && level > stops[i + 1]![0]) i++;
  const [a, ca] = stops[i]!;
  const [b, cb] = stops[i + 1]!;
  const t = Phaser.Math.Clamp((level - a) / (b - a), 0, 1);
  const A = Phaser.Display.Color.HexStringToColor(ca);
  const B = Phaser.Display.Color.HexStringToColor(cb);
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(A, B, 100, t * 100);
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}

const FIRE = { x: 150, y: 128 };
const STICK_FROM = { x: 92, y: 118 };
const TIP_OUT = { x: 136, y: 86 };
const TIP_IN = { x: 146, y: 108 };
const PLATE = { x: 214, y: 140 };

/**
 * S'mores at the bonfire: HOLD to toast the marshmallow in the fire, LET GO to pull it out.
 * Out while the marker is in the gold band = a perfect s'more (+1). The fire keeps shifting, so
 * the gold band drifts along the meter; flare-ups toast faster. Too long and it catches fire.
 */
export class SmoresScene extends Minigame {
  readonly title = 'S’MORES';
  readonly howTo =
    'HOLD (finger, mouse or Space) to toast.\nLet go when the marker is in the gold band.\nThe fire shifts, so the gold band keeps moving!';
  private start = 0;
  private level = 0;
  private roasting = false;
  private perfect = 0;
  private made = 0;
  private heat = 1;
  private nextFlare = 0;
  private flareUntil = 0;
  private busyUntil = 0;
  private tip = { ...TIP_OUT };
  private fire!: Phaser.GameObjects.Graphics;
  private glow!: Phaser.GameObjects.Arc;
  private stick!: Phaser.GameObjects.Graphics;
  private mallow!: Phaser.GameObjects.Rectangle;
  private meter!: Phaser.GameObjects.Graphics;
  private hudText!: Phaser.GameObjects.Text;
  private msg!: Phaser.GameObjects.Text;
  private plate!: Phaser.GameObjects.Container;
  private sparks: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super(sceneKey('smores'));
  }

  protected build() {
    this.cameras.main.setBackgroundColor(T.sky);
    const g = this.add.graphics();
    g.fillStyle(num(T.star), 0.8);
    for (let i = 0; i < 16; i++) g.fillRect((i * 131) % VW, 4 + ((i * 29) % 40), 1, 1);
    g.fillStyle(num(T.ground), 1).fillRect(0, 96, VW, VH - 96);
    for (let i = 0; i < 90; i++) {
      g.fillStyle(num(T.grass[i % 2]!), 1);
      g.fillRect((i * 97) % VW, 98 + ((i * 61) % (VH - 100)), 2, 1);
    }
    // warm light on the ground
    this.glow = this.add.circle(FIRE.x, FIRE.y - 4, 46, num(T.glow), 0.12);
    // stone ring + logs
    g.fillStyle(num(T.stone), 1);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      g.fillEllipse(FIRE.x + Math.cos(a) * 20, FIRE.y + 4 + Math.sin(a) * 7, 8, 5);
    }
    g.fillStyle(num(T.log), 1).fillRect(FIRE.x - 16, FIRE.y + 2, 32, 5);
    g.fillStyle(num(T.logEnd), 1).fillRect(FIRE.x + 14, FIRE.y + 2, 3, 5);
    // a log bench for the hero
    g.fillStyle(num(T.log), 1).fillRect(56, 124, 40, 7);
    g.fillStyle(num(T.logEnd), 1).fillRect(56, 124, 3, 7);
    this.fire = this.add.graphics();
    this.heroTextures();
    this.add.image(76, 126, 'mg-hero-right-0').setOrigin(0.5, 1).setScale(1.25);
    this.stick = this.add.graphics().setDepth(10);
    this.mallow = this.add
      .rectangle(TIP_OUT.x, TIP_OUT.y, 7, 6, toastColor(0))
      .setStrokeStyle(1, num(UI.outline))
      .setDepth(11);
    // plate of finished s'mores
    this.add
      .ellipse(PLATE.x, PLATE.y + 4, 34, 8, num(T.raw), 0.85)
      .setStrokeStyle(1, num(UI.outline));
    this.plate = this.add.container(PLATE.x, PLATE.y);
    this.meter = this.add.graphics().setDepth(800);
    this.hudText = this.hud(4, 4);
    this.msg = this.add
      .text(VW / 2, 52, '', { ...TEXT, fontSize: '10px' })
      .setOrigin(0.5)
      .setResolution(4)
      .setDepth(800);

    this.input.on('pointerdown', () => this.hold(true));
    this.input.on('pointerup', () => this.hold(false));
    this.input.on('pointerupoutside', () => this.hold(false));
    const kb = this.input.keyboard!;
    kb.on('keydown-SPACE', (e: KeyboardEvent) => !e.repeat && this.hold(true));
    kb.on('keyup-SPACE', () => this.hold(false));
    this.drawFire(0);
    this.drawStick();
    this.updateHud();
  }

  protected begin() {
    this.start = this.time.now;
    this.nextFlare = this.time.now + this.flareGap();
    this.freshMallow();
  }

  private flareGap() {
    return FLARE_EVERY_S * 1000 * Phaser.Math.FloatBetween(0.6, 1.4);
  }

  private hold(down: boolean) {
    if (this.phase !== 'play' || this.time.now < this.busyUntil) {
      if (!down) this.roasting = false;
      return;
    }
    if (down === this.roasting) return;
    this.roasting = down;
    this.tweens.killTweensOf(this.tip);
    this.tweens.add({ targets: this.tip, ...(down ? TIP_IN : TIP_OUT), duration: 140 });
    if (!down) this.pullOut();
  }

  /** Seconds since the round began (drives the drifting golden window). */
  private clockS() {
    return this.start ? (this.time.now - this.start) / 1000 : 0;
  }

  private pullOut() {
    const v = judge(this.level, goldCenter(this.clockS()));
    if (v === 'burnt') return;
    if (v === 'raw') {
      if (this.level > 0.05) this.say('Not yet… keep toasting');
      return;
    }
    this.serve(v);
  }

  private serve(v: Exclude<Verdict, 'raw' | 'burnt'>) {
    this.made++;
    if (v === 'perfect') {
      this.perfect++;
      chip.sfx('success');
      this.say('Perfect! +1');
    } else {
      chip.sfx('hit');
      this.say(
        this.level < goldCenter(this.clockS()) ? 'Toasty (a bit pale)' : 'Toasty (a bit dark)',
      );
    }
    this.addSmore(this.level);
    this.busyUntil = this.time.now + 450;
    this.time.delayedCall(450, () => this.freshMallow());
    this.updateHud();
  }

  private burn() {
    this.level = 0;
    this.mallow.setFillStyle(toastColor(1));
    chip.sfx('fail');
    this.say('It caught fire! Blow it out…');
    this.roasting = false;
    this.tweens.killTweensOf(this.tip);
    this.tweens.add({ targets: this.tip, ...TIP_OUT, duration: 140 });
    this.busyUntil = this.time.now + 900;
    this.time.delayedCall(900, () => this.freshMallow());
  }

  private freshMallow() {
    this.level = 0;
    this.mallow.setFillStyle(toastColor(0)).setVisible(true);
  }

  /** Stack a finished s'more on the plate (perfect ones get a gold crumb on top). */
  private addSmore(level: number) {
    const n = this.plate.length;
    const x = ((n % 4) - 1.5) * 8;
    const y = -Math.floor(n / 4) * 6;
    const parts = [
      this.add.rectangle(x, y + 2, 7, 2, num(T.graham)),
      this.add.rectangle(x, y, 7, 2, num(T.choc)),
      this.add.rectangle(x, y - 2, 6, 2, toastColor(level)),
      this.add.rectangle(x, y - 4, 7, 2, num(T.grahamDark)),
    ];
    const s = this.add.container(0, 0, parts);
    this.plate.add(s);
    if (!this.d.reducedMotion) {
      s.setScale(0.2);
      this.tweens.add({ targets: s, scale: 1, duration: 220, ease: 'Back.out' });
    }
  }

  private updateHud() {
    const left =
      this.phase === 'play' && this.start
        ? LENGTH_S - (this.time.now - this.start) / 1000
        : LENGTH_S;
    this.hudText.setText(
      `Time ${Math.max(0, Math.ceil(left))}\nPerfect ${this.perfect}  ·  Made ${this.made}`,
    );
  }

  private say(m: string) {
    this.msg.setText(m).setAlpha(1);
    this.tweens.killTweensOf(this.msg);
    this.tweens.add({ targets: this.msg, alpha: 0, delay: 700, duration: 300 });
  }

  /** Flames sway slowly and grow with the heat (no flicker faster than the sway). */
  private drawFire(t: number) {
    const g = this.fire;
    g.clear();
    const calm = this.d.reducedMotion;
    const tall = 18 + (this.heat - 1) * 22;
    const tongues = [-9, -3, 3, 9];
    tongues.forEach((dx, i) => {
      const lean = (goldCenter(this.clockS()) - 0.63) * 30;
      const sway = (calm ? 0 : Math.sin(t * 2.4 + i * 1.7) * 2) + lean;
      const h = tall * (i === 1 || i === 2 ? 1 : 0.7) + (calm ? 0 : Math.sin(t * 3 + i) * 2);
      g.fillStyle(num(T.ember), 1);
      g.fillTriangle(
        FIRE.x + dx - 5,
        FIRE.y + 3,
        FIRE.x + dx + 5,
        FIRE.y + 3,
        FIRE.x + dx + sway,
        FIRE.y + 3 - h,
      );
      g.fillStyle(num(T.flame), 1);
      g.fillTriangle(
        FIRE.x + dx - 3,
        FIRE.y + 3,
        FIRE.x + dx + 3,
        FIRE.y + 3,
        FIRE.x + dx + sway * 0.6,
        FIRE.y + 3 - h * 0.62,
      );
    });
    g.fillStyle(num(T.flameCore), 1).fillEllipse(FIRE.x, FIRE.y + 1, 14, 5);
    this.glow.setRadius(42 + (this.heat - 1) * 30).setAlpha(0.1 + (this.heat - 1) * 0.12);
  }

  private drawStick() {
    const g = this.stick;
    g.clear();
    g.lineStyle(2, num(T.stick), 1);
    g.lineBetween(STICK_FROM.x, STICK_FROM.y, this.tip.x, this.tip.y);
    this.mallow.setPosition(this.tip.x + 3, this.tip.y - 1);
  }

  /** The toast meter: raw → toasty → golden (perfect) → toasty → fire. */
  private drawMeter() {
    const g = this.meter;
    const x = 20;
    const y = 146;
    const w = 120;
    g.clear();
    g.fillStyle(num(T.meter), 0.85).fillRect(x - 1, y - 1, w + 2, 8);
    const c = goldCenter(this.clockS());
    const okFrom = Math.max(0, c - GOLD_W / 2 - OK_W);
    const okTo = Math.min(0.97, c + GOLD_W / 2 + OK_W);
    g.fillStyle(num(T.ok), 0.7).fillRect(x + w * okFrom, y, w * (okTo - okFrom), 6);
    g.fillStyle(num(T.zone), 0.95).fillRect(x + w * (c - GOLD_W / 2), y, w * GOLD_W, 6);
    g.fillStyle(num(T.ember), 0.9).fillRect(x + w * 0.96, y, w * 0.04, 6);
    g.fillStyle(toastColor(this.level), 1).fillRect(x + w * this.level - 1, y - 3, 3, 12);
    g.lineStyle(1, num(UI.outline), 1).strokeRect(x + w * this.level - 1, y - 3, 3, 12);
  }

  private sparkle(dt: number) {
    if (this.d.reducedMotion) return;
    if (Math.random() < dt * (2 + this.heat * 3)) {
      const s = this.add
        .rectangle(FIRE.x + Phaser.Math.Between(-8, 8), FIRE.y - 6, 1, 1, num(T.flameCore))
        .setDepth(5);
      this.sparks.push(s);
      this.tweens.add({
        targets: s,
        y: s.y - Phaser.Math.Between(30, 60),
        x: s.x + Phaser.Math.Between(-10, 10),
        alpha: 0,
        duration: Phaser.Math.Between(900, 1600),
        onComplete: () => {
          s.destroy();
          this.sparks = this.sparks.filter((x) => x !== s);
        },
      });
    }
  }

  override update(time: number, deltaMs: number) {
    const t = time / 1000;
    const dt = Math.min(0.05, deltaMs / 1000);
    // Heat eases up during a flare-up and back down after (telegraphed by the flames).
    if (this.phase === 'play') {
      if (time >= this.nextFlare) {
        this.flareUntil = time + FLARE_S * 1000;
        this.nextFlare = this.flareUntil + this.flareGap();
        if (!this.roasting) this.say('Flare-up!');
      }
    }
    const want = time < this.flareUntil ? FLARE_HEAT : 1;
    this.heat += (want - this.heat) * Math.min(1, dt * 4);
    this.drawFire(t);
    this.sparkle(dt);
    this.drawStick();
    if (this.phase !== 'play') {
      this.drawMeter();
      return;
    }
    if (time >= this.busyUntil && this.roasting) {
      this.level = stepToast(this.level, dt, true, this.heat);
      this.mallow.setFillStyle(toastColor(this.level));
      if (this.level >= 1) this.burn();
    }
    this.drawMeter();
    this.updateHud();
    if ((time - this.start) / 1000 >= LENGTH_S) {
      this.roasting = false;
      this.finish(
        this.perfect,
        `${this.made} s’more${this.made === 1 ? '' : 's'} made, ${this.perfect} perfect`,
      );
    }
  }
}
