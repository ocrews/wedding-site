import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { households, photos } from '@wedding/schema/db';
import { SESSION_COOKIE } from '../admin/routes.js';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';
import { DAILY_UPLOADS } from './routes.js';
import { fsStorage } from './storage.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));

/** A 2000×1000 JPEG rotated by EXIF, carrying a (fake) GPS location and camera info. */
const PHOTO = await sharp({
  create: { width: 2000, height: 1000, channels: 3, background: { r: 200, g: 120, b: 60 } },
})
  .jpeg()
  .withExif({
    IFD0: { Make: 'FakeCam (Fake)', Model: 'Sample' },
    IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 2/1 3/1', GPSLongitudeRef: 'W' },
  })
  .withMetadata({ orientation: 6 })
  .toBuffer();

describe.skipIf(!TEST_DATABASE_URL)('photo wall (real Postgres, files on disk)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let dir: string;
  let app: ReturnType<typeof buildApp>;
  let admin: Record<string, string>;
  const w = { origin: ORIGIN };

  beforeAll(async () => {
    ({ pool, db } = await freshDb());
    dir = await mkdtemp(path.join(tmpdir(), 'photos-'));
    const store = memoryStore();
    const storage = fsStorage(dir);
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
    await db.execute(sql`truncate content_sections, photos, households, audit_log cascade`);
    for (const f of await readdir(dir))
      await rm(path.join(dir, f), { recursive: true, force: true });
  });

  async function household(name: string) {
    const [h] = await db
      .insert(households)
      .values({ label: `${name} (Fake)`, greeting: `${name} (Fake)` })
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
    return {
      id: h!.id,
      cookies: { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value },
    };
  }
  const showWall = () =>
    app.inject({
      method: 'PATCH',
      url: '/admin/content/sections/photos',
      cookies: admin,
      headers: w,
      payload: { status: 'published' },
    });
  const upload = (cookies: Record<string, string>, body: Buffer, q = '', url = '/guest/photos') =>
    app.inject({
      method: 'POST',
      url: `${url}${q}`,
      cookies,
      headers: { ...w, 'content-type': 'image/jpeg' },
      payload: body,
    });
  const get = (url: string, cookies: Record<string, string>) =>
    app.inject({ method: 'GET', url, cookies });
  const files = async () =>
    (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.webp'));

  it('is off until the module is shown, and never served without a session', async () => {
    const a = await household('Ann');
    expect((await get('/guest/photos', a.cookies)).statusCode).toBe(404);
    expect((await upload(a.cookies, PHOTO)).statusCode).toBe(404);
    await showWall();
    const anon = await app.inject({ method: 'GET', url: '/guest/photos' });
    expect(anon.statusCode).toBe(401);
    expect(anon.headers['cache-control']).toBe('private, no-store');
  });

  it('guest upload: pending, only their household sees it; location and camera data are gone', async () => {
    await showWall();
    const a = await household('Ann');
    const b = await household('Bo');
    const res = await upload(a.cookies, PHOTO, '?caption=Camping%20(Fake)');
    expect(res.statusCode).toBe(201);
    const { id } = res.json();
    expect(res.json().status).toBe('pending');

    const mine = (await get('/guest/photos', a.cookies)).json();
    expect(mine.waiting).toBe(1);
    expect(mine.photos).toEqual([
      expect.objectContaining({
        id,
        mine: true,
        status: 'pending',
        caption: 'Camping (Fake)',
        credit: 'Ann (Fake)',
      }),
    ]);
    expect((await get('/guest/photos', b.cookies)).json().photos).toEqual([]);
    expect((await get(`/guest/photos/${id}/full`, b.cookies)).statusCode).toBe(404);

    const img = await get(`/guest/photos/${id}/full`, a.cookies);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/webp');
    expect(img.headers['cache-control']).toBe('private, no-store');
    const meta = await sharp(img.rawPayload).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
    // EXIF orientation 6 = rotated: the stored copy is upright (portrait) and at most 1600px.
    expect([meta.width, meta.height]).toEqual([800, 1600]);
    const thumb = await sharp(
      (await get(`/guest/photos/${id}/thumb`, a.cookies)).rawPayload,
    ).metadata();
    expect(Math.max(thumb.width!, thumb.height!)).toBe(480);
    expect(await files()).toHaveLength(2);
  });

  it('rejects files that aren’t photos, and more than the daily limit', async () => {
    await showWall();
    const a = await household('Ann');
    expect((await upload(a.cookies, Buffer.from('not a photo'))).statusCode).toBe(422);
    await db.insert(photos).values(
      Array.from({ length: DAILY_UPLOADS }, () => ({
        householdId: a.id,
        credit: 'Ann (Fake)',
        width: 1,
        height: 1,
        bytes: 1,
      })),
    );
    expect((await upload(a.cookies, PHOTO)).statusCode).toBe(429);
  });

  it('admin approves, hides and deletes; the couple’s uploads are approved at once', async () => {
    await showWall();
    const a = await household('Ann');
    const b = await household('Bo');
    const { id } = (await upload(a.cookies, PHOTO)).json();
    const ours = await upload(admin, PHOTO, '?credit=The%20couple&caption=Us', '/admin/photos');
    expect(ours.json()).toMatchObject({ status: 'approved' });

    const queue = (await get('/admin/photos', admin)).json().photos;
    expect(queue[0]).toMatchObject({ id, status: 'pending', household: 'Ann (Fake)' });

    await app.inject({
      method: 'PATCH',
      url: `/admin/photos/${id}`,
      cookies: admin,
      headers: w,
      payload: { status: 'approved' },
    });
    const seen = (await get('/guest/photos', b.cookies)).json().photos;
    expect(seen.map((p: { id: string }) => p.id).sort()).toEqual([id, ours.json().id].sort());
    expect(JSON.stringify(seen)).not.toMatch(/householdId|status/);
    expect((await get('/guest/photos/line', b.cookies)).json().photos).toHaveLength(2);
    expect((await get(`/guest/photos/${id}/thumb`, b.cookies)).statusCode).toBe(200);

    await app.inject({
      method: 'PATCH',
      url: `/admin/photos/${id}`,
      cookies: admin,
      headers: w,
      payload: { status: 'hidden' },
    });
    expect((await get(`/guest/photos/${id}/thumb`, b.cookies)).statusCode).toBe(404);
    expect((await get(`/guest/photos/${id}/thumb`, a.cookies)).statusCode).toBe(404);

    // Guests can only delete their own.
    const del = (pid: string, cookies: Record<string, string>) =>
      app.inject({ method: 'DELETE', url: `/guest/photos/${pid}`, cookies, headers: w });
    expect((await del(id, b.cookies)).statusCode).toBe(404);
    expect((await del(id, a.cookies)).statusCode).toBe(204);
    expect(await files()).toHaveLength(2);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/admin/photos/${ours.json().id}`,
          cookies: admin,
          headers: w,
        })
      ).statusCode,
    ).toBe(204);
    expect(await files()).toHaveLength(0);
    expect((await app.inject({ method: 'GET', url: '/admin/photos' })).statusCode).toBe(401);
  });

  it('deleting a household removes its photo files too', async () => {
    await showWall();
    const a = await household('Ann');
    await upload(a.cookies, PHOTO);
    expect(await files()).toHaveLength(2);
    const res = await app.inject({
      method: 'DELETE',
      url: `/admin/households/${a.id}`,
      cookies: admin,
      headers: w,
    });
    expect(res.statusCode).toBe(204);
    expect(await files()).toHaveLength(0);
  });
});
