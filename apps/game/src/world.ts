/**
 * The world map: a stylized, cozy take on the grounds (driveway → hill-home → barns → party tent
 * → meadow paths → ceremony clearing). Hand-laid tiles; no real coordinates or imagery.
 * Legend: see TILES. One character = one 16×16 tile.
 */
export const MAP: readonly string[] = [
  ',,,,,,,,*==,,,,,,,,,,,,,,,,==,,,,,,,,,........................##',
  ',,,,,,,,,==,,,,,,,,,,,,,,,*==,,,*,,,,,..........~~~~..........##',
  ',,,,,,,,*==,,,,,,,,,,,,,,,,==,,,,,,,,,.....TT~~~~~~~~~~...TT..##',
  ',,,,,,,,,===,,,,,,,,,,,,,,,==,,,,,,,,,.....TT~~~~~~~~~~...TT..##',
  ',,,,,,,,,,==,,,,,,,,,,,,,,,==,,,,,,,,,...TT..~~~~~~~~~~.......##',
  ',,,,,,,,,,==,,,,,,,,,,,,*,,==,,,,,,,,,...TT..~~~~~~~~~~.......##',
  ',,,,,,,,,,==,,*,,,,,,,,,,,,==,,,,,,,,,..........~~~~.......TT.##',
  ',,,,,,,,,,==,,,,,,,,,,,,,,,==,,,,,,,,,.SS..................TT.##',
  ',*,,,,,,,,===,,,,,,,,,,,,,,==,,,,,,,,,.SS.....TT.........TT...##',
  ',,,,,,,,,,===,,,,,,,,,,*,,,==,,,,,,,rrr.......TT....TT...TT...##',
  ',,,,,,,,,,,==,,,L,,,,,,,,,,==,,,,,,,rrr..TT.........TT........##',
  ',,,,,,,,,,,==,,,,WWWWWWWWWW==,,,,,,,rrr..TT.::::::::::::::::::##',
  ',,,,,,,,,,,==,,,,WttttttttW,,,,,,*,,BBB.....::::::::::::::::::##',
  ',,,,,,,,,,,===,,,WttttttttW,rrrrrrr,::::::::::::..............##',
  ',,,,*,,,,,,===,,,WttddddttW,rrrrrrr,::::::::::::.........TT...##',
  ',,,,,,,,,,,,==,,,Wttddddttt,rrrrrrr,::::::::::::RRRRRRRRRTT...##',
  ',*,,,,,,,,,,==,,,Wttddddttt=rrrrrrr,::::::::::::RRRRRRRRR.....##',
  ',,,,,,,,,,,,==,,,Wttddddttt=rrrrrrr,::::::::::::RRRRRRRRR.....##',
  ',,,,,,,,*,,,==,,,WttddddttW=rrrrrrr,::::::::::::RRRRRRRRR.TT..##',
  ',,,,,,=====,===,,WttttttttW=BBBBBBB,::::::::::::RRRRRRRRR.TT..##',
  ',,,,,==,,,==,==,,WttttttttW=,,,,,,,,::::::::::::RRRRRRRRR.....##',
  ',,,,,=,,,,,=,==,,WWWWWWWWWW===========..........HHHHDHHHH.....##',
  ',,==============L,,,,,,,,,,===========..............=......TT.##',
  ',,==========================,,*,,,,,TT..........=====......TT.##',
  ',,*,,,,,,,,,,,==============,,,,,*,,,TT........TT.............##',
  '*,,,,,,,,,,,,,,===,,,*,,,,,,,,,,,,,,,TT........TT*......*.....##',
  ',,,,,,,,,,,,,,===,,,,,,,,,,,,,,,,,,,,,.TT.........*..oo..*....##',
  ',,,,,,,,,,,========,,,,,,,,,,,,,,,,,,,.TT............oo.......##',
  ',,,,,,,*===...AA...===,,,,,,,,,,,,*,,,.......TT....*...*......##',
  ',,,,*,,==............==,,,,,,,*,,,,,,,.......TT...............##',
  ',,,,,,==..*........*..==,,*,,,,,,,,,,,....................TT..##',
  ',,,,,,=................=,,,,,,,,,*,,,,....................TT..##',
  ',,,,,,=................=,,,,,,*,,,,,,,........................##',
  ',,,,,,==..............==,,*,*,,,,,,,,,......TT................##',
  ',,,,,*,==..*......*..==,,,,,,,,,,,,,,,......TT..............TT##',
  ',,,,,,,,===...**...===,,,,,,,,,,,,*,,,......................TT##',
  ',,,,*,,,,,,========,,,,,,,,,,,,,,,,,,,............TT..........##',
  ',,,,,,,,,,,,,,,,,,,,,,,,*,,,,,,,,,,,,,............TT..........##',
  ',,,,,,,,,,,,,,,,,,,,,,,,,,,,*,,,,,,,,,........................##',
  ',,,,,,,,,,,,,,,,,,,,,,,,**,,,,,,,,,,,,........................##',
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
  R: { name: 'hill-roof', solid: true },
  H: { name: 'hill-wall', solid: true },
  D: { name: 'round-door', solid: true },
  r: { name: 'barn-roof', solid: true },
  B: { name: 'barn-wall', solid: true },
  W: { name: 'tent-wall', solid: true },
  L: { name: 'lantern', solid: true },
  S: { name: 'shed', solid: true },
  o: { name: 'fountain', solid: true },
  A: { name: 'arch', solid: true },
};

export const TILE = 16;
export const WIDTH = MAP[0]!.length;
export const HEIGHT = MAP.length;

/** What an NPC talks about; most map to a guest-info section from the site's content. */
export type Topic = 'welcome' | 'schedule' | 'travel' | 'stay' | 'faq' | 'rsvp';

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
    x: 27,
    y: 14,
    topic: 'schedule',
    color: 0xe0b04a,
    kind: 'person',
  },
  { id: 'dj', name: 'The DJ', x: 21, y: 13, topic: 'rsvp', color: 0xd97bd0, kind: 'person' },
  {
    id: 'stable',
    name: 'Stablehand',
    x: 32,
    y: 20,
    topic: 'travel',
    color: 0x3fae7c,
    kind: 'person',
  },
  { id: 'inn', name: 'Innkeeper', x: 51, y: 22, topic: 'stay', color: 0xc8553d, kind: 'person' },
  { id: 'owl', name: 'Wise owl', x: 14, y: 29, topic: 'faq', color: 0x9b7653, kind: 'owl' },
];

export const SPAWN = { x: 57, y: 11 };

export function tileAt(x: number, y: number): string | undefined {
  return MAP[y]?.[x];
}

export function isSolid(x: number, y: number): boolean {
  const c = tileAt(x, y);
  if (c === undefined) return true;
  if (NPCS.some((n) => n.x === x && n.y === y)) return true;
  return TILES[c]?.solid ?? true;
}
