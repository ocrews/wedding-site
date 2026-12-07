/**
 * Original pixel art, drawn at runtime with integer rects on a 2D canvas (no image files, no
 * third-party assets, no book/film IP). Style goals: warm palette, crisp dark outlines, soft
 * shadows, buildings in a slight top-down 3/4 view.
 */
import { type AvatarLook, HAIR_COLORS, OUTFIT_COLORS, SKIN_TONES } from '@wedding/schema/avatar';

export type Ctx = CanvasRenderingContext2D;

export const PAL = {
  ink: '#1d1a24',
  shadow: 'rgba(16,24,18,0.28)',
  meadow: '#4a8c3f',
  meadowDark: '#3a7433',
  meadowLight: '#69a852',
  lawn: '#68ad4f',
  lawnDark: '#559a42',
  lawnLight: '#86c464',
  path: '#a6cc72',
  pathDark: '#8fb95e',
  gravel: '#bdb3a0',
  gravelDark: '#9d9482',
  gravelLight: '#d8d0bd',
  road: '#4f4f57',
  roadDark: '#42424a',
  roadLine: '#e8c15a',
  water: '#3f8fc9',
  waterLight: '#7cc0ea',
  waterDark: '#2f73a8',
  plank: '#d2a874',
  plankDark: '#b48957',
  plankLight: '#e3bf8d',
  canvas: '#f6efdf',
  gold: '#e8b84a',
  goldLight: '#ffe08a',
  leaf: '#2f6b33',
  leafMid: '#3f8a3e',
  leafLight: '#5aa64c',
  leafHi: '#8ccf62',
  bark: '#6e4626',
  barkDark: '#4f311a',
  roof: '#b5452f',
  roofDark: '#8c3322',
  roofLight: '#d0624a',
  wall: '#c95a3e',
  trim: '#f6efdf',
  door: '#2f8a55',
  doorDark: '#216641',
  stone: '#9a968e',
  stoneDark: '#7a766f',
  stoneLight: '#c4c0b6',
  hay: '#e2c160',
  hayDark: '#bf9d3d',
  white: '#ffffff',
  pink: '#f08fb8',
  yellow: '#f6d84e',
  violet: '#8a55c8',
  magenta: '#e07fd6',
  teal: '#45c9b6',
  neon: '#7dff8a',
};

/** Deterministic noise so the map looks the same on every load. */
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

/** 1-px dark outline around everything opaque on the canvas (the classic handheld look). */
export function outline(c: Ctx, color = PAL.ink) {
  const { width: w, height: h } = c.canvas;
  const img = c.getImageData(0, 0, w, h);
  const a = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : img.data[(y * w + x) * 4 + 3]!;
  const edge: [number, number][] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (
        a(x, y) < 40 &&
        (a(x - 1, y) > 200 || a(x + 1, y) > 200 || a(x, y - 1) > 200 || a(x, y + 1) > 200)
      )
        edge.push([x, y]);
  c.fillStyle = color;
  for (const [x, y] of edge) c.fillRect(x, y, 1, 1);
}

function speckle(c: Ctx, base: string, dots: [string, number][], seed: number, size = 16) {
  px(c, 0, 0, base, size, size);
  const r = rng(seed);
  for (const [color, n] of dots)
    for (let i = 0; i < n; i++) px(c, Math.floor(r() * size), Math.floor(r() * size), color);
}

function tufts(c: Ctx, seed: number, dark: string, light: string, n = 3) {
  const r = rng(seed * 7 + 3);
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * 13) + 1;
    const y = Math.floor(r() * 12) + 3;
    px(c, x, y, dark);
    px(c, x + 2, y, dark);
    px(c, x + 1, y - 1, dark);
    px(c, x + 1, y - 2, light);
  }
}

