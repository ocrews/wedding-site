import * as Phaser from 'phaser';
import { chip } from '../audio';
import { GAME_THEME, num, UI } from '../theme';

const T = GAME_THEME.fishing;
import { Minigame, TEXT, VH, VW, sceneKey } from './base';

const LENGTH_S = 60;
const FISH = [
  { name: 'Sunfish', min: 1, max: 3, speed: 0.6, weight: 5, fight: 0 },
  { name: 'Perch', min: 2, max: 5, speed: 0.9, weight: 4, fight: 0.15 },
  { name: 'Bass', min: 4, max: 9, speed: 1.3, weight: 3, fight: 0.35 },
  { name: 'Catfish', min: 8, max: 18, speed: 1.7, weight: 1, fight: 0.55 },
] as const;

// Reel bar (vertical, right side)
const BAR_X = 212;
const BAR_Y = 30;
const BAR_H = 100;
const ZONE_H = 28;
/** Reel feel, in bar-heights per second: rise while holding, sink when not; EASE = smoothing. */
const REEL_UP = 0.75;
const REEL_DOWN = 0.55;
const REEL_EASE = 5;

/**
 * One frame of the reel zone (0 = top of the bar, 1 = bottom). Holding glides it up, letting go
 * eases it down; velocity is smoothed so taps nudge instead of jump. Pure, so it's unit-tested.
 */
/**
 * Line tension: it builds while you reel up (hold) as the fish pulls down below your zone, faster
 * during a dash, and eases off otherwise. At 1 the line snaps. Pure (unit-tested).
 */
export function stepTension(
  tension: number,
  holding: boolean,
  fishBelow: boolean,
  dashing: boolean,
  dt: number,
) {
  const pull = holding && fishBelow ? (dashing ? 1.5 : 0.6) : -0.5;
  return Math.min(1, Math.max(0, tension + pull * dt));
}

export function stepReel(y: number, v: number, holding: boolean, dt: number) {
  const want = holding ? -REEL_UP : REEL_DOWN;
  let nv = v + (want - v) * Math.min(1, dt * REEL_EASE);
  const ny = Math.min(1, Math.max(0, y + nv * dt));
  if ((ny === 0 && nv < 0) || (ny === 1 && nv > 0)) nv = 0;
  return { y: ny, v: nv };
}

type State = 'ready' | 'cast' | 'wait' | 'bite' | 'reel';

/** Fishing: cast, wait for the bite, then keep the fish inside the green zone. 60 seconds. */
export class FishingScene extends Minigame {
  readonly title = 'FISHING';
  readonly howTo =
    'Tap / Space to cast. When you see "!", tap fast.\nThen HOLD to raise the green zone, let go to lower it.\nKeep the fish inside it. Big fish pull: ease off or the line snaps.';
  private state: State = 'ready';
  private start = 0;
  private total = 0;
  private catches: string[] = [];
  private bobber!: Phaser.GameObjects.Arc;
  private line!: Phaser.GameObjects.Graphics;
  private bang!: Phaser.GameObjects.Text;
  private hudText!: Phaser.GameObjects.Text;
  private msg!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Container;
  private zone!: Phaser.GameObjects.Rectangle;
  private fishIcon!: Phaser.GameObjects.Rectangle;
  private meter!: Phaser.GameObjects.Rectangle;
  private holding = false;
  private timer: Phaser.Time.TimerEvent | null = null;
  // reel state
  private fish: (typeof FISH)[number] = FISH[0];
  private fishY = 0.5;
  private fishTarget = 0.5;
  private zoneY = 0.5;
  private zoneV = 0;
  private progress = 0.3;
  private tension = 0;
  private dashUntil = 0;
  private tensionBar!: Phaser.GameObjects.Rectangle;

  constructor() {
    super(sceneKey('fishing'));
  }

