/**
 * Top-down 8-bit RPG (ADR-0009). Lazy-loaded by apps/web on /play, only for signed-in households.
 * The game is just another API client; the plain site and RSVP form always work without it.
 * Rules: original art only (no book/film IP), no real coordinates or imagery in the map.
 */
import * as Phaser from 'phaser';
import type { AvatarLook } from '@wedding/schema/avatar';
import type { Outfit } from './art';
import { chip } from './audio';
import { TRIP_MS, tripAmount } from './fx/melt';
import { PAL } from './theme';
import type { MinigameData } from './minigames/base';
import { MINIGAME_SCENES, sceneKey } from './minigames';
import type { Minigame, MinigameButton } from './minigames/base';
import {
  type ChickenEvent,
  type ControlState,
  type CoupleCharacter,
  type Emote,
  type GhostCharacter,
  type OtherGuest,
  type SceneHooks,
  type WorldProgress,
  WorldScene,
} from './scene';
import type { MinigameId, Npc, Pickup, Topic } from './world';

export type {
  AvatarLook,
  ChickenEvent,
  GhostCharacter,
  ControlState,
  CoupleCharacter,
  Emote,
  MinigameButton,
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
  /** Start in the tent instead of at the street (households that have RSVP'd). */
  startAt?: 'tent' | undefined;
  /** The two ghosts drifting around the grounds. */
  ghosts?: GhostCharacter[] | undefined;
  /** The pets' names (from admin). */
  petNames?: { dog?: string; cat?: string } | undefined;
  /** Chicken roundup: one home (send it to the API), or the rooster pecked. */
  onChicken?: ((e: ChickenEvent) => void) | undefined;
}

export interface GameHandle {
  destroy(): void;
  /** Play a minigame over the world. Resolves with the score, or null if the player quit. */
  play(id: MinigameId): Promise<number | null>;
  /** On-screen buttons a minigame wants the page to show while it runs. */
  buttons(id: MinigameId): readonly MinigameButton[];
  /** Forward a press/release of one of those buttons to the running minigame. */
  button(id: MinigameId, button: string, down: boolean): void;
  setProgress(p: WorldProgress): void;
  /** The food carried for the cat (a decoy id), if any. */
  carried(): string | null;
  /** The cat refused it: put it back where it was found. */
  dropCarried(): void;
  emote(kind: Emote): void;
  /** The mushroom: colours drift slowly for about a minute (gentler with reduced motion). */
  trip(): void;
}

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
  for (const [id, Scene] of Object.entries(MINIGAME_SCENES))
    game.scene.add(sceneKey(id as MinigameId), Scene, false);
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
      const key = sceneKey(id);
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
    buttons: (id) => (game.scene.getScene(sceneKey(id)) as Minigame).buttons(),
    button: (id, b, down) => (game.scene.getScene(sceneKey(id)) as Minigame).button(b, down),
    setProgress: (p) => world().setProgress(p),
    carried: () => world().carried(),
    dropCarried: () => world().dropCarried(),
    emote: (kind) => world().emote(kind),
    trip() {
      chip.sfx('unlock');
      if (world().trip(reduced)) return;
      // No WebGL: a slow CSS colour drift instead.
      const canvas = parent.querySelector('canvas');
      if (!canvas) return;
      cancelAnimationFrame(tripFrame);
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = now - t0;
        const a = tripAmount(t, reduced);
        if (t >= TRIP_MS) {
          canvas.style.filter = '';
          return;
        }
        canvas.style.filter = `hue-rotate(${(t / 40) % 360}deg) saturate(${(1 + a).toFixed(2)})`;
        tripFrame = requestAnimationFrame(tick);
      };
      tripFrame = requestAnimationFrame(tick);
    },
  };
}
