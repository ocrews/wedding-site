import type { SceneGameId } from '@wedding/schema/game';

/**
 * The world map: a stylized, cozy take on the grounds (driveway → farmhouse → barns → party tent
 * → meadow paths → ceremony clearing). Hand-laid tiles; no real coordinates or imagery.
 * Legend: see TILES. One character = one 16×16 tile.
 */
export const MAP: readonly string[] = [
  ',,,,,,,,==,,,,,,,,,,,,,,,,,==,,,,,,,,,......YY...YY...YY.....F##',
  ',,,,,,,,==*,,,,,,,,,,,,,,,*==,,,*,,,,,......YY...YY...YY.....F##',
  ',,,,,,,,==,,,,,,,,,,,,,,,,,==,,,,,,,,,........~~~~~~~~...YY..F##',
  ',,,,,,,,==,,,,,,,,,,,,,,,,,==,,,,,,CCC...YY.~~~~~~~~~~~~.YY..F##',
  ',,,,,,,,===,,,,,,,,,,,,,,,,==,*,,,,CGC...YY~~~~~~~~~~~~~~....F##',
  ',,,,TT,,,==,,,,,,,,,,,,,,,,==,,,,,,,,,.....~~~~~~~~~~~~~~....F##',
  ',,,,TT,,,==,,,*,,,,,,,,,,,,==,,,,*,,,,.YY..~~~~~~kkk~~~~~..TTF##',
  ',,,,,,,,,==,,,,,,,,,,,,,,,,==,,,,,,,,,.YY...~~~~~~k~~~~~...TTF##',
  ',*,,,,,,,==,PttttPttttPttttP=,,,,,,,rrr.......~~~~k~~~~..TT..F##',
  ',,,,,,,,,==,tttttttttttttttt,,,,,,,,rrr.............TT...TT..F##',
  ',,,,,,,,,==,ttttttKKKKtttttt,,,,,,,,rrr..TT.........TT.......F##',
  ',,,,,,,,,===tttttttttttttttt,,,,,,,,rrr..TT.::::::::::::::::::##',
  ',,TT,,,,,===tttttttttttttttt,rrrrrrr,,......::::::::::::::::::##',
  ',,TT,,,,,,==PtttddddddddtttP,rrrrrrr,:::::::::::............=F##',
  ',,,,*,,,,,==ttttddddddddtttt,rrrrrrrh:::::::::::.........TT.=F##',
  ',,,,,,,,,,==ttttddddddddtttt,rrrrrrrh:::::::::::RRRRRRRRRTT.=F##',
  ',*,,,,,,,,==ttttddddddddtttt=rrrrrrr,:::::::::::RRRRRRRRR...=F##',
  ',,,,l,,,l,==ttttddddddddtttt=rrrrrrr,:::::::::::RRRRRRRRR...=F##',
  ',,,,,,,,*,==PtttddddddddtttP=rrrrrrr,:::::::::::RRRRRRRRR...=F##',
  ',,,,,,l,,,==ttttddddddddtttt=rrrrrrr,:::::::::::RRRRRRRRR...=F##',
  ',,,,=====,,=ttttttttttttttttbb,,,,,,,:::::::::::RRRRRRRRR...=F##',
  ',,,==,,,==,=tttttttttttttttt=,,,,,,,,:::::::::::RRRRDRRRR...=F##',
  ',,,=,,,,,=,=tttttttttttttttt==========..............=========F##',
  ',,,==,,,==,=PttttPttttPttttP==========...........*......*....F##',
  ',,*,=====,,==================,,,,,,,,,.............*oooo.*...F##',
  '*============,,,===,,*,,,,,,,,,,,,,,TT..............oooo...TTF##',
  ',============,,,===,,,,,,,,,,,,,,,,,TT............*.oooo...TTF##',
  ',,,,,,,,,,,,,,,===,,,,,,,,,,,,,,,,,,,TT........TT............F##',
  ',,,,,,,*,,,,,=====,,,,,,,,,,,,,,,,*,,TTTT......TT............F##',
  ',,,,,,,,,=====..=====,,,,,,,,,*,,,,,,,.TT....................F##',
  ',,,,,*,==.....AA.....==,,,*,,,,,,,,,,,.......................F##',
  ',,,,,,==..*........*..==,,,,,,,,,,,,,,......TT...............F##',
  ',,,,,==................==,,,,,,,,,,,,,......TT............TT.F##',
  ',,,,,=...ccccc..ccccc...=,*,**TT,,,,,,....................TT.F##',
  ',,,,,=..................=,,,,,TT,,,,,,.......................F##',
  ',,,,,=...ccccc..ccccc...=,,,,,,,,,*,,,......TT...............F##',
  ',,,,*==.*............*.==,,,,,,,,,,,,,......TT.............TTF##',
  ',,,,,,==.ccccc..ccccc.==*,,,,,,,,TT,,,.....................TTF##',
  ',,,,,,,==............==,,,,,*,,,,TT,,,............TT.........F##',
  ',,,,,,,,,=====..=====,,,**,,,,,,*,,,,,............TT.........F##',
  ',,,,,,,,,,,,,====,,,,,,,,,,,,,,,,,,,,,.......................F##',
  ',,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,*,,,,.......................F##',
];

