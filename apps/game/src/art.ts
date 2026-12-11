/**
 * Original pixel art, drawn at runtime with integer rects on a 2D canvas (no image files, no
 * third-party assets, no book/film IP). Style goals: warm palette, crisp dark outlines, soft
 * shadows, buildings in a slight top-down 3/4 view.
 */
import {
  type AvatarLook,
  BOTTOM_STYLES,
  BROWS,
  CHEEKS,
  DEFAULT_LOOK,
  EYES,
  FACIAL_HAIR,
  GLASSES,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
  TOP_STYLES,
} from '@wedding/schema/avatar';
import type { ItemId } from '@wedding/schema/game';
import { PAL } from './theme';

export { PAL };
export type Ctx = CanvasRenderingContext2D;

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
      px(c, x * 8, y * 8, PAL.tileHi, 8, 1);
      px(c, x * 8, y * 8 + 7, PAL.tileLo, 8, 1);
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
  ellipse(c, 8, 3, 5, 4, PAL.glowWarm);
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
    px(c, x, y, PAL.inkSoft);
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
  px(c, 2, 4, PAL.boothPanel, W - 4, 10);
  px(c, 2, 4, PAL.violet, W - 4, 1);
  for (const x of [3, W - 10]) {
    px(c, x, 5, PAL.speaker, 7, 8);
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

/**
 * The chicken coop: a little plank house with a shingled roof and an open gate (with a ramp) at
 * `gate` tiles from the left on the bottom row.
 */
export function coop(c: Ctx, w: number, h: number, gate: number) {
  const W = w * 16;
  const H = h * 16;
  px(c, 1, 5, PAL.bark, W - 2, H - 6);
  for (let x = 3; x < W - 2; x += 4) px(c, x, 6, PAL.barkDark, 1, H - 8);
  px(c, 0, 1, PAL.stoneDark, W, 6);
  for (let x = 1; x < W; x += 5) px(c, x, 2, PAL.stone, 3, 1);
  for (let x = 3; x < W; x += 5) px(c, x, 4, PAL.stone, 3, 1);
  px(c, W / 2 - 3, 9, PAL.hay, 6, 4);
  px(c, W / 2 - 3, 9, PAL.barkDark, 6, 1);
  const gx = gate * 16 + 3;
  px(c, gx, H - 13, PAL.ink, 10, 12);
  px(c, gx + 1, H - 6, PAL.hayDark, 8, 2);
  px(c, gx - 1, H - 2, PAL.plank, 12, 2);
  outline(c);
}

/** A chicken (16×16), facing right; flip the image for left. Frame 1 is mid-step. */
export function chicken(c: Ctx, kind: 'hen' | 'skittish' | 'rooster', frame: 0 | 1) {
  const body = kind === 'rooster' ? PAL.roofLight : kind === 'skittish' ? PAL.khaki : PAL.white;
  const wing = kind === 'rooster' ? PAL.roofDark : kind === 'skittish' ? PAL.khakiDark : PAL.stem;
  if (kind === 'rooster') {
    px(c, 2, 4, PAL.leaf, 2, 4);
    px(c, 1, 3, PAL.ink, 2, 3);
    px(c, 3, 2, PAL.teal, 2, 3);
  }
  ellipse(c, 7, 10, 5, 3, body);
  px(c, 9, 4, body, 4, 5);
  px(c, 5, 9, wing, 4, 2);
  if (kind === 'skittish')
    for (const [x, y] of [
      [4, 9],
      [7, 11],
      [10, 9],
    ] as const)
      px(c, x, y, PAL.bark);
  px(c, 11, 5, PAL.ink);
  px(c, 13, 6, PAL.gold, 2, 1);
  px(c, 10, kind === 'rooster' ? 1 : 3, PAL.red, 2, kind === 'rooster' ? 3 : 1);
  px(c, 12, 7, PAL.red, 1, 2);
  px(c, frame ? 5 : 6, 13, PAL.gold, 1, 2);
  px(c, frame ? 9 : 8, 13, PAL.gold, 1, 2);
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 7, 15, 4, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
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

// ------------------------------------------------------------------ characters (16×22 + headroom)
//
// One record per part list in @wedding/schema/avatar (hair, eyes, tops, items…), so adding a part
// is one schema entry + one drawing here; the Record types make the compiler insist.

export const DIRS = ['down', 'left', 'right', 'up'] as const;
export type Dir = (typeof DIRS)[number];
export const CHAR_W = 16;
export const CHAR_H = 28;
/** Characters are drawn 6px lower than the canvas top so tall hats and hair fit. */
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

/** Everything a part drawing needs to know about the pose and colours. */
export interface Pose {
  dir: Dir;
  side: boolean;
  /** Facing the viewer (down) or sideways: the face is visible. */
  front: boolean;
  left: boolean;
  /** Walk cycle: -1, 0, 1. */
  step: number;
  /** Torso x and width (broad builds are wider). */
  bx: number;
  bw: number;
  /** Where a held item goes. */
  hx: number;
  skin: string;
  hair: string;
  top: string;
  bottom: string;
}
type Draw = (c: Ctx, p: Pose) => void;

// ---- body pieces

function torso(c: Ctx, p: Pose, color: string) {
  px(c, p.bx, 10, color, p.bw, 6);
  px(c, p.bx, 10, shade(color, 1.15), p.bw, 1);
}

/** Arms: `sleeve` covers the top `rows` of 4 (0 = bare arms, 4 = long sleeves). */
function arms(c: Ctx, p: Pose, sleeve: string, rows: number) {
  if (p.side) {
    const ax = p.left ? 7 + p.step : 7 - p.step;
    px(c, ax, 11, p.skin, 2, 5);
    px(c, ax, 11, sleeve, 2, rows);
    return;
  }
  const ly = 11 + (p.step > 0 ? 1 : 0);
  const ry = 11 + (p.step < 0 ? 1 : 0);
  px(c, p.bx - 1, ly, p.skin, 1, 5);
  px(c, p.bx - 1, ly, sleeve, 1, rows);
  px(c, p.bx + p.bw, ry, p.skin, 1, 5);
  px(c, p.bx + p.bw, ry, sleeve, 1, rows);
}

/** Legs: `cloth` covers the top `rows` of 4 (pants 4, shorts 2, bare 0), then shoes. */
function legs(c: Ctx, p: Pose, cloth: string, rows: number) {
  if (p.side) {
    const len = 4 - Math.abs(p.step);
    px(c, 6, 16, p.skin, 4, len);
    px(c, 6, 16, cloth, 4, Math.min(rows, len));
    px(c, 6 + p.step, 20 - Math.abs(p.step), PAL.barkDark, 4, 1);
    return;
  }
  const l = 4 + (p.step > 0 ? -1 : 0);
  const r = 4 + (p.step < 0 ? -1 : 0);
  px(c, 5, 16, p.skin, 3, l);
  px(c, 5, 16, cloth, 3, Math.min(rows, l));
  px(c, 8, 16, p.skin, 3, r);
  px(c, 8, 16, cloth, 3, Math.min(rows, r));
  px(c, 5, p.step > 0 ? 19 : 20, PAL.barkDark, 3, 1);
  px(c, 8, p.step < 0 ? 19 : 20, PAL.barkDark, 3, 1);
}

function skirt(c: Ctx, p: Pose, color: string, rows: number) {
  px(c, p.bx - 1, 16, color, p.bw + 2, rows);
  px(c, p.bx - 1, 15 + rows, shade(color, 0.85), p.bw + 2, 1);
}

// ---- outfits

const BOTTOMS: Record<(typeof BOTTOM_STYLES)[number], Draw> = {
  pants: (c, p) => legs(c, p, p.bottom, 4),
  shorts: (c, p) => legs(c, p, p.bottom, 2),
  skirt: (c, p) => {
    legs(c, p, p.skin, 0);
    skirt(c, p, p.bottom, 2);
  },
};

/** Tops. `legs` set = the top covers the legs too (dress, overalls). `back` draws behind. */
const TOPS: Record<(typeof TOP_STYLES)[number], { body: Draw; legs?: Draw; back?: Draw }> = {
  tee: {
    body: (c, p) => {
      torso(c, p, p.top);
      arms(c, p, shade(p.top, 0.85), 2);
    },
  },
  tank: {
    body: (c, p) => {
      torso(c, p, p.top);
      px(c, p.bx, 10, p.skin, p.bw, 1);
      if (!p.side) {
        px(c, p.bx + 1, 10, p.top, 1, 1);
        px(c, p.bx + p.bw - 2, 10, p.top, 1, 1);
      }
      arms(c, p, p.skin, 0);
    },
  },
  hoodie: {
    back: (c, p) => {
      if (p.dir === 'up') px(c, 4, 8, shade(p.top, 0.8), 8, 3);
    },
    body: (c, p) => {
      torso(c, p, p.top);
      px(c, p.bx, 10, shade(p.top, 0.78), p.bw, 1);
      arms(c, p, shade(p.top, 0.85), 4);
      if (p.dir === 'down') {
        px(c, p.bx + 1, 13, shade(p.top, 0.85), p.bw - 2, 2);
        px(c, 7, 11, PAL.cream, 1, 2);
        px(c, 9, 11, PAL.cream, 1, 2);
      }
    },
  },
  flannel: {
    body: (c, p) => {
      torso(c, p, p.top);
      const dark = shade(p.top, 0.7);
      for (let y = 11; y < 16; y += 2) px(c, p.bx, y, dark, p.bw, 1);
      for (let x = p.bx + 1; x < p.bx + p.bw; x += 3) px(c, x, 10, dark, 1, 6);
      arms(c, p, shade(p.top, 0.85), 4);
    },
  },
  sweater: {
    body: (c, p) => {
      torso(c, p, p.top);
      px(c, p.bx, 12, shade(p.top, 1.3), p.bw, 1);
      px(c, p.bx, 14, shade(p.top, 1.3), p.bw, 1);
      px(c, p.bx, 15, shade(p.top, 0.8), p.bw, 1);
      arms(c, p, shade(p.top, 0.9), 4);
    },
  },
  vest: {
    body: (c, p) => {
      if (p.dir === 'up') torso(c, p, p.top);
      else {
        torso(c, p, PAL.cream);
        if (p.side) px(c, p.left ? p.bx + 3 : p.bx, 11, p.top, p.bw - 3, 5);
        else {
          px(c, p.bx, 11, p.top, 3, 5);
          px(c, p.bx + p.bw - 3, 11, p.top, 3, 5);
          px(c, 7, 10, PAL.roof, 2, 4);
          px(c, 7, 14, PAL.roofDark, 2, 1);
        }
      }
      arms(c, p, shade(PAL.cream, 0.92), 4);
    },
  },
  jacket: {
    body: (c, p) => {
      torso(c, p, p.top);
      if (p.dir === 'down') {
        px(c, 7, 10, PAL.cream, 2, 5);
        px(c, 6, 10, shade(p.top, 0.75), 1, 3);
        px(c, 9, 10, shade(p.top, 0.75), 1, 3);
      }
      arms(c, p, shade(p.top, 0.85), 4);
    },
  },
  dress: {
    body: (c, p) => {
      torso(c, p, p.top);
      px(c, p.bx, 15, p.bottom, p.bw, 1);
      arms(c, p, shade(p.top, 0.9), 1);
    },
    legs: (c, p) => {
      legs(c, p, p.skin, 0);
      skirt(c, p, p.top, 4);
    },
  },
  overalls: {
    body: (c, p) => {
      torso(c, p, p.top);
      if (p.dir === 'up') {
        px(c, p.bx + 1, 10, p.bottom, 1, 5);
        px(c, p.bx + p.bw - 2, 10, p.bottom, 1, 5);
        px(c, p.bx, 15, p.bottom, p.bw, 1);
      } else if (p.side) px(c, p.bx + 2, 12, p.bottom, p.bw - 4, 4);
      else {
        px(c, p.bx + 1, 10, p.bottom, 1, 2);
        px(c, p.bx + p.bw - 2, 10, p.bottom, 1, 2);
        px(c, 6, 12, p.bottom, 4, 4);
        px(c, p.bx + 1, 12, PAL.gold, 1, 1);
        px(c, p.bx + p.bw - 2, 12, PAL.gold, 1, 1);
      }
      arms(c, p, shade(p.top, 0.85), 2);
    },
    legs: (c, p) => legs(c, p, p.bottom, 4),
  },
  cloak: {
    back: (c, p) => {
      if (p.dir !== 'up') px(c, p.bx - 1, 10, shade(p.top, 0.65), p.bw + 2, 10);
    },
    body: (c, p) => {
      if (p.dir === 'up') {
        torso(c, p, p.top);
        arms(c, p, shade(p.top, 0.85), 4);
        px(c, p.bx - 1, 10, p.top, p.bw + 2, 10);
        px(c, 4, 9, shade(p.top, 0.8), 8, 2);
        return;
      }
      torso(c, p, shade(p.bottom, 1.1));
      arms(c, p, shade(p.top, 0.85), 4);
      if (!p.side) {
        px(c, p.bx, 10, p.top, 2, 6);
        px(c, p.bx + p.bw - 2, 10, p.top, 2, 6);
      }
      px(c, 7, 10, PAL.gold, 2, 1);
    },
  },
};

// ---- hair

type HairDraw = (
  c: Ctx,
  p: Pose,
  h: (x: number, y: number, w?: number, hh?: number) => void,
) => void;

/** The shared cap of hair most styles start from. */
const crown: HairDraw = (c, p, h) => {
  h(4, 0, 8, 3);
  h(5, -1, 6, 1);
  px(c, 6, 0, shade(p.hair, 1.35), 3, 1);
  if (p.dir === 'up') h(4, 2, 8, 6);
  else if (p.side) h(p.left ? 9 : 4, 2, 3, 4);
  else {
    h(4, 2, 1, 3);
    h(11, 2, 1, 3);
    h(5, 2, 2, 1);
  }
};

const HAIR: Record<(typeof HAIR_STYLES)[number], { back?: HairDraw; front: HairDraw }> = {
  short: { front: crown },
  sidepart: {
    front: (c, p, h) => {
      crown(c, p, h);
      if (p.dir === 'down') {
        h(5, 2, 4, 1);
        h(9, 2, 1, 1);
        px(c, 9, 0, shade(p.hair, 0.7), 1, 2);
      }
    },
  },
  spiky: {
    front: (c, p, h) => {
      crown(c, p, h);
      for (const x of [4, 7, 10]) h(x, -2, 2, 1);
      for (const x of [5, 8]) h(x, -3, 1, 2);
    },
  },
  long: {
    front: (c, p, h) => {
      crown(c, p, h);
      if (p.dir === 'up') h(4, 2, 8, 9);
      else if (p.side) h(p.left ? 9 : 4, 2, 3, 9);
      else {
        h(3, 2, 2, 9);
        h(11, 2, 2, 9);
      }
    },
  },
  curly: {
    front: (c, p, h) => {
      crown(c, p, h);
      for (let x = 3; x <= 11; x += 2) h(x, -1, 2, 2);
      if (!p.side && p.dir !== 'up') {
        h(3, 2, 1, 5);
        h(12, 2, 1, 5);
      }
    },
  },
  afro: {
    back: (c, p) => ellipse(c, 8, 2, 7, 5, p.hair),
    front: (c, p, h) => {
      h(4, -1, 8, 3);
      px(c, 5, -2, shade(p.hair, 1.3), 2, 1);
      px(c, 9, -3, shade(p.hair, 1.3), 2, 1);
      if (p.dir === 'up') ellipse(c, 8, 3, 6, 5, p.hair);
    },
  },
  bun: {
    front: (c, p, h) => {
      crown(c, p, h);
      ellipse(c, 8, -1, 3, 1, p.hair);
      px(c, 7, -2, shade(p.hair, 1.35), 2, 1);
    },
  },
  ponytail: {
    front: (c, p, h) => {
      crown(c, p, h);
      if (p.dir === 'up') h(7, 7, 2, 6);
      else if (p.side) h(p.left ? 12 : 2, 3, 2, 7);
      else h(12, 4, 1, 4);
    },
  },
  pigtails: {
    front: (c, p, h) => {
      crown(c, p, h);
      const bunch = (x: number) => {
        h(x, 3, 3, 4);
        px(c, x + 1, 3, PAL.pink, 1, 1);
      };
      if (p.side) bunch(p.left ? 11 : 2);
      else {
        bunch(1);
        bunch(12);
      }
    },
  },
  braids: {
    front: (c, p, h) => {
      crown(c, p, h);
      const light = shade(p.hair, 1.35);
      const braid = (x: number, y0: number, n: number) => {
        h(x, y0, 2, n);
        for (let y = y0 + 1; y < y0 + n; y += 2) px(c, x, y, light, 1, 1);
        px(c, x, y0 + n, PAL.gold, 2, 1);
      };
      if (p.dir === 'up') {
        braid(5, 7, 6);
        braid(9, 7, 6);
      } else if (p.side) braid(p.left ? 11 : 3, 4, 8);
      else {
        braid(2, 3, 9);
        braid(12, 3, 9);
      }
    },
  },
  mullet: {
    front: (c, p, h) => {
      crown(c, p, h);
      if (p.dir === 'up') h(4, 2, 8, 9);
      else if (p.side) h(p.left ? 10 : 3, 4, 3, 7);
      else {
        h(3, 5, 1, 6);
        h(12, 5, 1, 6);
      }
    },
  },
  mohawk: {
    front: (c, p, h) => {
      px(c, 4, 1, shade(p.skin, 0.85), 8, 1);
      if (p.side) {
        h(5, -2, 6, 3);
        h(6, -3, 4, 1);
      } else {
        h(7, -3, 2, 5);
        px(c, 7, -3, shade(p.hair, 1.35), 1, 2);
      }
    },
  },
  buzz: { front: (_c, _p, h) => h(4, 1, 8, 2) },
  bald: {
    front: (c, p) => {
      if (p.dir !== 'up') px(c, 6, 2, shade(p.skin, 1.12), 2, 1);
    },
  },
};

// ---- face (front = 'down'; sideways shows one eye)

const eyeX = (p: Pose) => (p.left ? 5 : 10);

const EYE_ART: Record<(typeof EYES)[number], Draw> = {
  dots: (c, p) => {
    if (p.side) px(c, eyeX(p), 5, PAL.ink, 1, 2);
    else {
      px(c, 6, 5, PAL.ink, 1, 2);
      px(c, 9, 5, PAL.ink, 1, 2);
    }
  },
  happy: (c, p) => {
    if (p.side) px(c, eyeX(p), 5, PAL.ink, 1, 1);
    else
      for (const x of [5, 8]) {
        px(c, x, 6, PAL.ink, 1, 1);
        px(c, x + 1, 5, PAL.ink, 1, 1);
        px(c, x + 2, 6, PAL.ink, 1, 1);
      }
  },
  wide: (c, p) => {
    const eye = (x: number) => {
      px(c, x, 5, PAL.ink, 2, 2);
      px(c, x, 5, PAL.white, 1, 1);
    };
    if (p.side) eye(p.left ? 4 : 10);
    else {
      eye(5);
      eye(9);
    }
  },
  sleepy: (c, p) => {
    if (p.side) px(c, eyeX(p), 6, PAL.ink, 1, 1);
    else {
      px(c, 5, 6, PAL.ink, 2, 1);
      px(c, 9, 6, PAL.ink, 2, 1);
    }
  },
  lashes: (c, p) => {
    EYE_ART.dots(c, p);
    if (p.side) px(c, p.left ? 4 : 11, 4, PAL.ink, 1, 1);
    else {
      px(c, 5, 4, PAL.ink, 1, 1);
      px(c, 10, 4, PAL.ink, 1, 1);
    }
  },
};

const BROW_ART: Record<(typeof BROWS)[number], Draw> = {
  none: () => {},
  soft: (c, p) => {
    const col = shade(p.hair, 0.9);
    if (p.side) px(c, p.left ? 4 : 10, 3, col, 2, 1);
    else {
      px(c, 5, 3, col, 2, 1);
      px(c, 9, 3, col, 2, 1);
    }
  },
  bold: (c, p) => {
    const col = shade(p.hair, 0.6);
    if (p.side) px(c, p.left ? 4 : 9, 3, col, 3, 1);
    else {
      px(c, 5, 3, col, 3, 1);
      px(c, 8, 3, col, 3, 1);
    }
  },
};

const CHEEK_ART: Record<(typeof CHEEKS)[number], Draw> = {
  none: () => {},
  blush: (c, p) => {
    if (p.side) px(c, p.left ? 6 : 9, 7, PAL.blush, 1, 1);
    else {
      px(c, 5, 7, PAL.blush, 1, 1);
      px(c, 10, 7, PAL.blush, 1, 1);
    }
  },
  freckles: (c, p) => {
    const f = shade(p.skin, 0.7);
    if (p.side) {
      px(c, p.left ? 6 : 9, 7, f, 1, 1);
      px(c, p.left ? 7 : 8, 8, f, 1, 1);
    } else
      for (const [x, y] of [
        [5, 7],
        [6, 8],
        [10, 7],
        [9, 8],
      ] as const)
        px(c, x, y, f, 1, 1);
  },
  both: (c, p) => {
    CHEEK_ART.blush(c, p);
    const f = shade(p.skin, 0.7);
    if (p.side) px(c, p.left ? 7 : 8, 8, f, 1, 1);
    else for (const x of [4, 6, 9, 11]) px(c, x, 8, f, 1, 1);
  },
};

const FACIAL_HAIR_ART: Record<(typeof FACIAL_HAIR)[number], Draw> = {
  none: () => {},
  stubble: (c, p) => {
    c.globalAlpha = 0.45;
    if (p.side) px(c, p.left ? 4 : 7, 7, p.hair, 5, 2);
    else {
      px(c, 5, 8, p.hair, 6, 1);
      px(c, 4, 6, p.hair, 1, 3);
      px(c, 11, 6, p.hair, 1, 3);
    }
    c.globalAlpha = 1;
  },
  mustache: (c, p) => px(c, p.side ? (p.left ? 4 : 9) : 6, 7, p.hair, p.side ? 3 : 4, 1),
  handlebar: (c, p) => {
    FACIAL_HAIR_ART.mustache(c, p);
    if (p.side) px(c, p.left ? 3 : 12, 6, p.hair, 1, 1);
    else {
      px(c, 5, 6, p.hair, 1, 1);
      px(c, 10, 6, p.hair, 1, 1);
    }
  },
  goatee: (c, p) => {
    FACIAL_HAIR_ART.mustache(c, p);
    px(c, p.side ? (p.left ? 4 : 10) : 7, 8, p.hair, 2, 2);
  },
  beard: (c, p) => {
    if (p.side) px(c, p.left ? 4 : 7, 7, p.hair, 5, 3);
    else {
      px(c, 5, 7, p.hair, 6, 3);
      px(c, 4, 6, p.hair, 1, 3);
      px(c, 11, 6, p.hair, 1, 3);
    }
  },
};

/**
 * Glasses: a light lens behind each eye with a thin frame line above and below, so the eyes
 * always read (front); one lens plus the arm back to the ear (side).
 */
const FRAME: Record<Exclude<(typeof GLASSES)[number], 'none'>, string> = {
  classic: PAL.ink,
  wire: PAL.wire,
  tortoise: PAL.tortoise,
  red: PAL.red,
};
function glasses(c: Ctx, p: Pose, color: string, eyes: (c: Ctx, p: Pose) => void) {
  // Front: two separate lenses with a skin gap and a bridge between them, so they read as a
  // pair, not one bar. Side: one lens and the arm back to the ear.
  const lenses = p.side ? [p.left ? 4 : 9] : [4, 9];
  for (const x of lenses) {
    px(c, x, 5, PAL.glass, 3, 2);
    px(c, x, 4, color, 3, 1);
    px(c, x, 7, color, 3, 1);
  }
  if (p.side) px(c, p.left ? 7 : 6, 4, color, 3, 1);
  else {
    px(c, 7, 5, color, 2, 1);
    px(c, 3, 5, color, 1, 1);
    px(c, 12, 5, color, 1, 1);
  }
  eyes(c, p);
}

// ---- items (base + earned), keyed by ITEMS in @wedding/schema/game

/** One drawing per wearable item. Head items sit on the hair; held items by the right hand. */
export const ITEM_ART: Record<ItemId, Draw> = {
  // hats
  hat: (c) => {
    px(c, 3, 1, PAL.barkDark, 10, 1);
    px(c, 5, -2, PAL.bark, 6, 3);
    px(c, 5, 0, PAL.gold, 6, 1);
  },
  flowercrown: (c) => {
    for (let x = 4; x <= 11; x++)
      px(c, x, 0, [PAL.pink, PAL.yellow, PAL.white, PAL.leafLight][x % 4]!);
  },
  beanie: (c) => {
    px(c, 4, -1, PAL.teal, 8, 3);
    px(c, 4, 1, shade(PAL.teal, 0.75), 8, 1);
    px(c, 7, -2, PAL.white, 2, 1);
  },
  cap: (c, p) => {
    px(c, 4, -1, PAL.roof, 8, 3);
    px(c, 6, -1, PAL.roofLight, 2, 1);
    if (p.dir === 'down') px(c, 4, 1, PAL.roofDark, 8, 1);
    else if (p.side) px(c, p.left ? 1 : 11, 1, PAL.roofDark, 4, 1);
  },
  bandana: (c, p) => {
    px(c, 4, 0, PAL.red, 8, 2);
    px(c, 6, 0, PAL.white, 1, 1);
    px(c, 9, 1, PAL.white, 1, 1);
    if (p.dir !== 'down') px(c, p.left ? 11 : 3, 1, PAL.red, 2, 2);
  },
  flower: (c, p) => {
    if (p.left) return;
    px(c, 10, -1, PAL.pink, 3, 3);
    px(c, 11, 0, PAL.yellow, 1, 1);
  },
  // face
  facepaint: (c, p) => {
    if (p.dir === 'up') return;
    if (p.side) {
      px(c, p.left ? 6 : 9, 7, PAL.teal, 1, 1);
      return;
    }
    px(c, 4, 7, PAL.teal, 2, 1);
    px(c, 4, 6, PAL.magenta, 1, 1);
    px(c, 10, 7, PAL.magenta, 2, 1);
    px(c, 11, 6, PAL.teal, 1, 1);
  },
  // neck
  pupbandana: (c, p) => {
    px(c, p.bx, 9, '#e0862e', p.bw, 2);
    if (p.dir === 'down') {
      px(c, p.bx + 1, 11, '#e0862e', p.bw - 2, 1);
      px(c, p.bx + 2, 12, '#e0862e', p.bw - 4, 1);
      px(c, p.bx + 2, 10, '#b86520', 1, 1);
    }
  },
  bowtie: (c, p) => {
    if (p.dir === 'up') return;
    px(c, 6, 10, PAL.roof, 4, 1);
    px(c, 7, 11, PAL.roof, 2, 1);
  },
  scarf: (c, p) => {
    px(c, p.bx, 9, PAL.roof, p.bw, 2);
    px(c, p.bx, 10, PAL.roofDark, p.bw, 1);
    if (p.dir === 'down') px(c, p.bx + 1, 11, PAL.roof, 2, 3);
  },
  necklace: (c, p) => {
    if (p.dir === 'up') return;
    if (p.side) px(c, p.left ? 6 : 8, 11, PAL.goldLight, 2, 1);
    else {
      px(c, 5, 10, PAL.goldLight, 1, 1);
      px(c, 6, 11, PAL.goldLight, 4, 1);
      px(c, 10, 10, PAL.goldLight, 1, 1);
      px(c, 7, 12, PAL.teal, 2, 1);
    }
  },
  // held
  glowsticks: (c, { hx }) => px(c, hx + 1, 12, PAL.neon, 1, 5),
  bouquet: (c, { hx }) => {
    px(c, hx, 13, PAL.leafLight, 1, 4);
    px(c, hx - 1, 11, PAL.pink, 2, 2);
    px(c, hx + 1, 10, PAL.yellow, 2, 2);
    px(c, hx, 12, PAL.white, 1, 1);
  },
  mug: (c, { hx }) => {
    px(c, hx, 13, PAL.cream, 2, 3);
    px(c, hx + 2, 14, PAL.cream, 1, 1);
    px(c, hx, 13, PAL.toasted, 2, 1);
  },
  balloon: (c, { hx }) => {
    ellipse(c, hx + 1, -3, 2, 3, PAL.pink);
    px(c, hx, -4, PAL.white, 1, 1);
    px(c, hx + 1, 1, PAL.cream, 1, 13);
  },
  // earned (G4)
  partyhat: (c) => {
    px(c, 7, -5, PAL.white, 2, 1);
    px(c, 7, -4, PAL.pink, 2, 1);
    px(c, 6, -3, PAL.yellow, 4, 1);
    px(c, 6, -2, PAL.pink, 4, 1);
    px(c, 5, -1, PAL.teal, 6, 1);
    px(c, 5, 0, PAL.pink, 6, 1);
  },
  buckethat: (c) => {
    px(c, 3, 1, PAL.khakiDark, 10, 1);
    px(c, 5, -2, PAL.khaki, 6, 3);
    px(c, 5, 0, PAL.khakiBand, 6, 1);
  },
  shades: (c, { dir, side, front }) => {
    if (!front) return;
    if (side) px(c, dir === 'left' ? 4 : 9, 4, PAL.ink, 3, 2);
    else {
      px(c, 4, 4, PAL.ink, 8, 1);
      px(c, 5, 5, PAL.ink, 3, 1);
      px(c, 8, 5, PAL.ink, 3, 1);
      px(c, 5, 4, PAL.lens, 1, 1);
      px(c, 8, 4, PAL.lens, 1, 1);
    }
  },
  crown: (c, { front }) => {
    px(c, 5, -1, PAL.gold, 6, 2);
    px(c, 5, -2, PAL.gold, 1, 1);
    px(c, 7, -3, PAL.goldLight, 2, 2);
    px(c, 10, -2, PAL.gold, 1, 1);
    if (front) px(c, 7, -1, PAL.roof, 2, 1);
  },
  headphones: (c, { dir, side }) => {
    px(c, 4, -1, PAL.ink, 8, 1);
    if (side) px(c, dir === 'left' ? 8 : 5, 3, PAL.magenta, 3, 3);
    else {
      px(c, 3, 3, PAL.magenta, 2, 4);
      px(c, 11, 3, PAL.magenta, 2, 4);
    }
  },
  cowboyhat: (c) => {
    px(c, 2, 1, PAL.bark, 12, 1);
    px(c, 2, 0, PAL.bark, 1, 1);
    px(c, 13, 0, PAL.bark, 1, 1);
    px(c, 5, -2, PAL.bark, 6, 3);
    px(c, 7, -2, PAL.barkDark, 2, 1);
    px(c, 5, 0, PAL.gold, 6, 1);
  },
  gnomehat: (c) => {
    px(c, 9, -6, PAL.roof, 1, 1);
    px(c, 8, -5, PAL.roof, 2, 1);
    px(c, 7, -4, PAL.roof, 3, 1);
    px(c, 6, -3, PAL.roof, 4, 1);
    px(c, 5, -2, PAL.roof, 6, 1);
    px(c, 4, -1, PAL.roofLight, 8, 2);
  },
  catears: (c, p) => {
    // a headband with two orange cat ears
    px(c, 3, 1, PAL.ink, 10, 1);
    for (const x of p.dir === 'left' || p.dir === 'right' ? [6] : [3, 10]) {
      px(c, x + 1, -3, '#e39a4a', 1, 1);
      px(c, x, -2, '#e39a4a', 3, 2);
      px(c, x + 1, -2, '#f2a5a5', 1, 2);
    }
  },
  chickenhat: (c) => {
    // A little hen nesting on your head.
    ellipse(c, 8, -1, 4, 2, PAL.white);
    px(c, 10, -4, PAL.white, 3, 3);
    px(c, 11, -5, PAL.red, 2, 1);
    px(c, 13, -3, PAL.gold, 1, 1);
    px(c, 11, -3, PAL.ink, 1, 1);
    px(c, 4, 1, PAL.hay, 9, 1);
  },
  mushroomcap: (c) => {
    ellipse(c, 8, -1, 6, 2, PAL.roof);
    px(c, 3, 1, PAL.stem, 10, 1);
    px(c, 5, -2, PAL.white, 2, 1);
    px(c, 9, -3, PAL.white, 1, 1);
    px(c, 11, -1, PAL.white, 1, 1);
  },
  fireflyjar: (c, { hx }) => {
    px(c, hx, 13, PAL.glass, 3, 4);
    px(c, hx, 12, PAL.bark, 3, 1);
    px(c, hx + 1, 14, PAL.goldLight, 1, 1);
    px(c, hx + 2, 15, PAL.yellow, 1, 1);
  },
  roastingstick: (c, { hx, left, side }) => {
    if (!side) {
      // Facing the viewer: the stick points up past the shoulder.
      for (let i = 0; i < 6; i++) px(c, hx + (i > 2 ? 1 : 0), 16 - i, PAL.bark, 1, 1);
      px(c, hx, 8, PAL.marshmallow, 2, 2);
      px(c, hx, 9, PAL.toasted, 2, 1);
      return;
    }
    const d = left ? -1 : 1;
    for (let i = 0; i < 5; i++) px(c, hx + i * d, 15 - i, PAL.bark, 1, 1);
    px(c, hx + 4 * d - (left ? 1 : 0), 9, PAL.marshmallow, 2, 2);
    px(c, hx + 4 * d - (left ? 1 : 0), 10, PAL.toasted, 2, 1);
  },
  lantern: (c, { hx }) => {
    px(c, hx + 1, 11, PAL.ink, 1, 1);
    px(c, hx, 12, PAL.ink, 3, 1);
    px(c, hx, 13, PAL.goldLight, 3, 3);
    px(c, hx, 16, PAL.ink, 3, 1);
  },
};

/** Soft light behind glowing items (drawn under the outline). */
const GLOW: Partial<Record<ItemId, Draw>> = {
  glowsticks: (c, { hx }) => px(c, hx, 13 + Y0, PAL.neonGlow, 3, 6),
  fireflyjar: (c, { hx }) => ellipse(c, hx + 2, 15 + Y0, 4, 4, PAL.glowWarm),
  lantern: (c, { hx }) => ellipse(c, hx + 2, 15 + Y0, 4, 4, PAL.glowWarm),
};

/** A guest or couple character. Frame 0 = standing, 1/2 = walking. */
export function character(c: Ctx, look: AvatarLook, dir: Dir, frame: number, outfit: Outfit = {}) {
  const L = { ...DEFAULT_LOOK, ...look };
  const suit = outfit.wedding === 'suit';
  const dress = outfit.wedding === 'dress';
  const broad = L.build === 'broad';
  const side = dir === 'left' || dir === 'right';
  const left = dir === 'left';
  const bx = broad ? 3 : 4;
  const bw = broad ? 10 : 8;
  const p: Pose = {
    dir,
    side,
    front: dir !== 'up',
    left,
    step: frame === 0 ? 0 : frame === 1 ? 1 : -1,
    bx,
    bw,
    hx: side ? (left ? 6 : 9) : bx + bw,
    skin: SKIN_TONES[L.skin] ?? SKIN_TONES[1],
    hair: HAIR_COLORS[L.hairColor] ?? HAIR_COLORS[1],
    top: suit ? PAL.suit : dress ? PAL.cream : (OUTFIT_COLORS[L.top] ?? OUTFIT_COLORS[0]),
    bottom: suit ? PAL.suit : dress ? PAL.cream : (OUTFIT_COLORS[L.bottom] ?? OUTFIT_COLORS[2]),
  };
  const topStyle = suit ? 'jacket' : dress ? 'dress' : L.topStyle;
  const top = TOPS[topStyle] ?? TOPS.tee;
  const hair = HAIR[L.hairStyle] ?? HAIR.short;
  const h = (x: number, y: number, w = 1, hh = 1) => px(c, x, y, p.hair, w, hh);
  // Shades / face paint replace glasses; the wedding dress has its own veil and flower crown.
  const hat = dress ? 'flowercrown' : L.hat;
  const neck = suit ? 'none' : L.neck;
  const worn = [L.face, neck, L.held].filter((i): i is ItemId => i !== 'none');

  c.save();
  c.translate(0, Y0);
  // behind the body
  hair.back?.(c, p, h);
  top.back?.(c, p);
  // body
  (top.legs ?? BOTTOMS[L.bottomStyle] ?? BOTTOMS.pants)(c, p);
  top.body(c, p);
  if (suit && dir === 'down') {
    px(c, 7, 10, PAL.red, 2, 1);
    px(c, 7, 11, PAL.red, 2, 1);
  }
  // head + face
  px(c, 4, 2, p.skin, 8, 7);
  px(c, 5, 1, p.skin, 6, 1);
  px(c, 4, 9, shade(p.skin, 0.82), 8, 1);
  if (p.front) {
    CHEEK_ART[L.cheeks]?.(c, p);
    EYE_ART[L.eyes]?.(c, p);
    BROW_ART[L.brows]?.(c, p);
  }
  hair.front(c, p, h);
  if (p.front) {
    FACIAL_HAIR_ART[L.facialHair]?.(c, p);
    if (L.glasses !== 'none' && L.face !== 'shades')
      glasses(c, p, FRAME[L.glasses], EYE_ART[L.eyes] ?? EYE_ART.dots);
  }
  if (dress && dir !== 'down') px(c, 3, 0, PAL.veil, 10, 10);
  for (const item of [neck, L.face]) if (item !== 'none') ITEM_ART[item](c, p);
  if (hat !== 'none') ITEM_ART[hat](c, p);
  if (L.held !== 'none') ITEM_ART[L.held](c, p);
  c.restore();
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  for (const item of worn) GLOW[item]?.(c, p);
  ellipse(c, 8, 21 + Y0, 5, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

/** NPC looks derived from a seed (NPCs aren't customised), using the full part lists. */
export function npcLook(seed: number): AvatarLook {
  const pick = <T>(list: readonly T[], k: number) => list[(seed * k) % list.length]!;
  return {
    ...DEFAULT_LOOK,
    build: seed % 2 ? 'broad' : 'slim',
    skin: (seed * 3) % SKIN_TONES.length,
    hairStyle: pick(
      HAIR_STYLES.filter((s) => s !== 'bald'),
      7,
    ),
    hairColor: (seed * 5) % 6,
    eyes: pick(EYES, 3),
    cheeks: pick(CHEEKS, 5),
    topStyle: pick(
      TOP_STYLES.filter((s) => s !== 'cloak'),
      11,
    ),
    top: (seed * 7) % 10,
    bottom: 7,
    facialHair: seed % 3 === 0 ? pick(FACIAL_HAIR, 13) : 'none',
    glasses: seed % 4 === 1 ? pick(GLASSES.slice(1), 3) : 'none',
  };
}

export function owl(c: Ctx) {
  ellipse(c, 8, 15, 6, 7, PAL.owl);
  ellipse(c, 8, 17, 4, 5, PAL.owlBelly);
  ellipse(c, 5, 11, 3, 3, PAL.white);
  ellipse(c, 11, 11, 3, 3, PAL.white);
  px(c, 5, 11, PAL.ink, 2, 2);
  px(c, 11, 11, PAL.ink, 2, 2);
  px(c, 7, 14, PAL.gold, 2, 2);
  px(c, 3, 7, PAL.owl, 2, 3);
  px(c, 11, 7, PAL.owl, 2, 3);
  px(c, 6, 22, PAL.gold, 1, 1);
  px(c, 9, 22, PAL.gold, 1, 1);
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 8, 23, 5, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

/** G5: the bonfire station (stone ring, crossed logs, a tall flame) and its log benches. */
export function bonfire(c: Ctx) {
  for (const [x, y] of [
    [2, 11],
    [5, 13],
    [9, 13],
    [12, 11],
    [3, 8],
    [12, 8],
  ] as const)
    px(c, x, y, PAL.stoneDark, 3, 2);
  px(c, 3, 10, PAL.bark, 10, 2);
  px(c, 5, 9, PAL.barkDark, 6, 2);
  px(c, 4, 6, PAL.ember, 8, 4);
  px(c, 5, 3, PAL.ember, 6, 3);
  px(c, 7, 1, PAL.ember, 2, 2);
  px(c, 6, 5, PAL.flame, 4, 4);
  px(c, 7, 3, PAL.flame, 2, 2);
  px(c, 7, 7, PAL.goldLight, 2, 2);
  outline(c);
}

/** The photo corkboard in the tent: a framed board with little polaroids pinned on. */
export function corkboard(c: Ctx) {
  px(c, 1, 2, PAL.barkDark, 14, 11);
  px(c, 2, 3, PAL.khaki, 12, 9);
  for (const [x, y, col] of [
    [3, 4, PAL.teal],
    [8, 3, PAL.pink],
    [4, 8, PAL.gold],
    [9, 7, PAL.leafLight],
  ] as const) {
    px(c, x, y, PAL.cream, 4, 4);
    px(c, x + 1, y + 1, col, 2, 2);
    px(c, x + 1, y, PAL.red, 1, 1);
  }
  px(c, 3, 13, PAL.barkDark, 1, 3);
  px(c, 12, 13, PAL.barkDark, 1, 3);
  outline(c);
}

export function logBench(c: Ctx) {
  px(c, 1, 8, PAL.bark, 14, 5);
  px(c, 1, 8, PAL.khakiBand, 14, 1);
  px(c, 1, 8, PAL.khaki, 2, 5);
  px(c, 13, 9, PAL.khakiDark, 2, 3);
  px(c, 5, 10, PAL.barkDark, 6, 1);
  outline(c);
  c.globalCompositeOperation = 'destination-over';
  ellipse(c, 8, 13, 7, 1, PAL.shadow);
  c.globalCompositeOperation = 'source-over';
}

/** 16×16 pickups and stations (G4). */
export function gnome(c: Ctx) {
  px(c, 7, 1, PAL.roof, 2, 1);
  px(c, 6, 2, PAL.roof, 4, 2);
  px(c, 5, 4, PAL.roof, 6, 2);
  px(c, 6, 6, PAL.gnomeFace, 4, 2);
  px(c, 5, 8, PAL.white, 6, 3);
  px(c, 5, 11, PAL.denim, 6, 3);
  px(c, 5, 14, PAL.barkDark, 2, 1);
  px(c, 9, 14, PAL.barkDark, 2, 1);
  outline(c);
}

export function mushroom(c: Ctx) {
  ellipse(c, 8, 8, 6, 3, PAL.violet);
  px(c, 5, 6, PAL.white, 2, 1);
  px(c, 10, 7, PAL.white, 1, 1);
  px(c, 8, 5, PAL.teal, 1, 1);
  px(c, 7, 10, PAL.stem, 2, 4);
  outline(c);
}

export function questItem(
  c: Ctx,
  kind: 'lantern' | 'record' | 'apple' | 'bone' | 'cheese' | 'fish' | 'carrot' | 'cupcake',
) {
  if (kind === 'bone') {
    px(c, 4, 7, PAL.white, 8, 2);
    ellipse(c, 4, 6, 1, 1, PAL.white);
    ellipse(c, 4, 9, 1, 1, PAL.white);
    ellipse(c, 12, 6, 1, 1, PAL.white);
    ellipse(c, 12, 9, 1, 1, PAL.white);
    px(c, 5, 8, PAL.stoneLight, 6, 1);
  } else if (kind === 'cheese') {
    for (let i = 0; i < 6; i++) px(c, 3 + i, 10 - i, PAL.goldLight, 10 - i, 1);
    px(c, 3, 10, PAL.goldLight, 10, 2);
    px(c, 3, 11, PAL.gold, 10, 1);
    px(c, 6, 9, PAL.gold, 1, 1);
    px(c, 10, 8, PAL.gold, 1, 1);
    px(c, 8, 10, PAL.gold, 1, 1);
  } else if (kind === 'fish') {
    ellipse(c, 7, 8, 4, 2, PAL.stone);
    px(c, 11, 6, PAL.stone, 2, 5);
    px(c, 4, 7, PAL.ink);
    px(c, 6, 9, PAL.stoneLight, 4, 1);
  } else if (kind === 'carrot') {
    for (let i = 0; i < 7; i++) px(c, 5 + i, 6 + i, PAL.khaki, 2, 2);
    px(c, 5, 6, '#e07a2e', 3, 3);
    for (let i = 0; i < 6; i++) px(c, 6 + i, 7 + i, '#e07a2e', 2, 2);
    px(c, 3, 3, PAL.leaf, 2, 3);
    px(c, 5, 3, PAL.leafLight, 1, 3);
  } else if (kind === 'cupcake') {
    px(c, 5, 9, PAL.plank, 6, 4);
    px(c, 6, 9, PAL.bark, 1, 4);
    px(c, 9, 9, PAL.bark, 1, 4);
    ellipse(c, 8, 7, 4, 2, PAL.pink);
    px(c, 7, 4, PAL.red, 2, 2);
  } else if (kind === 'lantern') {
    px(c, 7, 3, PAL.ink, 2, 1);
    px(c, 5, 4, PAL.ink, 6, 1);
    px(c, 5, 5, PAL.goldLight, 6, 6);
    px(c, 7, 6, PAL.white, 2, 3);
    px(c, 5, 11, PAL.ink, 6, 1);
  } else if (kind === 'record') {
    ellipse(c, 8, 8, 6, 6, PAL.ink);
    ellipse(c, 8, 8, 2, 2, PAL.magenta);
    px(c, 5, 5, PAL.vinylShine, 2, 1);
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
  px(c, 4, 3, PAL.glass, 8, 7);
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
    px(c, 4, 3, PAL.skin, 4, 4);
    px(c, 4, 2, PAL.skin, 1, 1);
    px(c, 6, 2, PAL.skin, 1, 1);
    px(c, 8, 4, PAL.skin, 1, 2);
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

// ---- ghosts (a tribute): a regular character from the waist up, a wispy tail below, a halo

export const GHOST_W = CHAR_W;
export const GHOST_H = 40;
const GHOST_PAD = 5; // headroom for the halo
/** The tail below the waist, row by row ('X' body, 's' shade). It hooks to one side and up. */
const GHOST_TAIL = [
  '....XXXXXXXX....',
  '....XXXXXXXX....',
  '....XXXXXXXs....',
  '.....XXXXXXs....',
  '.....XXXXXs.....',
  '......XXXXs.....',
  '......XXXXs...X.',
  '.......XXXX..XX.',
  '........XXXXXXs.',
  '.........XXXXs..',
  '...........ss...',
];

/**
 * A ghost: the character's own look from the waist up in pale, washed-out colours (outlines a
 * soft slate), a white tail that sways with `frame` (0–3), and a halo. The scene draws it a little
 * see-through. Original design.
 */
export function ghostCharacter(c: Ctx, look: AvatarLook, dir: Dir, frame: number) {
  const src = document.createElement('canvas');
  src.width = CHAR_W;
  src.height = CHAR_H;
  const sc = src.getContext('2d', { willReadFrequently: true })!;
  character(sc, look, dir, 0);
  const waist = Y0 + 16;
  const img = sc.getImageData(0, 0, CHAR_W, waist);
  const d = img.data;
  let top = waist;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    top = Math.min(top, Math.floor(i / 4 / CHAR_W));
    const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
    if (r < 40 && g < 40 && b < 50) {
      d[i] = 70;
      d[i + 1] = 84;
      d[i + 2] = 104;
    } else {
      d[i] = r + (255 - r) * 0.55;
      d[i + 1] = g + (255 - g) * 0.55;
      d[i + 2] = b + (255 - b) * 0.6;
    }
    d[i + 3] = 255;
  }
  // tail first (with its own soft outline), then the body over it
  const t = document.createElement('canvas');
  t.width = GHOST_W;
  t.height = GHOST_H;
  const tc = t.getContext('2d', { willReadFrequently: true })!;
  GHOST_TAIL.forEach((row, k) => {
    const shift =
      k < 3 ? 0 : Math.round(Math.sin((frame * Math.PI) / 2 + k * 0.35) * Math.min(1.4, k / 6));
    [...row].forEach((ch, x) => {
      if (ch !== '.')
        px(tc, x + shift, GHOST_PAD + waist + k - 1, ch === 's' ? '#dbe6f0' : '#f4f8fc');
    });
  });
  outline(tc, '#8ea3ba');
  c.drawImage(t, 0, 0);
  c.clearRect(0, 0, GHOST_W, GHOST_PAD + waist - 1);
  c.putImageData(img, 0, GHOST_PAD);
  // the halo, floating just above the head (or hat)
  const hy = GHOST_PAD + top - 4;
  px(c, 5, hy, PAL.gold, 6, 1);
  px(c, 4, hy + 1, PAL.goldLight, 1, 1);
  px(c, 11, hy + 1, PAL.goldLight, 1, 1);
  px(c, 5, hy + 2, PAL.gold, 6, 1);
}

// ---- the couple's pets (a tribute to the real ones; original drawings)

const CAT = {
  o: '#e39a4a',
  d: '#c27630',
  l: '#f6d9a8',
  e: '#d99a2b',
  p: '#f2a5a5',
  k: '#2a1d14',
  w: '#fbf7ee',
};
/** A pointed cat ear: a 1-px tip widening to 3, pink inside. */
function catEar(c: Ctx, x: number, y: number) {
  px(c, x + 1, y, CAT.o);
  px(c, x, y + 1, CAT.o, 3, 1);
  px(c, x, y + 2, CAT.o, 3, 1);
  px(c, x + 1, y + 1, CAT.p, 1, 2);
}
/** A fluffy plume: puffs that grow from a slim base, ragged on the outside, cream at the tip. */
function catPlume(c: Ctx, pts: [number, number, number][]) {
  pts.forEach(([x, y, r]) => {
    ellipse(c, x, y, r, r, CAT.o);
    if (r > 1) {
      px(c, x - r - 1, y, CAT.o); // wisps on the outer edge
      px(c, x, y - r - 1, CAT.o);
    }
  });
  pts.forEach(([x, y, r], i) => {
    if (r > 1 && i % 2) px(c, x - 1, y, CAT.d, 2, 1);
    if (r > 1) px(c, x + 1, y + 1, CAT.l);
  });
  const [tx, ty, tr] = pts[pts.length - 1]!;
  ellipse(c, tx, ty, tr, tr, CAT.l);
}
/** Big friendly eyes: 2×2 dark with a white glint. */
function petEyes(c: Ctx, xs: number[], y: number) {
  for (const x of xs) {
    px(c, x, y, CAT.k, 2, 2);
    px(c, x, y, CAT.w);
  }
}
// ---- compact cat: same head, shorter body, legs and tail
function catSideS(c: Ctx, f: number) {
  catPlume(c, [
    [5, 12, 1],
    [3, 10, 2],
    [2, 7, 2],
    [3, 4, 1],
  ]);
  const a = f ? 1 : 0;
  px(c, 6 - a, 15, CAT.d, 2, 4);
  px(c, 12 + a, 15, CAT.d, 2, 4);
  ellipse(c, 9, 12, 5, 3, CAT.o);
  px(c, 7, 9, CAT.d, 1, 2);
  px(c, 10, 9, CAT.d, 1, 2);
  ellipse(c, 13, 13, 2, 2, CAT.l);
  px(c, 8 + a, 15, CAT.o, 2, 4);
  px(c, 14 - a, 15, CAT.o, 2, 4);
  px(c, 8 + a, 18, CAT.l, 2, 1);
  px(c, 14 - a, 18, CAT.l, 2, 1);
  ellipse(c, 15, 7, 5, 4, CAT.o);
  px(c, 9, 8, CAT.o);
  px(c, 20, 8, CAT.o);
  catEar(c, 10, 1);
  catEar(c, 17, 1);
  px(c, 14, 3, CAT.d, 1, 2);
  px(c, 16, 3, CAT.d, 1, 2);
  ellipse(c, 15, 9, 3, 2, CAT.l);
  petEyes(c, [12, 17], 6);
  px(c, 15, 9, CAT.p);
  px(c, 14, 10, CAT.d);
  px(c, 16, 10, CAT.d);
  outline(c);
}
function catSitS(c: Ctx) {
  catPlume(c, [
    [12, 17, 1],
    [14, 16, 1],
    [14, 13, 1],
  ]);
  ellipse(c, 8, 13, 4, 4, CAT.o);
  ellipse(c, 8, 13, 2, 3, CAT.l);
  px(c, 5, 16, CAT.l, 2, 1);
  px(c, 9, 16, CAT.l, 2, 1);
  ellipse(c, 8, 6, 5, 4, CAT.o);
  catEar(c, 3, 0);
  catEar(c, 10, 0);
  px(c, 7, 2, CAT.d, 1, 2);
  px(c, 9, 2, CAT.d, 1, 2);
  ellipse(c, 8, 8, 3, 2, CAT.l);
  petEyes(c, [5, 10], 5);
  px(c, 8, 8, CAT.p);
  px(c, 7, 9, CAT.d);
  px(c, 9, 9, CAT.d);
  outline(c);
}
function catLoafS(c: Ctx) {
  catPlume(c, [
    [15, 11, 1],
    [17, 13, 1],
    [18, 15, 1],
  ]);
  ellipse(c, 11, 12, 6, 3, CAT.o);
  px(c, 10, 10, CAT.d, 1, 2);
  px(c, 13, 10, CAT.d, 1, 2);
  px(c, 0, 13, CAT.o, 5, 2);
  px(c, 0, 14, CAT.l, 2, 1);
  ellipse(c, 6, 9, 4, 3, CAT.o);
  catEar(c, 2, 4);
  catEar(c, 7, 4);
  ellipse(c, 6, 11, 2, 1, CAT.l);
  px(c, 4, 9, CAT.k, 2, 1);
  px(c, 8, 9, CAT.k, 2, 1);
  px(c, 6, 11, CAT.p);
  outline(c);
}

// ---- dog: black border-collie mix, white blaze, muzzle, chest and paws; pink tongue; orange bandana
const DOG = {
  b: '#33323d',
  h: '#4b4a58',
  w: '#f3f1ea',
  g: '#c9c6bd',
  p: '#e8768f',
  k: '#0e0d12',
  n: '#e0862e',
  nd: '#b86520',
};
function dogSide(c: Ctx, f: number) {
  ellipse(c, 4, 7, 2, 3, DOG.b);
  ellipse(c, 3, 5, 1, 2, DOG.h); // plumed tail
  const a = f ? 1 : 0;
  px(c, 7 - a, 12, DOG.b, 2, 4);
  px(c, 15 + a, 12, DOG.b, 2, 4);
  px(c, 7 - a, 15, DOG.g, 2, 1);
  px(c, 15 + a, 15, DOG.g, 2, 1);
  ellipse(c, 11, 9, 6, 3, DOG.b);
  px(c, 8, 7, DOG.h, 5, 1);
  px(c, 8 + a, 12, DOG.b, 2, 4);
  px(c, 16 - a, 12, DOG.b, 2, 4);
  px(c, 8 + a, 15, DOG.w, 2, 1);
  px(c, 16 - a, 15, DOG.w, 2, 1);
  ellipse(c, 16, 10, 2, 3, DOG.w); // white chest
  ellipse(c, 18, 5, 3, 3, DOG.b);
  ellipse(c, 21, 7, 2, 2, DOG.w);
  px(c, 19, 2, DOG.w, 1, 3); // muzzle + blaze
  px(c, 23, 6, DOG.k, 1, 2);
  px(c, 18, 5, DOG.k);
  ellipse(c, 16, 4, 1, 2, DOG.b);
  px(c, 15, 5, DOG.h, 1, 2); // floppy ear
  px(c, 21, 9, DOG.p, 1, 2); // a little tongue
  px(c, 15, 8, DOG.n, 4, 2);
  px(c, 16, 10, DOG.n, 2, 1); // bandana
  outline(c, DOG.k);
}
function dogSit(c: Ctx) {
  ellipse(c, 8, 14, 5, 5, DOG.b);
  ellipse(c, 8, 14, 2, 4, DOG.w);
  px(c, 4, 18, DOG.w, 3, 1);
  px(c, 9, 18, DOG.w, 3, 1);
  px(c, 4, 9, DOG.n, 9, 2);
  px(c, 6, 11, DOG.n, 5, 1);
  px(c, 7, 12, DOG.n, 3, 1);
  px(c, 5, 10, DOG.nd);
  px(c, 10, 9, DOG.nd);
  ellipse(c, 8, 5, 4, 4, DOG.b);
  px(c, 3, 2, DOG.b, 2, 4);
  px(c, 2, 4, DOG.h, 1, 2);
  px(c, 12, 2, DOG.b, 2, 4);
  px(c, 13, 4, DOG.h, 1, 2); // soft, floppy ears
  px(c, 8, 1, DOG.w, 1, 4);
  ellipse(c, 8, 7, 3, 2, DOG.w); // blaze + muzzle
  px(c, 5, 4, DOG.k, 1, 2);
  px(c, 11, 4, DOG.k, 1, 2);
  px(c, 5, 4, '#6b4a33');
  px(c, 7, 6, DOG.k, 3, 1); // nose
  px(c, 7, 8, DOG.k, 3, 1); // open smile
  px(c, 8, 9, DOG.p, 2, 2);
  outline(c, DOG.k);
}
function dogLie(c: Ctx) {
  ellipse(c, 12, 12, 7, 3, DOG.b);
  px(c, 9, 10, DOG.h, 6, 1);
  ellipse(c, 19, 12, 2, 2, DOG.b);
  ellipse(c, 20, 14, 1, 1, DOG.h); // tail
  px(c, 1, 14, DOG.b, 7, 2);
  px(c, 0, 14, DOG.w, 2, 2);
  px(c, 1, 16, DOG.w, 2, 0);
  ellipse(c, 6, 9, 3, 3, DOG.b);
  px(c, 6, 6, DOG.w, 1, 3);
  ellipse(c, 4, 11, 2, 1, DOG.w);
  px(c, 3, 6, DOG.b, 2, 3);
  px(c, 8, 7, DOG.b, 2, 2);
  px(c, 5, 9, DOG.k);
  px(c, 8, 9, DOG.k);
  px(c, 2, 11, DOG.k);
  px(c, 4, 13, DOG.p, 2, 1);
  outline(c, DOG.k);
}

export type PetPose = 'walk0' | 'walk1' | 'sit' | 'rest';
/** Each pet pose's canvas size (they face right; flip for left). */
export const PET_SIZE: Record<'dog' | 'cat', Record<PetPose, [number, number]>> = {
  dog: { walk0: [24, 17], walk1: [24, 17], sit: [16, 20], rest: [22, 17] },
  cat: { walk0: [21, 19], walk1: [21, 19], sit: [16, 18], rest: [20, 17] },
};
export function pet(c: Ctx, kind: 'dog' | 'cat', pose: PetPose) {
  if (kind === 'dog') {
    if (pose === 'sit') dogSit(c);
    else if (pose === 'rest') dogLie(c);
    else dogSide(c, pose === 'walk1' ? 1 : 0);
  } else if (pose === 'sit') catSitS(c);
  else if (pose === 'rest') catLoafS(c);
  else catSideS(c, pose === 'walk1' ? 1 : 0);
}
