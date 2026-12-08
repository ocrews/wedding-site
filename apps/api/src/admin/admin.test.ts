import { describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import type { GitHubOAuth, GitHubUser } from './github.js';
import { checkIdToken, type GoogleOAuth, type GoogleUser } from './google.js';
import { type AdminAuthConfig, OAUTH_COOKIE, SESSION_COOKIE, SIGNIN_LIMIT } from './routes.js';
import { memoryStore } from './store.js';

const ORIGIN = 'https://staging.example.test';
const OWEN = { id: 1001, login: 'owner-fake', name: 'Owner (Fake)' };
const STRANGER = { id: 9999, login: 'stranger-fake', name: null };

function fakeGitHub(user: GitHubUser = OWEN) {
  const calls: { code: string; codeVerifier: string; redirectUri: string }[] = [];
  const gh: GitHubOAuth = {
    authorizeUrl: ({ state, codeChallenge, redirectUri }) =>
      `https://github.test/authorize?state=${state}&cc=${codeChallenge}&r=${encodeURIComponent(redirectUri)}`,
    userFromCode: async (p) => {
      calls.push(p);
      return user;
    },
  };
  return { gh, calls };
}

function setup(auth: AdminAuthConfig) {
  const store = memoryStore();
  const logins: string[] = [];
  const app = buildApp(
    {
      version: 't',
      checks: {},
      admin: { auth, store, recordLogin: async (s) => void logins.push(s.actor) },
    },
    { logger: false },
  );
  return { app, store, logins };
}

/** What a browser sends when an HTML <form method="post"> button is tapped. */
const form = { 'content-type': 'application/x-www-form-urlencoded' };

const cookieFrom = (res: { cookies: { name: string; value: string }[] }, name: string) =>
  res.cookies.find((c) => c.name === name)?.value;

async function githubLogin(app: ReturnType<typeof setup>['app']) {
  const start = await app.inject({ method: 'GET', url: '/admin/auth/login' });
  const state = new URL(start.headers.location as string).searchParams.get('state')!;
  const oauth = cookieFrom(start, OAUTH_COOKIE)!;
  const cb = await app.inject({
    method: 'GET',
    url: `/admin/auth/callback?code=abc&state=${state}`,
    cookies: { [OAUTH_COOKIE]: oauth },
  });
  return { start, state, cb, session: cookieFrom(cb, SESSION_COOKIE) };
}

describe('admin auth: github', () => {
  const gh = () => fakeGitHub();
  const cfg = (g = gh().gh, ids = [OWEN.id]): AdminAuthConfig => ({
    mode: 'github',
    github: g,
    allowedGithubIds: ids,
    publicOrigin: ORIGIN,
  });

  it('/admin/me is 401 and uncacheable without a session', async () => {
    const { app } = setup(cfg());
    const res = await app.inject({ method: 'GET', url: '/admin/me' });
    expect(res.statusCode).toBe(401);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('login redirects to GitHub with state, PKCE challenge and the public callback', async () => {
    const { app } = setup(cfg());
    const res = await app.inject({ method: 'GET', url: '/admin/auth/login' });
    expect(res.statusCode).toBe(302);
    const loc = new URL(res.headers.location as string);
    expect(loc.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(loc.searchParams.get('cc')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(loc.searchParams.get('r')).toBe(`${ORIGIN}/api/admin/auth/callback`);
    const c = res.cookies.find((x) => x.name === OAUTH_COOKIE)!;
    expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  });

  it('an allowlisted user gets a 12h __Host- session and can read /admin/me', async () => {
    const { gh: g, calls } = fakeGitHub();
    const { app, logins } = setup(cfg(g));
    const { cb, session } = await githubLogin(app);
    expect(cb.statusCode).toBe(303);
    expect(cb.headers.location).toBe('/admin');
    const c = cb.cookies.find((x) => x.name === SESSION_COOKIE)!;
    expect(c).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 43200,
    });
    expect(calls[0]!.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(logins).toEqual([String(OWEN.id)]);

    const me = await app.inject({
      method: 'GET',
      url: '/admin/me',
      cookies: { [SESSION_COOKIE]: session! },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ githubUserId: OWEN.id, fake: false });
  });

  it('denies a GitHub user who is not on the allowlist', async () => {
    const { app, logins } = setup(cfg(fakeGitHub(STRANGER).gh));
    const { cb, session } = await githubLogin(app);
    expect(cb.statusCode).toBe(403);
    expect(session).toBeUndefined();
    expect(logins).toEqual([]);
  });

  it('rejects a callback without the browser-bound state cookie (login CSRF)', async () => {
    const { app } = setup(cfg());
    const start = await app.inject({ method: 'GET', url: '/admin/auth/login' });
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const res = await app.inject({
      method: 'GET',
      url: `/admin/auth/callback?code=abc&state=${state}`,
    });
    expect(res.statusCode).toBe(400);
  });

  it('state is single-use', async () => {
    const { app } = setup(cfg());
    const start = await app.inject({ method: 'GET', url: '/admin/auth/login' });
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const cookies = { [OAUTH_COOKIE]: cookieFrom(start, OAUTH_COOKIE)! };
    const url = `/admin/auth/callback?code=abc&state=${state}`;
    expect((await app.inject({ method: 'GET', url, cookies })).statusCode).toBe(303);
    expect((await app.inject({ method: 'GET', url, cookies })).statusCode).toBe(400);
  });

  it('removing an id from the allowlist revokes existing sessions', async () => {
    const store = memoryStore();
    const g = fakeGitHub().gh;
    const a = buildApp(
      { version: 't', checks: {}, admin: { auth: cfg(g), store } },
      { logger: false },
    );
    const { session } = await githubLogin(a);
    const b = buildApp(
      { version: 't', checks: {}, admin: { auth: cfg(g, [42]), store } },
      { logger: false },
    );
    const me = await b.inject({
      method: 'GET',
      url: '/admin/me',
      cookies: { [SESSION_COOKIE]: session! },
    });
    expect(me.statusCode).toBe(401);
  });

  it('logout requires same origin, then kills the session', async () => {
    const { app } = setup(cfg());
    const { session } = await githubLogin(app);
    const cookies = { [SESSION_COOKIE]: session! };
    const cross = await app.inject({
      method: 'POST',
      url: '/admin/auth/logout',
      cookies,
      headers: { ...form, origin: 'https://evil.test' },
      payload: '',
    });
    expect(cross.statusCode).toBe(403);
    const out = await app.inject({
      method: 'POST',
      url: '/admin/auth/logout',
      cookies,
      headers: { ...form, origin: ORIGIN },
      payload: '',
    });
    expect(out.statusCode).toBe(303);
    expect((await app.inject({ method: 'GET', url: '/admin/me', cookies })).statusCode).toBe(401);
  });

  it('rate-limits sign-in attempts per client IP', async () => {
    const { app } = setup(cfg());
    const hit = (ip: string) =>
      app.inject({ method: 'GET', url: '/admin/auth/login', headers: { 'cf-connecting-ip': ip } });
    for (let i = 0; i < SIGNIN_LIMIT; i++) expect((await hit('203.0.113.7')).statusCode).toBe(302);
    const blocked = await hit('203.0.113.7');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await hit('203.0.113.8')).statusCode).toBe(302);
  });

  it('has no fake-login route', async () => {
    const { app } = setup(cfg());
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/fake-login',
      headers: { origin: ORIGIN },
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('admin auth: fake (previews only)', () => {
  const cfg: AdminAuthConfig = { mode: 'fake', publicOrigin: 'https://pr-1.example.test' };

  it('signs in a clearly fake admin from a same-origin POST', async () => {
    const { app } = setup(cfg);
    const bad = await app.inject({ method: 'POST', url: '/admin/auth/fake-login' });
    expect(bad.statusCode).toBe(403);
    const res = await app.inject({
      method: 'POST',
      url: '/admin/auth/fake-login',
      headers: { ...form, origin: 'https://pr-1.example.test' },
      payload: '',
    });
    expect(res.statusCode).toBe(303);
    const me = await app.inject({
      method: 'GET',
      url: '/admin/me',
      cookies: { [SESSION_COOKIE]: cookieFrom(res, SESSION_COOKIE)! },
    });
    expect(me.json()).toMatchObject({ fake: true, name: 'Test Admin (Fake)' });
  });

  it('has no GitHub routes', async () => {
    const { app } = setup(cfg);
    expect((await app.inject({ method: 'GET', url: '/admin/auth/login' })).statusCode).toBe(404);
  });
});

describe('admin auth: off', () => {
  it('serves no sign-in routes and no sessions', async () => {
    const { app } = setup({ mode: 'off' });
    expect((await app.inject({ method: 'GET', url: '/admin/auth/login' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/admin/me' })).statusCode).toBe(401);
  });
});

const PARTNER: GoogleUser = {
  sub: '1234567890',
  email: 'partner@example.test',
  emailVerified: true,
  name: 'Partner (Fake)',
};

function fakeGoogle(user: GoogleUser = PARTNER) {
  const calls: { code: string; codeVerifier: string; nonce: string; redirectUri: string }[] = [];
  const oauth: GoogleOAuth = {
    authorizeUrl: ({ state, codeChallenge, nonce, redirectUri }) =>
      `https://google.test/auth?state=${state}&cc=${codeChallenge}&nonce=${nonce}&r=${encodeURIComponent(redirectUri)}`,
    userFromCode: async (p) => {
      calls.push(p);
      return user;
    },
  };
  return { oauth, calls };
}

describe('admin auth: google (alongside github)', () => {
  const cfg = (oauth = fakeGoogle().oauth, emails = [PARTNER.email]): AdminAuthConfig => ({
    mode: 'github',
    github: fakeGitHub().gh,
    allowedGithubIds: [OWEN.id],
    publicOrigin: ORIGIN,
    google: { oauth, allowedEmails: emails },
  });

  async function googleLogin(app: ReturnType<typeof setup>['app']) {
    const start = await app.inject({ method: 'GET', url: '/admin/auth/google/login' });
    const loc = new URL(start.headers.location as string);
    const state = loc.searchParams.get('state')!;
    const oauth = cookieFrom(start, OAUTH_COOKIE)!;
    const cb = await app.inject({
      method: 'GET',
      url: `/admin/auth/google/callback?code=abc&state=${state}`,
      cookies: { [OAUTH_COOKIE]: oauth },
    });
    return { loc, cb, session: cookieFrom(cb, SESSION_COOKIE) };
  }

  it('offers both providers when signed out', async () => {
    const { app } = setup(cfg());
    const me = await app.inject({ method: 'GET', url: '/admin/me' });
    expect(me.json()).toMatchObject({ providers: ['github', 'google'] });
  });

  it('an allowlisted, verified Google account signs in (state, PKCE and nonce all carried)', async () => {
    const { oauth, calls } = fakeGoogle();
    const { app, logins } = setup(cfg(oauth));
    const { loc, cb, session } = await googleLogin(app);
    expect(loc.searchParams.get('r')).toBe(`${ORIGIN}/api/admin/auth/google/callback`);
    expect(loc.searchParams.get('nonce')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(cb.statusCode).toBe(303);
    expect(calls[0]!.nonce).toBe(loc.searchParams.get('nonce'));
    expect(calls[0]!.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(logins).toEqual([`google:${PARTNER.sub}`]);
    const me = await app.inject({
      method: 'GET',
      url: '/admin/me',
      cookies: { [SESSION_COOKIE]: session! },
    });
    expect(me.json()).toMatchObject({
      provider: 'google',
      login: PARTNER.email,
      githubUserId: null,
    });
  });

  it('denies other Google accounts and unverified emails', async () => {
    for (const u of [
      { ...PARTNER, email: 'stranger@example.test' },
      { ...PARTNER, emailVerified: false },
    ]) {
      const { app, logins } = setup(cfg(fakeGoogle(u).oauth));
      const { cb, session } = await googleLogin(app);
      expect(cb.statusCode).toBe(403);
      expect(session).toBeUndefined();
      expect(logins).toEqual([]);
    }
  });

  it('a Google state can’t be used on the GitHub callback (or twice)', async () => {
    const { app } = setup(cfg());
    const start = await app.inject({ method: 'GET', url: '/admin/auth/google/login' });
    const state = new URL(start.headers.location as string).searchParams.get('state')!;
    const cookies = { [OAUTH_COOKIE]: cookieFrom(start, OAUTH_COOKIE)! };
    const gh = await app.inject({
      method: 'GET',
      url: `/admin/auth/callback?code=abc&state=${state}`,
      cookies,
    });
    expect(gh.statusCode).toBe(400);
    const url = `/admin/auth/google/callback?code=abc&state=${state}`;
    expect((await app.inject({ method: 'GET', url, cookies })).statusCode).toBe(303);
    expect((await app.inject({ method: 'GET', url, cookies })).statusCode).toBe(400);
  });

  it('removing the email (or Google sign-in) revokes the session', async () => {
    const store = memoryStore();
    const build = (auth: AdminAuthConfig) =>
      buildApp({ version: 't', checks: {}, admin: { auth, store } }, { logger: false });
    const { session } = await googleLogin(build(cfg()));
    const me = (auth: AdminAuthConfig) =>
      build(auth).inject({
        method: 'GET',
        url: '/admin/me',
        cookies: { [SESSION_COOKIE]: session! },
      });
    expect((await me(cfg())).statusCode).toBe(200);
    expect((await me(cfg(undefined, ['other@example.test']))).statusCode).toBe(401);
    const githubOnly: AdminAuthConfig = {
      mode: 'github',
      github: fakeGitHub().gh,
      allowedGithubIds: [OWEN.id],
      publicOrigin: ORIGIN,
    };
    expect((await me(githubOnly)).statusCode).toBe(401);
  });

  it('has no Google routes unless configured', async () => {
    const { app } = setup({
      mode: 'github',
      github: fakeGitHub().gh,
      allowedGithubIds: [OWEN.id],
      publicOrigin: ORIGIN,
    });
    expect((await app.inject({ method: 'GET', url: '/admin/auth/google/login' })).statusCode).toBe(
      404,
    );
  });
});

describe('google id_token claims', () => {
  const ok = {
    iss: 'https://accounts.google.com',
    aud: 'client-1',
    exp: 2_000,
    nonce: 'n',
    sub: '42',
    email: 'Partner@Example.test',
    email_verified: true,
    name: 'P',
  };
  it('accepts good claims (email lowercased) and rejects tampered ones', () => {
    expect(checkIdToken(ok, 'client-1', 'n', 1_000)).toEqual({
      sub: '42',
      email: 'partner@example.test',
      emailVerified: true,
      name: 'P',
    });
    expect(() =>
      checkIdToken({ ...ok, iss: 'https://evil.test' }, 'client-1', 'n', 1_000),
    ).toThrow();
    expect(() => checkIdToken({ ...ok, aud: 'other' }, 'client-1', 'n', 1_000)).toThrow();
    expect(() => checkIdToken(ok, 'client-1', 'n', 5_000)).toThrow(/expired/);
    expect(() => checkIdToken(ok, 'client-1', 'other', 1_000)).toThrow(/nonce/);
  });
});
