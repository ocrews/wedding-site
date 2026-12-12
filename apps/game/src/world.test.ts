import { describe, expect, it } from 'vitest';
import { MAP_GNOME_IDS, QUEST_IDS, QUESTS, SCENE_GAME_IDS } from '@wedding/schema/game';
import {
  COUPLE_SPOTS,
  GNOMES,
  HEIGHT,
  isSolid,
  MAP,
  NPCS,
  PICKUPS,
  QUEST_ITEMS,
  DECOYS,
  PETS,
  SPAWN,
  tentStart,
  tileAt,
  TILES,
  WIDTH,
} from './world';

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

  it('households that have RSVP’d start in the tent, near the DJ but not touching anyone', () => {
    const at = tentStart();
    expect(isSolid(at.x, at.y)).toBe(false);
    expect(reachable().has(`${at.x},${at.y}`)).toBe(true);
    expect(tileAt(at.x, at.y)).toBe('t');
    expect(NPCS.some((n) => Math.abs(n.x - at.x) + Math.abs(n.y - at.y) <= 1)).toBe(false);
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

  it('scatters guests stably, never adjacent, and never cutting anyone off', async () => {
    const { scatter, openSpots } = await import('./world');
    const ids = Array.from({ length: 120 }, (_, i) => `guest-${i}`);
    const a = scatter(ids);
    const b = scatter([...ids].reverse());
    expect(openSpots().length).toBeGreaterThan(150);
    expect(a.size).toBeGreaterThan(100);
    for (const [id, p] of a) expect(b.get(id)).toEqual(p);
    const spots = [...a.values()];
    for (const p of spots)
      for (const q of spots)
        if (p !== q) expect(Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))).toBeGreaterThan(1);
    // With everyone placed, every NPC and the arch are still reachable.
    const occupied = new Set(spots.map((p) => `${p.x},${p.y}`));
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
        if (!seen.has(k) && !isSolid(x + dx, y + dy, occupied)) {
          seen.add(k);
          q.push({ x: x + dx, y: y + dy });
        }
      }
    }
    for (const n of NPCS)
      expect(
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => seen.has(`${n.x + dx!},${n.y + dy!}`)),
      ).toBe(true);
    expect(seen.has('14,32')).toBe(true);
  });

  it('every pickup lies on walkable, reachable ground, one per tile, matching the shared ids', () => {
    const r = reachable();
    const at = new Set<string>();
    for (const p of PICKUPS) {
      expect(isSolid(p.x, p.y), p.id).toBe(false);
      expect(r.has(`${p.x},${p.y}`), `${p.id} unreachable`).toBe(true);
      expect(at.has(`${p.x},${p.y}`), `${p.id} overlaps`).toBe(false);
      at.add(`${p.x},${p.y}`);
    }
    expect(GNOMES.map((g) => g.id)).toEqual(MAP_GNOME_IDS);
    expect(Object.keys(QUEST_ITEMS).sort()).toEqual([...QUEST_IDS].sort());
  });

  it('every scene minigame has a station, and every quest giver stands on the map', () => {
    for (const g of SCENE_GAME_IDS)
      expect(
        NPCS.some((n) => n.topic === `play:${g}`),
        `no station for ${g}`,
      ).toBe(true);
    for (const q of QUEST_IDS)
      expect(
        [...NPCS, ...PETS].some((n) => n.id === QUESTS[q].giver),
        `no giver for ${q}`,
      ).toBe(true);
    expect(NPCS.some((n) => n.topic === 'trivia')).toBe(true);
  });

  it('pets live on reachable ground near the barns; their quest foods are reachable too', () => {
    const r = reachable();
    for (const p of PETS) expect(r.has(`${p.home.x},${p.home.y}`), p.id).toBe(true);
    for (const d of [...DECOYS, QUEST_ITEMS.bone, QUEST_ITEMS.cheese]) {
      expect(r.has(`${d.x},${d.y}`), d.id).toBe(true);
      expect(
        PICKUPS.filter((o) => o.x === d.x && o.y === d.y),
        `${d.id} shares a tile`,
      ).toHaveLength(1);
    }
  });

  it('every pickup kind has art in the scene (no missing-texture boxes)', async () => {
    const { readFileSync } = await import('node:fs');
    const scene = readFileSync(new URL('./scene.ts', import.meta.url), 'utf8');
    for (const k of new Set(PICKUPS.map((p) => p.kind)))
      expect(scene.includes(`'${k}'`), `no texture for ${k}`).toBe(true);
  });
});
