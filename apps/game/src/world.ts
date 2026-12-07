/**
 * The world map: a stylized, cozy take on the grounds (driveway → hill-home → barns → party tent
 * → meadow paths → ceremony clearing). Hand-laid tiles; no real coordinates or imagery.
 * Legend: see TILES. One character = one 16×16 tile.
 */
export const MAP: readonly string[] = [
  ',,,,,,,,==,,,,,,,,,,,,,,,,,==,,,,,,,,,.......................F##',
  ',,,,,,,,==*,,,,,,,,,,,,,,,*==,,,*,,,,,..........~~~~.........F##',
  ',,,,,,,,==,,,,,,,,,,,,,,,,,==,,,,,TT,,.....TT~~~~~~~~~~...TT.F##',
  ',,,,,,,,==,,,,,,,,,,,,,,,,,==,,,,,TT,,.....TT~~~~~~~~~~...TT.F##',
  ',,,,,,,,===,,,,,,,,,,,,,,,,==,*TT,,,,,...TT..~~~~~~~~~~......F##',
  ',,,,TT,,,==,,,,,,,,,,,,,,,,==,,TT,,,,,...TT..~~~~~~~~~~......F##',
  ',,,,TT,,,==,,,*,,,,,,,,,,,,==,,,,*,,,,..........~~~~.......TTF##',
  ',,,,,,,,,==,,,,,,,,,,,,,,,,==,,,,,,,,,.SS..................TTF##',
  ',*,,,,,,,==,PttttPttttPttttP=,,,,,,,rrrSS.....TT.........TT..F##',
  ',,,,,,,,,==,tttttttttttttttt,,,,,,,,rrr.......TT....TT...TT..F##',
  ',,,,,,,,,==,ttttttKKKKtttttt,,,,,,,,rrr..TT.........TT.......F##',
  ',,,,,,,,,===tttttttttttttttt,,,,,,,,rrr..TT.::::::::::::::::::##',
  ',,TT,,,,,===tttttttttttttttt,rrrrrrr,,......::::::::::::::::::##',
  ',,TT,,,,,,==PtttddddddddtttP,rrrrrrr,:::::::::::............=F##',
  ',,,,*,,,,,==ttttddddddddtttt,rrrrrrrh:::::::::::.........TT.=F##',
  ',,,,,,,,,,==ttttddddddddtttt,rrrrrrrh:::::::::::RRRRRRRRRTT.=F##',
  ',*,,,,,,,,==ttttddddddddtttt=rrrrrrr,:::::::::::RRRRRRRRR...=F##',
  ',,,,,,,,,,==ttttddddddddtttt=rrrrrrr,:::::::::::RRRRRRRRR...=F##',
  ',,,,,,,,*,==PtttddddddddtttP=rrrrrrr,:::::::::::RRRRRRRRD====F##',
  ',,,,,,,,,,==ttttddddddddtttt=rrrrrrr,:::::::::::RRRRRRRRR....F##',
  ',,,,=====,,=ttttttttttttttttbb,,,,,,,:::::::::::RRRRRRRRR....F##',
  ',,,==,,,==,=tttttttttttttttt=,,,,,,,,:::::::::::RRRRRRRRR.TT.F##',
  ',,,=,,,,,=,=tttttttttttttttt==========....................TT.F##',
  ',,,==,,,==,=PttttPttttPttttP==========...........*......*....F##',
  ',,*,=====,,==================,,,,,,,,,.............*.oo..*...F##',
  '*============,,,===,,*,,,,,,,,,,,,,,TT...............oo....TTF##',
  ',============,,,===,,,,,,,,,,,,,,,,,TT............*....*...TTF##',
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
  T: { name: 'tree', solid: true },
  R: { name: 'hill-home', solid: true },
  D: { name: 'round-door', solid: true },
  r: { name: 'barn', solid: true },
  P: { name: 'tent-pole', solid: true },
  K: { name: 'dj-booth', solid: true },
  h: { name: 'hay-bale', solid: true },
  b: { name: 'barrel', solid: true },
  c: { name: 'chair', solid: true },
  F: { name: 'fence', solid: true },
  S: { name: 'shed', solid: true },
  o: { name: 'fountain', solid: true },
  A: { name: 'arch', solid: true },
};

export const TILE = 16;
export const WIDTH = MAP[0]!.length;
export const HEIGHT = MAP.length;

/** What an NPC talks about; most map to a guest-info section from the site's content. */
export type Topic = 'welcome' | 'schedule' | 'travel' | 'stay' | 'faq' | 'rsvp' | 'couple';

export interface Npc {
  id: string;
  name: string;
  x: number;
  y: number;
  topic: Topic;
  /** Main colour for the generated sprite. */
  color: number;
  kind: 'person' | 'sign' | 'owl';
}

export const NPCS: readonly Npc[] = [
  { id: 'sign', name: 'Signpost', x: 58, y: 10, topic: 'welcome', color: 0x8b5a2b, kind: 'sign' },
  {
    id: 'host',
    name: 'Tent host',
    x: 25,
    y: 11,
    topic: 'schedule',
    color: 0xe0b04a,
    kind: 'person',
  },
  { id: 'dj', name: 'The DJ', x: 22, y: 10, topic: 'rsvp', color: 0xd97bd0, kind: 'person' },
  {
    id: 'stable',
    name: 'Stablehand',
    x: 37,
    y: 17,
    topic: 'travel',
    color: 0x3fae7c,
    kind: 'person',
  },
  { id: 'inn', name: 'Innkeeper', x: 57, y: 17, topic: 'stay', color: 0xc8553d, kind: 'person' },
  { id: 'owl', name: 'Wise owl', x: 21, y: 30, topic: 'faq', color: 0x9b7653, kind: 'owl' },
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
