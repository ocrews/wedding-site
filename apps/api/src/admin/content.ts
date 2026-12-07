import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { auditLog, contentItems, contentSections } from '@wedding/schema/db';
import {
  importSchema,
  parseItem,
  SECTION_KEYS,
  SECTIONS,
  sectionAllows,
} from '@wedding/schema/content';

/**
 * Admin content editor API (Spec 0001, ADR-0008). Behind `requireAdmin`; writes same-origin.
 * Bodies are validated per item type; every change is audited.
 */
type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

const idParam = z.object({ id: z.uuid() });
const keyParam = z.object({ key: z.enum(SECTION_KEYS as [string, ...string[]]) });
const createBody = z.object({
  sectionKey: z.string(),
  type: z.string(),
  body: z.record(z.string(), z.unknown()),
});
const patchBody = z.object({
  version: z.number().int().positive(),
  body: z.record(z.string(), z.unknown()),
});
const moveBody = z.object({ direction: z.enum(['up', 'down']) });
const sectionBody = z.object({ status: z.enum(['draft', 'published']) });
const importBody = z.object({ json: z.string().max(200_000), replace: z.boolean().default(false) });

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) {
    const i = r.error.issues[0]!;
    throw new HttpError(400, {
      error: 'invalid_request',
      message: `${i.path.join('.')}: ${i.message}`,
    });
  }
  return r.data;
}

function validItem(sectionKey: string, type: string, body: unknown) {
  if (!sectionAllows(sectionKey, type)) {
    throw new HttpError(422, {
      error: 'wrong_section',
      message: `"${type}" doesn't belong in ${sectionKey}`,
    });
  }
  const r = parseItem(type, body);
  if (!r.ok) throw new HttpError(422, { error: 'invalid_item', message: r.message });
  return r.body;
}

async function ensureSection(tx: Tx, key: string) {
  await tx
    .insert(contentSections)
    .values({ key, status: 'published', publishedAt: new Date() })
    .onConflictDoNothing();
}

async function nextSort(tx: Tx, key: string) {
  const [{ n } = { n: 0 }] = await tx
    .select({ n: sql<number>`coalesce(max(${contentItems.sortOrder}), -1)::int + 1` })
    .from(contentItems)
    .where(eq(contentItems.sectionKey, key));
  return n;
}

const audit = (
  tx: Tx,
  req: FastifyRequest,
  entityId: string | null,
  action: string,
  after?: unknown,
) =>
  tx.insert(auditLog).values({
    actorType: 'admin',
    actorId: String(req.admin?.githubUserId ?? ''),
    entity: 'content',
    entityId,
    action,
    after: after ?? null,
    requestId: req.id,
  });

/** All sections in scroll order with their items; `publishedOnly` for guests. */
export async function readContent(db: Db | Tx, publishedOnly: boolean) {
  const sections = await db.select().from(contentSections);
  const items = await db
    .select({
      id: contentItems.id,
      sectionKey: contentItems.sectionKey,
      type: contentItems.type,
      body: contentItems.body,
      version: contentItems.version,
    })
    .from(contentItems)
    .where(inArray(contentItems.sectionKey, SECTION_KEYS))
    .orderBy(asc(contentItems.sortOrder), asc(contentItems.updatedAt));
  return SECTIONS.map((s) => {
    const row = sections.find((x) => x.key === s.key);
    return {
      key: s.key,
      label: s.label,
      status: row?.status ?? 'published',
      items: items.filter((i) => i.sectionKey === s.key).map(({ sectionKey: _, ...i }) => i),
    };
  }).filter((s) => !publishedOnly || (s.status === 'published' && s.items.length > 0));
}

