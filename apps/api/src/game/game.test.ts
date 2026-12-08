import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_LOOK } from '@wedding/schema/avatar';
import { avatars, guests, households } from '@wedding/schema/db';
import { SESSION_COOKIE } from '../admin/routes.js';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';

const ORIGIN = 'https://pr-1.example.test';
/** A look as saved before G5. */
const LEGACY_LOOK = {
  build: 'slim',
  skin: 1,
  hairStyle: 'short',
  hairColor: 1,
  top: 0,
  bottom: 2,
  facialHair: 'none',
  glasses: false,
  accessory: 'bowtie',
};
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
    await db.execute(sql`truncate households, avatars, game_settings, tickets, audit_log cascade`);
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
    expect(body.guests[0].look).toMatchObject({ hairStyle: 'bun', glasses: 'classic' });
    // Looks saved before G5 (boolean glasses, one `accessory`) come back in the new shape.
    await db
      .update(avatars)
      .set({ look: { ...LEGACY_LOOK } })
      .where(eq(avatars.guestId, a.guestIds[1]!));
    expect((await game(a.cookies)).json().guests[1].look).toMatchObject({
      glasses: 'none',
      neck: 'bowtie',
      hat: 'none',
      topStyle: 'tee',
    });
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
    expect(set.json()).toMatchObject({ weddingMode: true });
    g = (await game(h.cookies)).json();
    expect(g.weddingMode).toBe(true);

    // The fun-way hint: a default until admin changes it.
    expect(g.funHint).toMatch(/\S/);
    const hint = await app.inject({
      method: 'PUT',
      url: '/admin/game/settings',
      cookies: admin,
      headers: w,
      payload: { funHint: 'Seek the booth (Fake)' },
    });
    expect(hint.json()).toEqual({ weddingMode: true, funHint: 'Seek the booth (Fake)' });
    expect((await game(h.cookies)).json().funHint).toBe('Seek the booth (Fake)');
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: '/admin/game/settings',
          cookies: admin,
          headers: w,
          payload: {},
        })
      ).statusCode,
    ).toBe(400);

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

  it('congrats messages wait for approval, and editing sends them back for review', async () => {
    const a = await household(['Sam (Fake)']);
    const b = await household(['Viewer (Fake)']);
    const msg = (payload: object) =>
      app.inject({
        method: 'PUT',
        url: `/guest/avatars/${a.guestIds[0]}/message`,
        cookies: a.cookies,
        headers: w,
        payload,
      });
    expect((await msg({ message: 'Congrats! (Fake)' })).statusCode).toBe(409); // no character yet
    await app.inject({
      method: 'PUT',
      url: `/guest/avatars/${a.guestIds[0]}`,
      cookies: a.cookies,
      headers: w,
      payload: { look: DEFAULT_LOOK },
    });
    expect((await msg({ message: 'Congrats! (Fake)' })).json()).toEqual({
      message: 'Congrats! (Fake)',
      messageStatus: 'pending',
    });

    const seenBy = async (c: Record<string, string>) => {
      const r = await game(c);
      if (r.statusCode !== 200) throw new Error(`game ${r.statusCode} ${r.body}`);
      return r.json().others as { firstName: string; message: string | null }[];
    };
    expect(await seenBy(b.cookies)).toEqual([
      expect.objectContaining({ firstName: 'Sam (Fake)', message: null }),
    ]);
    expect((await seenBy(a.cookies)).length).toBe(0); // your own household isn't in "others"
    expect((await game(a.cookies)).json().guests[0]).toMatchObject({
      message: 'Congrats! (Fake)',
      messageStatus: 'pending',
    });

    const qr = await app.inject({ method: 'GET', url: '/admin/game/messages', cookies: admin });
    if (qr.statusCode !== 200) throw new Error(`queue ${qr.statusCode} ${qr.body}`);
    const queue = qr.json().messages;
    expect(queue).toEqual([
      expect.objectContaining({ firstName: 'Sam (Fake)', status: 'pending' }),
    ]);
    expect(
      (await app.inject({ method: 'GET', url: '/admin/game', cookies: admin })).json()
        .pendingMessages,
    ).toBe(1);
    const approve = await app.inject({
      method: 'POST',
      url: `/admin/game/messages/${queue[0].id}`,
      cookies: admin,
      headers: w,
      payload: { status: 'approved' },
    });
    expect(approve.json()).toMatchObject({ status: 'approved', pendingMessages: 0 });
    expect((await seenBy(b.cookies))[0]!.message).toBe('Congrats! (Fake)');

    await msg({ message: 'Edited (Fake)' });
    expect((await seenBy(b.cookies))[0]!.message).toBeNull();
    await app.inject({
      method: 'POST',
      url: `/admin/game/messages/${queue[0].id}`,
      cookies: admin,
      headers: w,
      payload: { status: 'hidden' },
    });
    expect((await seenBy(b.cookies))[0]!.message).toBeNull();
  });

  it('the test household is reusable, signs in, and never counts or prints', async () => {
    const real = await household(['Real (Fake)']);
    void real;
    const make = () =>
      app.inject({
        method: 'POST',
        url: '/admin/test-household',
        cookies: admin,
        headers: w,
        payload: {},
      });
    const first = (await make()).json();
    expect(first).toMatchObject({ created: true });
    const again = (await make()).json();
    expect(again).toMatchObject({ created: false, id: first.id, code: first.code });

    const login = await app.inject({
      method: 'POST',
      url: '/guest/login',
      headers: w,
      payload: { code: first.code },
    });
    expect(login.statusCode).toBe(200);

    const list = (
      await app.inject({ method: 'GET', url: '/admin/households', cookies: admin })
    ).json();
    expect(list.households.find((h: { isTest: boolean }) => h.isTest)).toMatchObject({
      label: 'Test household (TEST)',
    });
    expect(list.totals).toMatchObject({ households: 1, invited: 1 });

    const pdf = await app.inject({
      method: 'GET',
      url: `/admin/slips.pdf?ids=${first.id}`,
      cookies: admin,
    });
    expect(pdf.statusCode).toBe(404); // the test household is never printed
  });

  it('tickets: signed-in guests only, device context trimmed, admin resolves, daily cap', async () => {
    const h = await household(['Sam (Fake)']);
    const send = (cookies: Record<string, string>, payload: object) =>
      app.inject({ method: 'POST', url: '/guest/tickets', cookies, headers: w, payload });
    expect((await send({}, { category: 'game', description: 'Stuck (Fake)' })).statusCode).toBe(
      401,
    );
    expect(
      (await send(h.cookies, { category: 'nope', description: 'Stuck (Fake)' })).statusCode,
    ).toBe(400);
    const ok = await send(h.cookies, {
      category: 'game',
      description: 'I got stuck by the barn (Fake)',
      context: {
        page: '/play',
        viewport: '390x844',
        game: { x: 3, y: 4 },
        email: 'should-be-dropped@example.test',
      },
    });
    expect(ok.statusCode).toBe(201);

    const list = (
      await app.inject({ method: 'GET', url: '/admin/tickets', cookies: admin })
    ).json();
    expect(list.open).toBe(1);
    expect(list.tickets[0]).toMatchObject({
      category: 'game',
      status: 'open',
      context: { page: '/play', game: { x: 3, y: 4 } },
    });
    expect(JSON.stringify(list.tickets[0].context)).not.toContain('should-be-dropped');

    const done = await app.inject({
      method: 'PATCH',
      url: `/admin/tickets/${list.tickets[0].id}`,
      cookies: admin,
      headers: w,
      payload: { status: 'resolved', adminNote: 'Fixed the fence (Fake)' },
    });
    expect(done.json()).toEqual({ ok: true, open: 0 });

    for (let i = 0; i < 9; i++)
      await send(h.cookies, { category: 'site', description: `Report ${i} (Fake)` });
    expect(
      (await send(h.cookies, { category: 'site', description: 'One too many (Fake)' })).statusCode,
    ).toBe(429);
  });
});
