import { createHash, randomBytes } from 'node:crypto';
import rateLimit from '@fastify/rate-limit';
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import {
  auditLog,
  avatars,
  guests,
  households,
  idempotencyKeys,
  rsvps,
  songRequests,
  tickets,
} from '@wedding/schema/db';
import { moduleOn, readContent } from '../admin/content.js';
import { inheritedSongStatus, readSite, readSongs, readWall, voteSong } from '../site/data.js';
import { lookSchema } from '@wedding/schema/avatar';
import { readCouple, readFunHint, readGhosts, readPets, readWeddingMode } from '../game/data.js';
import { mayWear, playRoutes, readProgress, storedLook } from '../game/play.js';
import type { KvStore } from '../admin/store.js';
import { type CodeCrypto, normalizeCode } from '../household-code/codes.js';
import { photoGuestRoutes } from '../photos/routes.js';
import { storyGuestRoutes } from '../story/routes.js';
import type { PhotoStorage } from '../photos/storage.js';
import {
  clientIp,
  clientKey,
  loginGuard,
  type TurnstileConfig,
  type TurnstileVerify,
} from './login-guard.js';

/**
 * Guest side (ADR-0007): a household code → an opaque session in `__Host-hh`, then the RSVP.
 * Everything here is household-gated: session required, `Cache-Control: private, no-store`,
 * writes must be same-origin. Wrong, revoked and malformed codes all get the same answer.
 */
export interface GuestDeps {
  db: NodePgDatabase;
  codes: CodeCrypto;
  store: KvStore;
  publicOrigin: string;
  /** Sessions last until this moment (the day after the wedding), capped at 400 days. */
  sessionUntil: Date;
  rateLimitRedis?: Redis;
  /** Cloudflare Turnstile for code sign-in (ADR-0016); unset = off. */
  turnstile?: TurnstileConfig | undefined;
  turnstileVerify?: TurnstileVerify;
  now?: () => Date;
  /** Photo storage (ADR-0013); the photo wall is off without it. */
  photos?: PhotoStorage;
}

export const GUEST_COOKIE = '__Host-hh';
export const LOGIN_LIMIT = 10;
const MAX_SESSION_S = 400 * 24 * 3600;
const MIN_SESSION_S = 24 * 3600;
export const MAX_SONGS = 6;
/** Characters from other households placed around the grounds. */
const MAX_OTHERS = 300;

type Db = NodePgDatabase | Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const sessionKey = (t: string) => `hh:sess:${sha256(t)}`;

interface GuestSession {
  householdId: string;
  /** Digest of the code used; a reissued or revoked code ends the session. */
  digest: string;
}

const name = z.string().trim().min(1).max(80);
const email = z
  .string()
  .trim()
  .max(254)
  .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'not an email address');
const optional = <T extends z.ZodType>(s: T) =>
  z.union([s, z.literal('').transform(() => null), z.null()]).optional();

const loginBody = z.object({
  code: z.string().max(64),
  /** A Turnstile token, when the sign-in asked for one. */
  turnstile: z.string().max(4096).optional(),
});
const rsvpBody = z.object({
  idempotencyKey: z.uuid(),
  version: z.number().int().positive(),
  invited: z
    .array(
      z.object({
        id: z.uuid(),
        attending: z.boolean(),
        email: optional(email),
        dietary: optional(z.string().trim().max(500)),
      }),
    )
    .max(20),
  extras: z
    .array(
      z.object({
        id: z.uuid().optional(),
        firstName: name,
        ageGroup: z.enum(['adult', 'child']).default('adult'),
        dietary: optional(z.string().trim().max(500)),
      }),
    )
    .max(10),
  songs: z
    .array(
      z
        .object({
          kind: z.enum(['dj', 'karaoke']),
          title: z.string().trim().min(1).max(200),
          artist: z.string().trim().min(1).max(200),
          singer: z.enum(['me', 'us', 'couple']).nullable().optional(),
        })
        .refine((s) => s.kind !== 'karaoke' || s.singer, {
          message: 'karaoke needs a singer',
          path: ['singer'],
        }),
    )
    .max(MAX_SONGS),
});
type RsvpBody = z.infer<typeof rsvpBody>;

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

