import { describe, expect, it } from 'vitest';
import { COUPLE_SPOTS, HEIGHT, isSolid, MAP, NPCS, SPAWN, TILES, WIDTH } from './world';

/** Every tile reachable on foot from the spawn point (4-way). */
function reachable() {
  const seen = new Set<string>([`${SPAWN.x},${SPAWN.y}`]);
  const queue = [SPAWN];
  while (queue.length) {
    const { x, y } = queue.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const n = { x: x + dx, y: y + dy };
      const k = `${n.x},${n.y}`;
      if (!seen.has(k) && !isSolid(n.x, n.y)) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return seen;
}

describe('world map', () => {
  it('is rectangular and uses only known tiles', () => {
    expect(MAP.every((r) => r.length === WIDTH)).toBe(true);
    expect(HEIGHT).toBeGreaterThan(20);
    for (const r of MAP) for (const c of r) expect(TILES[c], `unknown tile "${c}"`).toBeDefined();
  });

  it('spawns on walkable ground', () => {
    expect(isSolid(SPAWN.x, SPAWN.y)).toBe(false);
  });

  it('every NPC stands on open ground and can be reached', () => {
    const r = reachable();
    for (const n of NPCS) {
      expect(TILES[MAP[n.y]![n.x]!]!.solid, `${n.id} stands on a solid tile`).toBe(false);
      const touching = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => r.has(`${n.x + dx!},${n.y + dy!}`));
      expect(touching, `${n.id} is unreachable`).toBe(true);
    }
  });

  it('the dance floor and the ceremony clearing are reachable', () => {
    const r = reachable();
    expect(r.has('20,16')).toBe(true); // dance floor
    expect(r.has('14,32')).toBe(true); // ceremony aisle
    expect(r.has('57,18')).toBe(true); // in front of the house door (east side)
  });

  it('couple spots are open and reachable', () => {
    const r = reachable();
    for (const p of [...COUPLE_SPOTS.tent, ...COUPLE_SPOTS.arch]) {
      expect(isSolid(p.x, p.y)).toBe(false);
      expect(r.has(`${p.x},${p.y}`)).toBe(true);
    }
  });
});