export interface TileDef {
  name: string;
  solid: boolean;
}

export const TILES: Record<string, TileDef> = {
  ',': { name: 'meadow', solid: false },
  '.': { name: 'lawn', solid: false },
  '=': { name: 'path', solid: false },
  ':': { name: 'gravel', solid: false },
  '#': { name: 'road', solid: false },
  '*': { name: 'flowers', solid: false },
  t: { name: 'tent-floor', solid: false },
  d: { name: 'dance-floor', solid: false },
  '~': { name: 'water', solid: true },
  /** The pond's wooden dock (walkable planks over the water). */
  k: { name: 'dock', solid: false },
  T: { name: 'tree', solid: true },
  /** Old, half-bare trees around the pond. */
  Y: { name: 'dead-tree', solid: true },
  R: { name: 'farmhouse', solid: true },
  D: { name: 'front-door', solid: true },
  r: { name: 'barn', solid: true },
  P: { name: 'tent-pole', solid: true },
  K: { name: 'dj-booth', solid: true },
  h: { name: 'hay-bale', solid: true },
  b: { name: 'barrel', solid: true },
  c: { name: 'chair', solid: true },
  F: { name: 'fence', solid: true },
  S: { name: 'shed', solid: true },
  o: { name: 'pool', solid: true },
  A: { name: 'arch', solid: true },
  l: { name: 'log-bench', solid: true },
  C: { name: 'coop', solid: true },
  /** The coop's gate: chickens go in here; people can't. */
  G: { name: 'coop-gate', solid: true },
};

export const TILE = 16;
export const WIDTH = MAP[0]!.length;
export const HEIGHT = MAP.length;

/** What an NPC talks about; most map to a guest-info section from the site's content. */
export type Topic =
  | 'welcome'
  | 'schedule'
  | 'travel'
  | 'stay'
  | 'faq'
  | 'rsvp'
  | 'couple'
  | 'guest'
  | 'scores'
  | 'trivia'
  | 'photo'
  | 'wall'
  | 'coop'
  | 'ghost'
  | 'pet'
  | `play:${MinigameId}`;

/** Minigames played in the world (trivia is a dialog, not a scene). See @wedding/schema/game. */
export type MinigameId = SceneGameId;

export interface Npc {
  id: string;
  name: string;
  x: number;
  y: number;
  topic: Topic;
  kind:
    | 'person'
    | 'sign'
    | 'owl'
    | 'board'
    | 'booth'
    | 'cornhole'
    | 'jar'
    | 'bonfire'
    | 'cork'
    | 'ghost'
    | 'pet';
}

export const NPCS: readonly Npc[] = [
  { id: 'sign', name: 'Signpost', x: 58, y: 10, topic: 'welcome', kind: 'sign' },
  {
    id: 'host',
    name: 'Tent host',
    x: 25,
    y: 11,
    topic: 'schedule',
    kind: 'person',
  },
  { id: 'dj', name: 'The DJ', x: 22, y: 10, topic: 'rsvp', kind: 'person' },
  {
    id: 'stable',
    name: 'Stablehand',
    x: 37,
    y: 17,
    topic: 'travel',
    kind: 'person',
  },
  { id: 'inn', name: 'Innkeeper', x: 57, y: 17, topic: 'stay', kind: 'person' },
  { id: 'owl', name: 'Wise owl', x: 21, y: 30, topic: 'faq', kind: 'owl' },
  // G4: games, scores, trivia, photo booth
  { id: 'board', name: 'Scoreboard', x: 56, y: 10, topic: 'scores', kind: 'board' },
  {
    id: 'quiz',
    name: 'Quizmaster',
    x: 18,
    y: 31,
    topic: 'trivia',
    kind: 'person',
  },
  { id: 'booth', name: 'Photo booth', x: 30, y: 9, topic: 'photo', kind: 'booth' },
  {
    id: 'dancer',
    name: 'Dance captain',
    x: 19,
    y: 13,
    topic: 'play:dance',
    kind: 'person',
  },
  {
    id: 'fisher',
    name: 'Old angler',
    x: 50,
    y: 6,
    topic: 'play:fishing',

    kind: 'person',
  },
  {
    id: 'cornhole',
    name: 'Cornhole',
    x: 45,
    y: 26,
    topic: 'play:cornhole',

    kind: 'cornhole',
  },
  { id: 'jar', name: 'Firefly jar', x: 30, y: 38, topic: 'play:fireflies', kind: 'jar' },
  // G5: the bonfire in the meadow west of the tent, ringed by log benches
  { id: 'bonfire', name: 'Bonfire', x: 6, y: 17, topic: 'play:smores', kind: 'bonfire' },
  // The photo wall's approved photos, pinned up inside the tent (ADR-0013)
  { id: 'cork', name: 'Photo corkboard', x: 13, y: 10, topic: 'wall', kind: 'cork' },
  // Chicken roundup: the sign by the coop keeps count
  { id: 'coop', name: 'Chicken coop', x: 38, y: 4, topic: 'coop', kind: 'sign' },
];

