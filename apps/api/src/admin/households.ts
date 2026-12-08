import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { removeHouseholdPhotos } from '../photos/routes.js';
import type { PhotoStorage } from '../photos/storage.js';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { auditLog, guests, households, rsvps } from '@wedding/schema/db';
import { type CodeCrypto, generateCode } from '../household-code/codes.js';
import { MAX_EXTRA_GUESTS, parseGuestList } from './csv.js';
import { renderSlips } from './slips.js';

/**
 * Admin guest-list API (all routes behind `requireAdmin`; writes must be same-origin).
 * Codes are generated here, stored as digest + ciphertext, and only ever decrypted for an
 * explicit reveal or the slips PDF. Every change lands in audit_log (never with a code in it).
 */
export interface HouseholdDeps {
  db: NodePgDatabase;
  codes: CodeCrypto;
  /** Origin printed on slips and encoded in their QR codes. */
  slipBaseUrl: string;
  /** Photo storage (ADR-0013); a deleted household's photo files are removed too. */
  photos?: PhotoStorage;
}

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const name = z.string().trim().min(1).max(200);
const createBody = z.object({
  label: name,
  greeting: z.string().trim().max(200).optional(),
  guests: z.array(name).max(12).default([]),
  maxExtraGuests: z.number().int().min(0).max(MAX_EXTRA_GUESTS).default(0),
  notes: z.string().trim().max(1000).optional(),
});
const patchBody = z.object({
  version: z.number().int().positive(),
  label: name.optional(),
  greeting: z.string().trim().min(1).max(200).optional(),
  maxExtraGuests: z.number().int().min(0).max(MAX_EXTRA_GUESTS).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  mailed: z.boolean().optional(),
  /** Simple mode (ADR-0015): no story; the page opens at the plain RSVP form. */
  simpleMode: z.boolean().optional(),
});
const guestBody = z.object({ firstName: name });
const guestPatch = z.object({ version: z.number().int().positive(), firstName: name });
const idParam = z.object({ id: z.uuid() });
const importBody = z.object({ csv: z.string().max(200_000), dryRun: z.boolean().default(true) });
const codeBody = z.object({ action: z.enum(['reissue', 'revoke']) });
const slipsQuery = z.object({ ids: z.string().max(40_000).optional() });

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(String(body.error));
  }
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new HttpError(400, {
      error: 'invalid_request',
      issues: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return r.data;
}

/** Postgres errors (drizzle wraps them in `cause`) → friendly HTTP errors. */
function mapDbError(err: unknown): never {
  const e = err as {
    code?: string;
    constraint?: string;
    cause?: { code?: string; constraint?: string };
  };
  const pg = e.cause?.code ? e.cause : e;
  if (pg.code === '23505' && pg.constraint === 'households_label_key') {
    throw new HttpError(409, {
      error: 'label_taken',
      message: 'Another household already has that name.',
    });
  }
  if (pg.code === '23514' && pg.constraint === 'guests_extra_guest_cap') {
    throw new HttpError(422, {
      error: 'extra_cap',
      message: 'They already added more extra guests than that.',
    });
  }
  throw err;
}

async function audit(
  tx: Tx | Db,
  req: FastifyRequest,
  entity: string,
  entityId: string | null,
  action: string,
  before?: unknown,
  after?: unknown,
) {
  await tx.insert(auditLog).values({
    actorType: 'admin',
    actorId: req.admin?.actor ?? '',
    entity,
    entityId,
    action,
    before: before ?? null,
    after: after ?? null,
    requestId: req.id,
  });
}

export function householdRoutes(app: FastifyInstance, deps: HouseholdDeps): void {
  const { db, codes } = deps;

  /** Issue a fresh code (retrying the astronomically rare digest collision). Returns the code. */
  async function issueCode(tx: Tx, householdId: string): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateCode();
      const digest = codes.digest(code);
      const [clash] = await tx
        .select({ id: households.id })
        .from(households)
        .where(eq(households.codeDigest, digest));
      if (clash) continue;
      await tx
        .update(households)
        .set({
          codeDigest: digest,
          codeCiphertext: codes.encrypt(code, householdId),
          codeStatus: 'active',
          codeIssuedAt: new Date(),
          slipPrintedAt: null,
          updatedAt: new Date(),
          version: sql`${households.version} + 1`,
        })
        .where(eq(households.id, householdId));
      return code;
    }
    throw new Error('could not generate a unique code');
  }

  async function createHousehold(tx: Tx, input: z.infer<typeof createBody>) {
    const [h] = await tx
      .insert(households)
      .values({
        label: input.label,
        greeting: input.greeting || input.label,
        maxExtraGuests: input.maxExtraGuests,
        notes: input.notes || null,
      })
      .returning({ id: households.id, number: households.number });
    if (!h) throw new Error('insert returned no row');
    if (input.guests.length) {
      await tx
        .insert(guests)
        .values(
          input.guests.map((firstName, i) => ({ householdId: h.id, firstName, sortOrder: i })),
        );
    }
    await issueCode(tx, h.id);
    return h;
  }

  async function list() {
    const hs = await db
      .select({
        id: households.id,
        number: households.number,
        label: households.label,
        greeting: households.greeting,
        maxExtraGuests: households.maxExtraGuests,
        notes: households.notes,
        version: households.version,
        hasCode: sql<boolean>`${households.codeDigest} is not null`,
        codeStatus: households.codeStatus,
        codeIssuedAt: households.codeIssuedAt,
        slipPrintedAt: households.slipPrintedAt,
        mailedAt: households.mailedAt,
        isTest: households.isTest,
        simpleMode: households.simpleMode,
        storyWatchedAt: households.storyWatchedAt,
      })
      .from(households)
      .orderBy(asc(households.number));
    const gs = await db
      .select({
        id: guests.id,
        householdId: guests.householdId,
        firstName: guests.firstName,
        lastName: guests.lastName,
        kind: guests.kind,
        ageGroup: guests.ageGroup,
        version: guests.version,
        attending: rsvps.attending,
      })
      .from(guests)
      .leftJoin(rsvps, eq(rsvps.guestId, guests.id))
      .orderBy(asc(guests.sortOrder), asc(guests.createdAt));
    const byHh = new Map<string, typeof gs>();
    for (const g of gs) byHh.set(g.householdId, [...(byHh.get(g.householdId) ?? []), g]);
    const rows = hs.map((h) => ({
      ...h,
      guests: (byHh.get(h.id) ?? []).map(({ householdId: _, ...g }) => g),
    }));
    // The admin's test household never counts toward the real numbers.
    const realHs = hs.filter((h) => !h.isTest);
    const testIds = new Set(hs.filter((h) => h.isTest).map((h) => h.id));
    const realGs = gs.filter((g) => !testIds.has(g.householdId));
    const invited = realGs.filter((g) => g.kind === 'invited').length;
    return {
      households: rows,
      totals: {
        households: realHs.length,
        invited,
        extraAllowed: realHs.reduce((n, h) => n + h.maxExtraGuests, 0),
        maxPeople: invited + realHs.reduce((n, h) => n + h.maxExtraGuests, 0),
        attending: realGs.filter((g) => g.attending === true).length,
        declined: realGs.filter((g) => g.attending === false).length,
        withoutCode: realHs.filter((h) => !h.hasCode).length,
      },
    };
  }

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
    '/admin/households',
    pre,
    handle(async () => list()),
  );

  app.post(
    '/admin/households',
    pre,
    handle(async (req, reply) => {
      const input = parse(createBody, req.body);
      const h = await db
        .transaction(async (tx) => {
          const created = await createHousehold(tx, input);
          await audit(tx, req, 'household', created.id, 'create', null, {
            label: input.label,
            guests: input.guests.length,
            maxExtraGuests: input.maxExtraGuests,
          });
          return created;
        })
        .catch(mapDbError);
      return reply.code(201).send(h);
    }),
  );

  app.patch(
    '/admin/households/:id',
    pre,
    handle(async (req) => {
      const { id } = parse(idParam, req.params);
      const body = parse(patchBody, req.body);
      return db
        .transaction(async (tx) => {
          const [before] = await tx
            .select()
            .from(households)
            .where(eq(households.id, id))
            .for('update');
          if (!before) throw new HttpError(404, { error: 'not_found' });
          if (before.version !== body.version)
            throw new HttpError(409, {
              error: 'stale',
              message: 'Someone else changed this; reload.',
            });
          const set = {
            ...(body.label !== undefined && { label: body.label }),
            ...(body.greeting !== undefined && { greeting: body.greeting }),
            ...(body.maxExtraGuests !== undefined && { maxExtraGuests: body.maxExtraGuests }),
            ...(body.notes !== undefined && { notes: body.notes || null }),
            ...(body.mailed !== undefined && { mailedAt: body.mailed ? new Date() : null }),
            ...(body.simpleMode !== undefined && { simpleMode: body.simpleMode }),
          };
          const [after] = await tx
            .update(households)
            .set({ ...set, version: before.version + 1, updatedAt: new Date() })
            .where(eq(households.id, id))
            .returning({ id: households.id, version: households.version });
          // Lowering the cap below extras already added would strand them: refuse.
          if (body.maxExtraGuests !== undefined) {
            const [{ n } = { n: 0 }] = await tx
              .select({ n: sql<number>`count(*)::int` })
              .from(guests)
              .where(and(eq(guests.householdId, id), eq(guests.kind, 'extra')));
            if (n > body.maxExtraGuests) {
              throw new HttpError(422, {
                error: 'extra_cap',
                message: `They already added ${n} extra guest(s).`,
              });
            }
          }
          const pick = (o: Record<string, unknown>) =>
            Object.fromEntries(Object.keys(set).map((k) => [k, o[k]]));
          await audit(tx, req, 'household', id, 'update', pick(before), set);
          return after;
        })
        .catch((e: unknown) => (e instanceof HttpError ? Promise.reject(e) : mapDbError(e)));
    }),
  );

  app.delete(
    '/admin/households/:id',
    pre,
    handle(async (req, reply) => {
      const { id } = parse(idParam, req.params);
      if (deps.photos) await removeHouseholdPhotos(db, deps.photos, id);
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(households)
          .where(eq(households.id, id))
          .returning({ label: households.label, number: households.number });
        if (!gone) throw new HttpError(404, { error: 'not_found' });
        await audit(tx, req, 'household', id, 'delete', gone, null);
      });
      return reply.code(204).send();
    }),
  );

  app.post(
    '/admin/households/:id/guests',
    pre,
    handle(async (req, reply) => {
      const { id } = parse(idParam, req.params);
      const { firstName } = parse(guestBody, req.body);
      const g = await db.transaction(async (tx) => {
        const [hh] = await tx
          .select({ id: households.id })
          .from(households)
          .where(eq(households.id, id));
        if (!hh) throw new HttpError(404, { error: 'not_found' });
        const [{ n } = { n: 0 }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(guests)
          .where(eq(guests.householdId, id));
        const [row] = await tx
          .insert(guests)
          .values({ householdId: id, firstName, sortOrder: n })
          .returning({ id: guests.id });
        await audit(tx, req, 'guest', row!.id, 'create', null, { householdId: id });
        return row;
      });
      return reply.code(201).send(g);
    }),
  );

  app.patch(
    '/admin/guests/:id',
    pre,
    handle(async (req) => {
      const { id } = parse(idParam, req.params);
      const body = parse(guestPatch, req.body);
      return db.transaction(async (tx) => {
        const [row] = await tx
          .update(guests)
          .set({ firstName: body.firstName, version: body.version + 1, updatedAt: new Date() })
          .where(and(eq(guests.id, id), eq(guests.version, body.version)))
          .returning({ id: guests.id, version: guests.version });
        if (!row)
          throw new HttpError(409, {
            error: 'stale',
            message: 'Changed elsewhere or deleted; reload.',
          });
        await audit(tx, req, 'guest', id, 'rename');
        return row;
      });
    }),
  );

  app.delete(
    '/admin/guests/:id',
    pre,
    handle(async (req, reply) => {
      const { id } = parse(idParam, req.params);
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(guests)
          .where(eq(guests.id, id))
          .returning({ householdId: guests.householdId });
        if (!gone) throw new HttpError(404, { error: 'not_found' });
        await audit(tx, req, 'guest', id, 'delete', gone, null);
      });
      return reply.code(204).send();
    }),
  );

  /** Show one household's code (e.g. to read it to a guest). Audited. */
  app.get(
    '/admin/households/:id/code',
    pre,
    handle(async (req) => {
      const { id } = parse(idParam, req.params);
      const [h] = await db
        .select({ blob: households.codeCiphertext, status: households.codeStatus })
        .from(households)
        .where(eq(households.id, id));
      if (!h) throw new HttpError(404, { error: 'not_found' });
      if (!h.blob) throw new HttpError(404, { error: 'no_code' });
      await audit(db, req, 'household', id, 'reveal_code');
      return { code: codes.decrypt(h.blob, id), status: h.status };
    }),
  );

  app.post(
    '/admin/households/:id/code',
    pre,
    handle(async (req) => {
      const { id } = parse(idParam, req.params);
      const { action } = parse(codeBody, req.body);
      return db.transaction(async (tx) => {
        const [h] = await tx
          .select({ id: households.id })
          .from(households)
          .where(eq(households.id, id))
          .for('update');
        if (!h) throw new HttpError(404, { error: 'not_found' });
        if (action === 'revoke') {
          await tx
            .update(households)
            .set({
              codeStatus: 'revoked',
              updatedAt: new Date(),
              version: sql`${households.version} + 1`,
            })
            .where(eq(households.id, id));
          await audit(tx, req, 'household', id, 'revoke_code');
          return { status: 'revoked' };
        }
        const code = await issueCode(tx, id);
        await audit(tx, req, 'household', id, 'reissue_code');
        return { code, status: 'active' };
      });
    }),
  );

  /**
   * The admin's test household: sign in with its code to see the site and game as a guest.
   * Created once (reused after), never counted in totals and never printed on slips.
   */
  app.post(
    '/admin/test-household',
    pre,
    handle(async (req) => {
      return db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            id: households.id,
            blob: households.codeCiphertext,
            status: households.codeStatus,
          })
          .from(households)
          .where(eq(households.isTest, true))
          .limit(1);
        if (existing) {
          const code =
            existing.blob && existing.status === 'active'
              ? codes.decrypt(existing.blob, existing.id)
              : await issueCode(tx, existing.id);
          return { id: existing.id, code, created: false };
        }
        const h = await createHousehold(tx, {
          label: 'Test household (TEST)',
          greeting: 'Test household',
          guests: ['Test Guest A', 'Test Guest B'],
          maxExtraGuests: 2,
          notes: 'Admin test household: not counted, never printed.',
        });
        await tx.update(households).set({ isTest: true }).where(eq(households.id, h.id));
        const [row] = await tx
          .select({ blob: households.codeCiphertext })
          .from(households)
          .where(eq(households.id, h.id));
        await audit(tx, req, 'household', h.id, 'create_test_household');
        return { id: h.id, code: codes.decrypt(row!.blob!, h.id), created: true };
      });
    }),
  );

  /** Give every household without a code one (e.g. after seeding or manual SQL). */
  app.post(
    '/admin/codes/issue-missing',
    pre,
    handle(async (req) => {
      return db.transaction(async (tx) => {
        const missing = await tx
          .select({ id: households.id })
          .from(households)
          .where(isNull(households.codeDigest))
          .for('update');
        for (const h of missing) await issueCode(tx, h.id);
        if (missing.length)
          await audit(tx, req, 'household', null, 'issue_missing_codes', null, {
            count: missing.length,
          });
        return { issued: missing.length };
      });
    }),
  );

  /**
   * Import a guest list (CSV, see csv.ts). Rows whose household name already exists are skipped,
   * so re-uploading an updated list only adds the new households and never changes a code.
   */
  app.post(
    '/admin/import',
    { ...pre, bodyLimit: 256 * 1024 },
    handle(async (req) => {
      const { csv, dryRun } = parse(importBody, req.body);
      const { rows, errors } = parseGuestList(csv);
      const existing = new Set(
        (await db.select({ label: households.label }).from(households)).map((h) =>
          h.label.trim().toLowerCase(),
        ),
      );
      const toCreate = rows.filter((r) => !existing.has(r.label.toLowerCase()));
      const skipped = rows
        .filter((r) => existing.has(r.label.toLowerCase()))
        .map((r) => ({ line: r.line, label: r.label }));
      const summary = {
        create: toCreate.map((r) => ({
          line: r.line,
          label: r.label,
          guests: r.guests,
          maxExtraGuests: r.maxExtraGuests,
        })),
        skipped,
        errors,
        totals: {
          households: toCreate.length,
          invited: toCreate.reduce((n, r) => n + r.guests.length, 0),
          extraAllowed: toCreate.reduce((n, r) => n + r.maxExtraGuests, 0),
        },
      };
      if (dryRun) return { dryRun: true, ...summary };
      if (errors.length) throw new HttpError(422, { error: 'fix_errors_first', ...summary });
      await db
        .transaction(async (tx) => {
          for (const r of toCreate) {
            await createHousehold(tx, {
              label: r.label,
              guests: r.guests,
              maxExtraGuests: r.maxExtraGuests,
              notes: r.notes ?? undefined,
            });
          }
          await audit(tx, req, 'household', null, 'import', null, summary.totals);
        })
        .catch(mapDbError);
      return { dryRun: false, ...summary };
    }),
  );

  /** Printable slips for the given households (default: every active code). Marks them printed. */
  app.get(
    '/admin/slips.pdf',
    pre,
    handle(async (req, reply) => {
      const { ids } = parse(slipsQuery, req.query);
      const wanted = ids ? ids.split(',').map((i) => parse(z.uuid(), i)) : null;
      const rows = await db
        .select({ id: households.id, number: households.number, blob: households.codeCiphertext })
        .from(households)
        .where(
          and(
            eq(households.codeStatus, 'active'),
            eq(households.isTest, false),
            sql`${households.codeCiphertext} is not null`,
            wanted ? inArray(households.id, wanted) : undefined,
          ),
        )
        .orderBy(asc(households.number));
      if (rows.length === 0) throw new HttpError(404, { error: 'no_slips' });
      const pdf = await renderSlips(
        rows.map((r) => ({ number: r.number, code: codes.decrypt(r.blob!, r.id) })),
        deps.slipBaseUrl,
      );
      await db.transaction(async (tx) => {
        await tx
          .update(households)
          .set({ slipPrintedAt: new Date() })
          .where(
            inArray(
              households.id,
              rows.map((r) => r.id),
            ),
          );
        await audit(tx, req, 'household', null, 'print_slips', null, { count: rows.length });
      });
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', 'attachment; filename="rsvp-slips.pdf"')
        .send(Buffer.from(pdf));
    }),
  );
}
