import { describe, expect, it, vi } from 'vitest';

// smores.ts imports Phaser (needs a browser); stub it so the pure toast functions can be tested.
vi.mock('phaser', () => ({ Scene: class {}, Math: {}, Display: {} }));
vi.mock('../audio', () => ({ chip: { sfx: () => {} } }));

const { judge, stepToast, ZONES } = await import('./smores');

describe('s’mores toasting', () => {
  it('only toasts while in the fire, faster in a flare-up, and tops out at 1 (on fire)', () => {
    expect(stepToast(0.3, 0.5, false, 1)).toBe(0.3);
    const normal = stepToast(0, 0.5, true, 1);
    const flare = stepToast(0, 0.5, true, 1.8);
    expect(flare).toBeGreaterThan(normal);
    expect(stepToast(0.99, 1, true, 1)).toBe(1);
  });

  it('reaches the golden zone after a beat, not instantly', () => {
    let level = 0;
    let t = 0;
    while (judge(level) !== 'perfect' && t < 5) {
      level = stepToast(level, 1 / 60, true, 1);
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(0.9);
    expect(t).toBeLessThan(2);
    // the golden window lasts long enough to hit at normal heat (~a third of a second or more)
    const window = ((ZONES.goldTo - ZONES.goldFrom) / ((ZONES.goldFrom + ZONES.goldTo) / 2)) * 1.7;
    expect(window).toBeGreaterThan(0.3);
  });

  it('judges each zone', () => {
    expect(judge(0.2)).toBe('raw');
    expect(judge(0.5)).toBe('toasty');
    expect(judge(0.7)).toBe('perfect');
    expect(judge(0.85)).toBe('toasty');
    expect(judge(0.95)).toBe('toasty');
    expect(judge(1)).toBe('burnt');
  });
});
