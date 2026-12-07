import { and, desc, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { auditLog, households, tickets } from '@wedding/schema/db';

/** Admin → Tickets: guests' "Report a problem" submissions. Behind requireAdmin. */
export function adminTicketRoutes(app: FastifyInstance, db: NodePgDatabase): void {
  const pre = { preHandler: app.requireAdmin };
  const openCount = async () => {
    const [r] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(tickets)
      .where(eq(tickets.status, 'open'));
    return r?.n ?? 0;
  };

  app.get('/admin/tickets', pre, async () => {
    const rows = await db
      .select({
        id: tickets.id,
        household: households.label,
        category: tickets.category,
        description: tickets.description,
        context: tickets.context,
        status: tickets.status,
        adminNote: tickets.adminNote,
        createdAt: tickets.createdAt,
        resolvedAt: tickets.resolvedAt,
      })
      .from(tickets)
      .innerJoin(households, eq(households.id, tickets.householdId))
      .orderBy(sql`(${tickets.status} = 'open') desc`, desc(tickets.createdAt))
      .limit(500);
    return { tickets: rows, open: await openCount() };
  });

  app.patch('/admin/tickets/:id', pre, async (req, reply) => {
    const p = z.object({ id: z.uuid() }).safeParse(req.params);
    const b = z
      .object({
        status: z.enum(['open', 'resolved']).optional(),
        adminNote: z.string().trim().max(2000).nullable().optional(),
      })
      .safeParse(req.body);
    if (!p.success || !b.success) return reply.code(400).send({ error: 'invalid_request' });
    const set = {
      ...(b.data.status && {
        status: b.data.status,
        resolvedAt: b.data.status === 'resolved' ? new Date() : null,
      }),
      ...(b.data.adminNote !== undefined && { adminNote: b.data.adminNote || null }),
    };
    if (Object.keys(set).length === 0) return reply.code(400).send({ error: 'nothing_to_change' });
    const ok = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(tickets)
        .set(set)
        .where(and(eq(tickets.id, p.data.id)))
        .returning({ id: tickets.id });
      if (!row) return false;
      await tx.insert(auditLog).values({
        actorType: 'admin',
        actorId: String(req.admin?.githubUserId ?? ''),
        entity: 'ticket',
        entityId: row.id,
        action: b.data.status ?? 'note',
        requestId: req.id,
      });
      return true;
    });
    if (!ok) return reply.code(404).send({ error: 'not_found' });
    return { ok: true, open: await openCount() };
  });
}
