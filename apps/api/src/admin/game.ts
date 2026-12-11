import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { coupleSchema, ghostsSchema } from '@wedding/schema/avatar';
import {
  auditLog,
  avatars,
  gameScores,
  gameSettings,
  guests,
  households,
  triviaQuestions,
} from '@wedding/schema/db';
import { FUN_HINT_MAX, GAME_IDS, petsSchema, TRIVIA_MAX, triviaSchema } from '@wedding/schema/game';
import { readBoards } from '../game/play.js';
import { readCouple, readFunHint, readGhosts, readPets, readWeddingMode } from '../game/data.js';

/** Admin: the couple's characters + wedding mode (ADR-0009). Behind requireAdmin. */
const slotParam = z.object({ slot: z.coerce.number().int().min(1).max(2) });
const settingsBody = z
  .object({
    weddingMode: z.boolean().optional(),
    funHint: z.string().trim().min(1).max(FUN_HINT_MAX).optional(),
  })
  .refine((b) => b.weddingMode !== undefined || b.funHint !== undefined, 'nothing to change');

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
    funHint: await readFunHint(db),
    ghosts: await readGhosts(db),
    pets: await readPets(db),
    pendingMessages: await pendingCount(),
  }));

  /** The pets' names and sayings. */
  app.put('/admin/game/pets', pre, async (req, reply) => {
    const b = z.object({ pets: petsSchema }).safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    await db.transaction(async (tx) => {
      await tx
        .insert(gameSettings)
        .values({ key: 'pets', value: b.data.pets })
        .onConflictDoUpdate({
          target: gameSettings.key,
          set: { value: b.data.pets, updatedAt: new Date() },
        });
      await tx.insert(auditLog).values({
        actorType: 'admin',
        actorId: req.admin?.actor ?? '',
        entity: 'game_settings',
        entityId: 'pets',
        action: 'update',
        requestId: req.id,
      });
    });
    return { pets: await readPets(db) };
  });

  /** The two ghosts: names, details and sayings (real names only ever in the database). */
  app.put('/admin/game/ghosts', pre, async (req, reply) => {
    const b = z.object({ ghosts: ghostsSchema }).safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    await db.transaction(async (tx) => {
      await tx
        .insert(gameSettings)
        .values({ key: 'ghosts', value: b.data.ghosts })
        .onConflictDoUpdate({
          target: gameSettings.key,
          set: { value: b.data.ghosts, updatedAt: new Date() },
        });
      await tx.insert(auditLog).values({
        actorType: 'admin',
        actorId: req.admin?.actor ?? '',
        entity: 'game_settings',
        entityId: 'ghosts',
        action: 'update',
        requestId: req.id,
      });
    });
    return { ghosts: await readGhosts(db) };
  });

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
        actorId: req.admin?.actor ?? '',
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
        actorId: req.admin?.actor ?? '',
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
    const changes = Object.entries(b.data).filter(([, v]) => v !== undefined);
    await db.transaction(async (tx) => {
      for (const [key, value] of changes) {
        await tx
          .insert(gameSettings)
          .values({ key, value })
          .onConflictDoUpdate({ target: gameSettings.key, set: { value, updatedAt: new Date() } });
        await tx.insert(auditLog).values({
          actorType: 'admin',
          actorId: req.admin?.actor ?? '',
          entity: 'game_settings',
          entityId: key,
          action: key === 'weddingMode' ? (value ? 'enable' : 'disable') : 'update',
          requestId: req.id,
        });
      }
    });
    return { weddingMode: await readWeddingMode(db), funHint: await readFunHint(db) };
  });

  const audit = (
    req: FastifyRequest,
    tx: Pick<NodePgDatabase, 'insert'>,
    entity: string,
    entityId: string,
    action: string,
  ) =>
    tx.insert(auditLog).values({
      actorType: 'admin',
      actorId: req.admin?.actor ?? '',
      entity,
      entityId,
      action,
      requestId: req.id,
    });

  // ------------------------------------------------------------ trivia (G4)
  const listTrivia = () =>
    db
      .select()
      .from(triviaQuestions)
      .orderBy(asc(triviaQuestions.sort), asc(triviaQuestions.createdAt));
  const idParam = z.object({ id: z.uuid() });
  const checkAnswer = (reply: FastifyReply, v: { choices: string[]; answer: number }) =>
    v.answer >= v.choices.length
      ? reply.code(400).send({
          error: 'invalid_request',
          message: 'The right answer must be one of the choices.',
        })
      : null;

  app.get('/admin/game/trivia', pre, async () => ({ questions: await listTrivia() }));

  app.post('/admin/game/trivia', pre, async (req, reply) => {
    const b = triviaSchema.safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    if (checkAnswer(reply, b.data)) return reply;
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(triviaQuestions);
    if (n >= 50)
      return reply.code(409).send({ error: 'too_many', message: 'That’s plenty of questions!' });
    await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(triviaQuestions)
        .values({ ...b.data, sort: n })
        .returning({ id: triviaQuestions.id });
      await audit(req, tx, 'trivia', row!.id, 'create');
    });
    return reply.code(201).send({ questions: await listTrivia() });
  });

  app.put('/admin/game/trivia/:id', pre, async (req, reply) => {
    const p = idParam.safeParse(req.params);
    if (!p.success) return bad(reply, p.error);
    const b = triviaSchema.extend({ sort: z.number().int().min(0).max(1000) }).safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    if (checkAnswer(reply, b.data)) return reply;
    const ok = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(triviaQuestions)
        .set({ ...b.data, updatedAt: new Date() })
        .where(eq(triviaQuestions.id, p.data.id))
        .returning({ id: triviaQuestions.id });
      if (row) await audit(req, tx, 'trivia', row.id, 'update');
      return !!row;
    });
    if (!ok) return reply.code(404).send({ error: 'not_found' });
    return { questions: await listTrivia() };
  });

  app.delete('/admin/game/trivia/:id', pre, async (req, reply) => {
    const p = idParam.safeParse(req.params);
    if (!p.success) return bad(reply, p.error);
    await db.transaction(async (tx) => {
      const [row] = await tx
        .delete(triviaQuestions)
        .where(eq(triviaQuestions.id, p.data.id))
        .returning({ id: triviaQuestions.id });
      if (row) await audit(req, tx, 'trivia', row.id, 'delete');
    });
    return { questions: await listTrivia() };
  });

  // ------------------------------------------------------------ leaderboards (G4)
  app.get('/admin/game/leaderboard', pre, async () => ({
    boards: await readBoards(db),
    triviaMax: TRIVIA_MAX,
  }));

  /** Clear one game's scores (e.g. after testing). Unlocks are kept. */
  app.post('/admin/game/scores/reset', pre, async (req, reply) => {
    const b = z.object({ game: z.enum(GAME_IDS as [string, ...string[]]) }).safeParse(req.body);
    if (!b.success) return bad(reply, b.error);
    await db.transaction(async (tx) => {
      await tx.delete(gameScores).where(eq(gameScores.game, b.data.game));
      await audit(req, tx, 'game_scores', b.data.game, 'reset');
    });
    return { boards: await readBoards(db) };
  });
}
