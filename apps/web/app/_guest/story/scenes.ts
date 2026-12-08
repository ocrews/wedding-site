import type { StoryScene } from '@wedding/schema/story';

/**
 * Pixel art for "Our story" (ADR-0015), drawn with integer rects on a canvas. Original art, no
 * book/film IP. The room is 160×100; book-page scenes are 80×60. Motion is slow (the fire sways,
 * nothing flashes). Adding a scene: an id in STORY_SCENES + a drawing here (the compiler insists).
 */
type Ctx = CanvasRenderingContext2D;
const px = (c: Ctx, x: number, y: number, w: number, h: number, color: string) => {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), w, h);
};

export const ROOM_W = 160;
export const ROOM_H = 100;
export const PAGE_W = 80;
export const PAGE_H = 60;

function fire(c: Ctx, x: number, y: number, t: number, scale = 1) {
  const sway = (i: number) => Math.round(Math.sin(t * 2 + i * 1.7) * scale);
  const tall = (i: number) => Math.round((Math.sin(t * 1.3 + i) * 1.5 + 1) * scale);
  const s = scale;
  px(c, x + 0 * s + sway(0), y + 8 * s - tall(0), 6 * s, 14 * s + tall(0), '#ff8a3d');
  px(c, x + 6 * s + sway(1), y + 4 * s - tall(1), 8 * s, 18 * s + tall(1), '#ffc24a');
  px(c, x + 14 * s + sway(2), y + 10 * s - tall(2), 6 * s, 12 * s + tall(2), '#ff8a3d');
  px(c, x + 8 * s + sway(3), y + 10 * s - tall(3), 4 * s, 10 * s + tall(3), '#ffe08a');
}

/** Two little people (the couple, unnamed), standing side by side. */
function couple(c: Ctx, x: number, y: number) {
  px(c, x + 1, y, 6, 6, '#eabb92');
  px(c, x, y - 2, 8, 3, '#7b4a2a');
  px(c, x, y + 1, 2, 6, '#7b4a2a');
  px(c, x, y + 6, 8, 10, '#d97bd0');
  px(c, x + 1, y + 16, 6, 7, '#2b2b33');
  px(c, x + 13, y, 6, 6, '#eabb92');
  px(c, x + 12, y - 2, 8, 3, '#4a2f1f');
  px(c, x + 12, y + 6, 8, 10, '#3b7fb8');
  px(c, x + 13, y + 16, 6, 7, '#2b2b33');
}

function heart(c: Ctx, x: number, y: number, color = '#e86f8e') {
  const rows = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
  rows.forEach((r, dy) =>
    [...r].forEach((ch, dx) => ch === 'X' && px(c, x + dx, y + dy, 1, 1, color)),
  );
}

/**
 * The room: an old man in his recliner by the fire. `open` 0 (book closed) … 1 (open). He is a
 * quiet tribute, so he's drawn simply and kindly.
 */