function flowers(c: Ctx, s: number, base: string, dark: string) {
  speckle(c, base, [[dark, 10]], s);
  const r = rng(s * 3);
  const colors = [PAL.pink, PAL.yellow, PAL.white, PAL.magenta];
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(r() * 12) + 2;
    const y = Math.floor(r() * 12) + 2;
    const col = colors[Math.floor(r() * colors.length)]!;
    px(c, x, y - 1, col);
    px(c, x - 1, y, col);
    px(c, x + 1, y, col);
    px(c, x, y + 1, col);
    px(c, x, y, PAL.yellow);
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
        [PAL.meadowDark, 14],
        [PAL.meadowLight, 5],
      ],
      s,
    );
    tufts(c, s, PAL.meadowDark, PAL.meadowLight, 3);
  },
  lawn: (c, s) => {
    speckle(
      c,
      PAL.lawn,
      [
        [PAL.lawnDark, 10],
        [PAL.lawnLight, 5],
      ],
      s,
    );
    tufts(c, s, PAL.lawnDark, PAL.lawnLight, 1);
  },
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
  gravel: (c, s) => {
    speckle(
      c,
      PAL.gravel,
      [
        [PAL.gravelDark, 18],
        [PAL.gravelLight, 14],
      ],
      s,
    );
    const r = rng(s * 11);
    for (let i = 0; i < 3; i++)
      px(c, Math.floor(r() * 14), Math.floor(r() * 14), PAL.stoneDark, 2, 1);
  },
  road: (c, s) => speckle(c, PAL.road, [[PAL.roadDark, 16]], s),
  flowers: (c, s) => flowers(c, s, PAL.lawn, PAL.lawnDark),
  'meadow-flowers': (c, s) => flowers(c, s, PAL.meadow, PAL.meadowDark),
  'tent-floor': (c, s) => {
    px(c, 0, 0, PAL.plank, 16, 16);
    for (let y = 0; y < 16; y += 4) {
      px(c, 0, y, PAL.plankLight, 16, 1);
      px(c, 0, y + 3, PAL.plankDark, 16, 1);
    }
    const r = rng(s);
    for (let y = 0; y < 16; y += 4) px(c, Math.floor(r() * 14) + 1, y + 1, PAL.plankDark, 1, 2);
  },
  water: (c, s) => {
    speckle(c, PAL.water, [[PAL.waterDark, 8]], s);
    const r = rng(s * 5);
    for (let i = 0; i < 2; i++) {
      const x = Math.floor(r() * 10);
      const y = Math.floor(r() * 13) + 1;
      px(c, x, y, PAL.waterLight, 4, 1);
      px(c, x + 1, y - 1, PAL.waterLight, 2, 1);
    }
  },
};

/** Dance floor tile; `phase` shifts the colours so the floor slowly cycles (no strobing). */
export function danceTile(c: Ctx, phase: number) {
  const colors = [PAL.violet, PAL.magenta, PAL.teal, PAL.gold];
  for (let y = 0; y < 2; y++)
    for (let x = 0; x < 2; x++) {
      const col = colors[(x + y * 2 + phase) % colors.length]!;
      px(c, x * 8, y * 8, col, 8, 8);
      px(c, x * 8, y * 8, 'rgba(255,255,255,0.25)', 8, 1);
      px(c, x * 8, y * 8 + 7, 'rgba(0,0,0,0.2)', 8, 1);
    }
}

// ------------------------------------------------------------------ structures (w×h tiles)

export function tree(c: Ctx, w: number, h: number, seed: number) {
  const W = w * 16;
  const H = h * 16;
  px(c, W / 2 - 2, H - 9, PAL.bark, 4, 7);
  px(c, W / 2 + 1, H - 9, PAL.barkDark, 1, 7);
  ellipse(c, W / 2, H / 2 - 3, W / 2 - 2, H / 2 - 5, PAL.leaf);
  ellipse(c, W / 2 - 1, H / 2 - 4, W / 2 - 4, H / 2 - 7, PAL.leafMid);
  ellipse(c, W / 2 - 3, H / 2 - 6, W / 2 - 8, H / 2 - 10, PAL.leafLight);
  const r = rng(seed);
  for (let i = 0; i < 8; i++) px(c, 7 + r() * (W - 16), 5 + r() * (H / 2 - 6), PAL.leafHi, 2, 1);
  outline(c);
}

/** Hill-home seen from above: grassy mound, chimney, round green door on the east (road) side. */
export function hillHome(c: Ctx, w: number, h: number, doorRow: number) {
  const W = w * 16;
  const H = h * 16;
  ellipse(c, W / 2 - 2, H / 2, W / 2 - 3, H / 2 - 2, PAL.lawnDark);
  ellipse(c, W / 2 - 4, H / 2 - 2, W / 2 - 7, H / 2 - 6, PAL.lawn);
  ellipse(c, W / 2 - 8, H / 2 - 6, W / 2 - 18, H / 2 - 14, PAL.lawnLight);
  const r = rng(99);
  for (let i = 0; i < 26; i++)
    px(
      c,
      14 + r() * (W - 36),
      10 + r() * (H - 24),
      [PAL.pink, PAL.yellow, PAL.white][i % 3]!,
      2,
      2,
    );
  // chimney + round skylight
  px(c, W / 2 + 4, 8, PAL.stone, 7, 9);
  px(c, W / 2 + 4, 8, PAL.stoneLight, 7, 2);
  ellipse(c, W / 2 - 22, H / 2 + 6, 5, 4, PAL.bark);
  ellipse(c, W / 2 - 22, H / 2 + 6, 3, 2, PAL.goldLight);
  // stone doorway framing the round door on the east edge
  const dy = doorRow * 16 + 8;
  const dx = W - 9;
  px(c, dx - 6, dy - 12, PAL.stone, 12, 24);
  for (let y = dy - 12; y < dy + 12; y += 4) px(c, dx - 6, y, PAL.stoneLight, 12, 1);
  ellipse(c, dx + 2, dy, 7, 9, PAL.gold);
  ellipse(c, dx + 2, dy, 6, 8, PAL.door);
  px(c, dx + 2, dy - 8, PAL.doorDark, 1, 16);
  px(c, dx - 1, dy, PAL.goldLight, 2, 2);
  outline(c);
}

