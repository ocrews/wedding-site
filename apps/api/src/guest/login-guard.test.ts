import { eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { households } from '@wedding/schema/db';
import { memoryStore } from '../admin/store.js';
import { buildApp } from '../app.js';
import { codeCrypto, generateCode } from '../household-code/codes.js';
import { freshDb, TEST_DATABASE_URL } from '../test/db.js';
import { clientKey, SPIKE_FAILS } from './login-guard.js';

const ORIGIN = 'https://pr-1.example.test';
const codes = codeCrypto('p'.repeat(40), 'e'.repeat(40));

describe('clientKey', () => {
  it('counts an IPv6 /64 as one client, and IPv4 addresses one by one', () => {
    expect(clientKey('2001:db8:1:2:aaaa::1')).toBe(clientKey('2001:db8:1:2:ffff:1:2:3'));
    expect(clientKey('2001:db8:1:2::1')).toBe(clientKey('2001:0db8:0001:0002::9'));
    expect(clientKey('2001:db8:1:2::1')).not.toBe(clientKey('2001:db8:1:3::1'));
    expect(clientKey('198.51.100.1')).not.toBe(clientKey('198.51.100.2'));
  });
});

describe.skipIf(!TEST_DATABASE_URL)('code sign-in guard (real Postgres)', () => {
  let pool: pg.Pool;
  let db: NodePgDatabase;
  let code: string;
  const tokens: string[] = [];

  const makeApp = (turnstile: boolean) =>
    buildApp(
      {
        version: 't',
        checks: {},
        guest: {
          db,
          codes,
          store: memoryStore(),
          publicOrigin: ORIGIN,
          sessionUntil: new Date(Date.now() + 86_400_000),
          ...(turnstile
            ? {
                turnstile: { siteKey: 'site-key-fake', secretKey: 'secret-key-fake' },
                turnstileVerify: async (t: string) => {
                  tokens.push(t);
                  return t === 'good-token';
                },
              }
            : {}),
        },
      },
      { logger: false },
    );
  const login = (app: ReturnType<typeof buildApp>, ip: string, c: string, turnstile?: string) =>
    app.inject({
      method: 'POST',
      url: '/guest/login',
      headers: { origin: ORIGIN, 'cf-connecting-ip': ip },
      payload: turnstile ? { code: c, turnstile } : { code: c },
    });

  beforeAll(async () => {
    ({ pool, db } = await freshDb());
  });
  afterAll(async () => {
    await pool?.end();
  });
  beforeEach(async () => {
    await db.execute(sql`truncate households, audit_log cascade`);
    const [h] = await db
      .insert(households)
      .values({ label: 'Guard (Fake)', greeting: 'Guard (Fake)' })
      .returning();
    code = generateCode();
    await db
      .update(households)
      .set({ codeDigest: codes.digest(code), codeCiphertext: codes.encrypt(code, h!.id) })
      .where(eq(households.id, h!.id));
  });

  it('after two wrong codes the browser must pass Turnstile; a good token lets the right code in', async () => {
    const app = makeApp(true);
    const ip = '203.0.113.7';
    expect((await login(app, ip, 'WRONG-AAAA')).statusCode).toBe(401);
    expect((await login(app, ip, 'WRONG-BBBB')).json().error).toBe('unknown_code');
    const r = await login(app, ip, code);
    expect(r.statusCode).toBe(401);
    expect(r.json()).toMatchObject({ error: 'challenge_required', siteKey: 'site-key-fake' });
    expect((await login(app, ip, code, 'bad-token')).json().error).toBe('challenge_failed');
    expect((await login(app, ip, code, 'good-token')).statusCode).toBe(200);
    // Signed in: this address starts fresh.
    expect((await login(app, ip, code)).statusCode).toBe(200);
    // Another address in the same IPv6 /64 shares a count; a different address doesn't.
    for (const c of ['WRONG-CCCC', 'WRONG-DDDD']) await login(app, '2001:db8:5:6::1', c);
    expect((await login(app, '2001:db8:5:6::99', code)).json().error).toBe('challenge_required');
    expect((await login(app, '203.0.113.8', code)).statusCode).toBe(200);
    await app.close();
  });

  it('a site-wide spike of wrong codes asks everyone for Turnstile (or, without it, cuts tries)', async () => {
    const app = makeApp(true);
    for (let i = 0; i < SPIKE_FAILS; i++) await login(app, `198.51.100.${i}`, 'WRONG-AAAA');
    expect((await login(app, '192.0.2.1', code)).json().error).toBe('challenge_required');
    expect((await login(app, '192.0.2.1', code, 'good-token')).statusCode).toBe(200);
    await app.close();

    const plain = makeApp(false);
    for (let i = 0; i < SPIKE_FAILS; i++) await login(plain, `198.51.100.${i}`, 'WRONG-AAAA');
    const ip = '192.0.2.2';
    for (const c of ['WRONG-BBBB', 'WRONG-CCCC', 'WRONG-DDDD']) await login(plain, ip, c);
    expect((await login(plain, ip, code)).statusCode).toBe(429);
    expect((await login(plain, '192.0.2.3', code)).statusCode).toBe(200);
    await plain.close();
  });
});
