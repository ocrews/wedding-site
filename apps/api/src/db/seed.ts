import { count } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import {
  contentItems,
  contentSections,
  guests,
  households,
  rsvps,
  songRequests,
} from '@wedding/schema/db';
import { FAKE_EMAIL_DOMAIN, FAKE_MARKER, fakeHouseholds, makeFaker } from '@wedding/seed';

export type SeedResult = { seeded: false; reason: string } | { seeded: true; households: number };

/**
 * Loads obviously fake data (names tagged "(Fake)", @example.test emails) into an empty
 * non-production database so staging and PR previews have something to show.
 * Never runs against production, and never touches a database that already has households.
 */
export async function seedFakeData(
  db: NodePgDatabase,
  stack: string,
  seed = 20270522,
): Promise<SeedResult> {
  if (stack === 'production') return { seeded: false, reason: 'production is never seeded' };
  const [row] = await db.select({ n: count() }).from(households);
  if ((row?.n ?? 0) > 0) return { seeded: false, reason: 'database already has households' };

  const f = makeFaker(seed);
  const fake = fakeHouseholds(14, seed);

  await db.transaction(async (tx) => {
    for (const [i, h] of fake.entries()) {
      const maxExtra = f.number.int({ min: 0, max: 4 });
      const [household] = await tx
        .insert(households)
        .values({
          label: h.label,
          greeting: h.guests.map((g) => g.firstName).join(' & '),
          maxExtraGuests: maxExtra,
          notes: `Seeded test household ${FAKE_MARKER}`,
        })
        .returning({ id: households.id });
      if (!household) throw new Error('insert households returned no row');

      const invited = await tx
        .insert(guests)
        .values(
          h.guests.map((g, j) => ({
            householdId: household.id,
            firstName: g.firstName,
            lastName: g.lastName,
            ageGroup: j >= 2 ? ('child' as const) : ('adult' as const),
            sortOrder: j,
          })),
        )
        .returning({ id: guests.id });

      // Roughly half the households have answered; some bring an extra guest.
      if (i % 2 === 0) {
        await tx
          .insert(rsvps)
          .values(invited.map((g, j) => ({ guestId: g.id, attending: !(i % 6 === 0 && j === 0) })));
        if (maxExtra > 0) {
          const [extra] = await tx
            .insert(guests)
            .values({
              householdId: household.id,
              firstName: f.person.firstName(),
              lastName: FAKE_MARKER,
              kind: 'extra',
              ageGroup: 'child',
              email: `extra-${i}@${FAKE_EMAIL_DOMAIN}`,
              dietary: i % 4 === 0 ? 'No nuts (Fake)' : null,
            })
            .returning({ id: guests.id });
          if (extra) await tx.insert(rsvps).values({ guestId: extra.id, attending: true });
        }
        await tx.insert(songRequests).values([
          {
            householdId: household.id,
            guestId: invited[0]?.id ?? null,
            kind: 'dj',
            title: `Song ${i} (Fake)`,
            artist: 'The Placeholders',
            normalizedKey: `song ${i} (fake)|the placeholders`,
          },
          {
            householdId: household.id,
            guestId: invited[0]?.id ?? null,
            kind: 'karaoke',
            title: `Ballad ${i % 3} (Fake)`,
            artist: 'Sample Singers',
            normalizedKey: `ballad ${i % 3} (fake)|sample singers`,
            singer: i % 3 === 0 ? 'couple' : 'me',
          },
        ]);
      }
    }

    await tx.insert(contentSections).values(
      ['home', 'schedule', 'travel', 'stay', 'venue', 'faq', 'registry'].map((key) => ({
        key,
        status: 'published' as const,
        publishedAt: new Date(),
      })),
    );
    await tx.insert(contentItems).values([
      {
        sectionKey: 'travel',
        type: 'airport',
        body: {
          code: 'XXX',
          name: `Sample Intl ${FAKE_MARKER}`,
          driveMinutesToArea: 40,
          recommended: true,
        },
      },
      {
        sectionKey: 'stay',
        type: 'hotel',
        body: {
          name: `Mossy Lantern Inn ${FAKE_MARKER}`,
          tier: 'mid',
          areaDistanceMiles: 12,
          url: 'https://example.test/hotel',
        },
      },
      {
        sectionKey: 'stay',
        type: 'roomBlock',
        visibility: 'household',
        body: { groupCode: 'FAKE-BLOCK', rate: '$0/night (Fake)', bookBy: '2027-04-21' },
      },
      {
        sectionKey: 'venue',
        type: 'venueLocation',
        visibility: 'household',
        body: {
          name: `The Hollow ${FAKE_MARKER}`,
          address: '123 Example Lane, Sampletown',
          lat: 0,
          lng: 0,
        },
      },
      {
        sectionKey: 'faq',
        type: 'faq',
        body: { question: 'What should I wear?', answer: `Placeholder answer ${FAKE_MARKER}` },
      },
    ]);
  });

  return { seeded: true, households: fake.length };
}