  protected build() {
    this.cameras.main.setBackgroundColor(T.water);
    const g = this.add.graphics();
    // shore + dock
    g.fillStyle(num(T.shore), 1).fillRect(0, 128, VW, 32);
    g.fillStyle(num(T.shoreEdge), 1).fillRect(0, 128, VW, 2);
    g.fillStyle(num(T.dock), 1).fillRect(28, 112, 28, 48);
    g.fillStyle(num(T.dockSeam), 1);
    for (let y = 114; y < VH; y += 6) g.fillRect(28, y, 28, 1);
    // ripples
    g.fillStyle(num(T.ripple), 0.6);
    for (let i = 0; i < 24; i++) g.fillRect((i * 53) % 200, 10 + ((i * 37) % 100), 6, 1);
    this.heroTextures();
    this.add.image(42, 124, 'mg-hero-up-0').setScale(1.5).setOrigin(0.5, 1);
    this.line = this.add.graphics();
    this.bobber = this.add
      .circle(42, 100, 3, num(T.bobber))
      .setStrokeStyle(1, num(UI.shine))
      .setVisible(false);
    this.bang = this.add
      .text(0, 0, '!', { ...TEXT, fontSize: '14px', color: UI.great })
      .setOrigin(0.5, 1)
      .setResolution(4)
      .setVisible(false);
    this.hudText = this.hud(4, 4);
    this.msg = this.add
      .text(VW / 2, 148, '', TEXT)
      .setOrigin(0.5)
      .setResolution(4)
      .setDepth(800);

    const frame = this.add
      .rectangle(0, 0, 12, BAR_H, num(UI.panel), 0.8)
      .setOrigin(0.5, 0)
      .setStrokeStyle(1, num(UI.border));
    this.zone = this.add.rectangle(0, 0, 10, ZONE_H, num(T.zone), 0.55).setOrigin(0.5, 0.5);
    this.fishIcon = this.add.rectangle(0, 0, 8, 5, num(T.fish)).setStrokeStyle(1, num(UI.outline));
    const meterBg = this.add.rectangle(10, BAR_H, 3, BAR_H, num(UI.panel)).setOrigin(0, 1);
    this.meter = this.add.rectangle(10, BAR_H, 3, BAR_H, num(T.zone)).setOrigin(0, 1);
    // line tension: a short bar under the reel; red means ease off or it snaps
    const tensionBg = this.add.rectangle(-20, BAR_H + 6, 40, 3, num(UI.panel)).setOrigin(0, 0.5);
    this.tensionBar = this.add.rectangle(-20, BAR_H + 6, 1, 3, 0xe8b84a).setOrigin(0, 0.5);
    const tensionLabel = this.add
      .text(0, BAR_H + 9, 'line', { ...TEXT, fontSize: '6px' })
      .setOrigin(0.5, 0)
      .setResolution(4);
    this.bar = this.add
      .container(BAR_X, BAR_Y, [
        frame,
        this.zone,
        this.fishIcon,
        meterBg,
        this.meter,
        tensionBg,
        this.tensionBar,
        tensionLabel,
      ])
      .setVisible(false);

    const press = () => this.press();
    this.input.on('pointerdown', () => {
      this.holding = true;
      press();
    });
    const letGo = () => (this.holding = false);
    this.input.on('pointerup', letGo);
    this.input.on('pointerupoutside', letGo);
    this.input.on('gameout', letGo);
    const kb = this.input.keyboard!;
    kb.on('keydown-SPACE', () => {
      this.holding = true;
      press();
    });
    kb.on('keyup-SPACE', () => (this.holding = false));
  }

  protected begin() {
    this.start = this.time.now;
    this.setState('ready');
  }

  private left() {
    return Math.max(0, LENGTH_S - (this.time.now - this.start) / 1000);
  }

  private setState(s: State, message?: string) {
    this.state = s;
    this.timer?.remove();
    this.timer = null;
    this.bang.setVisible(false);
    this.bar.setVisible(s === 'reel');
    if (s === 'ready') {
      this.bobber.setVisible(false);
      this.line.clear();
      this.msg.setText(message ? `${message} Tap to cast.` : 'Tap to cast');
    }
  }

  private press() {
    if (this.phase !== 'play') return;
    if (this.state === 'ready') {
      this.state = 'cast';
      chip.sfx('throw');
      const tx = Phaser.Math.Between(70, 180);
      const ty = Phaser.Math.Between(24, 90);
      this.bobber.setPosition(42, 100).setVisible(true);
      this.msg.setText('');
      this.tweens.add({
        targets: this.bobber,
        x: tx,
        y: ty,
        duration: 500,
        ease: 'Quad.out',
        onComplete: () => {
          chip.sfx('splash');
          this.state = 'wait';
          this.msg.setText('Wait for it…');
          this.timer = this.time.delayedCall(Phaser.Math.Between(1200, 3500), () => this.bite());
        },
      });
    } else if (this.state === 'wait') {
      chip.sfx('miss');
      this.setState('ready', 'Too early!');
    } else if (this.state === 'bite') {
      this.hook();
    }
  }

