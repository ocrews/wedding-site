import { CHICKEN_IDS, type ChickenKind, chickenKind } from '@wedding/schema/game';

/**
 * Chicken roundup: twelve chickens roam the grounds. They run from you, so you herd them: come at
 * one from the far side and drive it through the coop's gate. Fences, barns, water and trees are
 * the only things to pin them against. Herded chickens stay home for good.
 *
 * This file is the pure logic (no Phaser), so it can be tested; scene.ts draws and times it.
 */

export interface Tile {
  x: number;
  y: number;
}

/** How each kind behaves: how close you can get before it bolts, and how fast it runs. */
export const CHICKEN_TRAITS: Record<
  ChickenKind,
  { flee: number; runMs: number; wanderMs: [number, number]; leash: number }
> = {
  // Lazy: lets you get close, waddles off.
  hen: { flee: 2, runMs: 280, wanderMs: [1800, 4200], leash: 4 },
  // Skittish: bolts early, nearly as quick as you, and zig-zags.
  skittish: { flee: 4, runMs: 175, wanderMs: [900, 2200], leash: 6 },
  // The rooster: steady, and pecks you if you corner him.
  rooster: { flee: 3, runMs: 220, wanderMs: [1500, 3000], leash: 5 },
};

/** Where each chicken starts (spread around the grounds; a couple near the coop to learn on). */
export const CHICKEN_HOMES: Readonly<Record<string, Tile>> = {
  'hen-1': { x: 40, y: 5 },
  'hen-2': { x: 30, y: 6 },
  'hen-3': { x: 4, y: 10 },
  'hen-4': { x: 58, y: 23 },
  'hen-5': { x: 44, y: 21 },
  'hen-6': { x: 33, y: 27 },
  'hen-7': { x: 50, y: 30 },
  'hen-8': { x: 10, y: 25 },
  'skittish-1': { x: 59, y: 6 },
  'skittish-2': { x: 27, y: 36 },
  'skittish-3': { x: 3, y: 33 },
  'rooster-1': { x: 47, y: 14 },
};

const DIRS: readonly Tile[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const dist = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export type ChickenMove =
  | { kind: 'stay' }
  | { kind: 'move'; to: Tile; home: boolean }
  /** Cornered rooster, you right next to him: he pecks you. */
  | { kind: 'peck' };

/**
 * One decision for a chicken. `open(x, y)` says whether a chicken may step there (not solid, no
 * one standing there); `gate` is the coop's gate tile, which only chickens may enter.
 */
export function decide(
  id: string,
  at: Tile,
  player: Tile,
  open: (x: number, y: number) => boolean,
  gate: Tile,
  rand: () => number,
): ChickenMove {
  const kind = chickenKind(id);
  const t = CHICKEN_TRAITS[kind];
  const d = dist(at, player);
  const options = DIRS.map((v) => ({ x: at.x + v.x, y: at.y + v.y })).filter(
    (n) => (n.x === gate.x && n.y === gate.y) || open(n.x, n.y),
  );

  if (d <= t.flee) {
    // Run: never toward you. Away is best; sideways (same distance) when that's all there is.
    const scored = options
      .map((n) => {
        const nd = dist(n, player);
        const isGate = n.x === gate.x && n.y === gate.y;
        // A scared chicken that's right by the gate ducks in (that's the whole trick).
        const score = nd + (isGate ? 1.5 : 0) + (kind === 'skittish' ? rand() * 1.2 : rand() * 0.3);
        return { n, nd, isGate, score };
      })
      .filter((o) => o.nd >= d || o.isGate);
    if (!scored.length) return kind === 'rooster' && d === 1 ? { kind: 'peck' } : { kind: 'stay' };
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0]!;
    return { kind: 'move', to: best.n, home: best.isGate };
  }

  // Calm: potter about near where it started (never into the coop on its own).
  if (rand() < 0.45) return { kind: 'stay' };
  const home = CHICKEN_HOMES[id]!;
  const near = options.filter(
    (n) => !(n.x === gate.x && n.y === gate.y) && dist(n, home) <= t.leash,
  );
  if (!near.length) return { kind: 'stay' };
  return { kind: 'move', to: near[Math.floor(rand() * near.length)]!, home: false };
}

/** Milliseconds until a chicken's next decision. */
export function nextDecisionMs(id: string, scared: boolean, rand: () => number) {
  const t = CHICKEN_TRAITS[chickenKind(id)];
  return scared ? t.runMs : t.wanderMs[0] + rand() * (t.wanderMs[1] - t.wanderMs[0]);
}

export { CHICKEN_IDS, chickenKind };
