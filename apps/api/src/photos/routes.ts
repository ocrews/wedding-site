import { randomUUID } from 'node:crypto';
import { and, count, desc, eq, gt, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { auditLog, households, photos } from '@wedding/schema/db';
import { moduleOn } from '../admin/content.js';
import { ImageError, MAX_UPLOAD_BYTES, processImage } from './image.js';
import { type PhotoStorage, photoKey } from './storage.js';

/**
 * Photo wall (ADR-0013). Guests: list/view approved photos (+ their own household's pending
 * ones), upload (pending until approved), delete their own. Admin: upload (approved at once),
 * approve / hide / edit / delete. Every image response is household- or admin-gated and
 * `private, no-store`; bytes come from storage through the API, never from a public URL.
 */
export const DAILY_UPLOADS = 20;
export const LINE_SIZE = 7;
const PAGE = 60;

type Db = NodePgDatabase;
type Authed = (
  fn: (s: { householdId: string }, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
) => (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

export class PhotoError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

const idParams = z.object({ id: z.uuid(), size: z.enum(['full', 'thumb']).optional() });
const caption = z
  .string()
  .trim()
  .max(140)
  .optional()
  .transform((v) => v || null);

/** Accept raw image bodies (one photo per request) as a Buffer, on this scope only. */
function imageBodies(app: FastifyInstance) {
  app.addContentTypeParser(
    /^image\//,
    { parseAs: 'buffer', bodyLimit: MAX_UPLOAD_BYTES },
    (_req, body, done) => done(null, body),
  );
}

async function store(storage: PhotoStorage, body: unknown) {
  if (!Buffer.isBuffer(body) || body.length === 0)
    throw new PhotoError(415, { error: 'not_an_image', message: 'Choose a photo to upload.' });
  let img;
  try {
    img = await processImage(body);
  } catch (e) {
    if (e instanceof ImageError)
      throw new PhotoError(422, { error: 'bad_image', message: e.message });
    throw e;
  }
  const id = randomUUID();
  await storage.put(photoKey(id, 'full'), img.full, 'image/webp');
  await storage.put(photoKey(id, 'thumb'), img.thumb, 'image/webp');
  return { id, width: img.width, height: img.height, bytes: img.full.length };
}

async function removeObjects(storage: PhotoStorage, id: string) {
  await storage.delete(photoKey(id, 'thumb'));
  await storage.delete(photoKey(id, 'full'));
}

async function sendImage(
  storage: PhotoStorage,
  reply: FastifyReply,
  id: string,
  size: 'full' | 'thumb',
) {
  const bytes = await storage.get(photoKey(id, size));
  if (!bytes) throw new PhotoError(404, { error: 'not_found' });
  return reply
    .header('cache-control', 'private, no-store')
    .header('content-type', 'image/webp')
    .header('x-content-type-options', 'nosniff')
    .header('content-disposition', 'inline')
    .send(bytes);
}

const view = (p: typeof photos.$inferSelect, householdId: string) => ({
  id: p.id,
  credit: p.credit,
  caption: p.caption,
  width: p.width,
  height: p.height,
  mine: p.householdId === householdId,
  ...(p.householdId === householdId ? { status: p.status } : {}),
});

export function photoGuestRoutes(
  scope: FastifyInstance,
  db: Db,
  storage: PhotoStorage,
  authed: Authed,
): void {
  imageBodies(scope);
  /** `wallOnly`: off while the Photo wall module is hidden (the clothesline and images aren't). */
  const guard = (
    fn: (s: { householdId: string }, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
    wallOnly = true,
  ) =>
    authed(async (s, req, reply) => {
      try {
        if (wallOnly && !(await moduleOn(db, 'photos')))
          throw new PhotoError(404, { error: 'not_found' });
        return await fn(s, req, reply);
      } catch (e) {
        if (e instanceof PhotoError) return reply.code(e.status).send(e.body);
        throw e;
      }
    });
  /** Approved photos, or this household's own (pending or approved). Never hidden ones. */
  const visible = (householdId: string) =>
    or(
      eq(photos.status, 'approved'),
      and(eq(photos.householdId, householdId), ne(photos.status, 'hidden')),
    );

  scope.get(
    '/guest/photos',
    guard(async (s, req) => {
      const q = z
        .object({ offset: z.coerce.number().int().min(0).max(10_000).default(0) })
        .safeParse(req.query);
      if (!q.success) throw new PhotoError(400, { error: 'invalid_request' });
      const rows = await db
        .select()
        .from(photos)
        .where(visible(s.householdId))
        .orderBy(desc(photos.createdAt), desc(photos.id))
        .limit(PAGE + 1)
        .offset(q.data.offset);
      const [{ waiting } = { waiting: 0 }] = await db
        .select({ waiting: count() })
        .from(photos)
        .where(and(eq(photos.householdId, s.householdId), eq(photos.status, 'pending')));
      return {
        photos: rows.slice(0, PAGE).map((p) => view(p, s.householdId)),
        next: rows.length > PAGE ? q.data.offset + PAGE : null,
        waiting,
      };
    }),
  );

  /** A handful of approved photos for the clothesline in the hero (random each visit). */
  scope.get(
    '/guest/photos/line',
    guard(async (s) => {
      const rows = await db
        .select()
        .from(photos)
        .where(eq(photos.status, 'approved'))
        .orderBy(sql`random()`)
        .limit(LINE_SIZE);
      return { photos: rows.map((p) => view(p, s.householdId)) };
    }, false),
  );

  scope.get(
    '/guest/photos/:id/:size',
    guard(async (s, req, reply) => {
      const p = idParams.safeParse(req.params);
      if (!p.success) throw new PhotoError(400, { error: 'invalid_request' });
      const [row] = await db
        .select({ id: photos.id })
        .from(photos)
        .where(and(eq(photos.id, p.data.id), visible(s.householdId)));
      if (!row) throw new PhotoError(404, { error: 'not_found' });
      return sendImage(storage, reply, row.id, p.data.size ?? 'thumb');
    }, false),
  );

  scope.post(
    '/guest/photos',
    { bodyLimit: MAX_UPLOAD_BYTES },
    guard(async (s, req, reply) => {
      const q = z.object({ caption }).safeParse(req.query);
      if (!q.success) throw new PhotoError(400, { error: 'invalid_request' });
      const [{ n } = { n: 0 }] = await db
        .select({ n: count() })
        .from(photos)
        .where(
          and(
            eq(photos.householdId, s.householdId),
            gt(photos.createdAt, sql`now() - interval '1 day'`),
          ),
        );
      if (n >= DAILY_UPLOADS)
        throw new PhotoError(429, {
          error: 'too_many',
          message: `That’s ${DAILY_UPLOADS} photos today. Add more tomorrow!`,
        });
      const [h] = await db
        .select({ greeting: households.greeting })
        .from(households)
        .where(eq(households.id, s.householdId));
      const obj = await store(storage, req.body);
      await db.insert(photos).values({
        ...obj,
        householdId: s.householdId,
        credit: (h?.greeting ?? 'A guest').slice(0, 80),
        caption: q.data.caption,
        status: 'pending',
      });
      req.log.info({ householdId: s.householdId, photoId: obj.id }, 'photo uploaded');
      return reply.code(201).send({ id: obj.id, status: 'pending' });
    }),
  );

  scope.delete(
    '/guest/photos/:id',
    guard(async (s, req, reply) => {
      const p = idParams.safeParse(req.params);
      if (!p.success) throw new PhotoError(400, { error: 'invalid_request' });
      const [gone] = await db
        .delete(photos)
        .where(and(eq(photos.id, p.data.id), eq(photos.householdId, s.householdId)))
        .returning({ id: photos.id });
      if (!gone) throw new PhotoError(404, { error: 'not_found' });
      await removeObjects(storage, gone.id);
      return reply.code(204).send();
    }),
  );
}

export function adminPhotoRoutes(app: FastifyInstance, db: Db, storage: PhotoStorage): void {
  imageBodies(app);
  const pre = { preHandler: app.requireAdmin };
  const wrap =
    (fn: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        return await fn(req, reply);
      } catch (e) {
        if (e instanceof PhotoError) return reply.code(e.status).send(e.body);
        throw e;
      }
    };
  const audit = (req: FastifyRequest, entityId: string, action: string) =>
    db.insert(auditLog).values({
      actorType: 'admin',
      actorId: req.admin?.actor ?? '',
      entity: 'photo',
      entityId,
      action,
      requestId: req.id,
    });

  app.get(
    '/admin/photos',
    pre,
    wrap(async () => {
      const rows = await db
        .select({ photo: photos, household: households.label })
        .from(photos)
        .leftJoin(households, eq(households.id, photos.householdId))
        .orderBy(sql`(${photos.status} = 'pending') desc`, desc(photos.createdAt));
      return {
        photos: rows.map(({ photo, household }) => ({
          id: photo.id,
          credit: photo.credit,
          caption: photo.caption,
          status: photo.status,
          width: photo.width,
          height: photo.height,
          household,
          createdAt: photo.createdAt,
        })),
      };
    }),
  );

  app.get(
    '/admin/photos/:id/:size',
    pre,
    wrap(async (req, reply) => {
      const p = idParams.safeParse(req.params);
      if (!p.success) throw new PhotoError(400, { error: 'invalid_request' });
      const [row] = await db.select({ id: photos.id }).from(photos).where(eq(photos.id, p.data.id));
      if (!row) throw new PhotoError(404, { error: 'not_found' });
      return sendImage(storage, reply, row.id, p.data.size ?? 'thumb');
    }),
  );

  /** The couple's own photos: approved as soon as they're uploaded. */
  app.post(
    '/admin/photos',
    { ...pre, bodyLimit: MAX_UPLOAD_BYTES },
    wrap(async (req, reply) => {
      const q = z
        .object({ caption, credit: z.string().trim().min(1).max(80).default('The couple') })
        .safeParse(req.query);
      if (!q.success) throw new PhotoError(400, { error: 'invalid_request' });
      const obj = await store(storage, req.body);
      await db.insert(photos).values({
        ...obj,
        householdId: null,
        credit: q.data.credit,
        caption: q.data.caption,
        status: 'approved',
        decidedAt: new Date(),
      });
      await audit(req, obj.id, 'upload');
      return reply.code(201).send({ id: obj.id, status: 'approved' });
    }),
  );

  app.patch(
    '/admin/photos/:id',
    pre,
    wrap(async (req) => {
      const p = idParams.safeParse(req.params);
      const b = z
        .object({
          status: z.enum(['approved', 'hidden']).optional(),
          caption: z.string().trim().max(140).nullable().optional(),
          credit: z.string().trim().min(1).max(80).optional(),
        })
        .safeParse(req.body);
      if (!p.success || !b.success) throw new PhotoError(400, { error: 'invalid_request' });
      const { status, caption: cap, credit } = b.data;
      const [row] = await db
        .update(photos)
        .set({
          ...(status ? { status, decidedAt: new Date() } : {}),
          ...(cap !== undefined ? { caption: cap || null } : {}),
          ...(credit ? { credit } : {}),
        })
        .where(eq(photos.id, p.data.id))
        .returning({ id: photos.id, status: photos.status });
      if (!row) throw new PhotoError(404, { error: 'not_found' });
      await audit(req, row.id, status ? (status === 'approved' ? 'approve' : 'hide') : 'edit');
      return row;
    }),
  );

  app.delete(
    '/admin/photos/:id',
    pre,
    wrap(async (req, reply) => {
      const p = idParams.safeParse(req.params);
      if (!p.success) throw new PhotoError(400, { error: 'invalid_request' });
      const [gone] = await db
        .delete(photos)
        .where(eq(photos.id, p.data.id))
        .returning({ id: photos.id });
      if (!gone) throw new PhotoError(404, { error: 'not_found' });
      await removeObjects(storage, gone.id);
      await audit(req, gone.id, 'delete');
      return reply.code(204).send();
    }),
  );
}

/** Delete the stored files of every photo a household uploaded (before the household goes). */
export async function removeHouseholdPhotos(db: Db, storage: PhotoStorage, householdId: string) {
  const rows = await db
    .select({ id: photos.id })
    .from(photos)
    .where(eq(photos.householdId, householdId));
  for (const r of rows) await removeObjects(storage, r.id);
}
