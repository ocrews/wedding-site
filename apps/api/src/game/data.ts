import { eq, isNotNull } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { avatars, gameSettings } from '@wedding/schema/db';
import {
  type Ghost,
  GHOSTS_DEFAULT,
  ghostsSchema,
  lookSchema,
  WEDDING_OUTFITS,
} from '@wedding/schema/avatar';
import { FUN_HINT_DEFAULT, type Pets, PETS_DEFAULT, petsSchema } from '@wedding/schema/game';

/** A stored look, upgraded to the current shape (null if it isn't a valid look). */
export const storedLook = (v: unknown) => {
  const r = lookSchema.safeParse(v);
  return r.success ? r.data : null;
};

type Db = NodePgDatabase | Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

export interface CoupleOut {
  slot: number;
  name: string;
  look: unknown;
  weddingOutfit: (typeof WEDDING_OUTFITS)[number];
  message: string;
  version: number;
}

/** The couple's characters that are complete and valid (bad rows are skipped, never served). */
export async function readCouple(db: Db): Promise<CoupleOut[]> {
  const rows = await db.select().from(avatars).where(isNotNull(avatars.coupleSlot));
  return rows
    .filter((r) => r.displayName && storedLook(r.look))
    .sort((a, b) => a.coupleSlot! - b.coupleSlot!)
    .map((r) => ({
      slot: r.coupleSlot!,
      name: r.displayName!,
      look: storedLook(r.look)!,
      weddingOutfit: (WEDDING_OUTFITS as readonly string[]).includes(r.weddingOutfit ?? '')
        ? (r.weddingOutfit as CoupleOut['weddingOutfit'])
        : 'suit',
      message: r.message ?? '',
      version: r.version,
    }));
}

export async function readWeddingMode(db: Db): Promise<boolean> {
  const [row] = await db.select().from(gameSettings).where(eq(gameSettings.key, 'weddingMode'));
  return row?.value === true;
}

/** The hint shown when a guest arrives by "RSVP (the fun way)" (Admin → Game). */
export async function readFunHint(db: Db): Promise<string> {
  const [row] = await db.select().from(gameSettings).where(eq(gameSettings.key, 'funHint'));
  return typeof row?.value === 'string' && row.value.trim() ? row.value : FUN_HINT_DEFAULT;
}

/** The two ghosts (name, detail, sayings), or placeholders until admin sets them. */
export async function readGhosts(db: Db): Promise<Ghost[]> {
  const [row] = await db.select().from(gameSettings).where(eq(gameSettings.key, 'ghosts'));
  const parsed = ghostsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : GHOSTS_DEFAULT;
}

/** The pets' names and sayings, or placeholders until admin sets them. */
export async function readPets(db: Db): Promise<Pets> {
  const [row] = await db.select().from(gameSettings).where(eq(gameSettings.key, 'pets'));
  const parsed = petsSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : PETS_DEFAULT;
}
