import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guests, households, rsvps, songRequests } from '@wedding/schema/db';
import { runMigrations } from './migrate.js';
import { seedFakeData } from './seed.js';

/**
 * Integration tests against a real, disposable Postgres. The database is wiped on every run.
 * CI provides one; locally: TEST_DATABASE_URL=postgres://user@host:port/wedding_test pnpm test
 */
const url = process.env.TEST_DATABASE_URL;
const MIGRATIONS = fileURLToPath(
  new URL('../../../../packages/schema/migrations', import.meta.url),
);

describe.skipIf(!url)('database (real Postgres)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;

  /** Postgres error raised by a rejected promise (drizzle wraps it in `cause`). */
  const pgError = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      const err = e as {
        code?: string;
        constraint?: string;
        cause?: { code?: string; constraint?: string };
      };
      return err.cause?.code ? err.cause : err;
    }
    throw new Error('expected a database error');
  };

  const household = async (maxExtraGuests = 0) => {
    const [h] = await db
      .insert(households)
      .values({ label: 'Test (Fake)', greeting: 'Hi (Fake)', maxExtraGuests })
      .returning({ id: households.id });
    return h!.id;
  };

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 4 });
    await pool.query(
      'drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public',
    );
    await runMigrations(pool, MIGRATIONS);
    db = drizzle({ client: pool });
  });

  afterAll(async () => {
    await pool?.end();
  });

  beforeEach(async () => {
    await db.execute(
      sql`truncate households, content_sections, content_items, admin_users, audit_log cascade`,
    );
  });

  it('applies every migration, and re-running is a no-op', async () => {
    await runMigrations(pool, MIGRATIONS);
    const { rows } = await pool.query<{ n: number }>(
      'select count(*)::int as n from drizzle.__drizzle_migrations',
    );
    expect(rows[0]!.n).toBeGreaterThanOrEqual(2);
  });

  it('caps extra guests at households.max_extra_guests', async () => {
    const id = await household(1);
    await db.insert(guests).values({ householdId: id, firstName: 'One (Fake)', kind: 'extra' });
    const err = await pgError(
      db.insert(guests).values({ householdId: id, firstName: 'Two (Fake)', kind: 'extra' }),
    );
    expect(err).toMatchObject({ code: '23514', constraint: 'guests_extra_guest_cap' });
  });

  it('does not count invited guests against the extra cap', async () => {
    const id = await household(0);
    await db.insert(guests).values([
      { householdId: id, firstName: 'A (Fake)' },
      { householdId: id, firstName: 'B (Fake)' },
    ]);
    const err = await pgError(
      db.insert(guests).values({ householdId: id, firstName: 'C (Fake)', kind: 'extra' }),
    );
    expect(err).toMatchObject({ constraint: 'guests_extra_guest_cap' });
  });

  it('blocks turning an invited guest into an extra past the cap', async () => {
    const id = await household(0);
    const [g] = await db
      .insert(guests)
      .values({ householdId: id, firstName: 'A (Fake)' })
      .returning();
    const err = await pgError(db.update(guests).set({ kind: 'extra' }).where(eq(guests.id, g!.id)));
    expect(err).toMatchObject({ constraint: 'guests_extra_guest_cap' });
  });

  it('allows one RSVP row per guest', async () => {
    const id = await household();
    const [g] = await db
      .insert(guests)
      .values({ householdId: id, firstName: 'A (Fake)' })
      .returning();
    await db.insert(rsvps).values({ guestId: g!.id, attending: true });
    const err = await pgError(db.insert(rsvps).values({ guestId: g!.id, attending: false }));
    expect(err).toMatchObject({ code: '23505' });
  });

  it('requires a singer for karaoke requests but not DJ requests', async () => {
    const id = await household();
    const base = {
      householdId: id,
      title: 'Tune (Fake)',
      artist: 'Band (Fake)',
      normalizedKey: 'tune|band',
    };
    await db.insert(songRequests).values({ ...base, kind: 'dj' });
    const err = await pgError(db.insert(songRequests).values({ ...base, kind: 'karaoke' }));
    expect(err).toMatchObject({ code: '23514' });
    await db.insert(songRequests).values({ ...base, kind: 'karaoke', singer: 'us' });
  });

  it('rejects malformed emails and half-set codes', async () => {
    const id = await household();
    expect(
      await pgError(
        db.insert(guests).values({ householdId: id, firstName: 'A (Fake)', email: 'not-an-email' }),
      ),
    ).toMatchObject({ code: '23514' });
    expect(
      await pgError(
        db
          .insert(households)
          .values({ label: 'X (Fake)', greeting: 'X', codeDigest: Buffer.alloc(32) }),
      ),
    ).toMatchObject({ code: '23514' });
  });

  it('cascades household deletes to guests and RSVPs', async () => {
    const id = await household();
    const [g] = await db
      .insert(guests)
      .values({ householdId: id, firstName: 'A (Fake)' })
      .returning();
    await db.insert(rsvps).values({ guestId: g!.id, attending: true });
    await db.delete(households).where(eq(households.id, id));
    expect(await db.select().from(rsvps)).toHaveLength(0);
  });

  it('never seeds production', async () => {
    expect(await seedFakeData(db, 'production')).toEqual({
      seeded: false,
      reason: 'production is never seeded',
    });
    expect(await db.select().from(households)).toHaveLength(0);
  });

  it('seeds only fake, clearly marked data, once', async () => {
    expect(await seedFakeData(db, 'pr-42')).toMatchObject({ seeded: true });
    const all = await db.select().from(guests);
    expect(all.length).toBeGreaterThan(10);
    for (const g of all) {
      expect(`${g.firstName} ${g.lastName ?? ''}`).toContain('(Fake)');
      if (g.email) expect(g.email).toMatch(/@example\.test$/);
    }
    expect(await seedFakeData(db, 'pr-42')).toMatchObject({ seeded: false });
  });
});
