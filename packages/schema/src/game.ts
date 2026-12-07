import { z } from 'zod';

/**
 * G4 game content shared by the API, the web app and the game (ADR-0009): minigames, quests,
 * collectibles and the accessories they unlock. Ids are stable; they're stored in the database.
 */

/**
 * THE minigame registry. Every game with a scoreboard is listed here once.
 * - `max`: highest plausible score; the API rejects anything above it.
 * - `scene: true`: played as a scene in the game (apps/game/src/minigames, keyed by id; the
 *   compiler insists each one exists). `false`: played in the page (trivia).
 * Adding a game: an entry here, a scene file + one line in apps/game/src/minigames/index.ts, a
 * station in world.ts, and its lines in apps/web/app/play/script.ts. No migration needed.
 */
export const GAMES = {
  dance: { name: 'Dance-off', max: 8000, unit: 'pts', scene: true },
  fishing: { name: 'Fishing', max: 400, unit: 'lb', scene: true },
  cornhole: { name: 'Cornhole', max: 24, unit: 'pts', scene: true },
  fireflies: { name: 'Fireflies', max: 120, unit: 'caught', scene: true },
  trivia: { name: 'Couple trivia', max: 50, unit: 'right', scene: false },
} as const;
export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];
/** Games played as scenes in the game engine. */
export type SceneGameId = {
  [K in GameId]: (typeof GAMES)[K]['scene'] extends true ? K : never;
}[GameId];
export const SCENE_GAME_IDS = GAME_IDS.filter((g) => GAMES[g].scene) as SceneGameId[];

/** Quests: talk to the giver, fetch the item from `at`, bring it back. */
export const QUESTS = {
  lantern: { giver: 'inn', item: 'Lantern', name: 'Light the path' },
  record: { giver: 'dj', item: 'Lost record', name: 'The missing record' },
  apple: { giver: 'stable', item: 'Apple', name: 'A treat for the horse' },
} as const;
export type QuestId = keyof typeof QUESTS;
export const QUEST_IDS = Object.keys(QUESTS) as QuestId[];
/** 0 = not started, 1 = accepted, 2 = item found, 3 = done. */
export type QuestStep = 0 | 1 | 2 | 3;

/** Ten gnomes hide on the map; one more hides on the website (found once per household). */
export const MAP_GNOME_IDS = Array.from({ length: 10 }, (_, i) => `gnome-${i + 1}`);
export const SITE_GNOME_ID = 'gnome-site';
export const GNOME_IDS = [...MAP_GNOME_IDS, SITE_GNOME_ID];
export const GNOME_COUNT = GNOME_IDS.length;

/** Accessories anyone can pick from the start. */
export const BASE_ACCESSORIES = ['none', 'glowsticks', 'flowercrown', 'hat', 'bowtie'] as const;

/**
 * Accessories you earn, and how. Finishing a game once (any score) earns its item. Adding one: an
 * entry here + its drawing in apps/game/src/art.ts EARNED (the compiler insists).
 */
export const UNLOCKS = {
  partyhat: { name: 'Party hat', how: 'Finish a dance-off', from: 'game:dance' },
  buckethat: { name: 'Bucket hat', how: 'Go fishing', from: 'game:fishing' },
  shades: { name: 'Shades', how: 'Play cornhole', from: 'game:cornhole' },
  fireflyjar: { name: 'Firefly jar', how: 'Catch fireflies', from: 'game:fireflies' },
  crown: { name: 'Trivia crown', how: 'Take the couple quiz', from: 'game:trivia' },
  lantern: { name: 'Lantern', how: 'Help the Innkeeper', from: 'quest:lantern' },
  headphones: { name: 'Headphones', how: 'Help the DJ', from: 'quest:record' },
  cowboyhat: { name: 'Cowboy hat', how: 'Help the stable hand', from: 'quest:apple' },
  gnomehat: {
    name: 'Gnome hat',
    how: 'Find all 11 gnomes (one hides on the website)',
    from: 'gnomes',
  },
  mushroomcap: { name: 'Mushroom cap', how: '???', from: 'mushroom' },
} as const;
export type UnlockId = keyof typeof UNLOCKS;
export const UNLOCK_IDS = Object.keys(UNLOCKS) as UnlockId[];

export const unlockFor = (from: string): UnlockId | undefined =>
  UNLOCK_IDS.find((id) => UNLOCKS[id].from === from);

/** Per-guest progress, as the API returns it. */
export interface GameProgress {
  unlocked: UnlockId[];
  gnomes: string[];
  quests: Partial<Record<QuestId, QuestStep>>;
  best: Partial<Record<GameId, number>>;
}
export const EMPTY_PROGRESS: GameProgress = { unlocked: [], gnomes: [], quests: {}, best: {} };

export const scoreBody = z.object({
  game: z.enum(SCENE_GAME_IDS as [SceneGameId, ...SceneGameId[]]),
  score: z.number().int().min(0),
});

export const progressBody = z.discriminatedUnion('event', [
  z.object({ event: z.literal('gnome'), id: z.enum(MAP_GNOME_IDS as [string, ...string[]]) }),
  z.object({
    event: z.literal('quest'),
    quest: z.enum(QUEST_IDS as [QuestId, ...QuestId[]]),
    step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  }),
  z.object({ event: z.literal('mushroom') }),
]);
export type ProgressEvent = z.infer<typeof progressBody>;

/** Trivia question as admins edit it. The answer index never goes to guests. */
export const triviaSchema = z.object({
  prompt: z.string().trim().min(3).max(200),
  choices: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
  answer: z.number().int().min(0).max(3),
  enabled: z.boolean().default(true),
});
export type TriviaQuestion = z.infer<typeof triviaSchema>;
export const TRIVIA_MAX = 20;