/** Things lying around: picked up by walking onto them (not solid). */
export type PickupKind =
  | 'gnome'
  | 'mushroom'
  | 'lantern'
  | 'record'
  | 'apple'
  | 'bone'
  | 'cheese'
  | 'fish'
  | 'carrot'
  | 'cupcake';
export interface Pickup {
  id: string;
  kind: PickupKind;
  x: number;
  y: number;
}

/** Ten garden gnomes hidden around the grounds (ids match @wedding/schema/game MAP_GNOME_IDS). */
export const GNOMES: readonly Pickup[] = (
  [
    [1, 1],
    [33, 1],
    [57, 4],
    [43, 9],
    [35, 25],
    [5, 28],
    [24, 41],
    [56, 40],
    [28, 30],
    [60, 33],
  ] as const
).map(([x, y], i) => ({ id: `gnome-${i + 1}`, kind: 'gnome', x, y }));

/** Quest items appear once the quest is accepted (step 1). Keyed by quest id. */
export type QuestKind = 'lantern' | 'record' | 'apple' | 'bone' | 'cheese';
export const QUEST_ITEMS: Readonly<Record<QuestKind, Pickup>> = {
  lantern: { id: 'lantern', kind: 'lantern', x: 42, y: 7 },
  record: { id: 'record', kind: 'record', x: 12, y: 22 },
  apple: { id: 'apple', kind: 'apple', x: 6, y: 6 },
  bone: { id: 'bone', kind: 'bone', x: 52, y: 38 },
  cheese: { id: 'cheese', kind: 'cheese', x: 46, y: 30 },
};

/**
 * Foods the cat turns his nose up at (he only eats cheese). They lie around from the start;
 * picked up, they go in your bag and stay there (he refuses them, you keep them).
 */
export const DECOYS: readonly Pickup[] = [
  { id: 'fish', kind: 'fish', x: 57, y: 1 },
  { id: 'carrot', kind: 'carrot', x: 10, y: 8 },
  { id: 'cupcake', kind: 'cupcake', x: 24, y: 24 },
];

/** The couple's pets: where each one hangs out near the barns. */
export const PETS = [
  { id: 'pet-dog', kind: 'dog', home: { x: 44, y: 9 } },
  { id: 'pet-cat', kind: 'cat', home: { x: 34, y: 6 } },
] as const;
export type PetKind = (typeof PETS)[number]['kind'];

/** The mushroom. Eat it and see. */
export const MUSHROOM: Pickup = { id: 'mushroom', kind: 'mushroom', x: 1, y: 40 };

export const PICKUPS: readonly Pickup[] = [
  ...GNOMES,
  ...Object.values(QUEST_ITEMS),
  MUSHROOM,
  ...DECOYS,
];

/** Where the couple stands: greeting at the tent, or under the arch in wedding mode. */
export const COUPLE_SPOTS = {
  tent: [
    { x: 15, y: 20 },
    { x: 16, y: 20 },
  ],
  arch: [
    { x: 14, y: 31 },
    { x: 15, y: 31 },
  ],
} as const;

export const SPAWN = { x: 57, y: 11 };

/** The coop's gate: the one tile chickens walk into to be home. */
export const COOP_GATE = (() => {
  const y = MAP.findIndex((r) => r.includes('G'));
  return { x: MAP[y]!.indexOf('G'), y };
})();

