import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { siteSettingsSchema } from '@wedding/schema/content';
import { auditLog, siteSettings } from '@wedding/schema/db';
import { readSite, readSongsAdmin, setSongStatus, SITE_KEY } from './data.js';

/** Admin: site settings (theme, countdown date, hero lines) and song request moderation. */
export function adminSiteRoutes(app: FastifyInstance, db: NodePgDatabase): void {
  const pre = { preHandler: app.requireAdmin };
  const bad = (reply: FastifyReply, e: z.ZodError) => {
    const i = e.issues[0]!;
    return reply
      .code(400)
      .send({ error: 'invalid_request', message: `${i.path.join('.') || 'body'}: ${i.message}` });
  };
  const audit = (req: FastifyRequest, entity: string, entityId: string, action: string) => ({
    actorType: 'admin' as const,
    actorId: String(req.admin?.githubUserId ?? ''),
    entity,
    entityId,
    action,
    requestId: req.id,
  });

  app.get('/admin/site', pre, async () => readSite(db));

  /** Replace the settings; `version` guards against overwriting someone else's save. */
  app.put('/admin/site', pre, async (req, reply) => {
    const b = z
      .object({ version: z.number().int().min(0), settings: siteSettingsSchema })
      .safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    const { version, settings } = b.data;
    const saved = await db.transaction(async (tx) => {
      const r =
        version === 0
          ? await tx
              .insert(siteSettings)
              .values({ key: SITE_KEY, value: settings })
              .onConflictDoNothing()
              .returning({ version: siteSettings.version })
          : await tx
              .update(siteSettings)
              .set({ value: settings, version: version + 1, updatedAt: new Date() })
              .where(
                sql`${siteSettings.key} = ${SITE_KEY} and ${siteSettings.version} = ${version}`,
              )
              .returning({ version: siteSettings.version });
      if (!r.length) return null;
      await tx.insert(auditLog).values(audit(req, 'site', SITE_KEY, 'update'));
      return r[0]!.version;
    });
    if (saved === null)
      return reply.code(409).send({ error: 'stale', message: 'Changed elsewhere; reload.' });
    return { settings, version: saved };
  });

  app.get('/admin/songs', pre, async () => ({ songs: await readSongsAdmin(db) }));

  /** Approve or hide a song for everyone who requested it (and future requests of it). */
  app.post('/admin/songs/status', pre, async (req, reply) => {
    const b = z
      .object({ key: z.string().min(3).max(402), status: z.enum(['approved', 'hidden']) })
      .safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    const n = await db.transaction(async (tx) => {
      const changed = await setSongStatus(tx, b.data.key, b.data.status);
      if (changed)
        await tx
          .insert(auditLog)
          .values(
            audit(req, 'song', b.data.key, b.data.status === 'approved' ? 'approve' : 'hide'),
          );
      return changed;
    });
    if (!n) return reply.code(404).send({ error: 'not_found' });
    return { key: b.data.key, status: b.data.status };
  });
}
