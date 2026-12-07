import * as Phaser from 'phaser';
import { chip } from '../audio';
import { GAME_THEME, num, UI } from '../theme';

const T = GAME_THEME.cornhole;
import { Minigame, TEXT, VH, VW, sceneKey } from './base';

const BAGS = 8;
const FROM = { x: VW / 2, y: 146 };
const BOARD = { x: VW / 2 - 20, y: 18, w: 40, h: 64 };
const HOLE = { x: VW / 2, y: 32, r: 6 };

/** aim → (tap) → ready → (press) → charging → (release) → flying */
type Step = 'aim' | 'ready' | 'charging' | 'flying';
/** Seconds to fill the meter; holding past full lets it drop back (don't overcook it). */
const FILL_S = 1.1;

/** Cornhole: tap to lock the aim, hold to charge, release to throw. Hole = 3, board = 1. */
export class CornholeScene extends Minigame {
  readonly title = 'CORNHOLE';
  readonly howTo =
    'Tap / Space to lock your aim.\nThen HOLD to power up and let go to throw.\n8 bags. Hole = 3 pts, board = 1 pt.';
  private step: Step = 'aim';
  private angle = 0;
  private power = 0;
  private t0 = 0;
  private bag = 0;
  private score = 0;
  private aimLine!: Phaser.GameObjects.Graphics;
  private powerBar!: Phaser.GameObjects.Rectangle;
  private powerBox!: Phaser.GameObjects.Container;
  private hudText!: Phaser.GameObjects.Text;
  private msg!: Phaser.GameObjects.Text;

  constructor() {
    super(sceneKey('cornhole'));
  }

  protected build() {
    this.cameras.main.setBackgroundColor(T.grass);
    const g = this.add.graphics();
    g.fillStyle(num(T.fleck), 1);
    for (let i = 0; i < 60; i++) g.fillRect((i * 71) % VW, (i * 43) % VH, 2, 1);
    // board, slightly tilted look
    g.fillStyle(num(T.boardEdge), 1).fillRect(BOARD.x - 1, BOARD.y + 2, BOARD.w + 2, BOARD.h);
    g.fillStyle(num(T.board), 1).fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
    g.fillStyle(num(T.band), 1).fillRect(BOARD.x, BOARD.y, BOARD.w, 8);
    g.fillStyle(num(T.hole), 1).fillCircle(HOLE.x, HOLE.y, HOLE.r);
    this.heroTextures();
    this.add.image(FROM.x, VH, 'mg-hero-up-0').setOrigin(0.5, 1).setScale(1.25);
    this.aimLine = this.add.graphics();
    const bg = this.add
      .rectangle(0, 0, 8, 50, num(UI.panel), 0.8)
      .setOrigin(0, 1)
      .setStrokeStyle(1, num(UI.border));
    // Full height; the fill is shown by scaling (a 0px-tall shape can't be resized).
    this.powerBar = this.add.rectangle(1, -1, 6, 48, num(T.power)).setOrigin(0, 1).setScale(1, 0);
    this.powerBox = this.add.container(206, 140, [bg, this.powerBar]).setVisible(false);
    this.hudText = this.hud(4, 4);
    this.msg = this.add
      .text(VW / 2, 100, '', { ...TEXT, fontSize: '10px' })
      .setOrigin(0.5)
      .setResolution(4)
      .setDepth(800);
    this.input.on('pointerdown', () => this.press());
    this.input.on('pointerup', () => this.release());
    this.input.on('pointerupoutside', () => this.release());
    const kb = this.input.keyboard!;
    kb.on('keydown-SPACE', (e: KeyboardEvent) => !e.repeat && this.press());
    kb.on('keyup-SPACE', () => this.release());
    this.updateHud();
  }

  protected begin() {
    this.next();
  }

  private next() {
    this.step = 'aim';
    this.t0 = this.time.now;
    this.powerBox.setVisible(false);
  }

  private updateHud() {
    this.hudText.setText(`Bag ${Math.min(this.bag + 1, BAGS)}/${BAGS}\nScore ${this.score}`);
  }

  private press() {
    if (this.phase !== 'play') return;
    if (this.step === 'aim') {
      this.step = 'ready';
      this.power = 0;
      this.powerBar.setScale(1, 0);
      this.powerBox.setVisible(true);
      this.say('Hold to power up!');
      chip.sfx('blip');
    } else if (this.step === 'ready') {
      this.step = 'charging';
      this.t0 = this.time.now;
    }
  }

  private release() {
    if (this.phase === 'play' && this.step === 'charging') this.throw();
  }

  private throw() {
    this.step = 'flying';
    chip.sfx('throw');
    const dist = 40 + this.power * 110 + Phaser.Math.FloatBetween(-3, 3);
    const a = this.angle + Phaser.Math.FloatBetween(-0.015, 0.015);
    const tx = FROM.x + Math.sin(a) * dist;
    const ty = FROM.y - Math.cos(a) * dist;
    const bag = this.add
      .rectangle(FROM.x, FROM.y - 14, 6, 6, num(T.bag))
      .setStrokeStyle(1, num(UI.outline));
    this.aimLine.clear();
    this.tweens.add({ targets: bag, x: tx, y: ty, duration: 600, ease: 'Sine.out' });
    this.tweens.add({ targets: bag, scale: 1.8, duration: 300, yoyo: true, ease: 'Sine.out' });
    this.time.delayedCall(620, () => {
      const inHole = Phaser.Math.Distance.Between(tx, ty, HOLE.x, HOLE.y) <= HOLE.r;
      const onBoard =
        tx >= BOARD.x && tx <= BOARD.x + BOARD.w && ty >= BOARD.y && ty <= BOARD.y + BOARD.h;
      const pts = inHole ? 3 : onBoard ? 1 : 0;
      if (inHole) {
        bag.destroy();
        chip.sfx('success');
      } else {
        chip.sfx(onBoard ? 'hit' : 'miss');
        bag.setAlpha(0.8);
      }
      this.say(inHole ? 'In the hole! +3' : onBoard ? 'On the board +1' : 'Missed');
      this.score += pts;
      this.bag++;
      this.updateHud();
      if (this.bag >= BAGS) this.time.delayedCall(600, () => this.finish(this.score));
      else this.time.delayedCall(500, () => this.next());
    });
  }

  private say(m: string) {
    this.msg.setText(m).setAlpha(1);
    this.tweens.killTweensOf(this.msg);
    this.tweens.add({ targets: this.msg, alpha: 0, delay: 500, duration: 300 });
  }

  override update() {
    if (this.phase !== 'play') return;
    const t = (this.time.now - this.t0) / 1000;
    if (this.step === 'aim') this.angle = Math.sin(t * 2.2) * 0.42;
    if (this.step === 'charging') {
      // Fills steadily while held; past full it falls back, then climbs again.
      const f = (t / FILL_S) % 2;
      this.power = f <= 1 ? f : 2 - f;
      this.powerBar.setScale(1, this.power);
    }
    if (this.step !== 'flying') {
      this.aimLine.clear();
      this.aimLine.lineStyle(1, num(T.aim), 0.85);
      const len = 30;
      this.aimLine.lineBetween(
        FROM.x,
        FROM.y - 14,
        FROM.x + Math.sin(this.angle) * len,
        FROM.y - 14 - Math.cos(this.angle) * len,
      );
    }
  }
}
