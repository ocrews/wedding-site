# ADR-0004: Data model and migrations

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Owen

## Context

v0.3 needs a database for households, guests, RSVPs, song requests, site content, admins and an
audit trail. Constraints:

- One event: each guest answers a single yes/no.
- Households get a fresh code generated in admin and printed on a mailed slip. Codes must never be
  stored in plaintext or be enumerable.
- Some households may add 1–5 extra guests (mostly kids). The cap must hold no matter which client
  writes (web form, game, admin, a bug).
- Per guest we keep only what we use: name, adult/child, optional email (for confirmations),
  optional dietary note. No mailing address, no phone.
- Song requests are either **DJ** (play this) or **karaoke** (I/we want to sing this).
- Real guest data never enters git; staging and previews need believable fake data.

## Decision

**Drizzle ORM + drizzle-kit, SQL migrations committed** in `packages/schema/migrations`. The
TypeScript schema (`packages/schema/src/db/schema.ts`) is the source of truth; `pnpm --filter
@wedding/schema db:generate` writes reviewable SQL. Things Drizzle can't express (triggers) go in
custom migrations (`drizzle-kit generate --custom`).

**Tables:** `households`, `guests`, `rsvps` (one row per guest, PK = guest_id), `song_requests`,
`content_sections`, `content_items` (jsonb body, `public` | `household` visibility),
`admin_users` (numeric GitHub user id, see ADR-0003), `audit_log`, `idempotency_keys`.

**Integrity lives in Postgres**, not just the API:

- Household code stored as `code_digest` (HMAC-SHA256 with a server pepper, unique index for
  lookup) + `code_ciphertext` (AES-GCM, so admin can reprint slips). Both null or both set.
- Extra-guest cap enforced by a trigger that locks the household row, so two concurrent submits
  can't both slip under it.
- Check constraints: karaoke requires `singer`; non-empty names; basic email shape; length limits.
- `version` columns for optimistic concurrency; `idempotency_keys` for retried RSVP submits.

**Migrate on boot.** The api applies pending migrations before listening, inside a Postgres
advisory lock. Migrations ship in the api image at `/app/migrations`. Set
`MIGRATE_ON_BOOT=false` to opt out.

**Fake seed outside production.** On an empty database, stacks other than `production` load
`@wedding/seed` data (names tagged `(Fake)`, `@example.test` emails, no codes). `STACK` comes from
the host's deploy helper; `production` is never seeded.

## Alternatives considered

| Option                                  | Why not                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------- |
| Prisma                                  | Heavier runtime + engine binary; less control over raw SQL and triggers    |
| Kysely + hand-written SQL               | No schema-to-migration diffing; more boilerplate for the same result       |
| Separate migrate job in Compose         | Extra one-shot service complicates `up --wait`; one api instance is enough |
| RSVP as household-level row             | Per-guest answers are what the caterer and seating need                    |
| Cap extras in API code only             | Every client would need to get it right; races between concurrent submits  |
| Store codes hashed only (no ciphertext) | Admin couldn't reprint a lost slip without reissuing a new code            |

## Consequences

- Schema changes are a PR with visible SQL; destructive changes need a two-step (expand, then
  contract) migration once production has real data.
- Booting a new image can change the schema; rollbacks must be to an image compatible with the
  latest migration. Keep migrations additive.
- Integration tests run against real Postgres (CI service container; locally via
  `TEST_DATABASE_URL`) and skip when it isn't set.
- If we ever run more than one api instance, the advisory lock keeps migrations serial; a
  dedicated migrate step can replace migrate-on-boot then.