  private bite() {
    this.state = 'bite';
    chip.sfx('blip');
    this.bang.setPosition(this.bobber.x, this.bobber.y - 4).setVisible(true);
    this.tweens.add({
      targets: this.bobber,
      y: this.bobber.y + 2,
      duration: 80,
      yoyo: true,
      repeat: 3,
    });
    this.msg.setText('Tap!');
    this.timer = this.time.delayedCall(800, () => {
      chip.sfx('miss');
      this.setState('ready', 'Too slow, it got away.');
    });
  }

  private hook() {
    const weights = FISH.reduce((a, f) => a + f.weight, 0);
    let r = Math.random() * weights;
    this.fish = FISH.find((f) => (r -= f.weight) < 0) ?? FISH[0];
    this.fishY = 0.5;
    this.fishTarget = Math.random();
    this.zoneY = 0.5;
    this.zoneV = 0;
    this.progress = 0.3;
    this.tension = 0;
    this.dashUntil = 0;
    this.setState('reel');
    this.msg.setText('Hold to raise the zone!');
  }

  override update(_t: number, dtMs: number) {
    if (this.phase !== 'play') return;
    const dt = Math.min(dtMs, 50) / 1000;
    const left = this.left();
    this.hudText.setText(`${Math.ceil(left)}s   ${this.total} lb`);
    this.line.clear();
    if (this.bobber.visible) {
      this.line.lineStyle(1, num(T.line), 0.7);
      this.line.lineBetween(46, 96, this.bobber.x, this.bobber.y);
    }
    if (left <= 0 && this.state !== 'reel') {
      this.finish(
        this.total,
        this.catches.length ? `Caught: ${this.catches.join(', ')}` : 'No bites this time!',
      );
      return;
    }
    if (this.state !== 'reel') return;

    // fish darts between random targets; faster fish move more; fighters make sudden dashes down
    const now = this.time.now;
    const dashing = now < this.dashUntil;
    if (!dashing && Math.random() < dt * this.fish.fight) {
      this.dashUntil = now + 600;
      this.fishTarget = Math.min(1, this.fishY + 0.35 + Math.random() * 0.3);
      this.msg.setText(`The ${this.fish.name.toLowerCase()} pulls! Ease off!`);
    } else if (
      !dashing &&
      (Math.abs(this.fishY - this.fishTarget) < 0.03 || Math.random() < dt * this.fish.speed)
    )
      this.fishTarget = Math.random();
    this.fishY +=
      Math.sign(this.fishTarget - this.fishY) *
      Math.min(
        Math.abs(this.fishTarget - this.fishY),
        dt * 0.6 * this.fish.speed * (dashing ? 3 : 1),
      );
    // zone: hold to rise (0 = top), let go to sink
    // Hold: glide up at a steady speed. Let go: ease back down. Speed changes are smoothed, so a
    // quick tap is a small nudge, never a jump.
    ({ y: this.zoneY, v: this.zoneV } = stepReel(this.zoneY, this.zoneV, this.holding, dt));

    const half = ZONE_H / 2 / BAR_H;
    const zy = half + this.zoneY * (1 - 2 * half);
    const inZone = Math.abs(this.fishY - zy) <= half;
    this.progress += (inZone ? 0.4 : dashing ? -0.4 : -0.28) * dt;
    this.tension = stepTension(this.tension, this.holding, this.fishY > zy + half, dashing, dt);
    this.tensionBar
      ?.setDisplaySize(Math.max(0.01, this.tension) * 40, 3)
      .setFillStyle(this.tension > 0.7 ? 0xd9534f : 0xe8b84a);
    if (this.tension >= 1) {
      chip.sfx('fail');
      this.setState('ready', 'Snap! The line broke. Ease off when it pulls.');
      return;
    }
    this.zone.setY(zy * BAR_H).setFillStyle(inZone ? num(T.zone) : num(T.zoneOff), 0.55);
    this.fishIcon.setY(this.fishY * BAR_H);
    this.meter.setDisplaySize(3, Phaser.Math.Clamp(this.progress, 0, 1) * BAR_H);

    if (this.progress >= 1) {
      const lb = Phaser.Math.Between(this.fish.min, this.fish.max);
      this.total += lb;
      this.catches.push(`${this.fish.name} ${lb}lb`);
      chip.sfx('pickup');
      this.setState('ready', `Caught a ${this.fish.name}! (${lb} lb)`);
    } else if (this.progress <= 0) {
      chip.sfx('fail');
      this.setState('ready', `The ${this.fish.name.toLowerCase()} got away.`);
    }
  }
}