const noStore = (reply: FastifyReply) => reply.header('cache-control', 'private, no-store');
const songKey = (title: string, artist: string) =>
  `${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}`;

export function guestRoutes(app: FastifyInstance, deps: GuestDeps): void {
  const { db, codes, store } = deps;
  const now = deps.now ?? (() => new Date());

  const sessionTtl = () =>
    Math.min(
      MAX_SESSION_S,
      Math.max(MIN_SESSION_S, Math.floor((deps.sessionUntil.getTime() - now().getTime()) / 1000)),
    );
  const cookieOpts = (maxAge: number) =>
    ({ path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge }) as const;

  async function loadSession(req: FastifyRequest): Promise<GuestSession | null> {
    const t = req.cookies[GUEST_COOKIE];
    if (!t || !TOKEN_RE.test(t)) return null;
    const raw = await store.get(sessionKey(t));
    if (!raw) return null;
    const s = JSON.parse(raw) as GuestSession;
    const [h] = await db
      .select({ digest: households.codeDigest, status: households.codeStatus })
      .from(households)
      .where(eq(households.id, s.householdId));
    if (!h?.digest || h.status !== 'active' || h.digest.toString('hex') !== s.digest) {
      await store.del(sessionKey(t));
      return null;
    }
    return s;
  }

  const sameOrigin = (req: FastifyRequest) => req.headers.origin === deps.publicOrigin;

  /** The household as the guest sees it. Never includes the code, label, notes or other households. */
  async function view(householdId: string, conn: Db = db) {
    const [h] = await conn
      .select({
        greeting: households.greeting,
        maxExtraGuests: households.maxExtraGuests,
        version: households.version,
      })
      .from(households)
      .where(eq(households.id, householdId));
    if (!h) throw new HttpError(401, { error: 'unauthorized' });
    const gs = await conn
      .select({
        id: guests.id,
        firstName: guests.firstName,
        kind: guests.kind,
        ageGroup: guests.ageGroup,
        email: guests.email,
        dietary: guests.dietary,
        attending: rsvps.attending,
        respondedAt: rsvps.respondedAt,
      })
      .from(guests)
      .leftJoin(rsvps, eq(rsvps.guestId, guests.id))
      .where(eq(guests.householdId, householdId))
      .orderBy(asc(guests.sortOrder), asc(guests.createdAt));
    const songs = await conn
      .select({
        kind: songRequests.kind,
        title: songRequests.title,
        artist: songRequests.artist,
        singer: songRequests.singer,
      })
      .from(songRequests)
      .where(eq(songRequests.householdId, householdId))
      .orderBy(asc(songRequests.sortOrder));
    const answered = gs.filter((g) => g.respondedAt);
    return {
      greeting: h.greeting,
      maxExtraGuests: h.maxExtraGuests,
      version: h.version,
      responded: answered.length > 0,
      respondedAt: answered.length
        ? new Date(Math.max(...answered.map((g) => g.respondedAt!.getTime()))).toISOString()
        : null,
      invited: gs
        .filter((g) => g.kind === 'invited')
        .map(({ kind: _k, respondedAt: _r, ageGroup: _a, ...g }) => g),
      extras: gs
        .filter((g) => g.kind === 'extra')
        .map(({ id, firstName, ageGroup, dietary }) => ({ id, firstName, ageGroup, dietary })),
      songs,
    };
  }

  const handle =
    (fn: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      noStore(reply);
      try {
        return await fn(req, reply);
      } catch (err) {
        if (err instanceof HttpError) return reply.code(err.status).send(err.body);
        throw err;
      }
    };

  const guard = loginGuard(store, deps.turnstile, deps.turnstileVerify);
  // Code entry: strict per-IP limit. CF-Connecting-IP is the real client behind the tunnel.
  void app.register(async (scope) => {
    await scope.register(rateLimit, {
      max: LOGIN_LIMIT,
      timeWindow: '15 minutes',
      nameSpace: 'hh:rl:',
      ...(deps.rateLimitRedis ? { redis: deps.rateLimitRedis } : {}),
      keyGenerator: (req) => clientKey(clientIp(req)),
      errorResponseBuilder: (_req, ctx) => ({
        statusCode: ctx.statusCode,
        error: 'too_many_requests',
        message: 'Too many tries. Wait a few minutes and try again.',
      }),
    });

    scope.post(
      '/guest/login',
      handle(async (req, reply) => {
        if (!sameOrigin(req)) throw new HttpError(403, { error: 'forbidden' });
        const parsed = loginBody.safeParse(req.body);
        const gate = await guard.check(req, parsed.success ? parsed.data.turnstile : undefined);
        if (!gate.ok) throw new HttpError(gate.status, gate.body);
        const code = parsed.success ? normalizeCode(parsed.data.code) : '';
        // Always compute a digest and query, so timing doesn't reveal malformed vs unknown codes.
        const digest = codes.digest(code.length >= 6 ? code : 'INVALID');
        const [h] = await db
          .select({ id: households.id, status: households.codeStatus })
          .from(households)
          .where(eq(households.codeDigest, digest));
        if (!h || h.status !== 'active' || code.length < 6) {
          await guard.failed(req);
          req.log.info('guest login: unknown code');
          throw new HttpError(401, {
            error: 'unknown_code',
            message: 'That code didn’t work. Check the slip and try again.',
          });
        }
        await guard.succeeded(req);
        const t = randomBytes(32).toString('base64url');
        const ttl = sessionTtl();
        const s: GuestSession = { householdId: h.id, digest: digest.toString('hex') };
        await store.set(sessionKey(t), JSON.stringify(s), ttl);
        reply.setCookie(GUEST_COOKIE, t, cookieOpts(ttl));
        req.log.info({ householdId: h.id }, 'guest signed in');
        return { ok: true };
      }),
    );
  });

  // Signed-in guest routes.
  void app.register(async (scope) => {
    await scope.register(rateLimit, {
      max: 120,
      timeWindow: '1 minute',
      nameSpace: 'hh:api:',
      ...(deps.rateLimitRedis ? { redis: deps.rateLimitRedis } : {}),
    });

    const authed = (
      fn: (s: GuestSession, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
    ) =>
      handle(async (req, reply) => {
        const s = await loadSession(req);
        if (!s) throw new HttpError(401, { error: 'unauthorized' });
        if (req.method !== 'GET' && !sameOrigin(req))
          throw new HttpError(403, { error: 'forbidden' });
        return fn(s, req, reply);
      });

    scope.get(
      '/guest/me',
      authed(async (s) => view(s.householdId)),
    );

    // The page: site settings + visible modules in order (story, schedule, hotels, FAQ…).
    scope.get(
      '/guest/content',
      authed(async () => ({
        site: (await readSite(db)).settings,
        sections: (await readContent(db, true)).map(({ status: _s, required: _r, ...sec }) => ({
          ...sec,
          items: sec.items.map(({ version: _v, ...i }) => i),
        })),
      })),
    );

    // Shared song requests (approved only) with upvotes. Off unless the Songs module is shown.
    const songsOn = async () => {
      if (!(await moduleOn(db, 'songs'))) throw new HttpError(404, { error: 'not_found' });
    };
    scope.get(
      '/guest/songs',
      authed(async (s) => {
        await songsOn();
        return readSongs(db, s.householdId);
      }),
    );
    scope.post(
      '/guest/songs/vote',
      authed(async (s, req) => {
        await songsOn();
        const b = z
          .object({ key: z.string().min(3).max(402), on: z.boolean() })
          .safeParse(req.body);
        if (!b.success) throw new HttpError(400, { error: 'invalid_request' });
        if (!(await voteSong(db, s.householdId, b.data.key, b.data.on)))
          throw new HttpError(404, { error: 'not_found' });
        return readSongs(db, s.householdId);
      }),
    );

    // Guest wall: approved congrats messages. Off unless the Guest wall module is shown.
    scope.get(
      '/guest/wall',
      authed(async (s) => {
        if (!(await moduleOn(db, 'wall'))) throw new HttpError(404, { error: 'not_found' });
        return { messages: await readWall(db, s.householdId) };
      }),
    );

    // The game: who in this household can play (and their saved looks), the couple, wedding mode.
    scope.get(
      '/guest/game',
      authed(async (s) => {
        const people = await db
          .select({
            guestId: guests.id,
            firstName: guests.firstName,
            kind: guests.kind,
            look: avatars.look,
            message: avatars.message,
            messageStatus: avatars.messageStatus,
          })
          .from(guests)
          .leftJoin(avatars, eq(avatars.guestId, guests.id))
          .where(eq(guests.householdId, s.householdId))
          .orderBy(asc(guests.sortOrder), asc(guests.createdAt));
        const couple = (await readCouple(db)).map(({ version: _v, ...c }) => c);
        const progress = await readProgress(
          db,
          people.map((p) => p.guestId),
        );
        // Everyone else who made a character. First name + look only; a message only once the
        // couple approved it. Never other households' ids, labels or anything else.
        const others = await db
          .select({
            id: avatars.id,
            firstName: guests.firstName,
            look: avatars.look,
            message: avatars.message,
            messageStatus: avatars.messageStatus,
          })
          .from(avatars)
          .innerJoin(guests, eq(guests.id, avatars.guestId))
          .where(ne(guests.householdId, s.householdId))
          .orderBy(asc(avatars.createdAt))
          .limit(MAX_OTHERS);
        return {
          guests: people.map((p) => ({
            ...p,
            look: p.look ? storedLook(p.look) : null,
            message: p.message ?? null,
            messageStatus: p.messageStatus ?? null,
            progress: progress.get(p.guestId)!,
          })),
          others: others
            .map((o) => ({ ...o, look: storedLook(o.look) }))
            .filter((o) => o.look)
            .map((o) => ({
              id: o.id,
              firstName: o.firstName,
              look: o.look,
              message: o.messageStatus === 'approved' ? o.message : null,
            })),
          couple,
          weddingMode: await readWeddingMode(db),
          funHint: await readFunHint(db),
          ghosts: await readGhosts(db),
          pets: await readPets(db),
        };
      }),
    );

    scope.put(
      '/guest/avatars/:guestId',
      authed(async (s, req, reply) => {
        const id = z.object({ guestId: z.uuid() }).safeParse(req.params);
        const body = z.object({ look: lookSchema }).safeParse(req.body);
        if (!id.success || !body.success) throw new HttpError(400, { error: 'invalid_request' });
        const [g] = await db
          .select({ id: guests.id })
          .from(guests)
          .where(and(eq(guests.id, id.data.guestId), eq(guests.householdId, s.householdId)));
        if (!g) throw new HttpError(404, { error: 'not_found' });
        if (!(await mayWear(db, g.id, body.data.look)))
          throw new HttpError(403, {
            error: 'locked',
            message: 'Earn that one in the game first!',
          });
        await db
          .insert(avatars)
          .values({ guestId: g.id, look: body.data.look })
          .onConflictDoUpdate({
            target: avatars.guestId,
            targetWhere: sql`${avatars.guestId} is not null`,
            set: {
              look: body.data.look,
              version: sql`${avatars.version} + 1`,
              updatedAt: new Date(),
            },
          });
        return reply.code(200).send({ ok: true });
      }),
    );

    // A guest's congrats message: saved as pending until the couple approves it in admin.
    scope.put(
      '/guest/avatars/:guestId/message',
      authed(async (s, req) => {
        const id = z.object({ guestId: z.uuid() }).safeParse(req.params);
        const body = z.object({ message: z.string().trim().max(280) }).safeParse(req.body);
        if (!id.success || !body.success) throw new HttpError(400, { error: 'invalid_request' });
        const [a] = await db
          .select({ id: avatars.id })
          .from(avatars)
          .innerJoin(guests, eq(guests.id, avatars.guestId))
          .where(and(eq(avatars.guestId, id.data.guestId), eq(guests.householdId, s.householdId)));
        if (!a)
          throw new HttpError(409, {
            error: 'make_character_first',
            message: 'Make your character first.',
          });
        const message = body.data.message || null;
        await db
          .update(avatars)
          .set({
            message,
            messageStatus: message ? 'pending' : null,
            updatedAt: new Date(),
            version: sql`${avatars.version} + 1`,
          })
          .where(eq(avatars.id, a.id));
        return { message, messageStatus: message ? 'pending' : null };
      }),
    );

    playRoutes(scope, db, authed);
    if (deps.photos) photoGuestRoutes(scope, db, deps.photos, authed);
    storyGuestRoutes(scope, db, deps.photos, authed);

    // "Report a problem". Device info is trimmed to a few known fields; 10 per household per day.
    scope.post(
      '/guest/tickets',
      authed(async (s, req, reply) => {
        const body = z
          .object({
            category: z.enum(['site', 'rsvp', 'game', 'login', 'other']),
            description: z.string().trim().min(5).max(2000),
            context: z
              .object({
                page: z.string().max(200).optional(),
                userAgent: z.string().max(300).optional(),
                viewport: z.string().max(20).optional(),
                touch: z.boolean().optional(),
                game: z.object({ x: z.number().int(), y: z.number().int() }).optional(),
              })
              .strip()
              .optional(),
          })
          .safeParse(req.body);
        if (!body.success)
          throw new HttpError(400, {
            error: 'invalid_request',
            message: 'Please describe the problem.',
          });
        const [{ n } = { n: 0 }] = await db
          .select({ n: sql<number>`count(*)::int` })
          .from(tickets)
          .where(
            and(
              eq(tickets.householdId, s.householdId),
              sql`${tickets.createdAt} > now() - interval '1 day'`,
            ),
          );
        if (n >= 10)
          throw new HttpError(429, {
            error: 'too_many',
            message: 'Thanks! We have your reports; we’ll be in touch.',
          });
        const [row] = await db
          .insert(tickets)
          .values({ householdId: s.householdId, ...body.data, context: body.data.context ?? null })
          .returning({ id: tickets.id });
        return reply.code(201).send({ id: row!.id });
      }),
    );

    scope.post(
      '/guest/logout',
      handle(async (req, reply) => {
        if (!sameOrigin(req)) throw new HttpError(403, { error: 'forbidden' });
        const t = req.cookies[GUEST_COOKIE];
        if (t && TOKEN_RE.test(t)) await store.del(sessionKey(t));
        reply.clearCookie(GUEST_COOKIE, { path: '/' });
        return { ok: true };
      }),
    );

    scope.put(
      '/guest/rsvp',
      { bodyLimit: 64 * 1024 },
      authed(async (s, req, reply) => {
        const parsed = rsvpBody.safeParse(req.body);
        if (!parsed.success) {
          throw new HttpError(400, {
            error: 'invalid_request',
            issues: parsed.error.issues.map((i) => ({
              path: i.path.join('.'),
              message: i.message,
            })),
          });
        }
        const body = parsed.data;
        const requestHash = sha256(JSON.stringify({ ...body, idempotencyKey: undefined }));
        const result = await submit(s.householdId, body, requestHash, req);
        return reply.code(result.status).send(result.body);
      }),
    );
  });

  /**
   * One RSVP submission = the household's full answer (replaces the previous one).
   * Idempotent per key; optimistic concurrency on households.version.
   */
  async function submit(
    householdId: string,
    body: RsvpBody,
    requestHash: string,
    req: FastifyRequest,
  ) {
    return db.transaction(async (tx) => {
      const [h] = await tx
        .select({ version: households.version, cap: households.maxExtraGuests })
        .from(households)
        .where(eq(households.id, householdId))
        .for('update');
      if (!h) throw new HttpError(401, { error: 'unauthorized' });

      const [prior] = await tx
        .select()
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.householdId, householdId),
            eq(idempotencyKeys.key, body.idempotencyKey),
          ),
        );
      if (prior) {
        if (prior.requestHash !== requestHash) {
          throw new HttpError(422, { error: 'idempotency_key_reused' });
        }
        return { status: prior.statusCode, body: prior.response as Record<string, unknown> };
      }
      if (h.version !== body.version) {
        throw new HttpError(409, {
          error: 'stale',
          message:
            'Someone else in your household just answered. Here’s the latest; check it and save again.',
        });
      }

      const current = await tx
        .select({ id: guests.id, kind: guests.kind })
        .from(guests)
        .where(eq(guests.householdId, householdId));
      const invitedIds = new Set(current.filter((g) => g.kind === 'invited').map((g) => g.id));
      const extraIds = new Set(current.filter((g) => g.kind === 'extra').map((g) => g.id));
      const answered = new Set(body.invited.map((g) => g.id));
      if (answered.size !== invitedIds.size || [...answered].some((id) => !invitedIds.has(id))) {
        throw new HttpError(422, {
          error: 'answer_everyone',
          message: 'Please answer for everyone listed.',
        });
      }
      if (body.extras.some((x) => x.id && !extraIds.has(x.id))) {
        throw new HttpError(422, { error: 'unknown_guest' });
      }
      if (body.extras.length > h.cap) {
        throw new HttpError(422, {
          error: 'extra_cap',
          message: `You can add up to ${h.cap} more ${h.cap === 1 ? 'guest' : 'guests'}.`,
        });
      }

      const respondedAt = new Date();
      for (const g of body.invited) {
        await tx
          .update(guests)
          .set({ email: g.email ?? null, dietary: g.dietary ?? null, updatedAt: respondedAt })
          .where(eq(guests.id, g.id));
        await tx
          .insert(rsvps)
          .values({ guestId: g.id, attending: g.attending, source: 'web', respondedAt })
          .onConflictDoUpdate({
            target: rsvps.guestId,
            set: {
              attending: g.attending,
              source: 'web',
              respondedAt,
              updatedAt: respondedAt,
              version: sql`${rsvps.version} + 1`,
            },
          });
      }

      const keep = new Set(body.extras.flatMap((x) => (x.id ? [x.id] : [])));
      const drop = [...extraIds].filter((id) => !keep.has(id));
      if (drop.length) await tx.delete(guests).where(inArray(guests.id, drop));
      for (const [i, x] of body.extras.entries()) {
        const values = { firstName: x.firstName, ageGroup: x.ageGroup, dietary: x.dietary ?? null };
        let id = x.id;
        if (id) {
          await tx
            .update(guests)
            .set({ ...values, updatedAt: respondedAt })
            .where(eq(guests.id, id));
        } else {
          const [row] = await tx
            .insert(guests)
            .values({ ...values, householdId, kind: 'extra', sortOrder: 100 + i })
            .returning({ id: guests.id });
          id = row!.id;
        }
        await tx
          .insert(rsvps)
          .values({ guestId: id, attending: true, source: 'web', respondedAt })
          .onConflictDoUpdate({
            target: rsvps.guestId,
            set: { attending: true, respondedAt, updatedAt: respondedAt },
          });
      }

      // A song the couple already approved (or hid) keeps that status, including this
      // household's own copy (read before the old rows are replaced).
      const decided = await inheritedSongStatus(
        tx,
        body.songs.filter((s) => s.kind === 'dj').map((s) => songKey(s.title, s.artist)),
      );
      await tx.delete(songRequests).where(eq(songRequests.householdId, householdId));
      if (body.songs.length) {
        await tx.insert(songRequests).values(
          body.songs.map((s, i) => ({
            status:
              s.kind === 'dj'
                ? (decided.get(songKey(s.title, s.artist)) ?? ('pending' as const))
                : ('pending' as const),
            householdId,
            kind: s.kind,
            title: s.title,
            artist: s.artist,
            normalizedKey: songKey(s.title, s.artist),
            singer: s.kind === 'karaoke' ? s.singer! : null,
            sortOrder: i,
          })),
        );
      }

      await tx
        .update(households)
        .set({ version: h.version + 1, updatedAt: respondedAt })
        .where(eq(households.id, householdId));

      const attending = body.invited.filter((g) => g.attending).length + body.extras.length;
      await tx.insert(auditLog).values({
        actorType: 'guest',
        actorId: householdId,
        entity: 'rsvp',
        entityId: householdId,
        action: 'submit',
        after: {
          attending,
          declined: body.invited.length - body.invited.filter((g) => g.attending).length,
          extras: body.extras.length,
          songs: body.songs.length,
        },
        requestId: req.id,
      });

      // Read the result through the same transaction so the stored response is exact.
      const response = await view(householdId, tx);
      await tx.insert(idempotencyKeys).values({
        householdId,
        key: body.idempotencyKey,
        requestHash,
        statusCode: 200,
        response,
      });
      return { status: 200, body: response };
    });
  }
}
