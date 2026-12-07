import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { households } from '@wedding/schema/db';
import { buildApp } from '../app.js';
import { GUEST_COOKIE } from '../guest/routes.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';
import { SESSION_COOKIE } from './routes.js';
import { memoryStore } from './store.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));
const SENTINEL = 'SENTINEL-venue-detail (Fake)';

describe.skipIf(!TEST_DATABASE_URL)('content: admin editor + guest view (real Postgres)', () => {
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
    await db.execute(sql`truncate content_sections, content_items, households, audit_log cascade`);
  });

  const add = (sectionKey: string, type: string, body: object) =>
    app.inject({
      method: 'POST',
      url: '/admin/content/items',
      cookies: admin,
      headers: w,
      payload: { sectionKey, type, body },
    });
  const adminView = async () =>
    (await app.inject({ method: 'GET', url: '/admin/content', cookies: admin })).json();

  async function guestCookies() {
    const [h] = await db
      .insert(households)
      .values({ label: 'G (Fake)', greeting: 'G (Fake)' })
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
    return { [GUEST_COOKIE]: res.cookies.find((c) => c.name === GUEST_COOKIE)!.value };
  }

  it('creates, validates, edits (with versions), reorders and deletes items', async () => {
    expect(
      (
        await add('stay', 'hotel', {
          name: 'A (Fake)',
          area: 'venue',
          tier: 'mid',
          url: 'http://x.test',
        })
      ).statusCode,
    ).toBe(422);
    expect((await add('stay', 'faq', { question: 'Q', answer: 'A' })).statusCode).toBe(422);
    const a = (await add('faq', 'faq', { question: 'First (Fake)?', answer: 'A' })).json();
    await add('faq', 'faq', { question: 'Second (Fake)?', answer: 'B' });

    const move = await app.inject({
      method: 'POST',
      url: `/admin/content/items/${a.id}/move`,
      cookies: admin,
      headers: w,
      payload: { direction: 'down' },
    });
    expect(move.json()).toEqual({ moved: true });
    let faq = (await adminView()).sections.find((s: { key: string }) => s.key === 'faq');
    expect(faq.items.map((i: { body: { question: string } }) => i.body.question)).toEqual([
      'Second (Fake)?',
      'First (Fake)?',
    ]);

    const item = faq.items[1];
    const patch = (version: number) =>
      app.inject({
        method: 'PATCH',
        url: `/admin/content/items/${item.id}`,
        cookies: admin,
        headers: w,
        payload: { version, body: { question: 'Edited (Fake)?', answer: 'A' } },
      });
    expect((await patch(item.version)).statusCode).toBe(200);
    expect((await patch(item.version)).statusCode).toBe(409);

    const del = await app.inject({
      method: 'DELETE',
      url: `/admin/content/items/${item.id}`,
      cookies: admin,
      headers: w,
    });
    expect(del.statusCode).toBe(204);
    faq = (await adminView()).sections.find((s: { key: string }) => s.key === 'faq');
    expect(faq.items).toHaveLength(1);
  });

  it('requires an admin session and same origin', async () => {
    expect((await app.inject({ method: 'GET', url: '/admin/content' })).statusCode).toBe(401);
    const cross = await app.inject({
      method: 'POST',
      url: '/admin/content/items',
      cookies: admin,
      headers: { origin: 'https://evil.test' },
      payload: { sectionKey: 'faq', type: 'faq', body: { question: 'Q', answer: 'A' } },
    });
    expect(cross.statusCode).toBe(403);
  });

  it('imports JSON (all-or-nothing) and can replace a section', async () => {
    const json = (sections: object) => JSON.stringify({ sections });
    const bad = await app.inject({
      method: 'POST',
      url: '/admin/content/import',
      cookies: admin,
      headers: w,
      payload: {
        json: json({
          stay: [
            {
              type: 'hotel',
              name: 'Ok (Fake)',
              area: 'venue',
              tier: 'mid',
              url: 'https://ok.test',
            },
            { type: 'hotel', name: 'Bad' },
          ],
        }),
      },
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().message).toMatch(/stay\[1\]/);
    expect(
      (await adminView()).sections.find((s: { key: string }) => s.key === 'stay').items,
    ).toHaveLength(0);

    const good = {
      faq: [
        { type: 'faq', question: 'Q1 (Fake)', answer: 'A' },
        { type: 'faq', question: 'Q2 (Fake)', answer: 'B' },
      ],
    };
    const r1 = await app.inject({
      method: 'POST',
      url: '/admin/content/import',
      cookies: admin,
      headers: w,
      payload: { json: json(good) },
    });
    expect(r1.json()).toMatchObject({ imported: 2 });
    await app.inject({
      method: 'POST',
      url: '/admin/content/import',
      cookies: admin,
      headers: w,
      payload: { json: json(good), replace: true },
    });
    expect(
      (await adminView()).sections.find((s: { key: string }) => s.key === 'faq').items,
    ).toHaveLength(2);
  });

  it('guests see only published, non-empty sections, and only with a session', async () => {
    await add('travel', 'venue', { name: 'Venue (Fake)', notes: SENTINEL });
    await add('faq', 'faq', { question: 'Q (Fake)', answer: 'A' });
    await app.inject({
      method: 'PATCH',
      url: '/admin/content/sections/faq',
      cookies: admin,
      headers: w,
      payload: { status: 'draft' },
    });

    const anon = await app.inject({ method: 'GET', url: '/guest/content' });
    expect(anon.statusCode).toBe(401);
    expect(anon.body).not.toContain(SENTINEL);
    expect(anon.headers['cache-control']).toBe('private, no-store');

    const res = await app.inject({
      method: 'GET',
      url: '/guest/content',
      cookies: await guestCookies(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    const keys = res.json().sections.map((s: { key: string }) => s.key);
    expect(keys).toEqual(['rsvp', 'travel', 'game']);
    expect(res.body).toContain(SENTINEL);
    expect(res.body).not.toContain('"version"');
  });
});