/**
 * Red barn in 3/4 view: roof, visible south wall, sliding doors on the east side (toward the
 * gravel yard) and a roll-up garage door on the west side (toward the tent).
 */
export function barn(c: Ctx, w: number, h: number, small = false) {
  const W = w * 16;
  const H = h * 16;
  const wallH = small ? 12 : 18;
  px(c, 2, 0, PAL.roof, W - 4, H - wallH);
  px(c, 2, 0, PAL.roofLight, W - 4, Math.floor((H - wallH) / 2));
  for (let y = 3; y < H - wallH; y += 4) px(c, 2, y, PAL.roofDark, W - 4, 1);
  px(c, 2, Math.floor((H - wallH) / 2), PAL.trim, W - 4, 1);
  px(c, 2, H - wallH, PAL.wall, W - 4, wallH);
  for (let x = 6; x < W - 4; x += 4) px(c, x, H - wallH, PAL.roofDark, 1, wallH);
  px(c, 2, H - wallH, PAL.trim, W - 4, 1);
  px(c, 2, H - 1, PAL.trim, W - 4, 1);
  if (!small) {
    const ey = Math.floor(H / 2) - 12;
    px(c, W - 6, ey, PAL.trim, 4, 26);
    px(c, W - 5, ey + 1, PAL.roofDark, 2, 24);
    px(c, W - 6, ey + 12, PAL.trim, 4, 1);
    const gy = Math.floor(H / 2) - 6;
    px(c, 2, gy, PAL.stoneLight, 4, 22);
    for (let y = gy + 2; y < gy + 22; y += 3) px(c, 2, y, PAL.stoneDark, 4, 1);
    px(c, W / 2 - 4, H - wallH + 5, PAL.trim, 8, 7);
    px(c, W / 2 - 3, H - wallH + 6, PAL.goldLight, 6, 5);
    px(c, W / 2, H - wallH + 6, PAL.trim, 1, 5);
  }
  outline(c);
}

export function tentPole(c: Ctx) {
  px(c, 7, 0, PAL.trim, 3, 15);
  px(c, 9, 0, PAL.stoneLight, 1, 15);
  px(c, 6, 2, PAL.goldLight, 5, 3);
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 8, 3, 5, 4, 'rgba(255,224,138,0.35)');
  ellipse(c, 8, 14, 4, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

/** String lights between two points (decoration drawn over the floor). */
export function stringLights(c: Ctx, x0: number, y0: number, x1: number, y1: number, seed: number) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  const r = rng(seed);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const sag = Math.sin(t * Math.PI) * 4;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + (x0 !== x1 ? sag : 0);
    px(c, x, y, 'rgba(29,26,36,0.6)');
    if (i % 6 === 3)
      px(
        c,
        x - 1,
        y + 1,
        [PAL.goldLight, PAL.pink, PAL.teal, PAL.yellow][Math.floor(r() * 4)]!,
        2,
        2,
      );
  }
}

export function djBooth(c: Ctx, w: number) {
  const W = w * 16;
  px(c, 1, 3, PAL.ink, W - 2, 12);
  px(c, 2, 4, '#2b2440', W - 4, 10);
  px(c, 2, 4, PAL.violet, W - 4, 1);
  for (const x of [3, W - 10]) {
    px(c, x, 5, '#111111', 7, 8);
    ellipse(c, x + 3, 9, 2, 2, PAL.stoneDark);
  }
  ellipse(c, W / 2 - 6, 8, 3, 2, PAL.stone);
  ellipse(c, W / 2 + 6, 8, 3, 2, PAL.stone);
  px(c, W / 2 - 2, 5, PAL.teal, 4, 3);
  outline(c);
}

