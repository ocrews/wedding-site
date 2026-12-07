import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import type { GitHubOAuth, GitHubUser } from './github.js';
import type { KvStore } from './store.js';

/**
 * Admin sign-in (ADR-0003): GitHub OAuth (state + PKCE) → numeric user id must be on the
 * allowlist → opaque session in Redis, `__Host-admin` cookie, 12h absolute lifetime.
 * Routes are mounted under /admin; Caddy serves them publicly at /api/admin/*.
 */
export type AdminAuthConfig =
  | { mode: 'off' }
  | {
      mode: 'github';
      github: GitHubOAuth;
      allowedGithubIds: readonly number[];
      publicOrigin: string;
    }
  | { mode: 'fake'; publicOrigin: string };

export interface AdminDeps {
  auth: AdminAuthConfig;
  store: KvStore;
  /** Persist the login (admin_users upsert + audit log). Failures don't block sign-in. */
  recordLogin?: (user: AdminSession, requestId: string) => Promise<void>;
  /** Shared counter store for the sign-in rate limit. Omitted in tests (in-memory). */
  rateLimitRedis?: Redis;
}

export interface AdminSession {
  githubUserId: number;
  login: string;
  name: string | null;
  fake: boolean;
  createdAt: number;
}

declare module 'fastify' {
  interface FastifyRequest {
    admin?: AdminSession;
  }
}

export const SESSION_COOKIE = '__Host-admin';
export const OAUTH_COOKIE = '__Host-admin-oauth';
export const SESSION_TTL_S = 12 * 60 * 60;
const OAUTH_TTL_S = 10 * 60;
/** Fake admin used only on pr-N/local stacks (env validation refuses it elsewhere). */
export const FAKE_ADMIN: GitHubUser = { id: 1, login: 'test-admin', name: 'Test Admin (Fake)' };

const b64url = (b: Buffer) => b.toString('base64url');
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const token = () => b64url(randomBytes(32));
const sessionKey = (t: string) => `admin:sess:${sha256(t)}`;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** Sign-in attempts (login + callback + fake-login) per client IP per window. */
export const SIGNIN_LIMIT = 20;

const cookieOpts = (maxAge: number) =>
  ({ path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge }) as const;

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

function noStore(reply: FastifyReply) {
  reply.header('cache-control', 'private, no-store');
}

