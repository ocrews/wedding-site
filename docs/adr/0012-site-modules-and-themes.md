# ADR-0012: Guest page modules, theme presets and shared song requests

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

The guest page was a single narrow column: RSVP and then the info sections from ADR-0008, in a
fixed order. We want a fuller page in the "lantern tent" look (sticky nav, hero with a countdown,
story, wedding party, map, things to do, song requests, a guest wall). We also want to add,
remove, reorder and replace any of it from admin without a deploy, and to be able to change the
look later without touching each component.

## Decision

- **Everything below the hero is a module.** `MODULES` in `@wedding/schema/content` lists each
  one with a default label, order and visibility:
  - **Item modules** (story, schedule, travel, stay, party, map, nearby, FAQ, registry) hold
    items that admin edits.
  - **Widget modules** (RSVP, songs, guest wall, game card) show live data.

  Admin → Page shows every module in page order. Each one can be moved up or down, renamed and
  shown or hidden. RSVP is `required`: it can't be hidden. `content_sections` stores the
  overrides (`sort_order`, `label`, `status`); a module without a row uses the registry defaults.
  To add a module, add one registry entry and one renderer case in
  `apps/web/app/_guest/modules.tsx` (plus item types if it has items).

- **New item types:**
  - `story` and `milestone`: our story.
  - `member`: the wedding party.
  - `spot`: a map pin, placed by percent across and down a drawn illustration. It has no real
    coordinates.
  - `place`: things to do nearby, each with an https link.

  Admin forms are generated from `ITEM_FIELDS`, as before.

- **Theme presets, not free-form theming.** `packages/ui/src/tokens.css` defines three token
  sets:
  - `lantern`: the default, green and gold.
  - `meadow`: cream and ink.
  - `rave`: black and neon.

  Admin → Site & songs picks one; the guest page sets `data-theme`. Components use only tokens
  (colors, fonts, display weight, card radius, border width), so a preset changes the look and
  no component changes. Fonts are self-hosted with `@fontsource`, so there are no third-party
  requests. Browsers download only the fonts the active preset uses.

- **Site settings** (`site_settings`, one row, versioned): theme, ceremony date and time with a
  UTC offset (for the countdown), and the line above and the line below the names. Real values
  live only in the database.
- **Shared song requests with upvotes.** RSVP song requests stay where they are. When admin
  approves a DJ song, it goes on a shared list that every household can upvote. The list ranks
  songs by distinct households, counting requesters and voters together. Moderation uses the
  same rules as congrats messages: other households see nothing until admin approves it.
  - Approval is per song, grouped by `normalized_key`.
  - A household that asks for an already-approved or already-hidden song gets the same status.
  - Re-saving an RSVP keeps the status.
  - Votes (`song_votes`) are keyed by household + `normalized_key`, so they survive RSVP
    re-saves, which replace a household's request rows.
- **Guest wall** reuses the approved congrats messages from the game (ADR-0009): first name and
  text only, newest first, test households left out. Guests still write them in the game.
- **Gating** is unchanged: `/guest/songs`, `/guest/songs/vote` and `/guest/wall` need a household
  session, send `private, no-store`, and return 404 while their module is hidden. Writes are
  same-origin. Admin changes are audited.

## Alternatives considered

| Option                                  | Why not                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------- |
| Free-form color/font pickers in admin   | Easy to make unreadable (contrast) or slow (fonts); presets are tested.     |
| Page-builder JSON (arbitrary blocks)    | Much bigger editor and render surface for little gain; modules suffice.     |
| Song requests unmoderated               | Other households would see unreviewed text.                                 |
| Votes keyed to song request rows        | RSVP re-saves replace rows, so votes would vanish.                          |
| Photo uploads now (story/party/gallery) | Needs object storage + moderation; deferred to v2.0 (initials and art now). |

## Consequences

- One migration (0008): `site_settings`, `song_votes`, and `sort_order`/`label` on
  `content_sections`.
- The guest page is wider (`max-w-6xl`). The RSVP form and game card stay narrow.
- The hero and the code-entry page show an SVG tent scene in theme colours: two generic
  silhouettes at the DJ table, string lights, and lasers that sweep slowly and drift through
  colours. Nothing flashes, and it holds still with reduced motion.
- The corner mushroom moved to the bottom-left so it no longer covers the sticky nav.
- Fake seed data covers every module, so previews and staging show the full page.
