import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { coupleSchema } from '@wedding/schema/avatar';
import { auditLog, avatars, gameSettings, guests, households } from '@wedding/schema/db';
import { readCouple, readWeddingMode } from '../game/data.js';

/** Admin: the couple's characters + wedding mode (ADR-0009). Behind requireAdmin. */
const slotParam = z.object({ slot: z.coerce.number().int().min(1).max(2) });
const settingsBody = z.object({ weddingMode: z.boolean() });

export function adminGameRoutes(app: FastifyInstance, db: NodePgDatabase): void {
  const pre = { preHandler: app.requireAdmin };
  const bad = (reply: FastifyReply, e: z.ZodError) => {
    const i = e.issues[0]!;
    return reply
      .code(400)
      .send({ error: 'invalid_request', message: `${i.path.join('.')}: ${i.message}` });
  };

  const pendingCount = async () => {
    const [r] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(avatars)
      .where(and(isNotNull(avatars.guestId), eq(avatars.messageStatus, 'pending')));
    return r?.n ?? 0;
  };

  app.get('/admin/game', pre, async () => ({
    couple: await readCouple(db),
    weddingMode: await readWeddingMode(db),
    pendingMessages: await pendingCount(),
  }));

  /** Guests' congrats messages for moderation (pending first). */
  app.get('/admin/game/messages', pre, async () => {
    const rows = await db
      .select({
        id: avatars.id,
        firstName: guests.firstName,
        household: households.label,
        message: avatars.message,
        status: avatars.messageStatus,
        updatedAt: avatars.updatedAt,
      })
      .from(avatars)
      .innerJoin(guests, eq(guests.id, avatars.guestId))
      .innerJoin(households, eq(households.id, guests.householdId))
      .where(isNotNull(avatars.message))
      .orderBy(sql`(${avatars.messageStatus} = 'pending') desc`, desc(avatars.updatedAt));
    return { messages: rows };
  });

  app.post('/admin/game/messages/:id', pre, async (req, reply) => {
    const p = z.object({ id: z.uuid() }).safeParse(req.params);
    if (!p.success) return bad(reply, p.error);
    const b = z.object({ status: z.enum(['approved', 'hidden']) }).safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    const done = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(avatars)
        .set({ messageStatus: b.data.status, updatedAt: new Date() })
        .where(
          and(eq(avatars.id, p.data.id), isNotNull(avatars.guestId), isNotNull(avatars.message)),
        )
        .returning({ id: avatars.id });
      if (!row) return false;
      await tx.insert(auditLog).values({
        actorType: 'admin',
        actorId: String(req.admin?.githubUserId ?? ''),
        entity: 'guest_message',
        entityId: row.id,
        action: b.data.status === 'approved' ? 'approve' : 'hide',
        requestId: req.id,
      });
      return true;
    });
    if (!done) return reply.code(404).send({ error: 'not_found' });
    return { id: p.data.id, status: b.data.status, pendingMessages: await pendingCount() };
  });

  app.put('/admin/game/couple/:slot', pre, async (req: FastifyRequest, reply) => {
    const p = slotParam.safeParse(req.params);
    if (!p.success) return bad(reply, p.error);
    const b = coupleSchema.safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    const { slot } = p.data;
    const v = b.data;
    await db.transaction(async (tx) => {
      await tx
        .insert(avatars)
        .values({
          coupleSlot: slot,
          displayName: v.name,
          look: v.look,
          weddingOutfit: v.weddingOutfit,
          message: v.message || null,
        })
        .onConflictDoUpdate({
          target: avatars.coupleSlot,
          targetWhere: sql`${avatars.coupleSlot} is not null`,
          set: {
            displayName: v.name,
            look: v.look,
            weddingOutfit: v.weddingOutfit,
            message: v.message || null,
            version: sql`${avatars.version} + 1`,
            updatedAt: new Date(),
          },
        });
      await tx.insert(auditLog).values({
        actorType: 'admin',
        actorId: String(req.admin?.githubUserId ?? ''),
        entity: 'couple_avatar',
        entityId: String(slot),
        action: 'save',
        requestId: req.id,
      });
    });
    return { couple: await readCouple(db) };
  });

  app.put('/admin/game/settings', pre, async (req, reply) => {
    const b = settingsBody.safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    await db.transaction(async (tx) => {
      await tx
        .insert(gameSettings)
        .values({ key: 'weddingMode', value: b.data.weddingMode })
        .onConflictDoUpdate({
          target: gameSettings.key,
          set: { value: b.data.weddingMode, updatedAt: new Date() },
        });
      await tx.insert(auditLog).values({
        actorType: 'admin',
        actorId: String(req.admin?.githubUserId ?? ''),
        entity: 'game_settings',
        entityId: 'weddingMode',
        action: b.data.weddingMode ? 'enable' : 'disable',
        requestId: req.id,
      });
    });
    return { weddingMode: b.data.weddingMode };
  });
}