export function drawRoom(c: Ctx, t: number, open: number) {
  px(c, 0, 0, 160, 72, '#3b2a22');
  for (let x = 0; x < 160; x += 12) px(c, x, 0, 1, 72, '#33241d');
  px(c, 0, 60, 160, 2, '#2c1f19');
  px(c, 0, 72, 160, 28, '#5a3b26');
  for (let y = 76; y < 100; y += 6) px(c, 0, y, 160, 1, '#4d321f');
  px(c, 36, 80, 92, 14, '#7a2e2e');
  px(c, 38, 82, 88, 10, '#8f3a33');
  px(c, 40, 84, 84, 6, '#7a2e2e');
  // fireplace
  px(c, 100, 28, 52, 44, '#7a766f');
  for (let y = 30; y < 72; y += 5)
    for (let x = 100 + ((y / 5) % 2) * 4; x < 150; x += 8) px(c, x, y, 7, 4, '#8a857d');
  px(c, 96, 24, 60, 5, '#6e4626');
  px(c, 96, 24, 60, 1, '#8a5a32');
  px(c, 110, 42, 32, 30, '#1a1210');
  px(c, 112, 64, 28, 4, '#4f311a');
  fire(c, 116, 42, t);
  // mantel: clock, plant, candle
  px(c, 104, 16, 8, 8, '#c9a56b');
  px(c, 107, 18, 2, 3, '#1d1a24');
  px(c, 128, 18, 6, 6, '#6e4626');
  px(c, 127, 13, 8, 5, '#3f8a3e');
  px(c, 140, 18, 3, 6, '#fbf7ee');
  px(c, 141, 16 - Math.round(Math.sin(t * 3)), 1, 2, '#ffc24a');
  // lamp, side table, mug
  px(c, 15, 26, 12, 9, '#e0b04a');
  px(c, 16, 27, 10, 7, '#f3cd78');
  px(c, 20, 35, 2, 22, '#4f311a');
  px(c, 8, 57, 20, 3, '#6e4626');
  px(c, 10, 60, 2, 12, '#4f311a');
  px(c, 24, 60, 2, 12, '#4f311a');
  px(c, 13, 52, 5, 5, '#c8553d');
  px(c, 18, 53, 2, 3, '#c8553d');
  // recliner
  px(c, 30, 38, 30, 36, '#3f6b3a');
  px(c, 32, 40, 26, 22, '#4a7a44');
  px(c, 26, 56, 10, 18, '#36602f');
  px(c, 56, 58, 10, 16, '#36602f');
  px(c, 34, 64, 30, 9, '#4a7a44');
  px(c, 62, 68, 24, 6, '#3f6b3a');
  // him: legs up, slippers, cardigan, white hair, glasses, moustache
  px(c, 56, 63, 24, 6, '#3b4a6b');
  px(c, 80, 61, 5, 8, '#8f3a33');
  px(c, 38, 46, 18, 17, '#8a5a3a');
  px(c, 44, 46, 6, 6, '#e8e2d0');
  px(c, 46, 52, 2, 10, '#6e4626');
  px(c, 41, 33, 12, 13, '#e8c4a0');
  px(c, 40, 31, 14, 3, '#e6e6e6');
  px(c, 40, 34, 2, 6, '#e6e6e6');
  px(c, 52, 34, 2, 6, '#e6e6e6');
  px(c, 43, 38, 3, 2, '#1d1a24');
  px(c, 48, 38, 3, 2, '#1d1a24');
  px(c, 46, 38, 2, 1, '#1d1a24');
  px(c, 44, 42, 6, 2, '#e6e6e6');
  // the book: closed (red cover) opening to white pages
  if (open < 0.5) {
    px(c, 46, 52, 11, 9, '#7a2e2e');
    px(c, 47, 53, 9, 1, '#c9a56b');
  } else {
    px(c, 42, 52, 20, 9, '#f3ead8');
    px(c, 51, 52, 2, 9, '#6e4626');
    px(c, 41, 60, 22, 2, '#7a2e2e');
    for (let y = 54; y < 60; y += 2) {
      px(c, 44, y, 6, 1, '#b9ad94');
      px(c, 54, y, 6, 1, '#b9ad94');
    }
  }
  px(c, 40, 54, 3, 4, '#e8c4a0');
  px(c, 61, 54, 3, 4, '#e8c4a0');
}