export function hayBale(c: Ctx) {
  px(c, 1, 4, PAL.hay, 14, 11);
  for (let x = 2; x < 15; x += 3) px(c, x, 4, PAL.hayDark, 1, 11);
  px(c, 1, 4, PAL.goldLight, 14, 1);
  outline(c);
}

export function barrel(c: Ctx) {
  ellipse(c, 8, 9, 6, 6, PAL.bark);
  px(c, 2, 6, PAL.stoneDark, 13, 1);
  px(c, 2, 12, PAL.stoneDark, 13, 1);
  ellipse(c, 8, 4, 5, 2, PAL.barkDark);
  outline(c);
}

/** White folding chair facing the arch (north). */
export function chair(c: Ctx) {
  px(c, 3, 2, PAL.white, 10, 3);
  px(c, 3, 6, PAL.canvas, 10, 6);
  px(c, 3, 12, PAL.stoneLight, 2, 3);
  px(c, 11, 12, PAL.stoneLight, 2, 3);
  outline(c);
}

export function fence(c: Ctx) {
  px(c, 6, 0, PAL.plankLight, 4, 16);
  px(c, 9, 0, PAL.plankDark, 1, 16);
  px(c, 0, 4, PAL.plank, 16, 2);
  px(c, 0, 10, PAL.plank, 16, 2);
}

export function shed(c: Ctx, w: number, h: number) {
  const W = w * 16;
  const H = h * 16;
  px(c, 2, 2, PAL.stoneDark, W - 4, H - 12);
  for (let y = 4; y < H - 10; y += 3) px(c, 2, y, PAL.stone, W - 4, 1);
  px(c, 2, H - 10, PAL.stoneLight, W - 4, 9);
  px(c, W / 2 - 3, H - 9, PAL.bark, 6, 8);
  outline(c);
}

export function fountain(c: Ctx, w: number, h: number) {
  const W = w * 16;
  const H = h * 16;
  ellipse(c, W / 2, H / 2 + 1, W / 2 - 1, H / 2 - 3, PAL.stoneLight);
  ellipse(c, W / 2, H / 2 + 1, W / 2 - 4, H / 2 - 6, PAL.water);
  ellipse(c, W / 2 - 2, H / 2 - 1, 3, 1, PAL.waterLight);
  px(c, W / 2 - 1, H / 2 - 8, PAL.stone, 3, 8);
  px(c, W / 2 - 1, H / 2 - 12, PAL.waterLight, 2, 4);
  outline(c);
}

export function arch(c: Ctx, w: number) {
  const W = w * 16;
  px(c, 2, 4, PAL.trim, 3, 12);
  px(c, W - 5, 4, PAL.trim, 3, 12);
  px(c, 2, 2, PAL.trim, W - 4, 3);
  const r = rng(7);
  for (let i = 0; i < 28; i++) {
    const x = 1 + r() * (W - 4);
    const y = r() < 0.6 ? r() * 6 : 4 + r() * 10;
    if (y > 6 && x > 6 && x < W - 7) continue;
    px(c, x, y, [PAL.pink, PAL.white, PAL.yellow, PAL.leafLight][i % 4]!, 2, 2);
  }
  outline(c);
}

export function signpost(c: Ctx) {
  px(c, 7, 7, PAL.bark, 2, 8);
  px(c, 1, 2, PAL.plank, 14, 7);
  px(c, 1, 2, PAL.plankLight, 14, 1);
  px(c, 3, 4, PAL.barkDark, 10, 1);
  px(c, 3, 6, PAL.barkDark, 7, 1);
  outline(c);
}

// ------------------------------------------------------------------ characters (16×24)

export const DIRS = ['down', 'left', 'right', 'up'] as const;
export type Dir = (typeof DIRS)[number];
export const CHAR_W = 16;
export const CHAR_H = 28;
/** Characters are drawn 6px lower than the canvas top so tall hats fit. */
const Y0 = 6;

export interface Outfit {
  /** Wedding outfit replaces the everyday clothes. */
  wedding?: 'suit' | 'dress' | undefined;
}

