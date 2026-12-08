/**
 * Database schema (Drizzle). The repo holds only the shape; real rows live in Postgres.
 * See docs/adr/0004-data-model.md for the reasoning behind each table.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const created = () => ts('created_at').notNull().defaultNow();
const updated = () => ts('updated_at').notNull().defaultNow();
const version = () => integer('version').notNull().default(1);

// ---------------------------------------------------------------- enums

export const codeStatus = pgEnum('code_status', ['active', 'revoked']);
export const guestKind = pgEnum('guest_kind', ['invited', 'extra']);
export const ageGroup = pgEnum('age_group', ['adult', 'child']);
export const rsvpSource = pgEnum('rsvp_source', ['web', 'game', 'admin']);
/** dj = "please play this"; karaoke = "I'll sing it". */
export const songKind = pgEnum('song_kind', ['dj', 'karaoke']);
/** Who sings a karaoke request. */
export const songSinger = pgEnum('song_singer', ['me', 'us', 'couple']);
export const songStatus = pgEnum('song_status', ['pending', 'approved', 'hidden']);
export const visibility = pgEnum('visibility', ['public', 'household']);
export const contentStatus = pgEnum('content_status', ['draft', 'published']);
export const actorType = pgEnum('actor_type', ['guest', 'admin', 'system']);

// ---------------------------------------------------------------- guests

/**
 * One row per invitation (household). The code itself is never stored: only an HMAC digest
 * for lookup and an AES-GCM ciphertext so admins can reprint a slip.
 */
export const households = pgTable(
  'households',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Small stable number printed in the slip's corner so slips can be matched to envelopes. */
    number: integer('number').notNull().generatedAlwaysAsIdentity(),
    /** Admin-facing name, e.g. "Smith family". */
    label: text('label').notNull(),
    /** First names printed on the slip, e.g. "Sam & Alex". */
    greeting: text('greeting').notNull(),
    /** Extra guests (kids, plus-ones) this household may add at RSVP. */
    maxExtraGuests: smallint('max_extra_guests').notNull().default(0),
    codeDigest: bytea('code_digest'),
    codeCiphertext: bytea('code_ciphertext'),
    codeStatus: codeStatus('code_status').notNull().default('active'),
    codeIssuedAt: ts('code_issued_at'),
    slipPrintedAt: ts('slip_printed_at'),
    mailedAt: ts('mailed_at'),
    notes: text('notes'),
    /** Admin's test household: excluded from totals and printed slips. */
    isTest: boolean('is_test').notNull().default(false),
    /** Simple mode (ADR-0015): no story, the page opens at the plain RSVP form. */
    simpleMode: boolean('simple_mode').notNull().default(false),
    /** When someone in the household first finished the story (admin's "watched" count). */
    storyWatchedAt: ts('story_watched_at'),
    version: version(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('households_code_digest_key').on(t.codeDigest),
    uniqueIndex('households_number_key').on(t.number),
    // Labels identify households on import (re-importing a list only adds new ones).
    uniqueIndex('households_label_key').on(sql`lower(trim(${t.label}))`),
    check('households_max_extra_guests_range', sql`${t.maxExtraGuests} between 0 and 10`),
    check('households_label_nonempty', sql`length(trim(${t.label})) > 0`),
    check('households_code_pair', sql`(${t.codeDigest} is null) = (${t.codeCiphertext} is null)`),
  ],
);

/** Named invitees ("invited") and guests a household adds at RSVP ("extra"). */
export const guests = pgTable(
  'guests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    householdId: uuid('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name'),
    kind: guestKind('kind').notNull().default('invited'),
    ageGroup: ageGroup('age_group').notNull().default('adult'),
    /** Optional; entered by the guest for confirmations and reminders. */
    email: text('email'),
    dietary: text('dietary'),
    sortOrder: smallint('sort_order').notNull().default(0),
    version: version(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index('guests_household_idx').on(t.householdId),
    check('guests_first_name_nonempty', sql`length(trim(${t.firstName})) > 0`),
    check(
      'guests_email_format',
      sql`${t.email} is null or ${t.email} ~* '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'`,
    ),
    check('guests_dietary_length', sql`${t.dietary} is null or length(${t.dietary}) <= 500`),
  ],
);

