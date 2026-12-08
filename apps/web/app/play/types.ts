import type { AvatarLook } from '@wedding/schema/avatar';
import type { GameId, GameProgress, SceneGameId } from '@wedding/schema/game';
import type { ScoreResult } from './overlays/scoreboard';

export interface Couple {
  slot: number;
  name: string;
  look: AvatarLook;
  weddingOutfit: 'suit' | 'dress';
  message: string;
}
export interface Player {
  id: string;
  name: string;
  look: AvatarLook | null;
  coupleSlot?: number;
  weddingOutfit?: 'suit' | 'dress';
  message?: string | null;
  messageStatus?: 'pending' | 'approved' | 'hidden' | null;
  progress?: GameProgress;
}
export interface Other {
  id: string;
  firstName: string;
  look: AvatarLook;
  message: string | null;
}

/** Shared with the game: touch D-pad + A button state. */
export type Controls = { dx: number; dy: number; action: boolean; locked: boolean };
export type NpcLite = { id: string; name: string; topic: string; message?: string | undefined };

export type GameMod = typeof import('@wedding/game');
export type Handle = ReturnType<GameMod['startGame']>;
export type Pickup = Parameters<NonNullable<Parameters<GameMod['startGame']>[1]['onPickup']>>[0];

/** Which overlay is open (one at a time). */
export type Overlay =
  | { kind: 'board'; start?: GameId }
  | { kind: 'trivia' }
  | { kind: 'photo' }
  | { kind: 'cork' }
  | { kind: 'backpack' }
  | { kind: 'result'; game: SceneGameId; score: number; result: ScoreResult | null };

export const EMPTY_PROGRESS: GameProgress = { unlocked: [], gnomes: [], quests: {}, best: {} };
