import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLog, households } from '@wedding/schema/db';
import { buildApp } from '../app.js';
import { codeCrypto } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';
import { SESSION_COOKIE } from './routes.js';
import { memoryStore } from './store.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));
const CSV = [
  'household,guests,extra_guests,notes',
  '"Sam & Alex (Fake)",Sam (Fake); Alex (Fake),2,',
  'River (Fake),River (Fake),0,DJ',
  'Clan (Fake),,6,',
].join('\n');

describe.skipIf(!TEST_DATABASE_URL)('admin guest list API (real Postgres)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let app: ReturnType<typeof buildApp>;
  let cookie: Record<string, string>;
  const write = { origin: ORIGIN };

  beforeAll(async () => {
    ({ pool, db } = await freshDb());
    app = buildApp(
      {
        version: 't',
        checks: {},
        admin: { auth: { mode: 'fake', publicOrigin: ORIGIN }, store: memoryStore() },
        households: { db, codes, slipBaseUrl: 'https://example.test' },
      },
      { logger: false },
    );
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/fake-login',
      headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    cookie = { [SESSION_COOKIE]: res.cookies.find((c) => c.name === SESSION_COOKIE)!.value };
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  beforeEach(async () => {
    await db.execute(sql`truncate households, audit_log cascade`);
  });

  const importCsv = (csv: string, dryRun: boolean) =>
    app.inject({
      method: 'POST',
      url: '/admin/import',
      cookies: cookie,
      headers: write,
      payload: { csv, dryRun },
    });
  const list = async () =>
    (await app.inject({ method: 'GET', url: '/admin/households', cookies: cookie })).json();

  it('requires an admin session, and same origin for writes', async () => {
    expect((await app.inject({ method: 'GET', url: '/admin/households' })).statusCode).toBe(401);
    const res = await app.inject({ method: 'GET', url: '/admin/households', cookies: cookie });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    const cross = await app.inject({
      method: 'POST',
      url: '/admin/import',
      cookies: cookie,
      headers: { origin: 'https://evil.test' },
      payload: { csv: CSV, dryRun: false },
    });
    expect(cross.statusCode).toBe(403);
    expect((await list()).households).toHaveLength(0);
  });

  it('previews an import without writing anything', async () => {
    const res = await importCsv(CSV, true);
    expect(res.json()).toMatchObject({
      dryRun: true,
      totals: { households: 3, invited: 3, extraAllowed: 8 },
    });
    expect((await list()).households).toHaveLength(0);
  });

  it('imports households with guests and a code each; never lists codes', async () => {
    expect((await importCsv(CSV, false)).statusCode).toBe(200);
    const body = await list();
    expect(body.totals).toMatchObject({ households: 3, invited: 3, maxPeople: 11, withoutCode: 0 });
    expect(body.households.map((h: { number: number }) => h.number)).toEqual([1, 2, 3]);
    expect(JSON.stringify(body)).not.toMatch(/[A-Z]{3,7}-[2-9A-HJKMNP-Z]{4}/);
    const rows = await db.select().from(households);
    for (const r of rows) {
      expect(r.codeDigest).toHaveLength(32);
      expect(codes.digest(codes.decrypt(r.codeCiphertext!, r.id))).toEqual(r.codeDigest);
    }
  });

  it('re-importing only adds new households and keeps existing codes', async () => {
    await importCsv(CSV, false);
    const before = await db
      .select({ id: households.id, d: households.codeDigest })
      .from(households);
    const res = await importCsv(`${CSV}\nNew (Fake),New (Fake),1,`, false);
    expect(res.json()).toMatchObject({
      totals: { households: 1 },
      skipped: [{ line: 2 }, { line: 3 }, { line: 4 }],
    });
    const after = await db.select({ id: households.id, d: households.codeDigest }).from(households);
    expect(after).toHaveLength(4);
    for (const b of before) expect(after.find((a) => a.id === b.id)!.d).toEqual(b.d);
  });

  it('refuses to apply an import with errors', async () => {
    const res = await importCsv(`${CSV}\nBad (Fake),X,99,`, false);
    expect(res.statusCode).toBe(422);
    expect(res.json().errors[0].line).toBe(5);
    expect((await list()).households).toHaveLength(0);
  });

  it('creates, edits with optimistic concurrency, and rejects duplicate names', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/admin/households',
      cookies: cookie,
      headers: write,
      payload: { label: 'Pat (Fake)', guests: ['Pat (Fake)'], maxExtraGuests: 1 },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json();
    const dup = await app.inject({
      method: 'POST',
      url: '/admin/households',
      cookies: cookie,
      headers: write,
      payload: { label: ' pat (fake) ', guests: [], maxExtraGuests: 1 },
    });
    expect(dup.statusCode).toBe(409);

    const [h] = (await list()).households;
    const patch = (version: number) =>
      app.inject({
        method: 'PATCH',
        url: `/admin/households/${id}`,
        cookies: cookie,
        headers: write,
        payload: { version, maxExtraGuests: 3, mailed: true },
      });
    const ok = await patch(h.version);
    expect(ok.statusCode).toBe(200);
    expect((await patch(h.version)).statusCode).toBe(409);
    const [after] = (await list()).households;
    expect(after).toMatchObject({ maxExtraGuests: 3 });
    expect(after.mailedAt).not.toBeNull();
  });

  it('adds and renames guests later', async () => {
    await importCsv(CSV, false);
    const [h] = (await list()).households;
    const add = await app.inject({
      method: 'POST',
      url: `/admin/households/${h.id}/guests`,
      cookies: cookie,
      headers: write,
      payload: { firstName: 'Late Add (Fake)' },
    });
    expect(add.statusCode).toBe(201);
    expect((await list()).totals.invited).toBe(4);
    const g = (await list()).households[0].guests.find(
      (x: { firstName: string }) => x.firstName === 'Late Add (Fake)',
    );
    const ren = await app.inject({
      method: 'PATCH',
      url: `/admin/guests/${g.id}`,
      cookies: cookie,
      headers: write,
      payload: { version: g.version, firstName: 'Renamed (Fake)' },
    });
    expect(ren.statusCode).toBe(200);
  });

  it('reveals, reissues and revokes codes, with an audit trail that never holds a code', async () => {
    await importCsv(CSV, false);
    const [h] = (await list()).households;
    const url = `/admin/households/${h.id}/code`;
    const first = (await app.inject({ method: 'GET', url, cookies: cookie })).json().code;
    expect(first).toMatch(/^[A-Z]+-[A-Z0-9]{4}$/);
    const re = await app.inject({
      method: 'POST',
      url,
      cookies: cookie,
      headers: write,
      payload: { action: 'reissue' },
    });
    expect(re.json().code).not.toBe(first);
    const rv = await app.inject({
      method: 'POST',
      url,
      cookies: cookie,
      headers: write,
      payload: { action: 'revoke' },
    });
    expect(rv.json()).toEqual({ status: 'revoked' });
    const logs = await db.select().from(auditLog);
    expect(logs.map((l) => l.action)).toEqual(
      expect.arrayContaining(['import', 'reveal_code', 'reissue_code', 'revoke_code']),
    );
    expect(JSON.stringify(logs)).not.toContain(first);
  });

  it('downloads a slips PDF for active codes and marks them printed', async () => {
    await importCsv(CSV, false);
    const res = await app.inject({ method: 'GET', url: '/admin/slips.pdf', cookies: cookie });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    const hs = (await list()).households;
    expect(hs.every((h: { slipPrintedAt: string | null }) => h.slipPrintedAt)).toBe(true);
    expect((await app.inject({ method: 'GET', url: '/admin/slips.pdf' })).statusCode).toBe(401);
  });
});
