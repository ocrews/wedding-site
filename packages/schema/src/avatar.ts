import { z } from 'zod';
import { type ItemId, ITEMS, itemsIn, type Slot, SLOTS } from '@wedding/schema/game';

/**
 * Game character look (ADR-0009). Shared by the API (validation), the creator UI and the game's
 * sprite renderer, so all three always agree. Colours are palette indexes, not free-form. Every
 * part list is drawn by a matching record in apps/game/src/art.ts (the compiler insists), so a
 * new hair style or outfit = one entry here + one drawing there.
 */
// Palettes only ever grow at the end: saved looks store indexes.
export const SKIN_TONES = [
  '#f6d5b8',
  '#eabb92',
  '#d9a066',
  '#b97a4c',
  '#8d5532',
  '#5e3a22',
  '#fbe3cf',
  '#c48a5c',
] as const;
export const HAIR_COLORS = [
  '#1f1a17',
  '#4a2f1f',
  '#7b4a2a',
  '#b07a3c',
  '#e2bf6b',
  '#c0392b',
  '#9aa0a6',
  '#d97bd0',
  '#f3e3b5',
  '#e07a3a',
  '#4f7fd9',
  '#3fae7c',
] as const;
export const OUTFIT_COLORS = [
  '#e0b04a',
  '#2f7d4f',
  '#3b7fb8',
  '#c8553d',
  '#7b4bb8',
  '#d97bd0',
  '#f3ead8',
  '#2b2b33',
  '#6b4423',
  '#3fc1b0',
  '#8fb8de',
  '#e86f8e',
  '#9c9c3a',
  '#9aa0a6',
] as const;

/** Part lists with their creator labels (one place for both). */
const parts = <T extends Record<string, string>>(labels: T) =>
  [Object.keys(labels) as (keyof T & string)[], labels] as const;

export const [BUILDS, BUILD_LABELS] = parts({ slim: 'Slim', broad: 'Broad' });
export const [HAIR_STYLES, HAIR_LABELS] = parts({
  short: 'Short',
  sidepart: 'Side part',
  spiky: 'Spiky',
  long: 'Long',
  curly: 'Curly',
  afro: 'Afro',
  bun: 'Bun',
  ponytail: 'Ponytail',
  pigtails: 'Pigtails',
  braids: 'Braids',
  mullet: 'Mullet',
  mohawk: 'Mohawk',
  buzz: 'Buzz',
  bald: 'Bald',
});
export const [EYES, EYE_LABELS] = parts({
  dots: 'Classic',
  happy: 'Happy',
  wide: 'Bright',
  sleepy: 'Sleepy',
  lashes: 'Lashes',
});
export const [BROWS, BROW_LABELS] = parts({ none: 'None', soft: 'Soft', bold: 'Bold' });
export const [CHEEKS, CHEEK_LABELS] = parts({
  none: 'None',
  blush: 'Blush',
  freckles: 'Freckles',
  both: 'Both',
});
export const [FACIAL_HAIR, FACIAL_HAIR_LABELS] = parts({
  none: 'None',
  stubble: 'Stubble',
  mustache: 'Mustache',
  handlebar: 'Handlebar',
  goatee: 'Goatee',
  beard: 'Beard',
});
export const [GLASSES, GLASSES_LABELS] = parts({
  none: 'None',
  classic: 'Black frames',
  wire: 'Gold wire',
  tortoise: 'Tortoise',
  red: 'Red frames',
});
export const [TOP_STYLES, TOP_LABELS] = parts({
  tee: 'Tee',
  tank: 'Tank',
  hoodie: 'Hoodie',
  flannel: 'Flannel',
  sweater: 'Sweater',
  vest: 'Vest & tie',
  jacket: 'Jacket',
  dress: 'Dress',
  overalls: 'Overalls',
  cloak: 'Cloak',
});
export const [BOTTOM_STYLES, BOTTOM_LABELS] = parts({
  pants: 'Pants',
  shorts: 'Shorts',
  skirt: 'Skirt',
});
/** Tops that cover the legs too (the bottom colour becomes the sash / bib). */
export const FULL_TOPS: readonly string[] = ['dress', 'overalls'];

export const WEDDING_OUTFITS = ['suit', 'dress'] as const;

const idx = (n: number) =>
  z
    .number()
    .int()
    .min(0)
    .max(n - 1);
const oneOf = <T extends string>(list: readonly T[]) => z.enum(list as [T, ...T[]]);
const slotItem = (slot: Slot) => oneOf(['none', ...itemsIn(slot)] as (ItemId | 'none')[]);