/** One event, so one RSVP per guest. Idempotency is handled by idempotency_keys. */
export const rsvps = pgTable('rsvps', {
  guestId: uuid('guest_id')
    .primaryKey()
    .references(() => guests.id, { onDelete: 'cascade' }),
  attending: boolean('attending').notNull(),
  source: rsvpSource('source').notNull().default('web'),
  respondedAt: ts('responded_at').notNull().defaultNow(),
  version: version(),
  updatedAt: updated(),
});

export const songRequests = pgTable(
  'song_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    householdId: uuid('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    guestId: uuid('guest_id').references(() => guests.id, { onDelete: 'set null' }),
    kind: songKind('kind').notNull(),
    title: text('title').notNull(),
    artist: text('artist').notNull(),
    /** lower(title)|lower(artist), trimmed: groups duplicates so popular requests rise. */
    normalizedKey: text('normalized_key').notNull(),
    singer: songSinger('singer'),
    dedication: text('dedication'),
    status: songStatus('status').notNull().default('pending'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: created(),
  },
  (t) => [
    index('song_requests_household_idx').on(t.householdId),
    index('song_requests_kind_key_idx').on(t.kind, t.normalizedKey),
    check('song_requests_karaoke_singer', sql`${t.kind} <> 'karaoke' or ${t.singer} is not null`),
    check(
      'song_requests_lengths',
      sql`length(${t.title}) between 1 and 200 and length(${t.artist}) between 1 and 200 and (${t.dedication} is null or length(${t.dedication}) <= 280)`,
    ),
  ],
);

// ---------------------------------------------------------------- content (CMS)

/** One row per page module (MODULES in src/content.ts): shown or hidden, order, label. */
export const contentSections = pgTable('content_sections', {
  key: text('key').primaryKey(),
  status: contentStatus('status').notNull().default('draft'),
  /** Position on the page; null = the registry's default order. */
  sortOrder: integer('sort_order'),
  /** Heading/tab label override; null = the registry's label. */
  label: text('label'),
  publishedAt: ts('published_at'),
  version: version(),
  updatedAt: updated(),
});

export const contentItems = pgTable(
  'content_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectionKey: text('section_key')
      .notNull()
      .references(() => contentSections.key, { onDelete: 'cascade', onUpdate: 'cascade' }),
    /** Item type (hotel, roomBlock, airport, faq, …); body validated by its Zod schema. */
    type: text('type').notNull(),
    visibility: visibility('visibility').notNull().default('public'),
    body: jsonb('body').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    version: version(),
    updatedAt: updated(),
  },
  (t) => [index('content_items_section_idx').on(t.sectionKey, t.sortOrder)],
);

/** Site-wide settings edited in admin (theme preset, date for the countdown, hero lines). One
 * row per key; values are validated by siteSettingsSchema in src/content.ts. */
export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  version: version(),
  updatedAt: updated(),
});

/** Upvotes on shared song requests: one per household per song (grouped by normalized key, so
 * re-submitting an RSVP keeps them). */
