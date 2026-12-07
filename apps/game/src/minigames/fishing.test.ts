import { describe, expect, it } from 'vitest';

// fishing.ts imports Phaser (needs a browser); stub it so the pure reel function can be tested.
import { vi } from 'vitest';
vi.mock('phaser', () => ({ Scene: class {}, Math: {} }));
vi.mock('../audio', () => ({ chip: { sfx: () => {} } }));

const { stepReel } = await import('./fishing');

const run = (y: number, v: number, holding: boolean, seconds: number) => {
  let s = { y, v };
  for (let t = 0; t < seconds; t += 1 / 60) s = stepReel(s.y, s.v, holding, 1 / 60);
  return s;
};

describe('fishing reel', () => {
  it('a quick tap is a small nudge, not a jump', () => {
    const tap = run(0.5, 0, true, 0.1);
    expect(0.5 - tap.y).toBeLessThan(0.03);
  });

  it('holding glides up at a steady speed', () => {
    const a = run(0.95, 0, true, 0.8); // past the ease-in
    const b = run(a.y, a.v, true, 0.25);
    const c = run(b.y, b.v, true, 0.25);
    expect(a.y - b.y).toBeCloseTo(b.y - c.y, 2); // same distance per quarter second
    expect(a.y - b.y).toBeGreaterThan(0.15);
  });

  it('letting go eases down and stops at the ends', () => {
    const up = run(0.5, 0, true, 3);
    expect(up.y).toBe(0);
    const down = run(up.y, up.v, false, 0.1);
    expect(down.y).toBeLessThan(0.02); // eases, doesn't drop
    expect(run(0.5, 0, false, 5).y).toBe(1);
  });
});
