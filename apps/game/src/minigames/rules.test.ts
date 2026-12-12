import { describe, expect, it, vi } from 'vitest';

// The minigames import Phaser (needs a browser); stub it so the pure rules can be tested.
vi.mock('phaser', () => ({ Scene: class {}, Math: {}, Display: {} }));
vi.mock('../audio', () => ({ chip: { sfx: () => {} } }));

const { settle } = await import('./cornhole');
const { isLit, LIT_S, DARK_S } = await import('./fireflies');
const { travelS } = await import('./dance');
const { stepTension } = await import('./fishing');

describe('cornhole sliding', () => {
  const up = { x: 0, y: -1 };
  it('a soft bag on the board stays on it; a hard one slides off the top', () => {
    expect(settle({ x: 120, y: 70 }, up, 0.1).pts).toBe(1);
    expect(settle({ x: 100, y: 22 }, up, 1).pts).toBe(0);
  });
  it('a bag that slides over the hole drops in', () => {
    expect(settle({ x: 120, y: 50 }, up, 0.7).pts).toBe(3);
  });
  it('grass grabs a short bag', () => {
    expect(settle({ x: 120, y: 120 }, up, 0.2).pts).toBe(0);
  });
});

describe('fireflies blink', () => {
  it('glow long enough to catch, then go dark for a while', () => {
    expect(LIT_S[0]).toBeGreaterThanOrEqual(1.2);
    expect(isLit(0.5, 1.5, 2)).toBe(true);
    expect(isLit(2.5, 1.5, 2)).toBe(false);
    expect(isLit(4, 1.5, 2)).toBe(true);
    expect(DARK_S[0]).toBeGreaterThan(1);
  });
});

describe('dance-off speeds up', () => {
  it('arrows fall slower at the start than at the end', () => {
    expect(travelS(2)).toBeCloseTo(1.4);
    expect(travelS(44)).toBeLessThan(1);
    expect(travelS(44)).toBeGreaterThan(0.85);
  });
});

describe('fishing line tension', () => {
  it('builds when reeling against a pulling fish, faster in a dash, and eases off otherwise', () => {
    const slow = stepTension(0, true, true, false, 0.5);
    const dash = stepTension(0, true, true, true, 0.5);
    expect(dash).toBeGreaterThan(slow);
    expect(stepTension(0.5, false, true, true, 0.5)).toBeLessThan(0.5);
    expect(stepTension(0.95, true, true, true, 1)).toBe(1);
  });
});
