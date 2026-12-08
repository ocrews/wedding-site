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
  smores: { name: 'S’mores', max: 60, unit: 'perfect', scene: true },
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

/**
 * Wearable slots. A character wears at most one item per slot (a hat and a glow stick at once).
 * `face` items (shades, face paint) replace glasses while worn.
 */
export const SLOTS = ['hat', 'face', 'neck', 'held'] as const;
export type Slot = (typeof SLOTS)[number];

/**
 * Items anyone can pick from the start. Adding one: an entry here + its drawing in
 * apps/game/src/art.ts ITEM_ART (the compiler insists).
 */
export const BASE_ITEMS = {
  hat: { name: 'Hat', slot: 'hat' },
  flowercrown: { name: 'Flower crown', slot: 'hat' },
  beanie: { name: 'Beanie', slot: 'hat' },
  cap: { name: 'Cap', slot: 'hat' },
  bandana: { name: 'Bandana', slot: 'hat' },
  flower: { name: 'Hair flower', slot: 'hat' },
  facepaint: { name: 'Face paint', slot: 'face' },
  bowtie: { name: 'Bow tie', slot: 'neck' },
  scarf: { name: 'Scarf', slot: 'neck' },
  necklace: { name: 'Necklace', slot: 'neck' },
  glowsticks: { name: 'Glow sticks', slot: 'held' },
  bouquet: { name: 'Bouquet', slot: 'held' },
  mug: { name: 'Mug of cider', slot: 'held' },
  balloon: { name: 'Balloon', slot: 'held' },
} as const satisfies Record<string, { name: string; slot: Slot }>;
export type BaseItemId = keyof typeof BASE_ITEMS;
export const BASE_ITEM_IDS = Object.keys(BASE_ITEMS) as BaseItemId[];

/**
 * Items you earn, and how. Finishing a game once (any score) earns its item. Adding one: an
 * entry here + its drawing in apps/game/src/art.ts ITEM_ART (the compiler insists).
 */
export const UNLOCKS = {
  partyhat: { name: 'Party hat', how: 'Finish a dance-off', from: 'game:dance', slot: 'hat' },
  buckethat: { name: 'Bucket hat', how: 'Go fishing', from: 'game:fishing', slot: 'hat' },
  shades: { name: 'Shades', how: 'Play cornhole', from: 'game:cornhole', slot: 'face' },
  fireflyjar: { name: 'Firefly jar', how: 'Catch fireflies', from: 'game:fireflies', slot: 'held' },
  roastingstick: {
    name: 'Roasting stick',
    how: 'Toast s’mores at the bonfire',
    from: 'game:smores',
    slot: 'held',
  },
  crown: { name: 'Trivia crown', how: 'Take the couple quiz', from: 'game:trivia', slot: 'hat' },
  lantern: { name: 'Lantern', how: 'Help the Innkeeper', from: 'quest:lantern', slot: 'held' },
  headphones: { name: 'Headphones', how: 'Help the DJ', from: 'quest:record', slot: 'hat' },
  cowboyhat: {
    name: 'Cowboy hat',
    how: 'Help the stable hand',
    from: 'quest:apple',
    slot: 'hat',
  },
  gnomehat: {
    name: 'Gnome hat',
    how: 'Find all 11 gnomes (one hides on the website)',
    from: 'gnomes',
    slot: 'hat',
  },
  mushroomcap: { name: 'Mushroom cap', how: '???', from: 'mushroom', slot: 'hat' },
} as const satisfies Record<string, { name: string; how: string; from: string; slot: Slot }>;
export type UnlockId = keyof typeof UNLOCKS;
export const UNLOCK_IDS = Object.keys(UNLOCKS) as UnlockId[];

/** Every wearable item (base + earned), with its slot and display name. */
export const ITEMS: Record<BaseItemId | UnlockId, { name: string; slot: Slot }> = {
  ...BASE_ITEMS,
  ...UNLOCKS,
};
export type ItemId = BaseItemId | UnlockId;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const itemsIn = (slot: Slot) => ITEM_IDS.filter((id) => ITEMS[id].slot === slot);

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

/**
 * "RSVP (the fun way)": guests start at the street and get this hint (admin can change it in
 * Admin → Game). Cryptic on purpose; the DJ in the tent runs the RSVP.
 */
export const FUN_HINT_MAX = 140;
export const FUN_HINT_DEFAULT = 'The keeper of the list spins under canvas. Follow the bass.';
