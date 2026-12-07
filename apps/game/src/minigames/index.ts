import type * as Phaser from 'phaser';
import type { SceneGameId } from '@wedding/schema/game';
import { CornholeScene } from './cornhole';
import { DanceScene } from './dance';
import { FirefliesScene } from './fireflies';
import { FishingScene } from './fishing';
import { SmoresScene } from './smores';

/**
 * One line per minigame scene. Keyed by the ids in @wedding/schema/game GAMES (scene: true), so
 * the compiler flags a game that's listed there but has no scene here.
 */
export const MINIGAME_SCENES: Record<SceneGameId, new () => Phaser.Scene> = {
  dance: DanceScene,
  fishing: FishingScene,
  cornhole: CornholeScene,
  fireflies: FirefliesScene,
  smores: SmoresScene,
};

export { sceneKey } from './base';