const lookObject = z.object({
  build: oneOf(BUILDS),
  skin: idx(SKIN_TONES.length),
  hairStyle: oneOf(HAIR_STYLES),
  hairColor: idx(HAIR_COLORS.length),
  eyes: oneOf(EYES).default('dots'),
  brows: oneOf(BROWS).default('none'),
  cheeks: oneOf(CHEEKS).default('blush'),
  facialHair: oneOf(FACIAL_HAIR),
  glasses: oneOf(GLASSES).default('none'),
  topStyle: oneOf(TOP_STYLES).default('tee'),
  top: idx(OUTFIT_COLORS.length),
  bottomStyle: oneOf(BOTTOM_STYLES).default('pants'),
  bottom: idx(OUTFIT_COLORS.length),
  hat: slotItem('hat').default('none'),
  face: slotItem('face').default('none'),
  neck: slotItem('neck').default('none'),
  held: slotItem('held').default('none'),
});

/**
 * Looks saved before G5 had `glasses: boolean` and a single `accessory`; upgrade them on read
 * (the stored JSON is rewritten the next time the guest saves).
 */
function upgrade(v: unknown) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  if (typeof o.glasses === 'boolean') o.glasses = o.glasses ? 'classic' : 'none';
  if ('accessory' in o) {
    const a = o.accessory;
    delete o.accessory;
    if (typeof a === 'string' && a in ITEMS) {
      const slot = ITEMS[a as ItemId].slot;
      if (o[slot] === undefined || o[slot] === 'none') o[slot] = a;
    }
  }
  return o;
}

export const lookSchema = z.preprocess(upgrade, lookObject);
export type AvatarLook = z.infer<typeof lookObject>;
/** The items a look wears, one per slot ('none' left out). */
export const wornItems = (look: AvatarLook): ItemId[] =>
  SLOTS.map((s) => look[s]).filter((i): i is ItemId => i !== 'none');

export const DEFAULT_LOOK: AvatarLook = {
  build: 'slim',
  skin: 1,
  hairStyle: 'short',
  hairColor: 1,
  eyes: 'dots',
  brows: 'none',
  cheeks: 'blush',
  facialHair: 'none',
  glasses: 'none',
  topStyle: 'tee',
  top: 0,
  bottomStyle: 'pants',
  bottom: 2,
  hat: 'none',
  face: 'none',
  neck: 'none',
  held: 'none',
};

/** The couple's characters (managed in admin). Slots, not names: names live in the database. */
export const coupleSchema = z.object({
  name: z.string().trim().min(1).max(40),
  look: lookSchema,
  weddingOutfit: z.enum(WEDDING_OUTFITS),
  message: z.string().trim().max(280).default(''),
});
export type CoupleAvatar = z.infer<typeof coupleSchema>;
export const COUPLE_SLOTS = [1, 2] as const;

/**
 * The two ghosts who drift around the grounds (a tribute to both dads): each looks like a regular
 * character from the waist up (made in admin's character creator), with a wispy tail and a halo.
 * Admin sets the name and 1–5 sayings that rotate. Real names live only in the database.
 */
export const GHOST_SAYINGS_MAX = 5;
export const ghostSchema = z.object({
  name: z.string().trim().min(1).max(40),
  look: lookSchema,
  sayings: z.array(z.string().trim().min(1).max(200)).min(1).max(GHOST_SAYINGS_MAX),
});
export type Ghost = z.infer<typeof ghostSchema>;
export const ghostsSchema = z.array(ghostSchema).length(2);
export const GHOSTS_DEFAULT: Ghost[] = [
  {
    name: 'A friendly spirit',
    look: {
      ...DEFAULT_LOOK,
      hairColor: 4,
      facialHair: 'beard',
      top: 3,
      hat: 'cap',
      build: 'broad',
    },
    sayings: [
      '[Placeholder] Measure twice, cut once.',
      '[Placeholder] Never pass up a chance to dance.',
      '[Placeholder] The best stories start with “hold my drink.”',
      '[Placeholder] Be kind. It costs nothing.',
    ],
  },
  {
    name: 'A cheerful spirit',
    look: { ...DEFAULT_LOOK, hairColor: 0, facialHair: 'mustache', glasses: 'classic', top: 5 },
    sayings: [
      '[Placeholder] Always bring a jacket.',
      '[Placeholder] Life’s short. Eat the dessert first.',
      '[Placeholder] Call your mother.',
      '[Placeholder] If it’s worth doing, it’s worth doing loud.',
    ],
  },
];
