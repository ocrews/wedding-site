import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { guests, households, songRequests } from '@wedding/schema/db';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';
import { GUEST_COOKIE, LOGIN_LIMIT } from './routes.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));
const NOW = new Date('2027-01-01T00:00:00Z');
const UNTIL = new Date('2027-05-23T23:59:59Z');

describe.skipIf(!TEST_DATABASE_URL)('guest sign-in and RSVP (real Postgres)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let app: ReturnType<typeof buildApp>;
  let ip = 0;

  const makeApp = () =>
    buildApp(
      {
        version: 't',
        checks: {},
        guest: {
          db,
          codes,
          store: memoryStore(),
          publicOrigin: ORIGIN,
          sessionUntil: UNTIL,
          now: () => NOW,
        },
      },
      { logger: false },
    );

  /** A household with named guests and a fresh code. Returns its id and code. */
  async function household(
    names: string[],
    maxExtraGuests = 0,
    label = `Test ${randomUUID()} (Fake)`,
  ) {
    const [h] = await db
      .insert(households)
      .values({
        label,
        greeting: names.join(' & '),
        maxExtraGuests,
        notes: 'secret admin note (Fake)',
      })
      .returning({ id: households.id });
    const code = generateCode();
    await db
      .update(households)
      .set({ codeDigest: codes.digest(code), codeCiphertext: codes.encrypt(code, h!.id) })
      .where(eq(households.id, h!.id));
    const ids = await db
      .insert(guests)
      .values(names.map((firstName, i) => ({ householdId: h!.id, firstName, sortOrder: i })))
      .returning({ id: guests.id });
    return { id: h!.id, code, guestIds: ids.map((g) => g.id) };
  }

  // Each login comes from a fresh "IP" unless a test is about the rate limit.
  const login = (code: string, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url: '/guest/login',
      headers: { origin: ORIGIN, 'cf-connecting-ip': `198.51.100.${++ip % 250}`, ...headers },
      payload: { code },
    });
  const signIn = async (code: string) => {
    const res = await login(code);
    expect(res.statusCode).toBe(200);
    return { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value };
  };
  const me = (cookies: Record<string, string>) =>
    app.inject({ method: 'GET', url: '/guest/me', cookies });
  const rsvp = (cookies: Record<string, string>, payload: object) =>
    app.inject({
      method: 'PUT',
      url: '/guest/rsvp',
      cookies,
      headers: { origin: ORIGIN },
      payload,
    });

  beforeAll(async () => {
    ({ pool, db } = await freshDb());
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  beforeEach(async () => {
    await db.execute(sql`truncate households, audit_log cascade`);
    await app?.close();
    app = makeApp();
  });

  it('serves no household content without a session (and never caches it)', async () => {
    await household(['Sam (Fake)']);
    const res = await me({});
    expect(res.statusCode).toBe(401);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.body).not.toContain('Sam');
    const forged = await me({ [GUEST_COOKIE]: 'x'.repeat(43) });
    expect(forged.statusCode).toBe(401);
  });

  it('gives the same answer for unknown, malformed and revoked codes', async () => {
    const h = await household(['Sam (Fake)']);
    await db.update(households).set({ codeStatus: 'revoked' }).where(eq(households.id, h.id));
    const bodies = await Promise.all(
      ['NOPE-2222', '!!', h.code].map(async (c) => (await login(c)).json()),
    );
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    expect(bodies[0]).toMatchObject({ error: 'unknown_code' });
  });

  it('accepts a typed code in any case/spacing and sets a __Host- cookie that lasts until the wedding', async () => {
    const h = await household(['Sam (Fake)', 'Alex (Fake)'], 2);
    const res = await login(h.code.toLowerCase().replace('-', ' '));
    expect(res.statusCode).toBe(200);
    const c = res.cookies.find((x) => x.name === GUEST_COOKIE)!;
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
    expect(c.maxAge).toBe(Math.floor((UNTIL.getTime() - NOW.getTime()) / 1000));

    const body = (await me({ [GUEST_COOKIE]: c.value })).json();
    expect(body).toMatchObject({
      greeting: 'Sam (Fake) & Alex (Fake)',
      maxExtraGuests: 2,
      responded: false,
    });
    expect(body.invited.map((g: { firstName: string }) => g.firstName)).toEqual([
      'Sam (Fake)',
      'Alex (Fake)',
    ]);
    expect(JSON.stringify(body)).not.toMatch(/secret admin note|Test .* \(Fake\)/);
  });

  it('refuses cross-site sign-in and RSVP', async () => {
    const h = await household(['Sam (Fake)']);
    expect((await login(h.code, { origin: 'https://evil.test' })).statusCode).toBe(403);
    const cookies = await signIn(h.code);
    const res = await app.inject({
      method: 'PUT',
      url: '/guest/rsvp',
      cookies,
      headers: { origin: 'https://evil.test' },
      payload: {},
    });
    expect(res.statusCode).toBe(403);
  });

  it('rate-limits code attempts per IP', async () => {
    const fixed = { 'cf-connecting-ip': '203.0.113.9' };
    for (let i = 0; i < LOGIN_LIMIT; i++)
      expect((await login('NOPE-2222', fixed)).statusCode).toBe(401);
    expect((await login('NOPE-2222', fixed)).statusCode).toBe(429);
  });

  it('saves a full RSVP: answers, extras, email, dietary and songs', async () => {
    const h = await household(['Sam (Fake)', 'Alex (Fake)'], 2);
    const cookies = await signIn(h.code);
    const { version } = (await me(cookies)).json();
    const res = await rsvp(cookies, {
      idempotencyKey: randomUUID(),
      version,
      invited: [
        { id: h.guestIds[0], attending: true, email: 'sam@example.test', dietary: 'veg (Fake)' },
        { id: h.guestIds[1], attending: false, email: '' },
      ],
      extras: [{ firstName: 'Kid (Fake)', ageGroup: 'child' }],
      songs: [
        { kind: 'dj', title: 'Tune (Fake)', artist: 'Band (Fake)' },
        { kind: 'karaoke', title: 'Ballad (Fake)', artist: 'Singer (Fake)', singer: 'us' },
      ],
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ responded: true, version: version + 1 });
    expect(body.invited).toEqual([
      expect.objectContaining({
        firstName: 'Sam (Fake)',
        attending: true,
        email: 'sam@example.test',
        dietary: 'veg (Fake)',
      }),
      expect.objectContaining({ firstName: 'Alex (Fake)', attending: false, email: null }),
    ]);
    expect(body.extras).toEqual([
      expect.objectContaining({ firstName: 'Kid (Fake)', ageGroup: 'child' }),
    ]);
    expect(body.songs).toHaveLength(2);
  });

  it('is idempotent: a retried submit returns the same result without duplicating anything', async () => {
    const h = await household(['Sam (Fake)'], 2);
    const cookies = await signIn(h.code);
    const payload = {
      idempotencyKey: randomUUID(),
      version: (await me(cookies)).json().version,
      invited: [{ id: h.guestIds[0], attending: true }],
      extras: [{ firstName: 'Plus One (Fake)' }],
      songs: [{ kind: 'dj', title: 'Tune (Fake)', artist: 'Band (Fake)' }],
    };
    const a = await rsvp(cookies, payload);
    const b = await rsvp(cookies, payload);
    expect(b.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect(await db.select().from(guests).where(eq(guests.householdId, h.id))).toHaveLength(2);
    expect(await db.select().from(songRequests)).toHaveLength(1);
    const reused = await rsvp(cookies, { ...payload, extras: [] });
    expect(reused.statusCode).toBe(422);
  });

  it('rejects a stale form (someone else answered first) with 409', async () => {
    const h = await household(['Sam (Fake)']);
    const cookies = await signIn(h.code);
    const base = {
      invited: [{ id: h.guestIds[0], attending: true }],
      extras: [],
      songs: [],
      version: 1,
    };
    expect((await rsvp(cookies, { ...base, idempotencyKey: randomUUID() })).statusCode).toBe(200);
    expect((await rsvp(cookies, { ...base, idempotencyKey: randomUUID() })).statusCode).toBe(409);
  });

  it('enforces the extra-guest cap, answering for everyone, and karaoke singers', async () => {
    const h = await household(['Sam (Fake)', 'Alex (Fake)'], 1);
    const other = await household(['Other (Fake)']);
    const cookies = await signIn(h.code);
    const ok = { idempotencyKey: randomUUID(), version: 1, extras: [], songs: [] };
    const both = [
      { id: h.guestIds[0], attending: true },
      { id: h.guestIds[1], attending: true },
    ];
    const tooMany = await rsvp(cookies, {
      ...ok,
      invited: both,
      extras: [{ firstName: 'A (Fake)' }, { firstName: 'B (Fake)' }],
    });
    expect(tooMany.json()).toMatchObject({ error: 'extra_cap' });
    const partial = await rsvp(cookies, {
      ...ok,
      idempotencyKey: randomUUID(),
      invited: [both[0]],
    });
    expect(partial.json()).toMatchObject({ error: 'answer_everyone' });
    const foreign = await rsvp(cookies, {
      ...ok,
      idempotencyKey: randomUUID(),
      invited: [both[0], { id: other.guestIds[0], attending: true }],
    });
    expect(foreign.json()).toMatchObject({ error: 'answer_everyone' });
    const karaoke = await rsvp(cookies, {
      ...ok,
      idempotencyKey: randomUUID(),
      invited: both,
      songs: [{ kind: 'karaoke', title: 'X', artist: 'Y' }],
    });
    expect(karaoke.statusCode).toBe(400);
  });

  it('removing an extra on a later submit deletes them', async () => {
    const h = await household(['Sam (Fake)'], 2);
    const cookies = await signIn(h.code);
    const first = (
      await rsvp(cookies, {
        idempotencyKey: randomUUID(),
        version: 1,
        invited: [{ id: h.guestIds[0], attending: true }],
        extras: [{ firstName: 'A (Fake)' }, { firstName: 'B (Fake)' }],
        songs: [],
      })
    ).json();
    const keep = first.extras[0];
    const second = await rsvp(cookies, {
      idempotencyKey: randomUUID(),
      version: first.version,
      invited: [{ id: h.guestIds[0], attending: true }],
      extras: [{ id: keep.id, firstName: 'A renamed (Fake)' }],
      songs: [],
    });
    expect(second.json().extras).toEqual([
      expect.objectContaining({ id: keep.id, firstName: 'A renamed (Fake)' }),
    ]);
  });

  it('a new or revoked code ends existing sessions', async () => {
    const h = await household(['Sam (Fake)']);
    const cookies = await signIn(h.code);
    expect((await me(cookies)).statusCode).toBe(200);
    await db
      .update(households)
      .set({ codeDigest: codes.digest(generateCode()) })
      .where(eq(households.id, h.id));
    expect((await me(cookies)).statusCode).toBe(401);
  });

  it('logout ends the session', async () => {
    const h = await household(['Sam (Fake)']);
    const cookies = await signIn(h.code);
    const out = await app.inject({
      method: 'POST',
      url: '/guest/logout',
      cookies,
      headers: { origin: ORIGIN },
    });
    expect(out.statusCode).toBe(200);
    expect((await me(cookies)).statusCode).toBe(401);
  });
});
