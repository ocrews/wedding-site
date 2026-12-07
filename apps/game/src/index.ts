/**
 * Top-down 8-bit RPG (ADR-0009). Lazy-loaded by apps/web on /play, only for signed-in households.
 * The game is just another API client; the plain site and RSVP form always work without it.
 * Rules: original art only (no book/film IP), no real coordinates or imagery in the map.
 */
import * as Phaser from 'phaser';
import type { AvatarLook } from '@wedding/schema/avatar';
import type { Outfit } from './art';
import { chip } from './audio';
import { PAL } from './theme';
import type { MinigameData } from './minigames/base';
import { CornholeScene } from './minigames/cornhole';
import { DanceScene } from './minigames/dance';
import { FirefliesScene } from './minigames/fireflies';
import { FishingScene } from './minigames/fishing';
import {
  type ControlState,
  type CoupleCharacter,
  type Emote,
  type OtherGuest,
  type SceneHooks,
  type WorldProgress,
  WorldScene,
} from './scene';
import type { MinigameId, Npc, Pickup, Topic } from './world';

export type {
  AvatarLook,
  ControlState,
  CoupleCharacter,
  Emote,
  MinigameId,
  Npc,
  OtherGuest,
  Outfit,
  Pickup,
  Topic,
  WorldProgress,
};
export { character, CHAR_H, CHAR_W, DIRS } from './art';
export { chip } from './audio';
export { NPCS } from './world';

export interface GameOptions {
  controls: ControlState;
  onTalk: (npc: Npc) => void;
  onHint: (npc: Npc | null) => void;
  onMove?: ((pos: { x: number; y: number }) => void) | undefined;
  onPickup?: ((p: Pickup) => void) | undefined;
  look: AvatarLook;
  outfit?: Outfit | undefined;
  couple?: CoupleCharacter[] | undefined;
  others?: OtherGuest[] | undefined;
  weddingMode?: boolean | undefined;
  progress?: WorldProgress | undefined;
}

export interface GameHandle {
  destroy(): void;
  /** Play a minigame over the world. Resolves with the score, or null if the player quit. */
  play(id: MinigameId): Promise<number | null>;
  setProgress(p: WorldProgress): void;
  emote(kind: Emote): void;
  /** The mushroom: colours drift slowly for about a minute (gentler with reduced motion). */
  trip(): void;
}

const MINIGAMES: Record<MinigameId, string> = {
  dance: 'mg-dance',
  fishing: 'mg-fishing',
  cornhole: 'mg-cornhole',
  fireflies: 'mg-fireflies',
};

export function startGame(parent: HTMLElement, opts: GameOptions): GameHandle {
  const hooks: SceneHooks = { ...opts };
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    pixelArt: true,
    roundPixels: true,
    backgroundColor: PAL.forest,
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    input: { keyboard: { target: window } },
  });
  game.scene.add('world', WorldScene, true, hooks);
  game.scene.add('mg-dance', DanceScene, false);
  game.scene.add('mg-fishing', FishingScene, false);
  game.scene.add('mg-cornhole', CornholeScene, false);
  game.scene.add('mg-fireflies', FirefliesScene, false);
  const world = () => game.scene.getScene('world') as WorldScene;
  const reduced =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tripFrame = 0;
  let playing: Promise<number | null> | null = null;

  return {
    destroy: () => {
      cancelAnimationFrame(tripFrame);
      game.destroy(true);
    },
    play(id) {
      if (playing) return playing;
      const key = MINIGAMES[id];
      playing = new Promise<number | null>((resolve) => {
        const data: MinigameData = {
          look: opts.look,
          reducedMotion: reduced,
          onDone: (score) => {
            game.scene.stop(key);
            game.scene.wake('world');
            playing = null;
            resolve(score);
          },
        };
        game.scene.sleep('world');
        game.scene.run(key, data);
      });
      return playing;
    },
    setProgress: (p) => world().setProgress(p),
    emote: (kind) => world().emote(kind),
    trip() {
      const canvas = parent.querySelector('canvas');
      if (!canvas) return;
      cancelAnimationFrame(tripFrame);
      const t0 = performance.now();
      const length = 60_000;
      const tick = (now: number) => {
        const t = now - t0;
        if (t >= length) {
          canvas.style.filter = '';
          return;
        }
        // Ease in and out; one slow loop through the hues (no flashing).
        const env = Math.sin((Math.PI * t) / length);
        const hue = (t / length) * 360 * (reduced ? 0.5 : 1);
        const sat = 1 + env * (reduced ? 0.3 : 0.8);
        canvas.style.filter = `hue-rotate(${(hue * env).toFixed(1)}deg) saturate(${sat.toFixed(2)})`;
        tripFrame = requestAnimationFrame(tick);
      };
      tripFrame = requestAnimationFrame(tick);
      chip.sfx('unlock');
    },
  };
}
