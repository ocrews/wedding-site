import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { auditLog, contentItems, contentSections } from '@wedding/schema/db';
import {
  importSchema,
  MODULE_KEYS,
  MODULES,
  moduleOf,
  parseItem,
  SECTION_KEYS,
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
const keyParam = z.object({ key: z.enum(MODULE_KEYS as [string, ...string[]]) });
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
const sectionBody = z
  .object({
    status: z.enum(['draft', 'published']).optional(),
    /** Heading/tab label; empty resets to the default. */
    label: z.string().trim().max(40).nullable().optional(),
  })
  .refine((b) => b.status !== undefined || b.label !== undefined, 'nothing to change');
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

/** Make sure a module has its row, starting in the registry's default state. */
async function ensureSection(tx: Tx, key: string) {
  const on = moduleOf(key)?.on ?? true;
  await tx
    .insert(contentSections)
    .values({ key, status: on ? 'published' : 'draft', publishedAt: on ? new Date() : null })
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

/**
 * Every page module in scroll order (admin order, else the registry's), with its items.
 * `publishedOnly` (guests): hidden modules and empty item modules are left out; RSVP always shows.
 */
export async function readContent(db: Db | Tx, publishedOnly: boolean) {
  const rows = await db.select().from(contentSections);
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
  const modules = MODULES.map((m, i) => {
    const row = rows.find((x) => x.key === m.key);
    return {
      key: m.key,
      label: row?.label || m.label,
      kind: m.kind,
      required: 'required' in m,
      status: 'required' in m ? 'published' : (row?.status ?? (m.on ? 'published' : 'draft')),
      order: row?.sortOrder ?? i,
      fallback: i,
      items: items.filter((it) => it.sectionKey === m.key).map(({ sectionKey: _, ...it }) => it),
    };
  });
  modules.sort((a, b) => a.order - b.order || a.fallback - b.fallback);
  return modules
    .map(({ order: _o, fallback: _f, ...m }) => m)
    .filter(
      (m) =>
        !publishedOnly ||
        m.required ||
        (m.status === 'published' && (m.kind === 'widget' || m.items.length > 0)),
    );
}

/** Is a widget module switched on for guests? */
export async function moduleOn(db: Db, key: string) {
  const m = moduleOf(key);
  if (!m) return false;
  if ('required' in m) return true;
  const [row] = await db
    .select({ status: contentSections.status })
    .from(contentSections)
    .where(eq(contentSections.key, key));
  return (row?.status ?? (m.on ? 'published' : 'draft')) === 'published';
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

  /** Show/hide a module or change its label. */
  app.patch(
    '/admin/content/sections/:key',
    pre,
    handle(async (req) => {
      const { key } = parse(keyParam, req.params);
      const { status, label } = parse(sectionBody, req.body);
      if (status === 'draft' && moduleOf(key) && 'required' in moduleOf(key)!)
        throw new HttpError(422, { error: 'required', message: 'This module can’t be hidden.' });
      await db.transaction(async (tx) => {
        await ensureSection(tx, key);
        await tx
          .update(contentSections)
          .set({
            ...(status ? { status, publishedAt: status === 'published' ? new Date() : null } : {}),
            ...(label !== undefined ? { label: label || null } : {}),
            updatedAt: new Date(),
          })
          .where(eq(contentSections.key, key));
        await audit(
          tx,
          req,
          key,
          status ? (status === 'published' ? 'publish' : 'unpublish') : 'relabel',
          label !== undefined ? { label: label || null } : undefined,
        );
      });
      const [m] = (await readContent(db, false)).filter((x) => x.key === key);
      return { key, status: m!.status, label: m!.label };
    }),
  );

  /** Move a module up or down the page (rewrites every module's position). */
  app.post(
    '/admin/content/sections/:key/move',
    pre,
    handle(async (req) => {
      const { key } = parse(keyParam, req.params);
      const { direction } = parse(moveBody, req.body);
      return db.transaction(async (tx) => {
        await tx.execute(sql`lock table content_sections in share row exclusive mode`);
        const keys: string[] = (await readContent(tx, false)).map((m) => m.key);
        const i = keys.indexOf(key);
        const j = direction === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= keys.length) return { moved: false, order: keys };
        [keys[i], keys[j]] = [keys[j]!, keys[i]!];
        for (const [n, k] of keys.entries()) {
          await ensureSection(tx, k);
          await tx.update(contentSections).set({ sortOrder: n }).where(eq(contentSections.key, k));
        }
        await audit(tx, req, key, `move_${direction}`);
        return { moved: true, order: keys };
      });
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
