import { z } from 'zod';

/**
 * G4 game content shared by the API, the web app and the game (ADR-0009): minigames, quests,
 * collectibles and the accessories they unlock. Ids are stable; they're stored in the database.
 */

/** Minigames with a leaderboard. `max` is the highest plausible score (anything above is rejected). */
export const GAMES = {
  dance: { name: 'Dance-off', max: 5000, unit: 'pts' },
  fishing: { name: 'Fishing', max: 400, unit: 'lb' },
  cornhole: { name: 'Cornhole', max: 24, unit: 'pts' },
  fireflies: { name: 'Fireflies', max: 120, unit: 'caught' },
  trivia: { name: 'Couple trivia', max: 50, unit: 'right' },
} as const;
export type GameId = keyof typeof GAMES;
export const GAME_IDS = Object.keys(GAMES) as GameId[];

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

export const GNOME_COUNT = 10;
export const GNOME_IDS = Array.from({ length: GNOME_COUNT }, (_, i) => `gnome-${i + 1}`);

/** Accessories anyone can pick from the start. */
export const BASE_ACCESSORIES = ['none', 'glowsticks', 'flowercrown', 'hat', 'bowtie'] as const;

/** Accessories you earn, and how. Finishing a game once (any score) earns its item. */
export const UNLOCKS = {
  partyhat: { name: 'Party hat', how: 'Finish a dance-off', from: 'game:dance' },
  buckethat: { name: 'Bucket hat', how: 'Go fishing', from: 'game:fishing' },
  shades: { name: 'Shades', how: 'Play cornhole', from: 'game:cornhole' },
  fireflyjar: { name: 'Firefly jar', how: 'Catch fireflies', from: 'game:fireflies' },
  crown: { name: 'Trivia crown', how: 'Take the couple quiz', from: 'game:trivia' },
  lantern: { name: 'Lantern', how: 'Help the Innkeeper', from: 'quest:lantern' },
  headphones: { name: 'Headphones', how: 'Help the DJ', from: 'quest:record' },
  cowboyhat: { name: 'Cowboy hat', how: 'Help the stable hand', from: 'quest:apple' },
  gnomehat: { name: 'Gnome hat', how: 'Find all 10 gnomes', from: 'gnomes' },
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
  game: z.enum(['dance', 'fishing', 'cornhole', 'fireflies']),
  score: z.number().int().min(0),
});

export const progressBody = z.discriminatedUnion('event', [
  z.object({ event: z.literal('gnome'), id: z.enum(GNOME_IDS as [string, ...string[]]) }),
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