export function tileAt(x: number, y: number): string | undefined {
  return MAP[y]?.[x];
}

/** Extra occupied tiles (characters placed at runtime), as "x,y". */
export function isSolid(x: number, y: number, occupied?: ReadonlySet<string>): boolean {
  const c = tileAt(x, y);
  if (c === undefined) return true;
  if (NPCS.some((n) => n.x === x && n.y === y)) return true;
  if (occupied?.has(`${x},${y}`)) return true;
  return TILES[c]?.solid ?? true;
}

type Facing = 'up' | 'down' | 'left' | 'right';

/** The first open tile beside an NPC that can be reached from the spawn, facing them. */
function besideNpc(id: string): { x: number; y: number; facing: Facing } | null {
  const n = NPCS.find((m) => m.id === id);
  if (!n) return null;
  const r = reachableFromSpawn();
  const sides = [
    [0, 1, 'up'],
    [-1, 0, 'right'],
    [1, 0, 'left'],
    [0, -1, 'down'],
  ] as const;
  for (const [dx, dy, facing] of sides)
    if (r.has(`${n.x + dx},${n.y + dy}`)) return { x: n.x + dx, y: n.y + dy, facing };
  return null;
}

/**
 * Where a household that has RSVP'd starts: inside the tent, a step back from the DJ and
 * facing the booth (not touching anyone, so no chat opens by itself). Falls back to the spawn.
 */
export function tentStart(): { x: number; y: number; facing: Facing } {
  const b = besideNpc('dj');
  const dj = NPCS.find((n) => n.id === 'dj');
  if (!b || !dj) return { ...SPAWN, facing: 'left' };
  const back = { x: b.x + (b.x - dj.x), y: b.y + (b.y - dj.y), facing: b.facing };
  const touchesNpc = NPCS.some((n) => Math.abs(n.x - back.x) + Math.abs(n.y - back.y) <= 1);
  return reachableFromSpawn().has(`${back.x},${back.y}`) && !touchesNpc ? back : b;
}

/** Small string hash (FNV-1a) for stable, per-character placement. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const OPEN_GROUND = new Set([',', '.', '*', 't']);

/** Tiles reachable on foot from the spawn point. */
function reachableFromSpawn(): Set<string> {
  const seen = new Set<string>([`${SPAWN.x},${SPAWN.y}`]);
  const q = [SPAWN];
  while (q.length) {
    const { x, y } = q.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = `${x + dx},${y + dy}`;
      if (!seen.has(k) && !isSolid(x + dx, y + dy)) {
        seen.add(k);
        q.push({ x: x + dx, y: y + dy });
      }
    }
  }
  return seen;
}

let candidates: { x: number; y: number }[] | null = null;

/**
 * Open spots where guests' saved characters can stand: open ground (not paths, the dance floor
 * or gravel), reachable, with all four neighbours walkable, away from NPCs, the couple and spawn.
 */
export function openSpots(): readonly { x: number; y: number }[] {
  if (candidates) return candidates;
  const reach = reachableFromSpawn();
  const reserved = [...NPCS, ...COUPLE_SPOTS.tent, ...COUPLE_SPOTS.arch, SPAWN, ...PICKUPS];
  const out: { x: number; y: number }[] = [];
  for (let y = 1; y < HEIGHT - 1; y++)
    for (let x = 1; x < WIDTH - 1; x++) {
      if (!OPEN_GROUND.has(tileAt(x, y)!) || !reach.has(`${x},${y}`)) continue;
      if (
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => isSolid(x + dx!, y + dy!))
      )
        continue;
      if (reserved.some((r) => Math.abs(r.x - x) + Math.abs(r.y - y) < 3)) continue;
      out.push({ x, y });
    }
  candidates = out;
  return out;
}

/**
 * Stable spots for other guests' characters: the same guest always stands in the same place, and
 * no two characters touch (so they never wall off a path). Extra characters beyond the space left
 * are skipped.
 */
export function scatter(ids: readonly string[]): Map<string, { x: number; y: number }> {
  const spots = openSpots();
  const taken = new Set<string>();
  const out = new Map<string, { x: number; y: number }>();
  const near = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (taken.has(`${x + dx},${y + dy}`)) return true;
    return false;
  };
  for (const id of [...ids].sort()) {
    const start = hash(id) % spots.length;
    for (let i = 0; i < spots.length; i++) {
      const s = spots[(start + i * 7919) % spots.length]!;
      if (!near(s.x, s.y)) {
        taken.add(`${s.x},${s.y}`);
        out.set(id, s);
        break;
      }
    }
  }
  return out;
}