export function contentRoutes(app: FastifyInstance, db: Db): void {
  const handle =
    (fn: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) =>
    async (req: FastifyRequest, reply: FastifyReply) => {
      try {
        return await fn(req, reply);
      } catch (err) {
        if (err instanceof HttpError) return reply.code(err.status).send(err.body);
        throw err;
      }
    };
  const pre = { preHandler: app.requireAdmin };

  app.get(
    '/admin/content',
    pre,
    handle(async () => ({ sections: await readContent(db, false) })),
  );

  app.post(
    '/admin/content/items',
    pre,
    handle(async (req, reply) => {
      const { sectionKey, type, body } = parse(createBody, req.body);
      const clean = validItem(sectionKey, type, body);
      const row = await db.transaction(async (tx) => {
        await ensureSection(tx, sectionKey);
        const [r] = await tx
          .insert(contentItems)
          .values({
            sectionKey,
            type,
            visibility: 'household',
            body: clean,
            sortOrder: await nextSort(tx, sectionKey),
          })
          .returning({ id: contentItems.id });
        await audit(tx, req, r!.id, 'create', { sectionKey, type });
        return r;
      });
      return reply.code(201).send(row);
    }),
  );

  app.patch(
    '/admin/content/items/:id',
    pre,
    handle(async (req) => {
      const { id } = parse(idParam, req.params);
      const { version, body } = parse(patchBody, req.body);
      return db.transaction(async (tx) => {
        const [cur] = await tx
          .select()
          .from(contentItems)
          .where(eq(contentItems.id, id))
          .for('update');
        if (!cur) throw new HttpError(404, { error: 'not_found' });
        if (cur.version !== version)
          throw new HttpError(409, { error: 'stale', message: 'Changed elsewhere; reload.' });
        const clean = validItem(cur.sectionKey, cur.type, body);
        const [r] = await tx
          .update(contentItems)
          .set({ body: clean, version: version + 1, updatedAt: new Date() })
          .where(eq(contentItems.id, id))
          .returning({ id: contentItems.id, version: contentItems.version });
        await audit(tx, req, id, 'update');
        return r;
      });
    }),
  );

  app.delete(
    '/admin/content/items/:id',
    pre,
    handle(async (req, reply) => {
      const { id } = parse(idParam, req.params);
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(contentItems)
          .where(eq(contentItems.id, id))
          .returning({ type: contentItems.type });
        if (!gone) throw new HttpError(404, { error: 'not_found' });
        await audit(tx, req, id, 'delete', gone);
      });
      return reply.code(204).send();
    }),
  );

  app.post(
    '/admin/content/items/:id/move',
    pre,
    handle(async (req) => {
      const { id } = parse(idParam, req.params);
      const { direction } = parse(moveBody, req.body);
      return db.transaction(async (tx) => {
        const [cur] = await tx
          .select()
          .from(contentItems)
          .where(eq(contentItems.id, id))
          .for('update');
        if (!cur) throw new HttpError(404, { error: 'not_found' });
        const siblings = await tx
          .select({ id: contentItems.id })
          .from(contentItems)
          .where(eq(contentItems.sectionKey, cur.sectionKey))
          .orderBy(asc(contentItems.sortOrder), asc(contentItems.updatedAt))
          .for('update');
        const ids = siblings.map((s) => s.id);
        const i = ids.indexOf(id);
        const j = direction === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= ids.length) return { moved: false };
        [ids[i], ids[j]] = [ids[j]!, ids[i]!];
        for (const [n, itemId] of ids.entries()) {
          await tx.update(contentItems).set({ sortOrder: n }).where(eq(contentItems.id, itemId));
        }
        return { moved: true };
      });
    }),
  );

  app.patch(
    '/admin/content/sections/:key',
    pre,
    handle(async (req) => {
      const { key } = parse(keyParam, req.params);
      const { status } = parse(sectionBody, req.body);
      await db.transaction(async (tx) => {
        await ensureSection(tx, key);
        await tx
          .update(contentSections)
          .set({
            status,
            publishedAt: status === 'published' ? new Date() : null,
            updatedAt: new Date(),
          })
          .where(eq(contentSections.key, key));
        await audit(tx, req, key, status === 'published' ? 'publish' : 'unpublish');
      });
      return { key, status };
    }),
  );

  /** Bulk import (JSON). Validates everything first; `replace` clears the listed sections. */
  app.post(
    '/admin/content/import',
    { ...pre, bodyLimit: 256 * 1024 },
    handle(async (req) => {
      const { json, replace } = parse(importBody, req.body);
      let raw: unknown;
      try {
        raw = JSON.parse(json);
      } catch {
        throw new HttpError(422, { error: 'invalid_json', message: 'That isn’t valid JSON.' });
      }
      const { sections } = parse(importSchema, raw);
      const rows: { sectionKey: string; type: string; body: Record<string, unknown> }[] = [];
      for (const [sectionKey, items] of Object.entries(sections)) {
        for (const [i, item] of items.entries()) {
          const { type, ...body } = item as { type?: unknown };
          try {
            rows.push({
              sectionKey,
              type: String(type),
              body: validItem(sectionKey, String(type), body),
            });
          } catch (e) {
            if (e instanceof HttpError) {
              throw new HttpError(422, {
                error: 'invalid_item',
                message: `${sectionKey}[${i}]: ${String(e.body.message)}`,
              });
            }
            throw e;
          }
        }
      }
      const keys = Object.keys(sections);
      await db.transaction(async (tx) => {
        if (replace && keys.length)
          await tx.delete(contentItems).where(inArray(contentItems.sectionKey, keys));
        for (const key of keys) await ensureSection(tx, key);
        const start = new Map<string, number>();
        for (const key of keys) start.set(key, await nextSort(tx, key));
        for (const r of rows) {
          const n = start.get(r.sectionKey)!;
          start.set(r.sectionKey, n + 1);
          await tx.insert(contentItems).values({ ...r, visibility: 'household', sortOrder: n });
        }
        await audit(tx, req, null, replace ? 'import_replace' : 'import', {
          items: rows.length,
          sections: keys,
        });
      });
      return { imported: rows.length, sections: keys, replaced: replace };
    }),
  );
}
