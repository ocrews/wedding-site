import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';
import type { FastifyRequest } from 'fastify';
import type { KvStore } from '../admin/store.js';

/**
 * Extra protection for code sign-in, on top of the per-address rate limit (ADR-0016).
 *
 * - IPv6 addresses count by their /64 block: one connection usually owns a whole /64, so
 *   counting single addresses would let one person rotate through thousands of them.
 * - A browser that has entered a couple of wrong codes must pass Cloudflare Turnstile (an
 *   invisible "are you human" check) before trying again, when Turnstile is configured.
 * - Wrong codes are also counted site-wide. A spike (many addresses guessing at once) is
 *   logged as a warning and, until it calms down, every sign-in needs Turnstile; without
 *   Turnstile, each address gets far fewer tries instead.
 *
 * Counts are kept in Redis under hashed keys; no address is stored as-is.
 */

export const FAILS_BEFORE_CHECK = 2;
export const SPIKE_FAILS = 50; // wrong codes across the whole site per window
export const SPIKE_WINDOW_S = 10 * 60;
export const IP_WINDOW_S = 15 * 60;
export const SPIKE_PER_IP = 3; // tries per address during a spike when there's no Turnstile

export interface TurnstileConfig {
  siteKey: string;
  secretKey: string;
}

/** Asks Cloudflare whether a Turnstile token is good (injectable for tests). */
export type TurnstileVerify = (token: string, secret: string, ip: string) => Promise<boolean>;

export const verifyTurnstile: TurnstileVerify = async (token, secret, ip) => {
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    const body = (await res.json()) as { success?: boolean };
    return body.success === true;
  } catch {
    return false;
  }
};

/** The client's address (Cloudflare's header; the origin is only reachable through the tunnel). */
export function clientIp(req: FastifyRequest) {
  const h = req.headers['cf-connecting-ip'];
  return (typeof h === 'string' && h.length <= 64 ? h : req.ip) || 'unknown';
}

/** The rate-limit identity: the address, or its /64 block for IPv6. Hashed. */
export function clientKey(ip: string) {
  let id = ip;
  if (isIPv6(ip) && !ip.includes('.')) {
    const [head = '', tail = ''] = ip.toLowerCase().split('::');
    const h = head ? head.split(':') : [];
    const t = tail ? tail.split(':') : [];
    const full = [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
    id = `${full
      .slice(0, 4)
      .map((g) => g.replace(/^0+(?=.)/, ''))
      .join(':')}::/64`;
  }
  return createHash('sha256').update(id).digest('hex');
}

export type GuardResult =
  { ok: true } | { ok: false; status: 401 | 403 | 429; body: Record<string, unknown> };

export function loginGuard(
  store: KvStore,
  turnstile: TurnstileConfig | undefined,
  verify: TurnstileVerify = verifyTurnstile,
) {
  const ipKey = (k: string) => `hh:fail:ip:${k}`;
  const globalKey = 'hh:fail:all';
  const count = async (key: string) => Number((await store.get(key)) ?? 0);

  return {
    /** Before checking the code: does this attempt need (or fail) a human check? */
    async check(req: FastifyRequest, token: string | undefined): Promise<GuardResult> {
      const ip = clientIp(req);
      const [mine, all] = await Promise.all([count(ipKey(clientKey(ip))), count(globalKey)]);
      const spike = all >= SPIKE_FAILS;
      if (!turnstile) {
        if (spike && mine >= SPIKE_PER_IP)
          return {
            ok: false,
            status: 429,
            body: {
              error: 'too_many_requests',
              message: 'Too many tries. Wait a few minutes and try again.',
            },
          };
        return { ok: true };
      }
      if (!spike && mine < FAILS_BEFORE_CHECK) return { ok: true };
      if (!token)
        return {
          ok: false,
          status: 401,
          body: {
            error: 'challenge_required',
            message: 'Quick check that you’re not a robot, then try again.',
            siteKey: turnstile.siteKey,
          },
        };
      if (!(await verify(token, turnstile.secretKey, ip)))
        return {
          ok: false,
          status: 403,
          body: {
            error: 'challenge_failed',
            message: 'That check didn’t go through. Try again.',
            siteKey: turnstile.siteKey,
          },
        };
      return { ok: true };
    },
    /** A wrong code: count it for this address and site-wide; warn once when a spike starts. */
    async failed(req: FastifyRequest) {
      await store.incr(ipKey(clientKey(clientIp(req))), IP_WINDOW_S);
      const all = await store.incr(globalKey, SPIKE_WINDOW_S);
      if (all === SPIKE_FAILS)
        req.log.warn(
          { event: 'login_spike', windowSeconds: SPIKE_WINDOW_S, fails: all },
          'guest login: wrong codes are spiking site-wide',
        );
    },
    /** A good code clears this address's count. */
    async succeeded(req: FastifyRequest) {
      await store.del(ipKey(clientKey(clientIp(req))));
    },
  };
}
