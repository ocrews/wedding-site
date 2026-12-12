import { randomUUID } from 'node:crypto';
import { and, asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { auditLog, households, siteSettings, storyPages } from '@wedding/schema/db';
import {
  CHUNK_BYTES,
  MAX_VIDEO_BYTES,
  type Story,
  type StorySettings,
  storyPageSchema,
  storySettingsInput,
  storySettingsSchema,
} from '@wedding/schema/story';
import { clipKey, type PhotoStorage } from '../photos/storage.js';

/**
 * "Our story" (ADR-0015): the tale read by the fire before guests see the site.
 * Guests: read the story, mark it watched, stream video (HTTP Range). Admin: edit pages, the
 * closing card and mode, and upload clips / the full video in pieces. Everything is household-
 * or admin-gated and `private, no-store`.
 */
type Db = NodePgDatabase;
type Authed = (
  fn: (s: { householdId: string }, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
) => (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

const STORY_KEY = 'story';
/** Largest slice of video sent per request (browsers ask for more as they play). */
const MAX_RANGE = 2 * 1024 * 1024;
/** How long a signed video link works. Long enough to watch and seek; short enough not to matter if copied. */
const SIGNED_SECONDS = 30 * 60;
const UPLOAD_TTL_MS = 60 * 60 * 1000;

export class StoryError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

const bad = (e: z.ZodError) => {
  const i = e.issues[0]!;
  return new StoryError(400, {
    error: 'invalid_request',
    message: `${i.path.join('.') || 'body'}: ${i.message}`,
  });
};
function parse<T extends z.ZodType>(schema: T, v: unknown): z.infer<T> {
  const r = schema.safeParse(v);
  if (!r.success) throw bad(r.error);
  return r.data;
}

export async function readStorySettings(db: Db) {
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, STORY_KEY));
  const r = storySettingsSchema.safeParse(row?.value ?? {});
  return {
    settings: r.success ? r.data : storySettingsSchema.parse({}),
    version: row?.version ?? 0,
  };
}

async function readPages(db: Db) {
  return db.select().from(storyPages).orderBy(asc(storyPages.sortOrder), asc(storyPages.updatedAt));
}

/** The story as guests get it. */
export async function readStory(db: Db, householdId: string): Promise<Story> {
  const [{ settings }, pages, [h]] = await Promise.all([
    readStorySettings(db),
    readPages(db),
    db
      .select({ isTest: households.isTest, simpleMode: households.simpleMode })
      .from(households)
      .where(eq(households.id, householdId)),
  ]);
  const fullVideo = settings.mode === 'video' && !!settings.videoId;
  return {
    mode: fullVideo ? 'video' : 'pages',
    pages: pages.map((p) => ({
      id: p.id,
      scene: (p.scene as Story['pages'][number]['scene']) ?? null,
      video: p.videoBytes != null,
      caption: p.caption,
      seconds: p.seconds,
    })),
    closing: { heading: settings.heading, names: settings.names, line: settings.line },
    introLine: settings.introLine,
    transcript: settings.transcript,
    fullVideo,
    film: !!settings.filmId,
    exempt: !!h?.isTest || !!h?.simpleMode,
    simpleMode: !!h?.simpleMode,
  };
}

/** Where a video lives: a page's clip, the full video, or the intro film. */
async function videoKey(db: Db, id: string) {
  if (id === 'full' || id === 'film') {
    const { settings } = await readStorySettings(db);
    const objectId = id === 'full' ? settings.videoId : settings.filmId;
    return objectId ? clipKey(objectId) : null;
  }
  if (!z.uuid().safeParse(id).success) return null;
  const [p] = await db
    .select({ id: storyPages.id, videoBytes: storyPages.videoBytes })
    .from(storyPages)
    .where(eq(storyPages.id, id));
  return p?.videoBytes != null ? clipKey(p.id) : null;
}

/** Send a slice of a video (206 Partial Content), as browsers request while playing/seeking. */
async function streamVideo(
  storage: PhotoStorage,
  req: FastifyRequest,
  reply: FastifyReply,
  key: string | null,
) {
  if (!key) throw new StoryError(404, { error: 'not_found' });
  if (storage.signedUrl) {
    // Object storage: send the browser straight to R2 with a short-lived signed link, so video
    // bytes never queue through the api (the household was already checked by the caller).
    return reply
      .code(302)
      .header('cache-control', 'private, no-store')
      .header('referrer-policy', 'no-referrer')
      .header('location', await storage.signedUrl(key, SIGNED_SECONDS))
      .send();
  }
  const size = await storage.size(key);
  if (!size) throw new StoryError(404, { error: 'not_found' });
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? 'bytes=0-'));
  let start = m?.[1] ? Number(m[1]) : 0;
  let end = m?.[2] ? Number(m[2]) : size - 1;
  if (m && !m[1] && m[2]) {
    // "bytes=-N": the last N bytes.
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  }
  if (!m || start >= size || start > end)
    return reply.code(416).header('content-range', `bytes */${size}`).send();
  end = Math.min(end, size - 1, start + MAX_RANGE - 1);
  const bytes = await storage.getRange(key, start, end);
  return reply
    .code(206)
    .header('cache-control', 'private, no-store')
    .header('content-type', 'video/mp4')
    .header('accept-ranges', 'bytes')
    .header('content-range', `bytes ${start}-${start + bytes.length - 1}/${size}`)
    .header('x-content-type-options', 'nosniff')
    .send(bytes);
}