/** Scenes drawn on the book's left page (80×60). */
export const SCENES: Record<StoryScene, (c: Ctx, t: number) => void> = {
  fireside: (c, t) => {
    px(c, 0, 0, 80, 60, '#3b2a22');
    px(c, 20, 14, 40, 40, '#7a766f');
    px(c, 26, 26, 28, 28, '#1a1210');
    fire(c, 30, 30, t);
    px(c, 16, 10, 48, 4, '#6e4626');
  },
  cafe: (c) => {
    px(c, 0, 0, 80, 60, '#1f3a2c');
    px(c, 0, 42, 80, 18, '#6e4626');
    px(c, 0, 6, 80, 1, '#4f311a');
    for (let x = 4; x < 80; x += 9) px(c, x, 6 + Math.round(4 * Math.sin(x / 9)), 2, 2, '#ffe08a');
    px(c, 6, 14, 20, 28, '#3b2a22');
    px(c, 8, 16, 16, 10, '#8fb8de');
    px(c, 30, 36, 20, 3, '#c98d4e');
    px(c, 38, 39, 4, 9, '#4f311a');
    px(c, 33, 32, 4, 4, '#fbf7ee');
    px(c, 43, 32, 4, 4, '#fbf7ee');
    couple(c, 22, 22);
    px(c, 33, 22, 14, 14, 'rgba(0,0,0,0)');
    heart(c, 38, 14);
  },
  roadtrip: (c, t) => {
    px(c, 0, 0, 80, 60, '#8fb8de');
    px(c, 0, 28, 80, 10, '#5aa64c');
    px(c, 0, 24, 30, 8, '#3f8a3e');
    px(c, 46, 22, 34, 10, '#3f8a3e');
    px(c, 0, 38, 80, 22, '#4f4f57');
    for (let x = -10 + ((t * 8) % 16); x < 80; x += 16) px(c, x, 48, 8, 2, '#f3ead8');
    px(c, 22, 30, 36, 10, '#c8553d');
    px(c, 28, 24, 22, 8, '#c8553d');
    px(c, 30, 25, 8, 6, '#8fb8de');
    px(c, 40, 25, 8, 6, '#8fb8de');
    px(c, 26, 39, 6, 6, '#1d1a24');
    px(c, 48, 39, 6, 6, '#1d1a24');
    px(c, 62, 6, 8, 8, '#ffe08a');
  },
  home: (c, t) => {
    px(c, 0, 0, 80, 60, '#1f3a2c');
    px(c, 0, 48, 80, 12, '#3f8a3e');
    px(c, 18, 26, 44, 24, '#c98d4e');
    for (let i = 0; i < 14; i++) px(c, 14 + i * 2, 26 - i, 52 - i * 4, 1, '#b5452f');
    px(c, 36, 36, 8, 14, '#6e4626');
    px(c, 22, 32, 8, 7, '#ffe08a');
    px(c, 50, 32, 8, 7, '#ffe08a');
    px(c, 52, 8, 5, 10, '#7a766f');
    heart(c, 52, 2 - Math.round((t % 3) * 0.6), '#f3ead8');
  },
  proposal: (c, t) => {
    px(c, 0, 0, 80, 60, '#2b1f3a');
    for (let i = 0; i < 12; i++) px(c, (i * 37) % 80, (i * 13) % 30, 1, 1, '#fbf7ee');
    px(c, 0, 46, 80, 14, '#3f8a3e');
    // standing one, kneeling one, a little ring that glints slowly
    px(c, 46, 22, 6, 6, '#eabb92');
    px(c, 45, 20, 8, 3, '#7b4a2a');
    px(c, 45, 28, 8, 10, '#d97bd0');
    px(c, 46, 38, 6, 8, '#2b2b33');
    px(c, 28, 30, 6, 6, '#eabb92');
    px(c, 27, 28, 8, 3, '#4a2f1f');
    px(c, 27, 36, 8, 6, '#3b7fb8');
    px(c, 27, 42, 12, 4, '#2b2b33');
    px(c, 36, 34, 6, 2, '#3b7fb8');
    px(c, 41, 32, 3, 3, Math.sin(t * 2) > 0 ? '#ffe08a' : '#e0b04a');
    heart(c, 36, 12);
  },
  stars: (c) => {
    px(c, 0, 0, 80, 60, '#13261f');
    for (let i = 0; i < 26; i++) px(c, (i * 29) % 80, (i * 17) % 36, 1, 1, '#fbf7ee');
    px(c, 60, 6, 8, 8, '#f3ead8');
    px(c, 62, 6, 6, 6, '#13261f');
    px(c, 0, 44, 80, 16, '#1f3a2c');
    couple(c, 28, 24);
  },
  tent: (c, t) => {
    px(c, 0, 0, 80, 60, '#0f241b');
    for (let i = 0; i < 6; i++)
      px(c, 8 + i * 13, 4 + (i % 2), 2, 2, Math.sin(t + i) > 0 ? '#ffe08a' : '#f3cd78');
    for (let i = 0; i < 18; i++) px(c, 40 - i * 2, 10 + i, 1 + i * 4, 1, '#173326');
    px(c, 4, 28, 72, 1, '#e0b04a');
    px(c, 6, 29, 68, 22, '#1a1210');
    px(c, 30, 40, 20, 6, '#173326');
    px(c, 30, 40, 20, 1, '#e0b04a');
    px(c, 34, 33, 4, 4, '#07100b');
    px(c, 42, 33, 4, 4, '#07100b');
    px(c, 0, 51, 80, 9, '#3f8a3e');
    px(c, 39, 6, 2, 5, '#e0b04a');
    px(c, 41, 6, 4, 3, '#d97bd0');
  },
};