export const songVotes = pgTable(
  'song_votes',
  {
    householdId: uuid('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    normalizedKey: text('normalized_key').notNull(),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.normalizedKey] }),
    index('song_votes_key_idx').on(t.normalizedKey),
  ],
);

/**
 * "Our story" (ADR-0015): the pages the old man reads by the fire. Each page is an 8-bit scene
 * (id from STORY_SCENES) or an uploaded video clip (bytes in object storage, `<id>/clip.mp4`).
 */
export const storyPages = pgTable(
  'story_pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sortOrder: integer('sort_order').notNull().default(0),
    scene: text('scene'),
    /** Set once a clip is uploaded; the page then plays the video instead of a scene. */
    videoBytes: integer('video_bytes'),
    caption: text('caption').notNull(),
    seconds: smallint('seconds').notNull().default(8),
    version: version(),
    updatedAt: updated(),
  },
  (t) => [
    check('story_pages_seconds', sql`${t.seconds} between 3 and 30`),
    check('story_pages_caption_length', sql`length(${t.caption}) between 1 and 300`),
    check('story_pages_picture', sql`${t.scene} is not null or ${t.videoBytes} is not null`),
  ],
);

/**
 * Photo wall (ADR-0013). Image bytes live in object storage (R2), never in the database or git;
 * this row holds who/what/status. `household_id` null = uploaded by the couple in admin.
 */
export const photos = pgTable(
  'photos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    householdId: uuid('household_id').references(() => households.id, { onDelete: 'cascade' }),
    /** Name shown under the photo ("— Sam & Alex"); the household greeting or the couple's. */
    credit: text('credit').notNull(),
    caption: text('caption'),
    /** pending (guest upload) → approved (everyone signed in sees it) or hidden. */
    status: text('status').notNull().default('pending'),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    bytes: integer('bytes').notNull(),
    createdAt: created(),
    decidedAt: ts('decided_at'),
  },
  (t) => [
    index('photos_status_idx').on(t.status, t.createdAt),
    index('photos_household_idx').on(t.householdId),
    check('photos_status', sql`${t.status} in ('pending', 'approved', 'hidden')`),
    check('photos_caption_length', sql`${t.caption} is null or length(${t.caption}) <= 140`),
    check('photos_credit_length', sql`length(${t.credit}) between 1 and 80`),
  ],
);

// ---------------------------------------------------------------- admin + cross-cutting

/** Allowlist for admin sign-in (ADR-0003): keyed on the numeric GitHub user id. */
export const adminUsers = pgTable(
  'admin_users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    githubUserId: bigint('github_user_id', { mode: 'number' }).unique(),
    githubLogin: text('github_login'),
    /** Google sign-in (ADR-0014): the account's stable id and its allowlisted email. */
    googleSub: text('google_sub').unique(),
    email: text('email'),
    displayName: text('display_name'),
    createdAt: created(),
    lastLoginAt: ts('last_login_at'),
  },
  (t) => [
    check('admin_users_one_identity', sql`(${t.githubUserId} is null) <> (${t.googleSub} is null)`),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: ts('at').notNull().defaultNow(),
    actorType: actorType('actor_type').notNull(),
    actorId: text('actor_id'),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    action: text('action').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    requestId: text('request_id'),
  },
  (t) => [
    index('audit_log_entity_idx').on(t.entity, t.entityId),
    index('audit_log_at_idx').on(t.at),
  ],
);

/** Replays of a guest request with the same Idempotency-Key return the stored response. */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    householdId: uuid('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    statusCode: smallint('status_code').notNull(),
    response: jsonb('response').notNull(),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.key] }),
    index('idempotency_keys_created_idx').on(t.createdAt),
  ],
);

// ---------------------------------------------------------------- game (ADR-0009)

/**
 * Game characters. A guest's character (guest_id) or one of the couple's (couple_slot 1|2).
 * `look` is validated by lookSchema in src/avatar.ts.
 */
