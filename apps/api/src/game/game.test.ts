import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOOK } from '@wedding/schema/avatar';
import { guests, households } from '@wedding/schema/db';
import { SESSION_COOKIE } from '../admin/routes.js';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));
const w = { origin: ORIGIN };

describe.skipIf(!TEST_DATABASE_URL)('game: characters + couple (real Postgres)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let app: ReturnType<typeof buildApp>;
  let admin: Record<string, string>;

  beforeAll(async () => {
    ({ pool, db } = await freshDb());
    const store = memoryStore();
    app = buildApp(
      {
        version: 't',
        checks: {},
        admin: { auth: { mode: 'fake', publicOrigin: ORIGIN }, store },
        households: { db, codes, slipBaseUrl: 'https://example.test' },
        guest: {
          db,
          codes,
          store,
          publicOrigin: ORIGIN,
          sessionUntil: new Date(Date.now() + 86_400_000 * 30),
        },
      },
      { logger: false },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/fake-login',
      headers: { ...w, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    admin = { [SESSION_COOKIE]: res.cookies.find((c) => c.name === SESSION_COOKIE)!.value };
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  beforeEach(async () => {
    await db.execute(sql`truncate households, avatars, game_settings, audit_log cascade`);
  });

  async function household(names: string[]) {
    const [h] = await db
      .insert(households)
      .values({ label: `H ${names[0]} (Fake)`, greeting: 'Hi (Fake)' })
      .returning();
    const code = generateCode();
    await db
      .update(households)
      .set({ codeDigest: codes.digest(code), codeCiphertext: codes.encrypt(code, h!.id) })
      .where(eq(households.id, h!.id));
    const gs = await db
      .insert(guests)
      .values(names.map((firstName, i) => ({ householdId: h!.id, firstName, sortOrder: i })))
      .returning({ id: guests.id });
    const res = await app.inject({
      method: 'POST',
      url: '/guest/login',
      headers: w,
      payload: { code },
    });
    return {
      cookies: { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value },
      guestIds: gs.map((g) => g.id),
    };
  }

  const game = (cookies: Record<string, string>) =>
    app.inject({ method: 'GET', url: '/guest/game', cookies });

  it('lists who can play; each guest saves their own look; other households are off limits', async () => {
    const a = await household(['Sam (Fake)', 'Alex (Fake)']);
    const b = await household(['Other (Fake)']);
    expect((await game({})).statusCode).toBe(401);
    let body = (await game(a.cookies)).json();
    expect(
      body.guests.map((g: { firstName: string; look: unknown }) => [g.firstName, g.look]),
    ).toEqual([
      ['Sam (Fake)', null],
      ['Alex (Fake)', null],
    ]);

    const look = { ...DEFAULT_LOOK, hairStyle: 'curly', glasses: true };
    const save = (cookies: Record<string, string>, id: string, payload: object) =>
      app.inject({ method: 'PUT', url: `/guest/avatars/${id}`, cookies, headers: w, payload });
    expect((await save(a.cookies, a.guestIds[0]!, { look })).statusCode).toBe(200);
    expect(
      (await save(a.cookies, a.guestIds[0]!, { look: { ...look, skin: 99 } })).statusCode,
    ).toBe(400);
    expect((await save(a.cookies, b.guestIds[0]!, { look })).statusCode).toBe(404);
    expect((await save(a.cookies, a.guestIds[1]!, { look })).statusCode).toBe(200); // update path too
    expect(
      (await save(a.cookies, a.guestIds[0]!, { look: { ...look, hairStyle: 'bun' } })).statusCode,
    ).toBe(200);

    body = (await game(a.cookies)).json();
    expect(body.guests[0].look).toMatchObject({ hairStyle: 'bun', glasses: true });
    expect((await game(b.cookies)).json().guests[0].look).toBeNull();
  });

  it('admin saves the couple; guests see them; wedding mode toggles', async () => {
    const put = (slot: number, payload: object) =>
      app.inject({
        method: 'PUT',
        url: `/admin/game/couple/${slot}`,
        cookies: admin,
        headers: w,
        payload,
      });
    expect(
      (await put(3, { name: 'X', look: DEFAULT_LOOK, weddingOutfit: 'suit' })).statusCode,
    ).toBe(400);
    expect(
      (
        await put(1, {
          name: 'Partner One (Fake)',
          look: DEFAULT_LOOK,
          weddingOutfit: 'suit',
          message: 'Welcome! (Fake)',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await put(2, {
          name: 'Partner Two (Fake)',
          look: { ...DEFAULT_LOOK, hairStyle: 'long' },
          weddingOutfit: 'dress',
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await put(1, {
          name: 'Partner One (Fake)',
          look: DEFAULT_LOOK,
          weddingOutfit: 'suit',
          message: 'Updated (Fake)',
        })
      ).statusCode,
    ).toBe(200);

    const h = await household(['Sam (Fake)']);
    let g = (await game(h.cookies)).json();
    expect(g.couple.map((c: { name: string; message: string }) => [c.name, c.message])).toEqual([
      ['Partner One (Fake)', 'Updated (Fake)'],
      ['Partner Two (Fake)', ''],
    ]);
    expect(g.weddingMode).toBe(false);

    const set = await app.inject({
      method: 'PUT',
      url: '/admin/game/settings',
      cookies: admin,
      headers: w,
      payload: { weddingMode: true },
    });
    expect(set.json()).toEqual({ weddingMode: true });
    g = (await game(h.cookies)).json();
    expect(g.weddingMode).toBe(true);

    expect((await app.inject({ method: 'GET', url: '/admin/game' })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/admin/game/settings',
          cookies: admin,
          headers: { origin: 'https://evil.test' },
          payload: { weddingMode: false },
        })
      ).statusCode,
    ).toBe(403);
  });
});
