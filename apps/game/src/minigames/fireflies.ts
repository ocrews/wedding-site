import * as Phaser from 'phaser';
import type { Dir } from '../art';
import { chip } from '../audio';
import { GAME_THEME, num } from '../theme';

const T = GAME_THEME.fireflies;
import { Minigame, TEXT, VH, VW, sceneKey } from './base';

const LENGTH_S = 45;
const ALIVE = 10;
const SPEED = 72;
const CATCH_R = 11;

interface Fly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  glow: Phaser.GameObjects.Arc;
  dot: Phaser.GameObjects.Rectangle;
}

/** Fireflies: night falls in the meadow. Walk into fireflies to catch them. 45 seconds. */
export class FirefliesScene extends Minigame {
  readonly title = 'FIREFLIES';
  readonly howTo =
    'Walk into fireflies to catch them.\nArrow keys / WASD, or hold a finger where you want to go.';
  private start = 0;
  private caught = 0;
  private flies: Fly[] = [];
  private hero!: Phaser.GameObjects.Image;
  private hp = { x: VW / 2, y: VH / 2 + 20 };
  private facing: Dir = 'down';
  private stepT = 0;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private hudText!: Phaser.GameObjects.Text;
  /** Where a held finger/mouse wants to go (null when nothing is held). */
  private target: { x: number; y: number } | null = null;

  constructor() {
    super(sceneKey('fireflies'));
  }

  protected build() {
    this.cameras.main.setBackgroundColor(T.sky);
    const g = this.add.graphics();
    for (let i = 0; i < 140; i++) {
      g.fillStyle(num(T.grass[i % 3]!), 1);
      g.fillRect((i * 97) % VW, (i * 61) % VH, 2, 2);
    }
    g.fillStyle(num(T.star), 0.8);
    for (let i = 0; i < 14; i++) g.fillRect((i * 131) % VW, (i * 29) % 30, 1, 1);
    this.heroTextures();
    this.hero = this.add
      .image(this.hp.x, this.hp.y, 'mg-hero-down-0')
      .setOrigin(0.5, 1)
      .setDepth(50);
    this.hudText = this.hud(4, 4);
    const aim = (p: Phaser.Input.Pointer) => {
      if (this.phase === 'play' && p.isDown) this.target = { x: p.worldX, y: p.worldY };
    };
    this.input.on('pointerdown', aim);
    this.input.on('pointermove', aim);
    const release = () => (this.target = null);
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.input.on('gameout', release);
    this.keys = this.input.keyboard!.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D') as Record<
      string,
      Phaser.Input.Keyboard.Key
    >;
  }

  protected begin() {
    this.start = this.time.now;
    for (let i = 0; i < ALIVE; i++) this.spawn();
  }

  private spawn() {
    const pick = () => ({ x: Phaser.Math.Between(8, VW - 8), y: Phaser.Math.Between(24, VH - 8) });
    let { x, y } = pick();
    for (
      let i = 0;
      i < 20 && Phaser.Math.Distance.Between(x, y, this.hp.x, this.hp.y - 10) < 40;
      i++
    )
      ({ x, y } = pick());
    const glow = this.add.circle(x, y, 5, num(T.glow), 0.25).setDepth(40);
    const dot = this.add.rectangle(x, y, 2, 2, num(T.fly)).setDepth(41);
    const a = Math.random() * Math.PI * 2;
    this.flies.push({
      x,
      y,
      vx: Math.cos(a) * 14,
      vy: Math.sin(a) * 14,
      phase: Math.random() * 6,
      glow,
      dot,
    });
  }

  override update(_t: number, dtMs: number) {
    if (this.phase !== 'play') return;
    const dt = Math.min(dtMs, 50) / 1000;
    const left = Math.max(0, LENGTH_S - (this.time.now - this.start) / 1000);
    this.hudText.setText(`${Math.ceil(left)}s   Caught ${this.caught}`);
    if (left <= 0) {
      this.finish(this.caught, `You filled your jar with ${this.caught} fireflies!`);
      return;
    }

    // movement: keys, or toward a held pointer
    const k = this.keys;
    let dx = (k.RIGHT!.isDown || k.D!.isDown ? 1 : 0) - (k.LEFT!.isDown || k.A!.isDown ? 1 : 0);
    let dy = (k.DOWN!.isDown || k.S!.isDown ? 1 : 0) - (k.UP!.isDown || k.W!.isDown ? 1 : 0);
    const t = this.target;
    if (t && !dx && !dy) {
      const tx = t.x - this.hp.x;
      const ty = t.y - (this.hp.y - 10);
      if (Math.hypot(tx, ty) > 4) {
        dx = tx;
        dy = ty;
      }
    }
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      this.hp.x = Phaser.Math.Clamp(this.hp.x + (dx / len) * SPEED * dt, 8, VW - 8);
      this.hp.y = Phaser.Math.Clamp(this.hp.y + (dy / len) * SPEED * dt, 30, VH);
      this.facing =
        Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      this.stepT += dt;
    }
    const frame = len > 0 ? 1 + (Math.floor(this.stepT * 8) % 2) : 0;
    this.hero.setTexture(`mg-hero-${this.facing}-${frame}`).setPosition(this.hp.x, this.hp.y);

    // fireflies drift and blink; catch the ones you touch
    const cx = this.hp.x;
    const cy = this.hp.y - 12;
    for (const f of [...this.flies]) {
      f.phase += dt;
      f.vx += Phaser.Math.FloatBetween(-30, 30) * dt;
      f.vy += Phaser.Math.FloatBetween(-30, 30) * dt;
      const sp = Math.hypot(f.vx, f.vy);
      if (sp > 22) {
        f.vx *= 22 / sp;
        f.vy *= 22 / sp;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 6 || f.x > VW - 6) f.vx *= -1;
      if (f.y < 22 || f.y > VH - 6) f.vy *= -1;
      const lit = (Math.sin(f.phase * 2.4) + 1) / 2;
      f.glow
        .setPosition(f.x, f.y)
        .setAlpha(0.1 + lit * 0.3)
        .setRadius(3 + lit * 3);
      f.dot.setPosition(f.x, f.y).setAlpha(0.4 + lit * 0.6);
      if (Phaser.Math.Distance.Between(f.x, f.y, cx, cy) <= CATCH_R) {
        this.caught++;
        chip.sfx('pickup');
        const spark = this.add
          .text(f.x, f.y, '+1', { ...TEXT, color: T.glow })
          .setOrigin(0.5)
          .setResolution(4);
        this.tweens.add({
          targets: spark,
          y: f.y - 10,
          alpha: 0,
          duration: 500,
          onComplete: () => spark.destroy(),
        });
        f.glow.destroy();
        f.dot.destroy();
        this.flies.splice(this.flies.indexOf(f), 1);
        this.time.delayedCall(400, () => this.phase === 'play' && this.spawn());
      }
    }
  }
}
