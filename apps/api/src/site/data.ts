import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { DEFAULT_SITE, type SiteSettings, siteSettingsSchema } from '@wedding/schema/content';
import {
  avatars,
  guests,
  households,
  siteSettings,
  songRequests,
  songVotes,
} from '@wedding/schema/db';

/**
 * Site modules backed by live data (ADR-0012): settings, shared song requests with upvotes, and
 * the guest wall. Guests only ever see first names and approved text from other households.
 */
type Db = NodePgDatabase | Parameters<Parameters<NodePgDatabase['transaction']>[0]>[0];

export const SITE_KEY = 'site';
/** Songs and wall entries sent to guests at most. */
export const MAX_SHARED_SONGS = 50;
export const MAX_WALL = 60;

export async function readSite(db: Db): Promise<{ settings: SiteSettings; version: number }> {
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, SITE_KEY));
  if (!row) return { settings: DEFAULT_SITE, version: 0 };
  const r = siteSettingsSchema.safeParse(row.value);
  return { settings: r.success ? r.data : DEFAULT_SITE, version: row.version };
}

// ------------------------------------------------------------------- songs

/** Status a new request gets: whatever the couple already decided for the same song. */
export async function inheritedSongStatus(db: Db, keys: string[]) {
  if (!keys.length) return new Map<string, 'approved' | 'hidden'>();
  const rows = await db
    .selectDistinct({ key: songRequests.normalizedKey, status: songRequests.status })
    .from(songRequests)
    .where(
      and(
        eq(songRequests.kind, 'dj'),
        inArray(songRequests.normalizedKey, keys),
        inArray(songRequests.status, ['approved', 'hidden']),
      ),
    );
  const out = new Map<string, 'approved' | 'hidden'>();
  // Hidden wins if both exist (an admin hid it after approving another copy).
  for (const r of rows) if (out.get(r.key) !== 'hidden') out.set(r.key, r.status as never);
  return out;
}

/**
 * The shared request list: approved DJ songs, ranked by how many households asked for or upvoted
 * each, plus this household's own requests still waiting for approval.
 */
export async function readSongs(db: Db, householdId: string) {
  const approved = await db
    .select({
      key: songRequests.normalizedKey,
      title: sql<string>`min(${songRequests.title})`,
      artist: sql<string>`min(${songRequests.artist})`,
      mine: sql<boolean>`bool_or(${songRequests.householdId} = ${householdId})`,
      requesters: sql<string[]>`array_agg(distinct ${songRequests.householdId}::text)`,
    })
    .from(songRequests)
    .where(and(eq(songRequests.kind, 'dj'), eq(songRequests.status, 'approved')))
    .groupBy(songRequests.normalizedKey);
  const votes = approved.length
    ? await db
        .select({ key: songVotes.normalizedKey, householdId: songVotes.householdId })
        .from(songVotes)
        .where(
          inArray(
            songVotes.normalizedKey,
            approved.map((a) => a.key),
          ),
        )
    : [];
  const songs = approved
    .map((a) => {
      const fans = new Set(a.requesters);
      for (const v of votes) if (v.key === a.key) fans.add(v.householdId);
      return {
        key: a.key,
        title: a.title,
        artist: a.artist,
        votes: fans.size,
        mine: a.mine,
        voted: votes.some((v) => v.key === a.key && v.householdId === householdId),
      };
    })
    .sort((x, y) => y.votes - x.votes || x.title.localeCompare(y.title))
    .slice(0, MAX_SHARED_SONGS);
  const waiting = await db
    .select({ title: songRequests.title, artist: songRequests.artist })
    .from(songRequests)
    .where(
      and(
        eq(songRequests.householdId, householdId),
        eq(songRequests.kind, 'dj'),
        eq(songRequests.status, 'pending'),
      ),
    )
    .orderBy(songRequests.sortOrder);
  return { songs, waiting };
}

/** Toggle this household's upvote. Only approved songs can be voted on. */
export async function voteSong(db: Db, householdId: string, key: string, on: boolean) {
  const [ok] = await db
    .select({ n: sql<number>`1` })
    .from(songRequests)
    .where(
      and(
        eq(songRequests.kind, 'dj'),
        eq(songRequests.normalizedKey, key),
        eq(songRequests.status, 'approved'),
      ),
    )
    .limit(1);
  if (!ok) return false;
  if (on) {
    await db.insert(songVotes).values({ householdId, normalizedKey: key }).onConflictDoNothing();
  } else {
    await db
      .delete(songVotes)
      .where(and(eq(songVotes.householdId, householdId), eq(songVotes.normalizedKey, key)));
  }
  return true;
}

/** Admin: every DJ song, grouped, with requester and vote counts. Pending first. */
export async function readSongsAdmin(db: Db) {
  const rows = await db
    .select({
      key: songRequests.normalizedKey,
      title: sql<string>`min(${songRequests.title})`,
      artist: sql<string>`min(${songRequests.artist})`,
      requests: sql<number>`count(distinct ${songRequests.householdId})::int`,
      pending: sql<boolean>`bool_or(${songRequests.status} = 'pending')`,
      hidden: sql<boolean>`bool_or(${songRequests.status} = 'hidden')`,
    })
    .from(songRequests)
    .where(eq(songRequests.kind, 'dj'))
    .groupBy(songRequests.normalizedKey);
  const votes = await db
    .select({ key: songVotes.normalizedKey, n: sql<number>`count(*)::int` })
    .from(songVotes)
    .groupBy(songVotes.normalizedKey);
  return rows
    .map((r) => ({
      key: r.key,
      title: r.title,
      artist: r.artist,
      requests: r.requests,
      votes: votes.find((v) => v.key === r.key)?.n ?? 0,
      status: r.hidden ? 'hidden' : r.pending ? 'pending' : 'approved',
    }))
    .sort(
      (a, b) =>
        Number(b.status === 'pending') - Number(a.status === 'pending') ||
        b.requests + b.votes - (a.requests + a.votes),
    );
}

export async function setSongStatus(db: Db, key: string, status: 'approved' | 'hidden') {
  const r = await db
    .update(songRequests)
    .set({ status })
    .where(and(eq(songRequests.kind, 'dj'), eq(songRequests.normalizedKey, key)))
    .returning({ id: songRequests.id });
  return r.length;
}

// ------------------------------------------------------------------- wall

/** Approved congrats messages (first name + text), newest first; test households left out. */
export async function readWall(db: Db, householdId: string) {
  const rows = await db
    .select({
      id: avatars.id,
      firstName: guests.firstName,
      message: avatars.message,
      householdId: guests.householdId,
    })
    .from(avatars)
    .innerJoin(guests, eq(guests.id, avatars.guestId))
    .innerJoin(households, eq(households.id, guests.householdId))
    .where(
      and(
        isNotNull(avatars.message),
        eq(avatars.messageStatus, 'approved'),
        eq(households.isTest, false),
      ),
    )
    .orderBy(desc(avatars.updatedAt))
    .limit(MAX_WALL);
  return rows.map((r) => ({
    id: r.id,
    firstName: r.firstName,
    message: r.message!,
    mine: r.householdId === householdId,
  }));
}
