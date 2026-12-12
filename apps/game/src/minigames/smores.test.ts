import { describe, expect, it, vi } from 'vitest';

// smores.ts imports Phaser (needs a browser); stub it so the pure toast functions can be tested.
vi.mock('phaser', () => ({ Scene: class {}, Math: {}, Display: {} }));
vi.mock('../audio', () => ({ chip: { sfx: () => {} } }));

const { judge, stepToast, goldCenter, GOLD_W } = await import('./smores');

describe('s’mores toasting', () => {
  it('only toasts while in the fire, faster in a flare-up, and tops out at 1 (on fire)', () => {
    expect(stepToast(0.3, 0.5, false, 1)).toBe(0.3);
    const normal = stepToast(0, 0.5, true, 1);
    const flare = stepToast(0, 0.5, true, 1.8);
    expect(flare).toBeGreaterThan(normal);
    expect(stepToast(0.99, 1, true, 1)).toBe(1);
  });

  it('the gold band is narrow and keeps moving, but never too close to raw or fire', () => {
    const cs = Array.from({ length: 600 }, (_, k) => goldCenter(k / 10));
    expect(Math.min(...cs)).toBeGreaterThan(0.38);
    expect(Math.max(...cs)).toBeLessThan(0.88);
    expect(Math.max(...cs) - Math.min(...cs)).toBeGreaterThan(0.3);
    expect(GOLD_W).toBeLessThan(0.15);
  });

  it('judges against where the band is right now', () => {
    expect(judge(0.2, 0.6)).toBe('raw');
    expect(judge(0.6, 0.6)).toBe('perfect');
    expect(judge(0.6, 0.45)).toBe('toasty');
    expect(judge(0.95, 0.6)).toBe('toasty');
    expect(judge(1, 0.6)).toBe('burnt');
    // the same marshmallow is perfect one moment and not the next
    expect(judge(0.7, 0.7)).toBe('perfect');
    expect(judge(0.7, 0.5)).not.toBe('perfect');
  });
});