export function adminRoutes(app: FastifyInstance, deps: AdminDeps): void {
  const { auth, store } = deps;
  const callbackPath = '/api/admin/auth/callback';

  async function loadSession(req: FastifyRequest): Promise<AdminSession | null> {
    const t = req.cookies[SESSION_COOKIE];
    if (!t || !TOKEN_RE.test(t)) return null;
    const raw = await store.get(sessionKey(t));
    if (!raw) return null;
    const s = JSON.parse(raw) as AdminSession;
    // Re-check the allowlist on every request: removing an id + redeploying revokes access.
    if (auth.mode === 'github' && !auth.allowedGithubIds.includes(s.githubUserId)) return null;
    if (auth.mode === 'fake' && !s.fake) return null;
    if (auth.mode === 'off') return null;
    return s;
  }

  async function startSession(
    req: FastifyRequest,
    reply: FastifyReply,
    u: GitHubUser,
    fake: boolean,
  ) {
    const t = token();
    const s: AdminSession = {
      githubUserId: u.id,
      login: u.login,
      name: u.name,
      fake,
      createdAt: Date.now(),
    };
    await store.set(sessionKey(t), JSON.stringify(s), SESSION_TTL_S);
    reply.setCookie(SESSION_COOKIE, t, cookieOpts(SESSION_TTL_S));
    req.log.info({ githubUserId: u.id, fake }, 'admin signed in');
    await deps
      .recordLogin?.(s, req.id)
      .catch((err: unknown) => req.log.error({ err }, 'recordLogin failed'));
  }

  /** State-changing POSTs must come from our own origin (cookies are SameSite=Lax as well). */
  function sameOrigin(req: FastifyRequest): boolean {
    return auth.mode !== 'off' && req.headers.origin === auth.publicOrigin;
  }

  // Sign-in/out buttons are plain HTML form POSTs (no JS needed). They carry no fields we read,
  // so accept the form content type and discard the body (capped at 1 KB).
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 1024 },
    (_req, _body, done) => done(null, {}),
  );

  /** Guard for every admin data route: session required; writes must be same-origin. */
  app.decorate('requireAdmin', async (req: FastifyRequest, reply: FastifyReply) => {
    noStore(reply);
    const s = await loadSession(req);
    if (!s) return reply.code(401).send({ error: 'unauthorized' });
    // Cross-site request forgery: every admin write must come from our own pages.
    if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    req.admin = s;
  });

  app.get('/admin/me', async (req, reply) => {
    noStore(reply);
    const s = await loadSession(req);
    if (!s) return reply.code(401).send({ error: 'unauthorized', mode: auth.mode });
    return {
      login: s.login,
      name: s.name,
      githubUserId: s.githubUserId,
      fake: s.fake,
      mode: auth.mode,
    };
  });

  app.post('/admin/auth/logout', async (req, reply) => {
    noStore(reply);
    if (!sameOrigin(req)) return reply.code(403).send({ error: 'forbidden' });
    const t = req.cookies[SESSION_COOKIE];
    if (t && TOKEN_RE.test(t)) await store.del(sessionKey(t));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.redirect('/admin', 303);
  });

  /**
   * Sign-in routes live in their own scope with a per-IP limit. Traffic only reaches the api
   * through Cloudflare Tunnel → Caddy, so CF-Connecting-IP is the real client. The key is hashed;
   * IPs are never logged or stored.
   */
  void app.register(async (scope) => {
    await scope.register(rateLimit, {
      max: SIGNIN_LIMIT,
      timeWindow: '10 minutes',
      nameSpace: 'admin:rl:',
      ...(deps.rateLimitRedis ? { redis: deps.rateLimitRedis } : {}),
      keyGenerator: (req) => {
        const h = req.headers['cf-connecting-ip'];
        return sha256((typeof h === 'string' && h.length <= 64 ? h : req.ip) || 'unknown');
      },
      errorResponseBuilder: (_req, ctx) => ({
        statusCode: ctx.statusCode,
        error: 'too_many_requests',
      }),
    });
    signInRoutes(scope);
  });

  function signInRoutes(app: FastifyInstance) {
    if (auth.mode === 'fake') {
      app.post('/admin/auth/fake-login', async (req, reply) => {
        noStore(reply);
        if (!sameOrigin(req)) return reply.code(403).send({ error: 'forbidden' });
        await startSession(req, reply, FAKE_ADMIN, true);
        return reply.redirect('/admin', 303);
      });
    }

    if (auth.mode === 'github') {
      const redirectUri = `${auth.publicOrigin}${callbackPath}`;

      app.get('/admin/auth/login', async (req, reply) => {
        noStore(reply);
        const state = token();
        const verifier = token();
        const challenge = b64url(createHash('sha256').update(verifier).digest());
        await store.set(`admin:oauth:${state}`, verifier, OAUTH_TTL_S);
        // Binds the flow to this browser, so a link with someone else's code can't sign you in.
        reply.setCookie(OAUTH_COOKIE, state, cookieOpts(OAUTH_TTL_S));
        return reply.redirect(
          auth.github.authorizeUrl({ state, codeChallenge: challenge, redirectUri }),
          302,
        );
      });

      app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(
        '/admin/auth/callback',
        async (req, reply) => {
          noStore(reply);
          reply.clearCookie(OAUTH_COOKIE, { path: '/' });
          const { code, state } = req.query;
          const cookieState = req.cookies[OAUTH_COOKIE];
          if (
            !code ||
            !state ||
            !cookieState ||
            !TOKEN_RE.test(state) ||
            !safeEqual(state, cookieState) ||
            code.length > 200
          ) {
            return reply.code(400).send({ error: 'invalid_request' });
          }
          const verifier = await store.take(`admin:oauth:${state}`);
          if (!verifier) return reply.code(400).send({ error: 'expired' });

          let user: GitHubUser;
          try {
            user = await auth.github.userFromCode({ code, codeVerifier: verifier, redirectUri });
          } catch (err) {
            req.log.warn({ err }, 'github sign-in failed');
            return reply.code(502).send({ error: 'github_unavailable' });
          }
          if (!auth.allowedGithubIds.includes(user.id)) {
            req.log.warn({ githubUserId: user.id }, 'admin sign-in denied: not on allowlist');
            return reply.code(403).send({ error: 'not_an_admin' });
          }
          await startSession(req, reply, user, false);
          return reply.redirect('/admin', 303);
        },
      );
    }
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    requireAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  }
}
