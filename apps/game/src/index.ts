/**
 * Top-down 8-bit RPG (ADR-0009). Lazy-loaded by apps/web on /play, only for signed-in households.
 * The game is just another API client; the plain site and RSVP form always work without it.
 * Rules: original art only (no book/film IP), no real coordinates or imagery in the map.
 */
import * as Phaser from 'phaser';
import type { AvatarLook } from '@wedding/schema/avatar';
import type { Outfit } from './art';
import {
  type ControlState,
  type CoupleCharacter,
  type OtherGuest,
  type SceneHooks,
  WorldScene,
} from './scene';
import type { Npc, Topic } from './world';

export type { AvatarLook, ControlState, CoupleCharacter, Npc, OtherGuest, Outfit, Topic };
export { character, CHAR_H, CHAR_W, DIRS } from './art';
export { NPCS } from './world';

export interface GameOptions {
  controls: ControlState;
  onTalk: (npc: Npc) => void;
  onHint: (npc: Npc | null) => void;
  onMove?: ((pos: { x: number; y: number }) => void) | undefined;
  look: AvatarLook;
  outfit?: Outfit | undefined;
  couple?: CoupleCharacter[] | undefined;
  others?: OtherGuest[] | undefined;
  weddingMode?: boolean | undefined;
}

export interface GameHandle {
  destroy(): void;
}

export function startGame(parent: HTMLElement, opts: GameOptions): GameHandle {
  const hooks: SceneHooks = { ...opts };
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    pixelArt: true,
    roundPixels: true,
    backgroundColor: '#0f241b',
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    input: { keyboard: { target: window } },
  });
  game.scene.add('world', WorldScene, true, hooks);
  return { destroy: () => game.destroy(true) };
}
