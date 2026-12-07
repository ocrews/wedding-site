/**
 * Original 8-bit art, drawn pixel by pixel at runtime (no image files, no third-party assets).
 * Everything here writes to a 2D canvas with integer rects, so it stays crisp when scaled.
 */
export type Ctx = CanvasRenderingContext2D;

export const PAL = {
  meadow: '#3f7d3a',
  meadowDark: '#2f6a2c',
  meadowLight: '#5a9a4a',
  lawn: '#5fa14d',
  lawnDark: '#4f8f3f',
  lawnLight: '#79b961',
  path: '#8fbf6a',
  pathDark: '#7aab57',
  gravel: '#b3ab9b',
  gravelDark: '#938c7e',
  gravelLight: '#cfc8b8',
  road: '#4d4d52',
  roadDark: '#3f3f44',
  roadLine: '#e0b04a',
  water: '#3b7fb8',
  waterLight: '#6aa7d8',
  waterDark: '#2c6595',
  plank: '#c49a6c',
  plankDark: '#a87d52',
  canvas: '#f3ead8',
  canvasShade: '#d8ccb2',
  gold: '#e0b04a',
  goldLight: '#f6d27a',
  leaf: '#2d5a27',
  leafLight: '#3f7d3a',
  leafHi: '#5a9a4a',
  bark: '#6b4423',
  barn: '#a63d2f',
  barnDark: '#7d2c22',
  barnTrim: '#f3ead8',
  door: '#2f7d4f',
  doorDark: '#1f5c38',
  stone: '#8a8a8a',
  stoneLight: '#b5b5b5',
  ink: '#1b1622',
  white: '#ffffff',
  pink: '#e58fb5',
  yellow: '#f2d14b',
  violet: '#7b4bb8',
  magenta: '#d97bd0',
  teal: '#3fc1b0',
};

/** Deterministic noise so the map looks the same every load. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export const px = (c: Ctx, x: number, y: number, color: string, w = 1, h = 1) => {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), w, h);
};

/** Filled pixel ellipse (no anti-aliasing). */
export function ellipse(c: Ctx, cx: number, cy: number, rx: number, ry: number, color: string) {
  c.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    c.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
  }
}

function speckle(c: Ctx, base: string, dots: [string, number][], seed: number, size = 16) {
  px(c, 0, 0, base, size, size);
  const r = rng(seed);
  for (const [color, n] of dots)
    for (let i = 0; i < n; i++) px(c, Math.floor(r() * size), Math.floor(r() * size), color);
}

function flowers(c: Ctx, s: number, base: string, dark: string) {
  speckle(c, base, [[dark, 10]], s);
  const r = rng(s * 3);
  const colors = [PAL.pink, PAL.yellow, PAL.white, PAL.magenta];
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(r() * 13) + 1;
    const y = Math.floor(r() * 13) + 1;
    px(c, x, y, colors[Math.floor(r() * colors.length)]!, 2, 2);
    px(c, x, y + 2, dark);
  }
}

/** Ground tiles, 16×16. Several seeds per kind give variety without visible repetition. */
export const GROUND: Record<string, (c: Ctx, seed: number) => void> = {
  meadow: (c, s) => {
    speckle(
      c,
      PAL.meadow,
      [
        [PAL.meadowDark, 18],
        [PAL.meadowLight, 6],
      ],
      s,
    );
    const r = rng(s * 7);
    for (let i = 0; i < 3; i++) {
      const x = Math.floor(r() * 14) + 1;
      const y = Math.floor(r() * 12) + 3;
      px(c, x, y, PAL.meadowDark, 1, 3);
      px(c, x + 1, y - 1, PAL.meadowLight);
    }
  },
  lawn: (c, s) =>
    speckle(
      c,
      PAL.lawn,
      [
        [PAL.lawnDark, 12],
        [PAL.lawnLight, 6],
      ],
      s,
    ),
  path: (c, s) =>
    speckle(
      c,
      PAL.path,
      [
        [PAL.pathDark, 10],
        [PAL.lawnLight, 4],
      ],
      s,
    ),
  gravel: (c, s) =>
    speckle(
      c,
      PAL.gravel,
      [
        [PAL.gravelDark, 22],
        [PAL.gravelLight, 14],
      ],
      s,
    ),
  road: (c, s) => {
    speckle(c, PAL.road, [[PAL.roadDark, 16]], s);
  },
  flowers: (c, s) => flowers(c, s, PAL.lawn, PAL.lawnDark),
  'meadow-flowers': (c, s) => flowers(c, s, PAL.meadow, PAL.meadowDark),
  'tent-floor': (c) => {
    px(c, 0, 0, PAL.plank, 16, 16);
    for (let y = 3; y < 16; y += 4) px(c, 0, y, PAL.plankDark, 16, 1);
    px(c, 5, 0, PAL.plankDark, 1, 3);
    px(c, 11, 4, PAL.plankDark, 1, 3);
    px(c, 3, 8, PAL.plankDark, 1, 3);
    px(c, 9, 12, PAL.plankDark, 1, 3);
  },
  water: (c, s) => {
    speckle(c, PAL.water, [[PAL.waterDark, 8]], s);
    const r = rng(s * 5);
    for (let i = 0; i < 2; i++)
      px(c, Math.floor(r() * 10), Math.floor(r() * 14) + 1, PAL.waterLight, 4, 1);
  },
};

