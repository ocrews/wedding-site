import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { avatars, guests, households, songRequests } from '@wedding/schema/db';
import { buildApp } from '../app.js';
import { SESSION_COOKIE } from '../admin/routes.js';
import { memoryStore } from '../admin/store.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));
const LOOK = { build: 'average' };

describe.skipIf(!TEST_DATABASE_URL)('site modules, settings, songs, wall (real Postgres)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let app: ReturnType<typeof buildApp>;
  let admin: Record<string, string>;
  const w = { origin: ORIGIN };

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
      headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    admin = { [SESSION_COOKIE]: res.cookies.find((c) => c.name === SESSION_COOKIE)!.value };
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });
  beforeEach(async () => {
    await db.execute(
      sql`truncate content_sections, content_items, site_settings, song_votes, households, audit_log cascade`,
    );
  });

  async function household(name: string, isTest = false) {
    const [h] = await db
      .insert(households)
      .values({ label: `${name} (Fake)`, greeting: `${name} (Fake)`, isTest })
      .returning();
    const [g] = await db
      .insert(guests)
      .values({ householdId: h!.id, firstName: `${name} (Fake)` })
      .returning();
    const code = generateCode();
    await db
      .update(households)
      .set({ codeDigest: codes.digest(code), codeCiphertext: codes.encrypt(code, h!.id) })
      .where(eq(households.id, h!.id));
    const res = await app.inject({
      method: 'POST',
      url: '/guest/login',
      headers: w,
      payload: { code },
    });
    const cookies = { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value };
    return { id: h!.id, guestId: g!.id, cookies };
  }
  const get = (url: string, cookies: Record<string, string>) =>
    app.inject({ method: 'GET', url, cookies });
  const send = (method: 'POST' | 'PUT' | 'PATCH', url: string, payload: object, cookies = admin) =>
    app.inject({ method, url, cookies, headers: w, payload });
  const show = (key: string, status: 'draft' | 'published') =>
    send('PATCH', `/admin/content/sections/${key}`, { status });
  const keys = async (cookies: Record<string, string>) =>
    (await get('/guest/content', cookies)).json().sections.map((s: { key: string }) => s.key);

  it('admin reorders, relabels and hides modules; RSVP can’t be hidden', async () => {
    const g = await household('Sam');
    expect(await keys(g.cookies)).toEqual(['rsvp', 'game']);
    expect((await show('rsvp', 'draft')).statusCode).toBe(422);

    await show('songs', 'published');
    const up = await send('POST', '/admin/content/sections/songs/move', { direction: 'up' });
    expect(up.json()).toMatchObject({ moved: true });
    expect(
      (await send('PATCH', '/admin/content/sections/songs', { label: 'Requests' })).json(),
    ).toMatchObject({ label: 'Requests' });
    const sections = (await get('/guest/content', g.cookies)).json().sections;
    expect(sections.map((s: { key: string }) => s.key)).toEqual(['rsvp', 'songs', 'game']);
    expect(sections[1]).toMatchObject({ label: 'Requests', kind: 'widget' });

    // Clearing the label goes back to the default; hiding takes it off the page.
    await send('PATCH', '/admin/content/sections/songs', { label: '' });
    await show('game', 'draft');
    const after = (await get('/guest/content', g.cookies)).json().sections;
    expect(after.map((s: { key: string }) => s.key)).toEqual(['rsvp', 'songs']);
    expect(after[1].label).toBe('Songs');

    const top = await send('POST', '/admin/content/sections/story/move', { direction: 'up' });
    expect(top.json()).toMatchObject({ moved: false });
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/admin/content/sections/songs/move',
          headers: w,
          payload: { direction: 'up' },
        })
      ).statusCode,
    ).toBe(401);
  });

  it('site settings: validated, versioned, and sent to guests', async () => {
    const g = await household('Sam');
    expect((await get('/guest/content', g.cookies)).json().site).toEqual({ theme: 'gazette' });
    expect(
      (await send('PUT', '/admin/site', { version: 0, settings: { theme: 'disco' } })).statusCode,
    ).toBe(400);
    const settings = {
      theme: 'gazette',
      weddingAt: '2030-06-01T16:00:00-05:00',
      subline: 'Somewhere (Fake)',
    };
    const saved = await send('PUT', '/admin/site', { version: 0, settings });
    expect(saved.json()).toMatchObject({ version: 1 });
    expect((await send('PUT', '/admin/site', { version: 0, settings })).statusCode).toBe(409);
    expect((await send('PUT', '/admin/site', { version: 1, settings })).json()).toMatchObject({
      version: 2,
    });
    expect((await get('/guest/content', g.cookies)).json().site).toMatchObject(settings);
    const anon = await app.inject({ method: 'GET', url: '/admin/site' });
    expect(anon.statusCode).toBe(401);
  });

  it('songs: off until shown; approved only; upvotes per household; approvals carry over', async () => {
    const a = await household('Ann');
    const b = await household('Bo');
    const rsvp = async (h: typeof a, title: string) => {
      const me = (await get('/guest/me', h.cookies)).json();
      return send(
        'PUT',
        '/guest/rsvp',
        {
          idempotencyKey: randomUUID(),
          version: me.version,
          invited: [{ id: h.guestId, attending: true, email: '' }],
          extras: [],
          songs: [{ kind: 'dj', title, artist: 'Band (Fake)' }],
        },
        h.cookies,
      );
    };
    expect((await rsvp(a, 'Tune (Fake)')).statusCode).toBe(200);
    expect((await rsvp(b, 'Secret (Fake)')).statusCode).toBe(200);

    const off = await get('/guest/songs', a.cookies);
    expect(off.statusCode).toBe(404);
    expect(off.headers['cache-control']).toBe('private, no-store');
    await show('songs', 'published');

    // Nothing approved yet: A only sees its own request, waiting.
    let s = (await get('/guest/songs', a.cookies)).json();
    expect(s).toEqual({ songs: [], waiting: [{ title: 'Tune (Fake)', artist: 'Band (Fake)' }] });
    expect(JSON.stringify((await get('/guest/songs', b.cookies)).json())).not.toContain('Tune');

    const list = (await get('/admin/songs', admin)).json().songs;
    expect(list).toHaveLength(2);
    const tune = list.find((x: { title: string }) => x.title === 'Tune (Fake)').key;
    expect(
      (await send('POST', '/admin/songs/status', { key: tune, status: 'approved' })).statusCode,
    ).toBe(200);

    // B sees it and upvotes; can't vote on a song that isn't approved.
    s = (await get('/guest/songs', b.cookies)).json();
    expect(s.songs).toEqual([
      expect.objectContaining({ title: 'Tune (Fake)', votes: 1, mine: false, voted: false }),
    ]);
    expect(JSON.stringify(s)).not.toMatch(/householdId|Ann/);
    s = (await send('POST', '/guest/songs/vote', { key: tune, on: true }, b.cookies)).json();
    expect(s.songs[0]).toMatchObject({ votes: 2, voted: true });
    await send('POST', '/guest/songs/vote', { key: tune, on: true }, b.cookies);
    expect((await get('/guest/songs', a.cookies)).json().songs[0]).toMatchObject({
      votes: 2,
      mine: true,
    });
    const secret = list.find((x: { title: string }) => x.title === 'Secret (Fake)').key;
    expect(
      (await send('POST', '/guest/songs/vote', { key: secret, on: true }, a.cookies)).statusCode,
    ).toBe(404);
    s = (await send('POST', '/guest/songs/vote', { key: tune, on: false }, b.cookies)).json();
    expect(s.songs[0]).toMatchObject({ votes: 1, voted: false });

    // Re-submitting an RSVP keeps the approval; a new household asking for it is approved at once.
    await rsvp(a, 'Tune (Fake)');
    const c = await household('Cy');
    await rsvp(c, 'tune (fake) ');
    const rows = await db
      .select({ status: songRequests.status })
      .from(songRequests)
      .where(eq(songRequests.normalizedKey, tune));
    expect(rows.map((r) => r.status)).toEqual(['approved', 'approved']);

    // Hiding removes it for everyone.
    await send('POST', '/admin/songs/status', { key: tune, status: 'hidden' });
    expect((await get('/guest/songs', b.cookies)).json().songs).toEqual([]);
    expect(
      (await send('POST', '/guest/songs/vote', { key: tune, on: true }, { ...b.cookies }))
        .statusCode,
    ).toBe(404);
    const cross = await app.inject({
      method: 'POST',
      url: '/guest/songs/vote',
      cookies: b.cookies,
      headers: { origin: 'https://evil.test' },
      payload: { key: tune, on: true },
    });
    expect(cross.statusCode).toBe(403);
  });

  it('guest wall: approved messages only, first names only, no test households, gated', async () => {
    const a = await household('Ann');
    const b = await household('Bo');
    const t = await household('Tess', true);
    await db.insert(avatars).values([
      { guestId: a.guestId, look: LOOK, message: 'Yay (Fake)', messageStatus: 'approved' },
      { guestId: b.guestId, look: LOOK, message: 'Pending (Fake)', messageStatus: 'pending' },
      { guestId: t.guestId, look: LOOK, message: 'Test (Fake)', messageStatus: 'approved' },
    ]);
    expect((await get('/guest/wall', b.cookies)).statusCode).toBe(404);
    await show('wall', 'published');
    const anon = await app.inject({ method: 'GET', url: '/guest/wall' });
    expect(anon.statusCode).toBe(401);
    expect(anon.body).not.toContain('Yay');
    const res = await get('/guest/wall', b.cookies);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.json().messages).toEqual([
      expect.objectContaining({ firstName: 'Ann (Fake)', message: 'Yay (Fake)', mine: false }),
    ]);
    expect(res.body).not.toMatch(/Pending|Test \(Fake\)|householdId|label/);
  });
});
