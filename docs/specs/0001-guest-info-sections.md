# Spec 0001: Guest info sections (travel, hotels, venue, schedule, FAQ)

- **Status:** Ready to build
- **Milestone:** v0.2, before slips are mailed (target end of Dec 2026)
- **Depends on:** content CMS tables, household session (household login PR)
- **Owner:** Owen · **Builder:** Claude Code

This spec covers what the guest-facing info sections contain, which parts are public vs
household-only, the data shape, and how to verify it. It does **not** contain real content:
hotel names, addresses, codes, links and venue details are entered in `/admin` and live only
in Postgres (see `CLAUDE.md`, rule 1). Examples below use obviously fake values.

## 1. Why these sections

Guests use a wedding site for logistics more than anything else. Planning guides from Zola,
The Knot, Joy and Riley & Grey agree on the same core set (sources at the end):

- where and when (schedule), how to get there (airport, drive, parking), where to stay
  (room block + alternatives), and answers to predictable questions (FAQ);
- room-block details must include the **booking link or phone, group code, rate, and the
  booking deadline**, plus what happens after the deadline;
- 2–3 alternative hotels at different price points, with distance to the event;
- transportation: shuttle (if any), rideshare reliability, parking; recommend a rental car where
  rideshare is unreliable;
- FAQ: dress code, kids, plus-ones, arrival time, indoor/outdoor and weather, parking,
  accessibility, dietary needs;
- avoid putting the registry on the homepage or in printed invitations.

Our twist: the **venue location is household-only** (decided). Public text is written around
the general area; anything that would locate the venue appears only after a valid code.

## 2. Sections and visibility

The guest portal is one continuous scroll with a sticky tab bar (scroll-spy). Order below is
the scroll order. Tab labels are short so they fit one row on a phone.

| Tab      | Section                          | Public                                                        | Household only                                                            |
| -------- | -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Home     | Hero, countdown, add-to-calendar | names, date, city/area, countdown, public `.ics`              | household `.ics` with venue address                                       |
| Schedule | Day-of timeline                  | event names + times                                           | location per event, "arrive by" note tied to venue                        |
| Travel   | Airports, getting here, map      | airports, drive time to the **area**, rideshare/rental advice | venue address, map pin, directions links, parking/entrance, shuttle times |
| Stay     | Hotels                           | hotel list with tier, distance to the **area**, link-outs     | room-block code, block rate, booking deadline                             |
| FAQ      | Questions                        | everything not location-revealing                             | Q&As that mention the venue (parking, restrooms, terrain)                 |
| Registry | Link-outs                        | yes (not on Home)                                             | —                                                                         |
| RSVP     | Form                             | "Enter your code" prompt                                      | the form (v1.0)                                                           |

Rules:

- Visibility is **per item**, not per section. A section is shown if it has at least one item the
  viewer may see; otherwise its tab is hidden.
- Household items are filtered **in the API**, never hidden with CSS/JS. Unauthenticated
  responses must not contain them in any field (including IDs, counts, or `sort_order` gaps
  that hint at hidden items).
- Responses that include household items: `Cache-Control: private, no-store`. Public responses
  may be cached at the edge for 60 s.
- Block codes and deadlines are household-only because they are effectively invite-only perks
  and reveal which hotel is nearest the venue.

## 3. Content model

Extends the CMS tables from the architecture doc (`content_sections`, `content_items`). Each
item has `type`, `visibility` (`public` | `household`), `sort_order`, `version`, and a typed
`body` validated by a per-type Zod schema in `packages/schema`.

```ts
// packages/schema/src/content/items.ts (shape only)
type Airport = {
  code: string; // "MCI"
  name: string;
  driveMinutesToArea: number;
  recommended: boolean;
  notes?: string; // "Rideshare is easy from here"
};

type Hotel = {
  name: string;
  tier: 'budget' | 'mid' | 'upscale';
  areaDistanceMiles: number; // distance to the general area (public)
  url: string; // booking or info link
  phone?: string;
  amenities?: string[]; // "free breakfast", "pool", "shuttle"
  // household-only fields live in a separate RoomBlock item (see below)
};

type RoomBlock = {
  // always visibility = household
  hotelItemId: string; // links to a Hotel item
  groupCode?: string;
  bookingUrl?: string; // group booking link
  rate?: string; // "$129/night"
  bookBy: string; // ISO date
  afterDeadline: string; // "Rooms released to the public at regular rates"
};

type Transport = {
  kind: 'rideshare' | 'rental' | 'shuttle' | 'parking' | 'other';
  title: string;
  body: string; // short markdown
  times?: { label: string; time: string }[]; // shuttle runs
};

type VenueLocation = {
  // always visibility = household
  name: string;
  address: string;
  lat: number;
  lng: number;
  entranceNotes?: string; // "Park on the grass past the gate"
  accessibilityNotes?: string;
};

type ScheduleEvent = {
  title: string; // "Ceremony"
  start: string;
  end?: string; // ISO datetime, America/Chicago
  publicNote?: string;
  venueNote?: string; // stripped from public responses
};

type FaqItem = { question: string; answer: string }; // answer: short markdown
type RegistryLink = { label: string; url: string };
```

Notes:

- Split public and household data into **separate items** rather than masking fields inside one
  item. Filtering whole rows by `visibility` is simpler to test and harder to leak.
  `ScheduleEvent.venueNote` is the one exception: the API serializer drops it for public viewers,
  with its own test.