/** Dance floor tile; `phase` shifts the colours so the floor slowly cycles (no strobing). */
export function danceTile(c: Ctx, phase: number) {
  const colors = [PAL.violet, PAL.magenta, PAL.teal, PAL.gold];
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++)
      px(c, x * 8, y * 8, colors[(x + y * 2 + phase) % colors.length]!, 8, 8);
  c.fillStyle = 'rgba(255,255,255,0.18)';
  c.fillRect(1, 1, 6, 1);
  c.fillRect(9, 9, 6, 1);
}

// ------------------------------------------------------------------ structures (w×h tiles)

export function tree(c: Ctx, w: number, h: number, seed: number) {
  const W = w * 16;
  const H = h * 16;
  ellipse(c, W / 2, H - 4, W / 2 - 3, 3, 'rgba(0,0,0,0.25)');
  px(c, W / 2 - 2, H - 10, PAL.bark, 4, 8);
  ellipse(c, W / 2, H / 2 - 2, W / 2 - 1, H / 2 - 3, PAL.leaf);
  ellipse(c, W / 2 - 2, H / 2 - 4, W / 2 - 4, H / 2 - 6, PAL.leafLight);
  const r = rng(seed);
  for (let i = 0; i < 10; i++) px(c, 6 + r() * (W - 12), 4 + r() * (H / 2), PAL.leafHi, 2, 2);
}

/** Hill-home: a grassy mound with a round green door and two round windows. */
export function hillHome(c: Ctx, w: number, h: number, doorCol: number) {
  const W = w * 16;
  const H = h * 16;
  ellipse(c, W / 2, H - 2, W / 2, 4, 'rgba(0,0,0,0.25)');
  ellipse(c, W / 2, H - 6, W / 2 - 1, H - 8, PAL.lawnDark);
  ellipse(c, W / 2 - 4, H - 10, W / 2 - 8, H - 16, PAL.lawn);
  const r = rng(99);
  for (let i = 0; i < 40; i++) px(c, 8 + r() * (W - 16), 6 + r() * (H - 24), PAL.lawnLight);
  for (let i = 0; i < 10; i++)
    px(c, 10 + r() * (W - 20), 8 + r() * (H - 30), [PAL.pink, PAL.yellow][i % 2]!, 2, 2);
  // stone front
  px(c, 8, H - 18, PAL.stone, W - 16, 16);
  for (let x = 8; x < W - 8; x += 6) px(c, x, H - 18, PAL.stoneLight, 4, 1);
  // round door
  const dx = doorCol * 16 + 8;
  ellipse(c, dx, H - 9, 8, 8, PAL.gold);
  ellipse(c, dx, H - 9, 7, 7, PAL.door);
  px(c, dx - 7, H - 9, PAL.door, 15, 9);
  px(c, dx, H - 16, PAL.doorDark, 1, 16);
  px(c, dx + 2, H - 9, PAL.gold, 2, 2);
  // round windows
  for (const wx of [24, W - 24]) {
    ellipse(c, wx, H - 12, 5, 5, PAL.bark);
    ellipse(c, wx, H - 12, 4, 4, PAL.goldLight);
    px(c, wx - 4, H - 12, PAL.bark, 9, 1);
    px(c, wx, H - 16, PAL.bark, 1, 9);
  }
}

export function barn(c: Ctx, w: number, h: number) {
  const W = w * 16;
  const H = h * 16;
  px(c, 0, 0, PAL.barnDark, W, H);
  for (let y = 2; y < H - 16; y += 4) px(c, 0, y, PAL.barn, W, 2);
  px(c, 0, 0, PAL.barnTrim, W, 2);
  px(c, W / 2 - 1, 0, PAL.barnTrim, 2, H - 16);
  // front wall with big door
  px(c, 0, H - 16, PAL.barn, W, 16);
  px(c, 0, H - 16, PAL.barnTrim, W, 1);
  const dw = Math.min(28, W - 8);
  px(c, W / 2 - dw / 2, H - 14, PAL.barnTrim, dw, 14);
  px(c, W / 2 - dw / 2 + 1, H - 13, PAL.barnDark, dw - 2, 13);
  for (let i = 0; i < dw - 2; i++) {
    px(c, W / 2 - dw / 2 + 1 + i, H - 13 + Math.floor((i * 12) / (dw - 2)), PAL.barnTrim);
    px(c, W / 2 + dw / 2 - 2 - i, H - 13 + Math.floor((i * 12) / (dw - 2)), PAL.barnTrim);
  }
}

