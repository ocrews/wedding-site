import * as Phaser from 'phaser';
import type { AvatarLook } from '@wedding/schema/avatar';
import * as art from '../art';
import { chip } from '../audio';
import { num, UI } from '../theme';

export interface MinigameData {
  look: AvatarLook;
  /** Final score, or null if the player quit. */
  onDone: (score: number | null) => void;
  reducedMotion: boolean;
}

export interface MinigameButton {
  id: string;
  label: string;
  /** Accessible name. */
  name: string;
}

/** Every minigame is laid out on a 240×160 virtual screen, scaled to fit. */
import type { SceneGameId } from '@wedding/schema/game';

/** Phaser scene key for a minigame. */
export const sceneKey = (id: SceneGameId) => `mg-${id}`;

/** Height the page's minigame button row takes (keep in sync with game-view.tsx). */
export const BUTTON_ROW_PX = 104;

export const VW = 240;
export const VH = 160;

export const TEXT: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'ui-monospace, Menlo, monospace',
  fontSize: '8px',
  color: UI.text,
  stroke: UI.outline,
  strokeThickness: 2,
  align: 'center',
};

/** Draw pixel art into a texture (via a scratch canvas: outline() reads pixels back). */
export function pixelTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (c: art.Ctx) => void,
) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const t = tmp.getContext('2d', { willReadFrequently: true })!;
  t.imageSmoothingEnabled = false;
  draw(t);
  const tex = scene.textures.createCanvas(key, w, h)!;
  tex.getContext().drawImage(tmp, 0, 0);
  tex.refresh();
  return key;
}

/**
 * Shared flow: intro card → play → score card → onDone. Subclasses implement `title`, `howTo`,
 * `build()` (static scene), `begin()` (start play) and call `finish(score)`.
 * Escape or the ✕ button quits without a score.
 */
export abstract class Minigame extends Phaser.Scene {
  protected d!: MinigameData;
  protected phase: 'intro' | 'play' | 'over' = 'intro';
  private card: Phaser.GameObjects.Container | null = null;
  private done = false;
  abstract readonly title: string;
  abstract readonly howTo: string;

  init(data: MinigameData) {
    this.d = data;
    this.phase = 'intro';
    this.done = false;
  }

  protected abstract build(): void;
  protected abstract begin(): void;

  /**
   * Big on-screen buttons the page shows under the game while this minigame runs (e.g. the
   * dance-off's arrows). Empty = none. `button(id, down)` receives presses and releases.
   */
  buttons(): readonly MinigameButton[] {
    return [];
  }
  button(_id: string, _down: boolean): void {}

  create() {
    const cam = this.cameras.main;
    const fit = () => {
      // Leave room at the bottom for the page's on-screen buttons, if this game has any.
      const reserve = this.buttons().length ? BUTTON_ROW_PX : 0;
      const { width, height } = this.scale.gameSize;
      const zoom = Math.max(1, Math.min(width / VW, (height - reserve) / VH));
      // Clip to the game's frame, so things entering from off-screen (e.g. falling arrows) don't
      // show in the empty space around it.
      const w = Math.floor(VW * zoom);
      const h = Math.floor(VH * zoom);
      cam.setViewport(
        Math.max(0, Math.floor((width - w) / 2)),
        Math.max(0, Math.floor((height - reserve - h) / 2)),
        w,
        h,
      );
      cam.setZoom(zoom);
      cam.centerOn(VW / 2, VH / 2);
    };
    fit();
    this.scale.on('resize', fit);
    this.events.once('shutdown', () => this.scale.off('resize', fit));
    cam.setRoundPixels(true);

    this.build();

    const quit = this.add
      .text(VW - 4, 3, '✕', { ...TEXT, fontSize: '10px' })
      .setOrigin(1, 0)
      .setDepth(1000)
      .setResolution(4)
      .setInteractive({ useHandCursor: true });
    quit.on(
      'pointerdown',
      (_p: unknown, _x: unknown, _y: unknown, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        this.exit(null);
      },
    );
    this.input.keyboard!.on('keydown-ESC', () => this.exit(null));
    // The page has text inputs; never swallow their keys.
    this.input.keyboard!.disableGlobalCapture();

    this.showCard(`${this.title}\n\n${this.howTo}\n\nTap or press Space to start`, () => {
      this.phase = 'play';
      chip.sfx('blip');
      this.begin();
    });
  }

  /** A centered message; the next tap/Space/Enter dismisses it. */
  protected showCard(message: string, then: () => void) {
    this.card?.destroy();
    const bg = this.add
      .rectangle(VW / 2, VH / 2, VW - 40, 96, num(UI.panel), 0.88)
      .setStrokeStyle(1, num(UI.border));
    const txt = this.add
      .text(VW / 2, VH / 2, message, { ...TEXT, wordWrap: { width: VW - 56 } })
      .setOrigin(0.5)
      .setResolution(4);
    const card = this.add.container(0, 0, [bg, txt]).setDepth(900);
    this.card = card;
    let armed = false;
    this.time.delayedCall(250, () => (armed = true));
    const go = () => {
      if (!armed || this.card !== card) return;
      this.input.off('pointerdown', go);
      this.input.keyboard!.off('keydown-SPACE', go);
      this.input.keyboard!.off('keydown-ENTER', go);
      card.destroy();
      this.card = null;
      then();
    };
    this.input.on('pointerdown', go);
    this.input.keyboard!.on('keydown-SPACE', go);
    this.input.keyboard!.on('keydown-ENTER', go);
  }

  protected finish(score: number, line = '') {
    if (this.phase === 'over') return;
    this.phase = 'over';
    chip.sfx('success');
    this.showCard(`${line ? `${line}\n\n` : ''}Score: ${score}\n\nTap to continue`, () =>
      this.exit(score),
    );
  }

  private exit(score: number | null) {
    if (this.done) return;
    this.done = true;
    this.d.onDone(score);
  }

  /** The player's character, drawn once per facing (keys `${prefix}-${dir}`). */
  protected heroTextures(prefix = 'mg-hero') {
    for (const dir of art.DIRS)
      for (const f of [0, 1, 2])
        pixelTexture(this, `${prefix}-${dir}-${f}`, art.CHAR_W, art.CHAR_H, (c) =>
          art.character(c, this.d.look, dir, f),
        );
  }

  protected hud(x: number, y: number, origin = 0) {
    return this.add.text(x, y, '', TEXT).setOrigin(origin, 0).setDepth(800).setResolution(4);
  }
}
