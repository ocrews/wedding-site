/**
 * G4 game API for guests (ADR-0009): scores, leaderboards, progress (quests, gnomes, the
 * mushroom), unlocks, and couple trivia. Every write is for a guest in the caller's household and
 * is validated against the shared lists in @wedding/schema/game.
 */
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type AvatarLook, wornItems } from '@wedding/schema/avatar';
import { storedLook } from './data.js';
export { storedLook };
import {
  BASE_ITEMS,
  CHICKEN_IDS,
  CHICKEN_MAX_MS,
  GAME_IDS,
  GAMES,
  GNOME_IDS,
  SITE_GNOME_ID,
  type GameId,
  type GameProgress,
  type QuestId,
  type QuestStep,
  type UnlockId,
  UNLOCK_IDS,
  progressBody,
  scoreBody,
  TRIVIA_MAX,
  lowerWins,
  unlockFor,
} from '@wedding/schema/game';
import {
  avatars,
  gameProgress,
  gameScores,
  guests,
  households,
  triviaQuestions,
} from '@wedding/schema/db';

export class PlayError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

type Authed = (
  fn: (s: { householdId: string }, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
) => (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

const guestParam = z.object({ guestId: z.uuid() });
/** Minimum seconds between two scores for the same game (no game is shorter than this). */
export const MIN_PLAY_S = 15;
export const BOARD_SIZE = 10;

const asArray = <T extends string>(v: unknown, allowed: readonly string[]): T[] =>
  Array.isArray(v) ? (v.filter((x) => typeof x === 'string' && allowed.includes(x)) as T[]) : [];

/** Progress for several guests at once (empty progress for guests who haven't played). */
export async function readProgress(
  db: NodePgDatabase,
  guestIds: string[],
): Promise<Map<string, GameProgress>> {
  const out = new Map<string, GameProgress>();
  for (const id of guestIds)
    out.set(id, { unlocked: [], gnomes: [], quests: {}, best: {}, chickens: [] });
  if (!guestIds.length) return out;
  const rows = await db.select().from(gameProgress).where(inArray(gameProgress.guestId, guestIds));
  for (const r of rows) {
    const p = out.get(r.guestId)!;
    p.unlocked = asArray<UnlockId>(r.unlocked, UNLOCK_IDS);
    p.gnomes = asArray<string>(r.gnomes, GNOME_IDS);
    p.chickens = asArray<string>(r.chickens, CHICKEN_IDS);
    const q = (r.quests ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(q))
      if (k in { lantern: 1, record: 1, apple: 1 } && [1, 2, 3].includes(v as number))
        p.quests[k as QuestId] = v as QuestStep;
  }
  const scores = await db
    .select({ guestId: gameScores.guestId, game: gameScores.game, best: gameScores.best })
    .from(gameScores)
    .where(inArray(gameScores.guestId, guestIds));
  for (const s of scores) out.get(s.guestId)!.best[s.game as GameId] = s.best;
  return out;
}

/** May the guest wear everything in this look (base items, or ones they earned)? */
export async function mayWear(db: NodePgDatabase, guestId: string, look: AvatarLook) {
  const earned = wornItems(look).filter((i) => !(i in BASE_ITEMS));
  if (!earned.length) return true;
  const p = (await readProgress(db, [guestId])).get(guestId)!;
  return earned.every((i) => p.unlocked.includes(i as UnlockId));
}

type Tx = Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

/** Load (locking) a guest's progress row inside a transaction, creating it if needed. */
async function lockProgress(tx: Tx, guestId: string) {
  await tx.insert(gameProgress).values({ guestId }).onConflictDoNothing();
  const [row] = await tx
    .select()
    .from(gameProgress)
    .where(eq(gameProgress.guestId, guestId))
    .for('update');
  return {
    unlocked: asArray<UnlockId>(row!.unlocked, UNLOCK_IDS),
    gnomes: asArray<string>(row!.gnomes, GNOME_IDS),
    quests: { ...((row!.quests ?? {}) as Record<string, QuestStep>) },
    chickens: asArray<string>(row!.chickens, CHICKEN_IDS),
    chickenMs: row!.chickenMs,
  };
}

async function grant(tx: Tx, guestId: string, from: string): Promise<UnlockId | null> {
  const id = unlockFor(from);
  if (!id) return null;
  const p = await lockProgress(tx, guestId);
  if (p.unlocked.includes(id)) return null;
  await tx
    .update(gameProgress)
    .set({ unlocked: [...p.unlocked, id], updatedAt: new Date() })
    .where(eq(gameProgress.guestId, guestId));
  return id;
}

/** Top scores per game: first name + look, best per guest, real households only. */
export async function readBoards(db: NodePgDatabase) {
  const boards: Record<string, { firstName: string; best: number; look: unknown }[]> = {};
  for (const game of GAME_IDS) {
    const rows = await db
      .select({ firstName: guests.firstName, best: gameScores.best, look: avatars.look })
      .from(gameScores)
      .innerJoin(guests, eq(guests.id, gameScores.guestId))
      .innerJoin(households, eq(households.id, guests.householdId))
      .leftJoin(avatars, eq(avatars.guestId, guests.id))
      .where(and(eq(gameScores.game, game), eq(households.isTest, false)))
      .orderBy(
        lowerWins(game) ? asc(gameScores.best) : desc(gameScores.best),
        asc(gameScores.updatedAt),
      )
      .limit(BOARD_SIZE);
    boards[game] = rows.map((r) => ({
      firstName: r.firstName,
      best: r.best,
      look: r.look ? storedLook(r.look) : null,
    }));
  }
  return boards;
}

export function playRoutes(scope: FastifyInstance, db: NodePgDatabase, authed: Authed): void {
  /** The guest, if they're in the caller's household. */
  const ownGuest = async (householdId: string, params: unknown) => {
    const p = guestParam.safeParse(params);
    if (!p.success) throw new PlayError(400, { error: 'invalid_request' });
    const [g] = await db
      .select({ id: guests.id })
      .from(guests)
      .where(and(eq(guests.id, p.data.guestId), eq(guests.householdId, householdId)));
    if (!g) throw new PlayError(404, { error: 'not_found' });
    return g.id;
  };

  const record = async (guestId: string, game: GameId, score: number, keepFirst = false) =>
    db.transaction(async (tx) => {
      const [prev] = await tx
        .select()
        .from(gameScores)
        .where(and(eq(gameScores.guestId, guestId), eq(gameScores.game, game)))
        .for('update');
      if (prev && Date.now() - prev.updatedAt.getTime() < MIN_PLAY_S * 1000)
        throw new PlayError(429, { error: 'too_fast', message: 'Catch your breath first!' });
      if (prev)
        await tx
          .update(gameScores)
          .set({
            best: keepFirst ? prev.best : Math.max(prev.best, score),
            plays: prev.plays + 1,
            updatedAt: new Date(),
          })
          .where(and(eq(gameScores.guestId, guestId), eq(gameScores.game, game)));
      else await tx.insert(gameScores).values({ guestId, game, best: score });
      const unlocked = await grant(tx, guestId, `game:${game}`);
      const best = keepFirst && prev ? prev.best : Math.max(prev?.best ?? 0, score);
      return { best, newBest: !prev || (!keepFirst && score > prev.best), unlocked };
    });

  const wrap = (fn: Parameters<Authed>[0]) =>
    authed(async (s, req, reply) => {
      try {
        return await fn(s, req, reply);
      } catch (e) {
        if (e instanceof PlayError) return reply.code(e.status).send(e.body);
        throw e;
      }
    });

  scope.post(
    '/guest/play/:guestId/score',
    wrap(async (s, req) => {
      const guestId = await ownGuest(s.householdId, req.params);
      const b = scoreBody.safeParse(req.body);
      if (!b.success) throw new PlayError(400, { error: 'invalid_request' });
      if (b.data.score > GAMES[b.data.game].max)
        throw new PlayError(400, { error: 'implausible_score' });
      const r = await record(guestId, b.data.game, b.data.score);
      return { ...r, progress: (await readProgress(db, [guestId])).get(guestId) };
    }),
  );

  scope.post(
    '/guest/play/:guestId/progress',
    wrap(async (s, req) => {
      const guestId = await ownGuest(s.householdId, req.params);
      const b = progressBody.safeParse(req.body);
      if (!b.success) throw new PlayError(400, { error: 'invalid_request' });
      const ev = b.data;
      const unlocked = await db.transaction(async (tx) => {
        const p = await lockProgress(tx, guestId);
        const save = (set: Partial<typeof gameProgress.$inferInsert>) =>
          tx
            .update(gameProgress)
            .set({ ...set, updatedAt: new Date() })
            .where(eq(gameProgress.guestId, guestId));
        if (ev.event === 'gnome') {
          if (p.gnomes.includes(ev.id)) return null;
          const gnomes = [...p.gnomes, ev.id];
          await save({ gnomes });
          return gnomes.length >= GNOME_IDS.length ? grant(tx, guestId, 'gnomes') : null;
        }
        if (ev.event === 'quest') {
          const cur = p.quests[ev.quest] ?? 0;
          if (ev.step <= cur) return null; // already there (idempotent)
          if (ev.step !== cur + 1) throw new PlayError(409, { error: 'quest_out_of_order' });
          await save({ quests: { ...p.quests, [ev.quest]: ev.step } });
          return ev.step === 3 ? grant(tx, guestId, `quest:${ev.quest}`) : null;
        }
        if (ev.event === 'chicken') {
          if (p.chickens.includes(ev.id)) return null; // already home (idempotent)
          const chickens = [...p.chickens, ev.id];
          const chickenMs = p.chickenMs + Math.min(ev.ms, CHICKEN_MAX_MS);
          await save({ chickens, chickenMs });
          if (chickens.length < CHICKEN_IDS.length) return null;
          // The whole flock is home: the time goes on the board (once) and the hat unlocks.
          await tx
            .insert(gameScores)
            .values({ guestId, game: 'chickens', best: Math.max(1, Math.round(chickenMs / 1000)) })
            .onConflictDoNothing();
          return grant(tx, guestId, 'game:chickens');
        }
        return grant(tx, guestId, 'mushroom');
      });
      return { unlocked, progress: (await readProgress(db, [guestId])).get(guestId) };
    }),
  );

  // The website's hidden gnome: credited to everyone in the household (the site doesn't know
  // which person is browsing). Returns whether it was new and who earned the gnome hat by it.
  scope.post(
    '/guest/play/site-gnome',
    wrap(async (s) => {
      const members = await db
        .select({ id: guests.id, firstName: guests.firstName })
        .from(guests)
        .where(eq(guests.householdId, s.householdId));
      let found = false;
      const unlocked: string[] = [];
      await db.transaction(async (tx) => {
        for (const m of members) {
          const p = await lockProgress(tx, m.id);
          if (p.gnomes.includes(SITE_GNOME_ID)) continue;
          found = true;
          const gnomes = [...p.gnomes, SITE_GNOME_ID];
          await tx
            .update(gameProgress)
            .set({ gnomes, updatedAt: new Date() })
            .where(eq(gameProgress.guestId, m.id));
          if (gnomes.length >= GNOME_IDS.length && (await grant(tx, m.id, 'gnomes')))
            unlocked.push(m.firstName);
        }
      });
      return { found, unlocked };
    }),
  );

  scope.get(
    '/guest/play/leaderboard',
    wrap(async () => ({ boards: await readBoards(db) })),
  );

  scope.get(
    '/guest/play/trivia',
    wrap(async () => ({
      questions: await db
        .select({
          id: triviaQuestions.id,
          prompt: triviaQuestions.prompt,
          choices: triviaQuestions.choices,
        })
        .from(triviaQuestions)
        .where(eq(triviaQuestions.enabled, true))
        .orderBy(asc(triviaQuestions.sort), asc(triviaQuestions.createdAt))
        .limit(TRIVIA_MAX),
    })),
  );

  // Graded here so answers never reach the browser before you answer. Only the first attempt
  // counts for the leaderboard (later attempts could just copy the revealed answers).
  scope.post(
    '/guest/play/:guestId/trivia',
    wrap(async (s, req) => {
      const guestId = await ownGuest(s.householdId, req.params);
      const b = z
        .object({
          answers: z
            .array(z.object({ id: z.uuid(), choice: z.number().int().min(0).max(3) }))
            .max(TRIVIA_MAX),
        })
        .safeParse(req.body);
      if (!b.success) throw new PlayError(400, { error: 'invalid_request' });
      const qs = await db
        .select({ id: triviaQuestions.id, answer: triviaQuestions.answer })
        .from(triviaQuestions)
        .where(eq(triviaQuestions.enabled, true));
      if (!qs.length) throw new PlayError(409, { error: 'no_questions' });
      const key = new Map(qs.map((q) => [q.id, q.answer]));
      const given = new Map(b.data.answers.map((a) => [a.id, a.choice]));
      const correct = [...given].filter(([id, c]) => key.get(id) === c).length;
      const r = await record(guestId, 'trivia', correct, true);
      return {
        correct,
        total: Math.min(qs.length, TRIVIA_MAX),
        answers: Object.fromEntries([...given.keys()].map((id) => [id, key.get(id) ?? null])),
        ...r,
        progress: (await readProgress(db, [guestId])).get(guestId),
      };
    }),
  );
}