/** Tent walls: striped canvas edge drawn around the floor. */
export function tentWall(c: Ctx, edge: 'h' | 'v', index: number) {
  px(c, 0, 0, PAL.canvas, 16, 16);
  if (edge === 'h') {
    for (let x = 0; x < 16; x += 8) px(c, x + (index % 2) * 4, 0, PAL.canvasShade, 4, 16);
    px(c, 0, 12, PAL.gold, 16, 2);
  } else {
    for (let y = 0; y < 16; y += 8) px(c, 0, y + (index % 2) * 4, PAL.canvasShade, 16, 4);
    px(c, 12, 0, PAL.gold, 2, 16);
  }
}

export function lantern(c: Ctx, lit: boolean) {
  px(c, 7, 4, PAL.bark, 2, 12);
  px(c, 4, 2, PAL.bark, 8, 2);
  if (lit) ellipse(c, 8, 7, 5, 5, 'rgba(246,210,122,0.35)');
  px(c, 5, 4, PAL.ink, 6, 6);
  px(c, 6, 5, lit ? PAL.goldLight : PAL.gold, 4, 4);
}

export function shed(c: Ctx, w: number, h: number) {
  const W = w * 16;
  const H = h * 16;
  px(c, 2, 4, PAL.stoneLight, W - 4, H - 4);
  for (let y = 6; y < H - 6; y += 3) px(c, 2, y, PAL.stone, W - 4, 1);
  px(c, W / 2 - 4, H - 12, PAL.bark, 8, 12);
}

export function fountain(c: Ctx, w: number, h: number) {
  const W = w * 16;
  const H = h * 16;
  ellipse(c, W / 2, H / 2, W / 2 - 1, H / 2 - 2, PAL.stoneLight);
  ellipse(c, W / 2, H / 2, W / 2 - 4, H / 2 - 5, PAL.water);
  ellipse(c, W / 2, H / 2 - 2, 3, 3, PAL.waterLight);
  px(c, W / 2 - 1, H / 2 - 8, PAL.white, 2, 6);
}

export function arch(c: Ctx, w: number) {
  const W = w * 16;
  px(c, 2, 2, PAL.bark, 3, 14);
  px(c, W - 5, 2, PAL.bark, 3, 14);
  px(c, 2, 1, PAL.bark, W - 4, 3);
  const r = rng(7);
  for (let i = 0; i < 18; i++) {
    const x = 1 + r() * (W - 4);
    px(c, x, r() * 5, [PAL.pink, PAL.white, PAL.yellow, PAL.leafHi][i % 4]!, 2, 2);
  }
}

export function signpost(c: Ctx) {
  px(c, 7, 6, PAL.bark, 2, 10);
  px(c, 1, 2, PAL.bark, 14, 7);
  px(c, 2, 3, PAL.plank, 12, 5);
  px(c, 4, 5, PAL.ink, 8, 1);
}

// ------------------------------------------------------------------ characters (16×16)

export interface Look {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
}

export const DIRS = ['down', 'left', 'right', 'up'] as const;
export type Dir = (typeof DIRS)[number];

/** A little adventurer; frame 0/1 alternates the feet. */
export function person(c: Ctx, look: Look, dir: Dir, frame: number) {
  ellipse(c, 8, 15, 5, 1, 'rgba(0,0,0,0.3)');
  // legs
  const step = frame === 1 ? 1 : 0;
  px(c, 5, 12, look.pants, 2, 3 - step);
  px(c, 9, 12, look.pants, 2, 2 + step);
  // body
  px(c, 4, 8, look.shirt, 8, 5);
  px(c, 3, 9, look.shirt, 1, 3);
  px(c, 12, 9, look.shirt, 1, 3);
  px(c, 3, 12, look.skin, 1, 1);
  px(c, 12, 12, look.skin, 1, 1);
  // head
  px(c, 4, 2, look.skin, 8, 6);
  px(c, 4, 1, look.hair, 8, 2);
  if (dir === 'up') {
    px(c, 4, 2, look.hair, 8, 5);
  } else if (dir === 'down') {
    px(c, 4, 2, look.hair, 1, 3);
    px(c, 11, 2, look.hair, 1, 3);
    px(c, 6, 5, PAL.ink);
    px(c, 9, 5, PAL.ink);
  } else {
    const back = dir === 'left' ? 9 : 4;
    px(c, back, 2, look.hair, 3, 4);
    px(c, dir === 'left' ? 5 : 10, 5, PAL.ink);
  }
}

export function owl(c: Ctx, frame: number) {
  ellipse(c, 8, 15, 5, 1, 'rgba(0,0,0,0.3)');
  ellipse(c, 8, 9, 5, 6, '#9b7653');
  ellipse(c, 8, 10, 3, 4, '#d9c2a0');
  ellipse(c, 6, 6, 2, 2, PAL.white);
  ellipse(c, 10, 6, 2, 2, PAL.white);
  px(c, 6, frame ? 5 : 6, PAL.ink);
  px(c, 10, 6, PAL.ink);
  px(c, 7, 8, PAL.gold, 2, 1);
  px(c, 4, 2, '#9b7653', 2, 2);
  px(c, 10, 2, '#9b7653', 2, 2);
}

export const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