function shade(hexColor: string, f: number) {
  const n = parseInt(hexColor.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`;
}

/** A guest or couple character, 16×24. Frame 0 = standing, 1/2 = walking. */
export function character(c: Ctx, look: AvatarLook, dir: Dir, frame: number, outfit: Outfit = {}) {
  c.save();
  c.translate(0, Y0);
  const skin: string = SKIN_TONES[look.skin] ?? SKIN_TONES[1];
  const skinDark = shade(skin, 0.82);
  const hair: string = HAIR_COLORS[look.hairColor] ?? HAIR_COLORS[1];
  const hairLight = shade(hair, 1.35);
  let top: string = OUTFIT_COLORS[look.top] ?? OUTFIT_COLORS[0];
  let bottom: string = OUTFIT_COLORS[look.bottom] ?? OUTFIT_COLORS[2];
  const suit = outfit.wedding === 'suit';
  const dress = outfit.wedding === 'dress';
  if (suit) top = bottom = '#2b2b33';
  if (dress) top = bottom = '#fbf7ee';
  const broad = look.build === 'broad';
  const bx = broad ? 3 : 4;
  const bw = broad ? 10 : 8;
  const side = dir === 'left' || dir === 'right';
  const step = frame === 0 ? 0 : frame === 1 ? 1 : -1;

  // legs / skirt
  if (dress) {
    px(c, bx - 1, 16, bottom, bw + 2, 5);
    px(c, bx - 1, 20, shade(bottom, 0.9), bw + 2, 1);
  } else if (side) {
    px(c, 6, 16, bottom, 4, 4 - Math.abs(step));
    px(c, 6 + step, 20 - Math.abs(step), PAL.barkDark, 4, 1);
  } else {
    px(c, 5, 16, bottom, 3, 4 + (step > 0 ? -1 : 0));
    px(c, 8, 16, bottom, 3, 4 + (step < 0 ? -1 : 0));
    px(c, 5, step > 0 ? 19 : 20, PAL.barkDark, 3, 1);
    px(c, 8, step < 0 ? 19 : 20, PAL.barkDark, 3, 1);
  }
  // torso + arms
  px(c, bx, 10, top, bw, 6);
  px(c, bx, 10, shade(top, 1.15), bw, 1);
  if (suit) {
    px(c, 7, 10, '#fbf7ee', 2, 4);
    px(c, 7, 11, '#c0392b', 2, 1);
  }
  if (side) {
    const ax = dir === 'left' ? 7 + step : 7 - step;
    px(c, ax, 11, shade(top, 0.85), 2, 4);
    px(c, ax, 15, skin, 2, 1);
  } else {
    px(c, bx - 1, 11 + (step > 0 ? 1 : 0), shade(top, 0.85), 1, 4);
    px(c, bx + bw, 11 + (step < 0 ? 1 : 0), shade(top, 0.85), 1, 4);
    px(c, bx - 1, 15 + (step > 0 ? 1 : 0), skin, 1, 1);
    px(c, bx + bw, 15 + (step < 0 ? 1 : 0), skin, 1, 1);
  }
  // head
  px(c, 4, 2, skin, 8, 7);
  px(c, 5, 1, skin, 6, 1);
  px(c, 4, 9, skinDark, 8, 1);
  if (dir === 'down') {
    px(c, 6, 5, PAL.ink, 1, 2);
    px(c, 9, 5, PAL.ink, 1, 2);
    px(c, 5, 7, 'rgba(240,143,184,0.6)', 1, 1);
    px(c, 10, 7, 'rgba(240,143,184,0.6)', 1, 1);
  } else if (side) {
    px(c, dir === 'left' ? 5 : 10, 5, PAL.ink, 1, 2);
  }
  // hair
  const h = (x: number, y: number, w = 1, hh = 1) => px(c, x, y, hair, w, hh);
  const style = look.hairStyle;
  if (style === 'buzz') h(4, 1, 8, 2);
  else if (style !== 'bald') {
    h(4, 0, 8, 3);
    h(5, -1, 6, 1);
    px(c, 6, 0, hairLight, 3, 1);
    if (dir === 'up') h(4, 2, 8, 6);
    else if (side) {
      h(dir === 'left' ? 9 : 4, 2, 3, 4);
    } else {
      h(4, 2, 1, 3);
      h(11, 2, 1, 3);
      h(5, 2, 2, 1);
    }
    if (style === 'long') {
      if (dir === 'up') h(4, 2, 8, 9);
      else if (side) h(dir === 'left' ? 9 : 4, 2, 3, 9);
      else {
        h(3, 2, 2, 9);
        h(11, 2, 2, 9);
      }
    }
    if (style === 'curly') {
      for (let x = 3; x <= 11; x += 2) h(x, -1, 2, 2);
      if (!side && dir !== 'up') {
        h(3, 2, 1, 5);
        h(12, 2, 1, 5);
      }
    }
    if (style === 'bun') {
      ellipse(c, 8, -1, 3, 1, hair);
      px(c, 7, -2, hairLight, 2, 1);
    }
    if (style === 'ponytail') {
      if (dir === 'up') h(7, 7, 2, 6);
      else if (side) h(dir === 'left' ? 12 : 2, 3, 2, 7);
      else h(12, 4, 1, 4);
    }
  }
  // facial hair
  if (dir !== 'up') {
    if (look.facialHair === 'beard') {
      if (side) px(c, dir === 'left' ? 4 : 7, 7, hair, 5, 3);
      else {
        px(c, 5, 7, hair, 6, 3);
        px(c, 4, 6, hair, 1, 3);
        px(c, 11, 6, hair, 1, 3);
      }
    } else if (look.facialHair === 'mustache') {
      px(c, side ? (dir === 'left' ? 4 : 9) : 6, 7, hair, side ? 3 : 4, 1);
    }
  }
  // glasses
  if (look.glasses && dir !== 'up') {
    if (side) px(c, dir === 'left' ? 4 : 9, 4, PAL.ink, 3, 3);
    else {
      px(c, 5, 4, PAL.ink, 3, 3);
      px(c, 8, 4, PAL.ink, 3, 3);
      px(c, 6, 5, '#cfe8f5', 1, 1);
      px(c, 9, 5, '#cfe8f5', 1, 1);
    }
  }
  // veil, accessories
  if (dress && dir !== 'down') px(c, 3, 0, 'rgba(255,255,255,0.8)', 10, 10);
  const acc = look.accessory;
  if (acc === 'flowercrown' || dress) {
    for (let x = 4; x <= 11; x++)
      px(c, x, 0, [PAL.pink, PAL.yellow, PAL.white, PAL.leafLight][x % 4]!);
  } else if (acc === 'hat') {
    px(c, 3, 1, PAL.barkDark, 10, 1);
    px(c, 5, -2, PAL.bark, 6, 3);
    px(c, 5, 0, PAL.gold, 6, 1);
  } else if (acc === 'bowtie' && !suit) {
    px(c, 6, 10, PAL.roof, 4, 1);
    px(c, 7, 11, PAL.roof, 2, 1);
  } else if (acc === 'glowsticks') {
    const gx = side ? (dir === 'left' ? 6 : 9) : bx + bw;
    px(c, gx + 1, 12, PAL.neon, 1, 5);
  } else {
    earned(c, acc, dir, side, bx + bw);
  }
  c.restore();
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  if (acc === 'glowsticks') {
    const gx = side ? (dir === 'left' ? 6 : 9) : bx + bw;
    px(c, gx, 13 + Y0, 'rgba(125,255,138,0.4)', 3, 6);
  }
  if (acc === 'fireflyjar' || acc === 'lantern') {
    const gx = side ? (dir === 'left' ? 5 : 8) : bx + bw - 1;
    ellipse(c, gx + 2, 15 + Y0, 4, 4, 'rgba(255,224,138,0.35)');
  }
  ellipse(c, 8, 21 + Y0, 5, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

/** Simple NPC look derived from a seed (NPCs aren't customised). */
export function npcLook(seed: number): AvatarLook {
  const hairStyles = ['short', 'long', 'curly', 'bun', 'ponytail', 'buzz'] as const;
  return {
    build: seed % 2 ? 'broad' : 'slim',
    skin: (seed * 3) % 6,
    hairStyle: hairStyles[seed % hairStyles.length]!,
    hairColor: (seed * 5) % 6,
    top: (seed * 7) % 10,
    bottom: 7,
    facialHair: seed % 3 === 0 ? 'beard' : 'none',
    glasses: seed % 4 === 1,
    accessory: 'none',
  };
}

export function owl(c: Ctx) {
  ellipse(c, 8, 15, 6, 7, '#9b7653');
  ellipse(c, 8, 17, 4, 5, '#e2cda6');
  ellipse(c, 5, 11, 3, 3, PAL.white);
  ellipse(c, 11, 11, 3, 3, PAL.white);
  px(c, 5, 11, PAL.ink, 2, 2);
  px(c, 11, 11, PAL.ink, 2, 2);
  px(c, 7, 14, PAL.gold, 2, 2);
  px(c, 3, 7, '#9b7653', 2, 3);
  px(c, 11, 7, '#9b7653', 2, 3);
  px(c, 6, 22, PAL.gold, 1, 1);
  px(c, 9, 22, PAL.gold, 1, 1);
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 8, 23, 5, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

/** Accessories earned in the game (G4). Head items sit on the hair; held items by the right hand. */
function earned(c: Ctx, acc: string, dir: Dir, side: boolean, handX: number) {
  const front = dir !== 'up';
  const hx = side ? (dir === 'left' ? 6 : 9) : handX; // hand
  switch (acc) {
    case 'partyhat':
      px(c, 7, -5, PAL.white, 2, 1);
      px(c, 7, -4, PAL.pink, 2, 1);
      px(c, 6, -3, PAL.yellow, 4, 1);
      px(c, 6, -2, PAL.pink, 4, 1);
      px(c, 5, -1, PAL.teal, 6, 1);
      px(c, 5, 0, PAL.pink, 6, 1);
      break;
    case 'buckethat':
      px(c, 3, 1, '#c9b27c', 10, 1);
      px(c, 5, -2, '#d8c38e', 6, 3);
      px(c, 5, 0, '#8a7445', 6, 1);
      break;
    case 'shades':
      if (!front) break;
      if (side) px(c, dir === 'left' ? 4 : 9, 4, PAL.ink, 3, 2);
      else {
        px(c, 4, 4, PAL.ink, 8, 1);
        px(c, 5, 5, PAL.ink, 3, 1);
        px(c, 8, 5, PAL.ink, 3, 1);
        px(c, 5, 4, '#6b8aa8', 1, 1);
        px(c, 8, 4, '#6b8aa8', 1, 1);
      }
      break;
    case 'crown':
      px(c, 5, -1, PAL.gold, 6, 2);
      px(c, 5, -2, PAL.gold, 1, 1);
      px(c, 7, -3, PAL.goldLight, 2, 2);
      px(c, 10, -2, PAL.gold, 1, 1);
      if (front) px(c, 7, -1, PAL.roof, 2, 1);
      break;
    case 'headphones':
      px(c, 4, -1, PAL.ink, 8, 1);
      if (side) px(c, dir === 'left' ? 8 : 5, 3, PAL.magenta, 3, 3);
      else {
        px(c, 3, 3, PAL.magenta, 2, 4);
        px(c, 11, 3, PAL.magenta, 2, 4);
      }
      break;
    case 'cowboyhat':
      px(c, 2, 1, PAL.bark, 12, 1);
      px(c, 2, 0, PAL.bark, 1, 1);
      px(c, 13, 0, PAL.bark, 1, 1);
      px(c, 5, -2, PAL.bark, 6, 3);
      px(c, 7, -2, PAL.barkDark, 2, 1);
      px(c, 5, 0, PAL.gold, 6, 1);
      break;
    case 'gnomehat':
      px(c, 9, -6, PAL.roof, 1, 1);
      px(c, 8, -5, PAL.roof, 2, 1);
      px(c, 7, -4, PAL.roof, 3, 1);
      px(c, 6, -3, PAL.roof, 4, 1);
      px(c, 5, -2, PAL.roof, 6, 1);
      px(c, 4, -1, PAL.roofLight, 8, 2);
      break;
    case 'mushroomcap':
      ellipse(c, 8, -1, 6, 2, PAL.roof);
      px(c, 3, 1, '#f3e4c8', 10, 1);
      px(c, 5, -2, PAL.white, 2, 1);
      px(c, 9, -3, PAL.white, 1, 1);
      px(c, 11, -1, PAL.white, 1, 1);
      break;
    case 'fireflyjar':
      px(c, hx, 13, '#cfe8f5', 3, 4);
      px(c, hx, 12, PAL.bark, 3, 1);
      px(c, hx + 1, 14, PAL.goldLight, 1, 1);
      px(c, hx + 2, 15, PAL.yellow, 1, 1);
      break;
    case 'lantern':
      px(c, hx + 1, 11, PAL.ink, 1, 1);
      px(c, hx, 12, PAL.ink, 3, 1);
      px(c, hx, 13, PAL.goldLight, 3, 3);
      px(c, hx, 16, PAL.ink, 3, 1);
      break;
  }
}

/** 16×16 pickups and stations (G4). */
export function gnome(c: Ctx) {
  px(c, 7, 1, PAL.roof, 2, 1);
  px(c, 6, 2, PAL.roof, 4, 2);
  px(c, 5, 4, PAL.roof, 6, 2);
  px(c, 6, 6, '#f2c9a0', 4, 2);
  px(c, 5, 8, PAL.white, 6, 3);
  px(c, 5, 11, '#3b7fb8', 6, 3);
  px(c, 5, 14, PAL.barkDark, 2, 1);
  px(c, 9, 14, PAL.barkDark, 2, 1);
  outline(c);
}

export function mushroom(c: Ctx) {
  ellipse(c, 8, 8, 6, 3, PAL.violet);
  px(c, 5, 6, PAL.white, 2, 1);
  px(c, 10, 7, PAL.white, 1, 1);
  px(c, 8, 5, PAL.teal, 1, 1);
  px(c, 7, 10, '#f3e4c8', 2, 4);
  outline(c);
}

export function questItem(c: Ctx, kind: 'lantern' | 'record' | 'apple') {
  if (kind === 'lantern') {
    px(c, 7, 3, PAL.ink, 2, 1);
    px(c, 5, 4, PAL.ink, 6, 1);
    px(c, 5, 5, PAL.goldLight, 6, 6);
    px(c, 7, 6, PAL.white, 2, 3);
    px(c, 5, 11, PAL.ink, 6, 1);
  } else if (kind === 'record') {
    ellipse(c, 8, 8, 6, 6, PAL.ink);
    ellipse(c, 8, 8, 2, 2, PAL.magenta);
    px(c, 5, 5, '#55525e', 2, 1);
  } else {
    ellipse(c, 8, 9, 4, 4, PAL.roof);
    px(c, 8, 3, PAL.bark, 1, 3);
    px(c, 9, 4, PAL.leafLight, 2, 1);
    px(c, 6, 7, PAL.roofLight, 1, 2);
  }
  outline(c);
}

export function scoreboard(c: Ctx) {
  px(c, 3, 10, PAL.bark, 2, 6);
  px(c, 11, 10, PAL.bark, 2, 6);
  px(c, 1, 2, PAL.barkDark, 14, 9);
  px(c, 2, 3, PAL.ink, 12, 7);
  px(c, 3, 4, PAL.goldLight, 4, 1);
  px(c, 3, 6, PAL.neon, 6, 1);
  px(c, 3, 8, PAL.pink, 3, 1);
  px(c, 10, 4, PAL.gold, 3, 3);
  outline(c);
}

/** 16×28 (character-sized) photo booth with a curtain. */
export function photoBooth(c: Ctx) {
  px(c, 1, 4, PAL.violet, 14, 22);
  px(c, 1, 4, PAL.magenta, 14, 2);
  px(c, 3, 8, PAL.roof, 10, 16);
  for (let x = 4; x < 13; x += 3) px(c, x, 8, PAL.roofDark, 1, 16);
  px(c, 4, 1, PAL.goldLight, 8, 3);
  px(c, 5, 2, PAL.ink, 6, 1);
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 8, 26, 7, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

export function cornholeBoard(c: Ctx) {
  px(c, 2, 2, PAL.plankDark, 12, 13);
  px(c, 3, 2, PAL.plank, 10, 12);
  px(c, 3, 2, PAL.door, 10, 3);
  ellipse(c, 8, 5, 2, 2, PAL.ink);
  px(c, 6, 10, PAL.roof, 3, 2);
  outline(c);
}

export function fireflyJar(c: Ctx) {
  px(c, 7, 9, PAL.bark, 2, 7);
  px(c, 4, 2, PAL.bark, 8, 1);
  px(c, 4, 3, '#cfe8f5', 8, 7);
  px(c, 6, 5, PAL.goldLight, 1, 1);
  px(c, 9, 7, PAL.yellow, 1, 1);
  px(c, 7, 8, PAL.goldLight, 1, 1);
  outline(c);
}

/** A tiny speech-bubble icon for emotes (12×12). */
export function emoteIcon(c: Ctx, kind: 'wave' | 'dance' | 'cheer' | 'heart') {
  px(c, 1, 1, PAL.white, 10, 8);
  px(c, 3, 9, PAL.white, 2, 2);
  if (kind === 'heart') {
    px(c, 3, 3, PAL.pink, 2, 2);
    px(c, 7, 3, PAL.pink, 2, 2);
    px(c, 3, 4, PAL.pink, 6, 2);
    px(c, 4, 6, PAL.pink, 4, 1);
    px(c, 5, 7, PAL.pink, 2, 1);
  } else if (kind === 'wave') {
    px(c, 4, 3, '#eabb92', 4, 4);
    px(c, 4, 2, '#eabb92', 1, 1);
    px(c, 6, 2, '#eabb92', 1, 1);
    px(c, 8, 4, '#eabb92', 1, 2);
  } else if (kind === 'dance') {
    px(c, 3, 3, PAL.violet, 1, 4);
    px(c, 3, 3, PAL.violet, 3, 1);
    px(c, 5, 3, PAL.violet, 1, 3);
    px(c, 2, 6, PAL.violet, 2, 2);
    px(c, 7, 4, PAL.teal, 1, 3);
    px(c, 6, 6, PAL.teal, 2, 2);
  } else {
    px(c, 5, 2, PAL.gold, 2, 5);
    px(c, 3, 4, PAL.gold, 6, 1);
    px(c, 5, 8, PAL.gold, 2, 1);
  }
  outline(c);
}