export const avatars = pgTable(
  'avatars',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    guestId: uuid('guest_id').references(() => guests.id, { onDelete: 'cascade' }),
    coupleSlot: smallint('couple_slot'),
    /** Couple only: display name and wedding outfit; guests use their guest name. */
    displayName: text('display_name'),
    weddingOutfit: text('wedding_outfit'),
    look: jsonb('look').notNull(),
    /** Couple: welcome message. Guests (G3): congrats message, shown after admin approval. */
    message: text('message'),
    /** Guests' messages: pending → approved (shown to others) or hidden. Couple: always shown. */
    messageStatus: text('message_status'),
    version: version(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex('avatars_guest_key').on(t.guestId),
    uniqueIndex('avatars_couple_slot_key').on(t.coupleSlot),
    check('avatars_owner', sql`(${t.guestId} is null) <> (${t.coupleSlot} is null)`),
    check('avatars_couple_slot_range', sql`${t.coupleSlot} is null or ${t.coupleSlot} in (1, 2)`),
    check('avatars_message_length', sql`${t.message} is null or length(${t.message}) <= 280`),
    check(
      'avatars_message_status',
      sql`${t.messageStatus} is null or ${t.messageStatus} in ('pending', 'approved', 'hidden')`,
    ),
  ],
);

/** Small key/value settings for the game (e.g. wedding mode). */
export const gameSettings = pgTable('game_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: updated(),
});

/**
 * G4 progress per guest: earned accessories, gnomes found, quest steps (see src/game.ts).
 * Arrays/objects hold stable ids only; the API validates every write against the shared lists.
 */
export const gameProgress = pgTable('game_progress', {
  guestId: uuid('guest_id')
    .primaryKey()
    .references(() => guests.id, { onDelete: 'cascade' }),
  unlocked: jsonb('unlocked')
    .notNull()
    .default(sql`'[]'::jsonb`),
  gnomes: jsonb('gnomes')
    .notNull()
    .default(sql`'[]'::jsonb`),
  quests: jsonb('quests')
    .notNull()
    .default(sql`'{}'::jsonb`),
  /** Chicken roundup: ids in the coop, and play time spent herding them so far. */
  chickens: jsonb('chickens')
    .notNull()
    .default(sql`'[]'::jsonb`),
  chickenMs: integer('chicken_ms').notNull().default(0),
  updatedAt: updated(),
});

/** Best score per guest per minigame (leaderboards). `game` is validated by the API against
 * GAMES in src/game.ts, so adding a game needs no migration. */
export const gameScores = pgTable(
  'game_scores',
  {
    guestId: uuid('guest_id')
      .notNull()
      .references(() => guests.id, { onDelete: 'cascade' }),
    game: text('game').notNull(),
    best: integer('best').notNull(),
    plays: integer('plays').notNull().default(1),
    updatedAt: updated(),
  },
  (t) => [
    primaryKey({ columns: [t.guestId, t.game] }),
    index('game_scores_board_idx').on(t.game, t.best),
    check('game_scores_best', sql`${t.best} >= 0`),
  ],
);

/** Couple trivia, written in admin. `answer` (index into choices) never reaches guests. */
export const triviaQuestions = pgTable(
  'trivia_questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    prompt: text('prompt').notNull(),
    choices: jsonb('choices').notNull(),
    answer: smallint('answer').notNull(),
    sort: integer('sort').notNull().default(0),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [check('trivia_answer_range', sql`${t.answer} between 0 and 3`)],
);

// ---------------------------------------------------------------- support

/** "Report a problem" tickets from signed-in guests. Context is device info only (no PII). */
export const tickets = pgTable(
  'tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    householdId: uuid('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    description: text('description').notNull(),
    context: jsonb('context'),
    status: text('status').notNull().default('open'),
    adminNote: text('admin_note'),
    createdAt: created(),
    resolvedAt: ts('resolved_at'),
  },
  (t) => [
    index('tickets_status_idx').on(t.status, t.createdAt),
    check('tickets_category', sql`${t.category} in ('site', 'rsvp', 'game', 'login', 'other')`),
    check('tickets_status', sql`${t.status} in ('open', 'resolved')`),
    check('tickets_description_length', sql`length(${t.description}) between 5 and 2000`),
    check('tickets_note_length', sql`${t.adminNote} is null or length(${t.adminNote}) <= 2000`),
  ],
);
