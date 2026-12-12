import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { households } from '@wedding/schema/db';
import { CHUNK_BYTES } from '@wedding/schema/story';
import { SESSION_COOKIE } from '../admin/routes.js';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { fsStorage, type PhotoStorage } from '../photos/storage.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));

/** Something shaped like an MP4 (an `ftyp` box first), `n` bytes long. */
function fakeMp4(n: number) {
  const b = Buffer.alloc(n, 7);
  b.writeUInt32BE(24, 0);
  b.write('ftypisom', 4, 'latin1');
  return b;
}

describe.skipIf(!TEST_DATABASE_URL)('our story (real Postgres, files on disk)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let dir: string;
  let app: ReturnType<typeof buildApp>;
  let admin: Record<string, string>;
  let storage: PhotoStorage;
  const w = { origin: ORIGIN };

  beforeAll(async () => {
    ({ pool, db } = await freshDb());
    dir = await mkdtemp(path.join(tmpdir(), 'story-'));
    const store = memoryStore();
    storage = fsStorage(dir);
    app = buildApp(
      {
        version: 't',
        checks: {},
        admin: { auth: { mode: 'fake', publicOrigin: ORIGIN }, store },
        households: { db, codes, slipBaseUrl: 'https://example.test', photos: storage },
        guest: {
          db,
          codes,
          store,
          publicOrigin: ORIGIN,
          sessionUntil: new Date(Date.now() + 86_400_000 * 30),
          photos: storage,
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
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await db.execute(sql`truncate households, audit_log cascade`);
    await db.execute(sql`delete from site_settings where key = 'story'`);
  });

  let logins = 0;
  async function household(name: string, isTest = false) {
    const [h] = await db
      .insert(households)
      .values({ label: `${name} (Fake)`, greeting: `${name} (Fake)`, isTest })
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
      // A fresh address per sign-in, so the login guard's per-address limit doesn't trip.
      remoteAddress: `10.0.0.${++logins}`,
    });
    return {
      id: h!.id,
      cookies: { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value },
    };
  }
  const get = (url: string, cookies: Record<string, string>, headers = {}) =>
    app.inject({ method: 'GET', url, cookies, headers });
  const send = (method: string, url: string, payload: unknown, cookies = admin, headers = {}) =>
    app.inject({
      method: method as 'POST',
      url,
      cookies,
      headers: { ...w, ...headers },
      payload: payload as object,
    });

  it('guests get the placeholder story; it is gated and never cached', async () => {
    const anon = await app.inject({ method: 'GET', url: '/guest/story' });
    expect(anon.statusCode).toBe(401);
    expect(anon.headers['cache-control']).toBe('private, no-store');
    const a = await household('Ann');
    const s = (await get('/guest/story', a.cookies)).json();
    expect(s).toMatchObject({ mode: 'pages', exempt: false, simpleMode: false, fullVideo: false });
    expect(s.pages).toHaveLength(7);
    expect(s.pages[0]).toMatchObject({ scene: 'fireside', video: false });
  });

  it('test households and Simple-mode households are exempt; Simple mode is set in admin', async () => {
    const t = await household('Tess', true);
    expect((await get('/guest/story', t.cookies)).json()).toMatchObject({
      exempt: true,
      simpleMode: false,
    });
    const g = await household('Gran');
    const [{ version }] = (await get('/admin/households', admin))
      .json()
      .households.filter((h: { id: string }) => h.id === g.id);
    expect(
      (await send('PATCH', `/admin/households/${g.id}`, { version, simpleMode: true })).statusCode,
    ).toBe(200);
    expect((await get('/guest/story', g.cookies)).json()).toMatchObject({
      exempt: true,
      simpleMode: true,
    });
  });

  it('watching marks the household once; admin sees the tally (without test households)', async () => {
    const a = await household('Ann');
    await household('Bo');
    const t = await household('Tess', true);
    await send('POST', '/guest/story/watched', {}, a.cookies);
    await send('POST', '/guest/story/watched', {}, a.cookies);
    await send('POST', '/guest/story/watched', {}, t.cookies); // test households don't count
    const s = (await get('/admin/story', admin)).json();
    expect(s).toMatchObject({ watched: 1, households: 2 });
  });

  it('admin edits pages (versions, order, delete) and settings', async () => {
    const before = (await get('/admin/story', admin)).json();
    const created = await send('POST', '/admin/story/pages', {
      scene: 'stars',
      caption: 'New (Fake)',
      seconds: 6,
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    expect(
      (await send('POST', '/admin/story/pages', { scene: null, caption: 'x', seconds: 6 }))
        .statusCode,
    ).toBe(422);
    expect(
      (await send('POST', '/admin/story/pages', { scene: 'stars', caption: 'x', seconds: 99 }))
        .statusCode,
    ).toBe(400);
    const patch = (version: number) =>
      send('PATCH', `/admin/story/pages/${id}`, {
        version,
        scene: 'tent',
        caption: 'Edited (Fake)',
        seconds: 7,
      });
    expect((await patch(1)).statusCode).toBe(200);
    expect((await patch(1)).statusCode).toBe(409);
    await send('POST', `/admin/story/pages/${id}/move`, { direction: 'up' });
    const after = (await get('/admin/story', admin)).json().pages;
    expect(after.at(-2)).toMatchObject({ id, scene: 'tent', caption: 'Edited (Fake)' });
    expect((await send('DELETE', `/admin/story/pages/${id}`, undefined)).statusCode).toBe(204);
    expect((await get('/admin/story', admin)).json().pages).toHaveLength(before.pages.length);

    const settings = {
      mode: 'video',
      heading: 'In loving memory of',
      names: 'A & B (Fake)',
      line: '',
      introLine: 'Hi',
      transcript: '',
    };
    expect(
      (await send('PUT', '/admin/story/settings', { version: 0, settings })).json(),
    ).toMatchObject({ version: 1 });
    expect((await send('PUT', '/admin/story/settings', { version: 0, settings })).statusCode).toBe(
      409,
    );
    const a = await household('Ann');
    // Video mode with no video uploaded still plays the pages.
    expect((await get('/guest/story', a.cookies)).json()).toMatchObject({
      mode: 'pages',
      closing: { names: 'A & B (Fake)' },
    });
  });

  it('uploads a full video in pieces, then streams it in ranges to signed-in guests only', async () => {
    const video = fakeMp4(CHUNK_BYTES + 5000);
    const start = await send('POST', '/admin/story/uploads', {
      target: 'full',
      bytes: video.length,
    });
    const { uploadId, chunkBytes, parts } = start.json();
    expect(parts).toBe(2);
    const piece = (n: number) =>
      send(
        'PUT',
        `/admin/story/uploads/${uploadId}/${n}`,
        video.subarray(n * chunkBytes, (n + 1) * chunkBytes),
        admin,
        {
          'content-type': 'application/octet-stream',
        },
      );
    expect((await piece(1)).statusCode).toBe(409); // out of order
    expect((await piece(0)).statusCode).toBe(200);
    expect((await piece(1)).statusCode).toBe(200);
    expect((await send('POST', `/admin/story/uploads/${uploadId}/complete`, {})).statusCode).toBe(
      200,
    );
    await send('PUT', '/admin/story/settings', {
      version: (await get('/admin/story', admin)).json().version,
      settings: {
        mode: 'video',
        heading: 'x',
        names: '',
        line: '',
        introLine: 'Hi',
        transcript: 'Hello',
      },
    });

    const a = await household('Ann');
    expect((await get('/guest/story', a.cookies)).json()).toMatchObject({
      mode: 'video',
      fullVideo: true,
    });
    const r = await get('/guest/story/video/full', a.cookies, { range: 'bytes=0-99' });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-range']).toBe(`bytes 0-99/${video.length}`);
    expect(r.headers['cache-control']).toBe('private, no-store');
    expect(r.rawPayload.subarray(4, 8).toString('latin1')).toBe('ftyp');
    const tail = await get('/guest/story/video/full', a.cookies, {
      range: `bytes=${video.length - 10}-`,
    });
    expect(tail.rawPayload.length).toBe(10);
    expect((await app.inject({ method: 'GET', url: '/guest/story/video/full' })).statusCode).toBe(
      401,
    );

    // Removing it falls back to the pages.
    expect((await send('DELETE', '/admin/story/video', undefined)).statusCode).toBe(204);
    expect((await get('/guest/story', a.cookies)).json()).toMatchObject({
      mode: 'pages',
      fullVideo: false,
    });
  });

  it('with object storage, signed-in guests are sent to a short-lived signed link', async () => {
    const film = fakeMp4(2048);
    const { uploadId } = (
      await send('POST', '/admin/story/uploads', { target: 'film', bytes: film.length })
    ).json();
    await send('PUT', `/admin/story/uploads/${uploadId}/0`, film, admin, {
      'content-type': 'application/octet-stream',
    });
    await send('POST', `/admin/story/uploads/${uploadId}/complete`, {});
    const a = await household('Cy');
    storage.signedUrl = async (key, seconds) =>
      `https://r2.example.test/${key}?sig=x&exp=${seconds}`;
    try {
      const r = await get('/guest/story/video/film', a.cookies);
      expect(r.statusCode).toBe(302);
      expect(r.headers['cache-control']).toBe('private, no-store');
      expect(String(r.headers.location)).toMatch(
        /^https:\/\/r2\.example\.test\/.+clip\.mp4\?sig=x&exp=1800$/,
      );
      // No session, no link.
      const anon = await app.inject({ method: 'GET', url: '/guest/story/video/film' });
      expect(anon.statusCode).toBe(401);
      expect(anon.headers.location).toBeUndefined();
    } finally {
      delete storage.signedUrl;
    }
  });

  it('the intro film: uploads, streams privately to signed-in guests, survives settings saves', async () => {
    const film = fakeMp4(4096);
    const start = await send('POST', '/admin/story/uploads', {
      target: 'film',
      bytes: film.length,
    });
    const { uploadId } = start.json();
    expect(
      (
        await send('PUT', `/admin/story/uploads/${uploadId}/0`, film, admin, {
          'content-type': 'application/octet-stream',
        })
      ).statusCode,
    ).toBe(200);
    expect((await send('POST', `/admin/story/uploads/${uploadId}/complete`, {})).statusCode).toBe(
      200,
    );
    const adm = (await get('/admin/story', admin)).json();
    expect(adm.settings).toMatchObject({ hasFilm: true, filmBytes: film.length, hasVideo: false });
    // Saving the other settings keeps the film.
    await send('PUT', '/admin/story/settings', {
      version: adm.version,
      settings: {
        mode: 'pages',
        heading: 'x',
        names: '',
        line: '',
        introLine: 'Hi',
        transcript: '',
      },
    });

    const a = await household('Bea');
    expect((await get('/guest/story', a.cookies)).json()).toMatchObject({
      film: true,
      mode: 'pages',
    });
    const r = await get('/guest/story/video/film', a.cookies, { range: 'bytes=0-15' });
    expect(r.statusCode).toBe(206);
    expect(r.headers['cache-control']).toBe('private, no-store');
    expect(r.headers['content-range']).toBe(`bytes 0-15/${film.length}`);
    expect((await app.inject({ method: 'GET', url: '/guest/story/video/film' })).statusCode).toBe(
      401,
    );

    expect((await send('DELETE', '/admin/story/film', undefined)).statusCode).toBe(204);
    expect((await get('/guest/story', a.cookies)).json()).toMatchObject({ film: false });
    expect((await get('/guest/story/video/film', a.cookies)).statusCode).toBe(404);
  });

  it('a page clip: only MP4s, and the page plays it until removed', async () => {
    const pages = (await get('/admin/story', admin)).json().pages;
    const pid = pages[2].id;
    const begin = async (bytes: Buffer) => {
      const { uploadId } = (
        await send('POST', '/admin/story/uploads', { target: pid, bytes: bytes.length })
      ).json();
      const put = await send('PUT', `/admin/story/uploads/${uploadId}/0`, bytes, admin, {
        'content-type': 'application/octet-stream',
      });
      return { uploadId, put };
    };
    const notMp4 = Buffer.alloc(4096, 1);
    expect((await begin(notMp4)).put.statusCode).toBe(422);
    const ok = await begin(fakeMp4(4096));
    expect(ok.put.statusCode).toBe(200);
    await send('POST', `/admin/story/uploads/${ok.uploadId}/complete`, {});
    const a = await household('Ann');
    const page = (await get('/guest/story', a.cookies)).json().pages[2];
    expect(page).toMatchObject({ id: pid, video: true });
    expect(
      (await get(`/guest/story/video/${pid}`, a.cookies, { range: 'bytes=0-9' })).statusCode,
    ).toBe(206);
    expect((await send('DELETE', `/admin/story/pages/${pid}/video`, undefined)).statusCode).toBe(
      204,
    );
    expect((await get(`/guest/story/video/${pid}`, a.cookies)).statusCode).toBe(404);
  });
});
