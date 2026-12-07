import { z } from 'zod';
import { BASE_ACCESSORIES, UNLOCK_IDS, type UnlockId } from '@wedding/schema/game';

/**
 * Game character look (ADR-0009). Shared by the API (validation), the creator UI and the game's
 * sprite renderer, so all three always agree. Colours are palette indexes, not free-form.
 */
export const SKIN_TONES = [
  '#f6d5b8',
  '#eabb92',
  '#d9a066',
  '#b97a4c',
  '#8d5532',
  '#5e3a22',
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
] as const;

export const HAIR_STYLES = ['short', 'long', 'curly', 'bun', 'ponytail', 'buzz', 'bald'] as const;
export const FACIAL_HAIR = ['none', 'beard', 'mustache'] as const;
/** Base accessories plus the ones earned in the game (defined once, in ./game.ts). */
export const ACCESSORIES = [...BASE_ACCESSORIES, ...UNLOCK_IDS] as const;
export type Accessory = (typeof BASE_ACCESSORIES)[number] | UnlockId;
export const BUILDS = ['slim', 'broad'] as const;
export const WEDDING_OUTFITS = ['suit', 'dress'] as const;

const idx = (n: number) =>
  z
    .number()
    .int()
    .min(0)
    .max(n - 1);

export const lookSchema = z.object({
  build: z.enum(BUILDS),
  skin: idx(SKIN_TONES.length),
  hairStyle: z.enum(HAIR_STYLES),
  hairColor: idx(HAIR_COLORS.length),
  top: idx(OUTFIT_COLORS.length),
  bottom: idx(OUTFIT_COLORS.length),
  facialHair: z.enum(FACIAL_HAIR),
  glasses: z.boolean(),
  accessory: z.enum(ACCESSORIES as unknown as [Accessory, ...Accessory[]]),
});
export type AvatarLook = z.infer<typeof lookSchema>;

export const DEFAULT_LOOK: AvatarLook = {
  build: 'slim',
  skin: 1,
  hairStyle: 'short',
  hairColor: 1,
  top: 0,
  bottom: 2,
  facialHair: 'none',
  glasses: false,
  accessory: 'none',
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