- All URLs validated as `https:`; link-outs render with `rel="noopener noreferrer"` and
  `target="_blank"`.
- Markdown is a small safe subset (bold, italics, links, lists). Render with a sanitizer; no raw
  HTML.

## 4. Maps and directions

- **No embedded map widget** in v0.2: no API keys, no third-party scripts, no tracking.
- Household view shows the address plus **Directions** buttons that deep-link out:
  - Apple Maps `https://maps.apple.com/?daddr=<lat>,<lng>`
  - Google Maps `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>`
  - Each button also offers "Copy address".
- Public Travel section shows a simple **illustrated area map** (SVG in `packages/ui`, theme
  style) with the airport and a "general area" marker. It must not encode real venue
  coordinates (rule also applies to game assets).
- Optional later: per-hotel "Directions from hotel" links in the household view.

## 5. UX

- Mobile first; every section readable at 360 px. Tap targets ≥ 44 px.
- **Stay** cards: name, tier badge, distance, amenities, "Book" link. Household view adds a
  highlighted block panel with code (copy button), rate, and "Book by" date. Past `bookBy`
  dates show "Block closed; regular rates apply" automatically.
- **Travel**: recommended airport first, with drive time; then "Getting around" cards
  (rental / rideshare / shuttle / parking). If shuttle times exist, show them as a small timeline.
- **FAQ**: accordion; deep-linkable via `#faq-<slug>`; a search box only if there are more than
  12 items.
- Public views of gated sections show a single inline prompt: "Enter the code from your card to
  see the venue and hotel details." It opens the code entry, then scrolls back to the section.
- Empty state for admins only: "No hotels yet. Add one in Admin → Content → Stay."

## 6. Admin

- Content editor per section: list, add, edit, reorder (drag + keyboard), toggle visibility,
  draft → publish, version history. Optimistic concurrency via `version`.
- Type-specific forms built from the Zod schemas; inline validation messages.
- "Preview as guest" and "Preview as public" toggles that call the real API with each role.
- Every publish writes `audit_log`.

## 7. Starter FAQ (fill in real answers in admin)

Seed these questions in staging with `@wedding/seed` placeholder answers so the layout is
testable. Real answers are entered in prod admin.

1. What should I wear? (outdoor tent, evening, grass: shoe advice)
2. What if the weather turns? (tent, layers, rain plan)
3. Are kids invited? (by household: the code shows who's included)
4. Can I bring a plus-one? (shows your household's allowance after login)
5. What time should I arrive?
6. Where do I park? (household)
7. Is the venue accessible? (household)
8. Will there be food for dietary needs? (yes: tell us in the RSVP)
9. Is it OK to take photos during the ceremony?
10. When is the RSVP deadline, and can I change my answer?
11. Who do I contact with questions? (text/call: number entered in admin, household only)

## 8. API

```
GET  /api/content/:section          public or household view, by session
GET  /api/content                    all sections the viewer can see (single round trip for the scroll page)
GET  /api/calendar.ics               public or household variant, by session
PUT  /api/admin/content/:section/items/:id    (admin scope, If-Match: version)
POST /api/admin/content/:section/publish
```

- Response shape is identical for public and household callers; household-only items are absent,
  never `null` placeholders.
- Rate limit `/api/content*`: 60 req/min per IP; it's cheap, but it's also a probe surface.

## 9. Acceptance criteria

- [ ] All seven tabs render from API data in staging (fake seed), in scroll order, with scroll-spy.
- [ ] Unauthenticated `GET /api/content` contains zero `household` items and no `venueNote`,
      verified by an API test that seeds one of each type with sentinel strings and asserts none
      appear in the public response body.
- [ ] Same request with a valid household session includes them; with a **revoked** code it does
      not.
- [ ] Household responses carry `Cache-Control: private, no-store`; public ones do not include
      household data under any cache key.
- [ ] Public `.ics` has date + city only; household `.ics` includes the address.
- [ ] Room block shows "Block closed" automatically after `bookBy`.
- [ ] Directions buttons open Apple/Google Maps with the stored coordinates.
- [ ] Lighthouse mobile: accessibility ≥ 95, performance ≥ 90 on the preview URL.
- [ ] `pnpm pii-guard` passes; no real names, addresses, codes or links in the diff.

## 10. Build order (one PR each)

1. Content schemas + migrations + seed (`packages/schema`, `packages/seed`), API read routes
   with visibility filtering and the leak tests above.
2. Guest page sections + sticky tabs + gated prompt (web).
3. Admin content editor (CRUD, reorder, publish, preview-as).
4. Calendar `.ics` variants + directions links + illustrated area map.

## Sources

- Joy, "What to put on your wedding website: the complete checklist":
  https://withjoy.com/blog/what-to-put-on-your-wedding-website-the-complete-checklist/
- Riley & Grey, "Destination wedding websites: what to include for traveling guests":
  https://www.rileygrey.com/wedding-guide/wedding-planning/destination-wedding-websites-what-to-include-for-traveling-guests
- The Knot, "What to include on your wedding website":
  https://www.theknot.com/content/what-to-include-on-wedding-website
- Zola, "Wedding website FAQ ideas":
  https://www.zola.com/expert-advice/wedding-website-faq-ideas
