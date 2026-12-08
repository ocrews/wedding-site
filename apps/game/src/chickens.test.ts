import { describe, expect, it } from 'vitest';
import { CHICKEN_IDS } from '@wedding/schema/game';
import { CHICKEN_HOMES, decide } from './chickens';
import { COOP_GATE, isSolid, NPCS, SPAWN, tileAt } from './world';

const reachable = () => {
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
};
const open = (x: number, y: number) => !isSolid(x, y);
const fixed = (v: number) => () => v;

describe('chicken roundup', () => {
  it('every chicken starts on open, reachable ground, away from NPCs', () => {
    const r = reachable();
    expect(Object.keys(CHICKEN_HOMES).sort()).toEqual([...CHICKEN_IDS].sort());
    for (const [id, at] of Object.entries(CHICKEN_HOMES)) {
      expect(r.has(`${at.x},${at.y}`), `${id} unreachable`).toBe(true);
      expect(
        NPCS.some((n) => Math.abs(n.x - at.x) + Math.abs(n.y - at.y) < 2),
        `${id} on top of an NPC`,
      ).toBe(false);
    }
  });

  it('the coop gate can be reached from below, and people can’t walk into it', () => {
    expect(tileAt(COOP_GATE.x, COOP_GATE.y)).toBe('G');
    expect(isSolid(COOP_GATE.x, COOP_GATE.y)).toBe(true);
    expect(reachable().has(`${COOP_GATE.x},${COOP_GATE.y + 1}`)).toBe(true);
  });

  it('calm chickens never wander into the coop on their own', () => {
    const below = { x: COOP_GATE.x, y: COOP_GATE.y + 1 };
    for (let i = 0; i < 50; i++) {
      const m = decide('hen-1', below, { x: 10, y: 30 }, open, COOP_GATE, Math.random);
      if (m.kind === 'move') expect(m.home).toBe(false);
    }
  });

  it('a chased chicken runs away, never toward you', () => {
    const at = { x: 30, y: 27 };
    const player = { x: 29, y: 27 };
    const m = decide('hen-6', at, player, open, COOP_GATE, fixed(0.5));
    expect(m.kind).toBe('move');
    if (m.kind === 'move')
      expect(Math.abs(m.to.x - player.x) + Math.abs(m.to.y - player.y)).toBeGreaterThanOrEqual(1);
  });

  it('driven from behind, a chicken by the gate ducks into the coop', () => {
    const below = { x: COOP_GATE.x, y: COOP_GATE.y + 1 };
    const player = { x: COOP_GATE.x, y: COOP_GATE.y + 2 };
    const m = decide('hen-1', below, player, open, COOP_GATE, fixed(0.5));
    expect(m).toMatchObject({ kind: 'move', home: true, to: COOP_GATE });
  });

  it('a cornered rooster pecks; a cornered hen just freezes', () => {
    // Boxed in on three sides, you on the fourth.
    const at = { x: 5, y: 5 };
    const player = { x: 5, y: 6 };
    expect(decide('rooster-1', at, player, () => false, COOP_GATE, fixed(0.5))).toEqual({
      kind: 'peck',
    });
    expect(decide('hen-2', at, player, () => false, COOP_GATE, fixed(0.5))).toEqual({
      kind: 'stay',
    });
  });
});