export function storyGuestRoutes(
  scope: FastifyInstance,
  db: Db,
  storage: PhotoStorage | undefined,
  authed: Authed,
): void {
  const wrap = (
    fn: (s: { householdId: string }, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
  ) =>
    authed(async (s, req, reply) => {
      try {
        return await fn(s, req, reply);
      } catch (e) {
        if (e instanceof StoryError) return reply.code(e.status).send(e.body);
        throw e;
      }
    });

  scope.get(
    '/guest/story',
    wrap(async (s) => readStory(db, s.householdId)),
  );

  /** Someone in the household finished the story (first time counts, for admin's tally). */
  scope.post(
    '/guest/story/watched',
    wrap(async (s) => {
      await db
        .update(households)
        .set({ storyWatchedAt: sql`coalesce(${households.storyWatchedAt}, now())` })
        .where(eq(households.id, s.householdId));
      return { ok: true };
    }),
  );

  scope.get(
    '/guest/story/video/:id',
    wrap(async (_s, req, reply) => {
      if (!storage) throw new StoryError(404, { error: 'not_found' });
      const { id } = parse(z.object({ id: z.string().max(40) }), req.params);
      return streamVideo(storage, req, reply, await videoKey(db, id));
    }),
  );
}

interface Upload {
  target: 'full' | 'film' | string;
  key: string;
  objectId: string;
  storageId: string;
  bytes: number;
  parts: number;
  etags: string[];
  createdAt: number;
}

export function adminStoryRoutes(app: FastifyInstance, db: Db, storage: PhotoStorage): void {
  const pre = { preHandler: app.requireAdmin };
  const uploads = new Map<string, Upload>();
  const wrap =
    (fn: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        return await fn(req, reply);
      } catch (e) {
        if (e instanceof StoryError) return reply.code(e.status).send(e.body);
        throw e;
      }
    };
  const audit = (req: FastifyRequest, entityId: string | null, action: string) =>
    db.insert(auditLog).values({
      actorType: 'admin',
      actorId: req.admin?.actor ?? '',
      entity: 'story',
      entityId,
      action,
      requestId: req.id,
    });
  const idParam = z.object({ id: z.uuid() });

  // Video pieces arrive as raw bytes.
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: CHUNK_BYTES + 1024 },
    (_req, body, done) => done(null, body),
  );

  app.get(
    '/admin/story',
    pre,
    wrap(async () => {
      const [{ settings, version }, pages, [watched], [total]] = await Promise.all([
        readStorySettings(db),
        readPages(db),
        db
          .select({ n: count() })
          .from(households)
          .where(and(isNotNull(households.storyWatchedAt), eq(households.isTest, false))),
        db.select({ n: count() }).from(households).where(eq(households.isTest, false)),
      ]);
      return {
        settings: { ...settings, hasVideo: !!settings.videoId, hasFilm: !!settings.filmId },
        version,
        pages: pages.map((p) => ({
          id: p.id,
          scene: p.scene,
          video: p.videoBytes != null,
          videoBytes: p.videoBytes,
          caption: p.caption,
          seconds: p.seconds,
          version: p.version,
        })),
        watched: watched?.n ?? 0,
        households: total?.n ?? 0,
      };
    }),
  );

  app.put(
    '/admin/story/settings',
    pre,
    wrap(async (req) => {
      const b = parse(
        z.object({ version: z.number().int().min(0), settings: storySettingsInput }),
        req.body,
      );
      const cur = await readStorySettings(db);
      if (cur.version !== b.version)
        throw new StoryError(409, { error: 'stale', message: 'Changed elsewhere; reload.' });
      const value: StorySettings = {
        ...b.settings,
        ...(cur.settings.videoId ? { videoId: cur.settings.videoId } : {}),
        ...(cur.settings.videoBytes ? { videoBytes: cur.settings.videoBytes } : {}),
        ...(cur.settings.filmId ? { filmId: cur.settings.filmId } : {}),
        ...(cur.settings.filmBytes ? { filmBytes: cur.settings.filmBytes } : {}),
      };
      await db
        .insert(siteSettings)
        .values({ key: STORY_KEY, value })
        .onConflictDoUpdate({
          target: siteSettings.key,
          set: { value, version: sql`${siteSettings.version} + 1`, updatedAt: new Date() },
        });
      await audit(req, null, 'settings');
      return { version: cur.version + 1 };
    }),
  );

  app.post(
    '/admin/story/pages',
    pre,
    wrap(async (req, reply) => {
      const b = parse(storyPageSchema, req.body);
      if (!b.scene)
        throw new StoryError(422, {
          error: 'pick_a_scene',
          message: 'Pick a scene (you can add a clip after).',
        });
      const [{ n } = { n: 0 }] = await db
        .select({ n: sql<number>`coalesce(max(${storyPages.sortOrder}), -1)::int + 1` })
        .from(storyPages);
      const [row] = await db
        .insert(storyPages)
        .values({ ...b, sortOrder: n })
        .returning({ id: storyPages.id });
      await audit(req, row!.id, 'create');
      return reply.code(201).send(row);
    }),
  );

  app.patch(
    '/admin/story/pages/:id',
    pre,
    wrap(async (req) => {
      const { id } = parse(idParam, req.params);
      const b = parse(storyPageSchema.extend({ version: z.number().int().positive() }), req.body);
      const [cur] = await db.select().from(storyPages).where(eq(storyPages.id, id));
      if (!cur) throw new StoryError(404, { error: 'not_found' });
      if (cur.version !== b.version)
        throw new StoryError(409, { error: 'stale', message: 'Changed elsewhere; reload.' });
      if (!b.scene && cur.videoBytes == null)
        throw new StoryError(422, {
          error: 'pick_a_scene',
          message: 'Pick a scene or upload a clip.',
        });
      const [row] = await db
        .update(storyPages)
        .set({
          scene: b.scene,
          caption: b.caption,
          seconds: b.seconds,
          version: cur.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(storyPages.id, id))
        .returning({ id: storyPages.id, version: storyPages.version });
      await audit(req, id, 'update');
      return row;
    }),
  );

  app.delete(
    '/admin/story/pages/:id',
    pre,
    wrap(async (req, reply) => {
      const { id } = parse(idParam, req.params);
      const [gone] = await db.delete(storyPages).where(eq(storyPages.id, id)).returning();
      if (!gone) throw new StoryError(404, { error: 'not_found' });
      if (gone.videoBytes != null) await storage.delete(clipKey(gone.id));
      await audit(req, id, 'delete');
      return reply.code(204).send();
    }),
  );

  app.post(
    '/admin/story/pages/:id/move',
    pre,
    wrap(async (req) => {
      const { id } = parse(idParam, req.params);
      const { direction } = parse(z.object({ direction: z.enum(['up', 'down']) }), req.body);
      return db.transaction(async (tx) => {
        const ids = (await readPages(tx as unknown as Db)).map((p) => p.id);
        const i = ids.indexOf(id);
        const j = direction === 'up' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= ids.length) return { moved: false };
        [ids[i], ids[j]] = [ids[j]!, ids[i]!];
        for (const [n, pid] of ids.entries())
          await tx.update(storyPages).set({ sortOrder: n }).where(eq(storyPages.id, pid));
        return { moved: true };
      });
    }),
  );

  /** Remove a page's clip (the page goes back to its 8-bit scene). */
  app.delete(
    '/admin/story/pages/:id/video',
    pre,
    wrap(async (req, reply) => {
      const { id } = parse(idParam, req.params);
      const [cur] = await db.select().from(storyPages).where(eq(storyPages.id, id));
      if (!cur) throw new StoryError(404, { error: 'not_found' });
      if (!cur.scene)
        throw new StoryError(422, {
          error: 'pick_a_scene',
          message: 'Pick a scene first, then remove the clip.',
        });
      await db
        .update(storyPages)
        .set({ videoBytes: null, version: cur.version + 1 })
        .where(eq(storyPages.id, id));
      await storage.delete(clipKey(id));
      await audit(req, id, 'remove_clip');
      return reply.code(204).send();
    }),
  );

  /** Remove the full video (video mode falls back to the 8-bit pages). */
  app.delete(
    '/admin/story/video',
    pre,
    wrap(async (req, reply) => {
      const { settings } = await readStorySettings(db);
      if (settings.videoId) await storage.delete(clipKey(settings.videoId));
      const rest: StorySettings = { ...settings };
      delete rest.videoId;
      delete rest.videoBytes;
      await db
        .update(siteSettings)
        .set({ value: rest, version: sql`${siteSettings.version} + 1`, updatedAt: new Date() })
        .where(eq(siteSettings.key, STORY_KEY));
      await audit(req, null, 'remove_video');
      return reply.code(204).send();
    }),
  );

  /** Remove the intro film (the story opens as before). */
  app.delete(
    '/admin/story/film',
    pre,
    wrap(async (req, reply) => {
      const { settings } = await readStorySettings(db);
      if (settings.filmId) await storage.delete(clipKey(settings.filmId));
      const rest: StorySettings = { ...settings };
      delete rest.filmId;
      delete rest.filmBytes;
      await db
        .update(siteSettings)
        .set({ value: rest, version: sql`${siteSettings.version} + 1`, updatedAt: new Date() })
        .where(eq(siteSettings.key, STORY_KEY));
      await audit(req, null, 'remove_film');
      return reply.code(204).send();
    }),
  );

  app.get(
    '/admin/story/video/:id',
    pre,
    wrap(async (req, reply) => {
      const { id } = parse(z.object({ id: z.string().max(40) }), req.params);
      return streamVideo(storage, req, reply, await videoKey(db, id));
    }),
  );

  // ---- uploads in pieces: start → PUT each piece in order → complete

  const sweep = () => {
    for (const [id, u] of uploads)
      if (Date.now() - u.createdAt > UPLOAD_TTL_MS) {
        uploads.delete(id);
        void storage.abortMultipart(u.key, u.storageId);
      }
  };

  app.post(
    '/admin/story/uploads',
    pre,
    wrap(async (req) => {
      sweep();
      const b = parse(
        z.object({
          target: z.union([z.literal('full'), z.literal('film'), z.uuid()]),
          bytes: z.number().int().min(1024).max(MAX_VIDEO_BYTES),
        }),
        req.body,
      );
      if (b.target !== 'full' && b.target !== 'film') {
        const [p] = await db
          .select({ id: storyPages.id })
          .from(storyPages)
          .where(eq(storyPages.id, b.target));
        if (!p) throw new StoryError(404, { error: 'not_found' });
      }
      // Pages keep one clip at their own id; the full video and the film get a fresh id each time.
      const objectId = b.target === 'full' || b.target === 'film' ? randomUUID() : b.target;
      const key = clipKey(objectId);
      const storageId = await storage.startMultipart(key);
      const id = randomUUID();
      const parts = Math.ceil(b.bytes / CHUNK_BYTES);
      uploads.set(id, {
        target: b.target,
        key,
        objectId,
        storageId,
        bytes: b.bytes,
        parts,
        etags: [],
        createdAt: Date.now(),
      });
      return { uploadId: id, chunkBytes: CHUNK_BYTES, parts };
    }),
  );

  app.put(
    '/admin/story/uploads/:id/:n',
    { ...pre, bodyLimit: CHUNK_BYTES + 1024 },
    wrap(async (req) => {
      const p = parse(
        z.object({ id: z.uuid(), n: z.coerce.number().int().min(0).max(100) }),
        req.params,
      );
      const u = uploads.get(p.id);
      if (!u)
        throw new StoryError(404, { error: 'not_found', message: 'Upload expired; start again.' });
      const body = req.body;
      if (!Buffer.isBuffer(body)) throw new StoryError(415, { error: 'bad_body' });
      if (p.n !== u.etags.length) throw new StoryError(409, { error: 'out_of_order' });
      const last = p.n === u.parts - 1;
      const expected = last ? u.bytes - CHUNK_BYTES * (u.parts - 1) : CHUNK_BYTES;
      if (body.length !== expected) throw new StoryError(400, { error: 'bad_size' });
      // MP4 files start with an `ftyp` box.
      if (p.n === 0 && body.subarray(4, 8).toString('latin1') !== 'ftyp') {
        uploads.delete(p.id);
        await storage.abortMultipart(u.key, u.storageId);
        throw new StoryError(422, { error: 'not_mp4', message: 'Please upload an MP4 video.' });
      }
      u.etags.push(await storage.putPart(u.key, u.storageId, p.n + 1, body));
      return { received: u.etags.length, parts: u.parts };
    }),
  );

  app.post(
    '/admin/story/uploads/:id/complete',
    pre,
    wrap(async (req) => {
      const { id } = parse(idParam, req.params);
      const u = uploads.get(id);
      if (!u) throw new StoryError(404, { error: 'not_found' });
      if (u.etags.length !== u.parts) throw new StoryError(409, { error: 'incomplete' });
      uploads.delete(id);
      await storage.completeMultipart(u.key, u.storageId, u.etags);
      if (u.target === 'full' || u.target === 'film') {
        const film = u.target === 'film';
        const { settings } = await readStorySettings(db);
        const old = film ? settings.filmId : settings.videoId;
        const value: StorySettings = film
          ? { ...settings, filmId: u.objectId, filmBytes: u.bytes }
          : { ...settings, videoId: u.objectId, videoBytes: u.bytes };
        await db
          .insert(siteSettings)
          .values({ key: STORY_KEY, value })
          .onConflictDoUpdate({
            target: siteSettings.key,
            set: { value, version: sql`${siteSettings.version} + 1`, updatedAt: new Date() },
          });
        if (old && old !== u.objectId) await storage.delete(clipKey(old));
        await audit(req, null, film ? 'upload_film' : 'upload_video');
      } else {
        await db
          .update(storyPages)
          .set({
            videoBytes: u.bytes,
            version: sql`${storyPages.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(storyPages.id, u.target));
        await audit(req, u.target, 'upload_clip');
      }
      return { ok: true };
    }),
  );
}
