# ADR-0017: The Wedding Gazette look

- Status: accepted
- Date: 2026-12-12

## Context

The guest site had three theme presets (lantern, meadow, rave) chosen in Admin → Site. They read
as flat and generic, and the couple settled on one direction after several rounds of drafts: an
old evening newspaper, dark by default.

## Decision

- One look for every guest: **The Wedding Gazette**, a `gazette` token set in
  `packages/ui/src/tokens.css` plus newspaper styling in `apps/web/app/globals.css` (`.gz-*`):
  newsprint grain from a small SVG noise tile, a fold crease, letterpress text, stamped buttons,
  pasted-on clippings, halftone photos (full colour when opened) and a dashed reply coupon.
- The retired presets still parse: `siteSettingsSchema` maps `lantern`/`meadow`/`rave` to
  `gazette`, so rows already in the database keep working.
- Editions: the evening edition normally; a wedding-weekend edition the day before through the
  day after; a special late edition on the day itself (`edition()` in `_guest/hero.tsx`).
- Drawings are static, hand-inked style SVGs in `apps/web/public/gazette/` (tent with the couple
  at the decks, the moving-picture showman and film frame, gramophone, chicken). Generic figures
  only; no likenesses or photos. The web image now copies `public/`.
- Music on the site and in the game is an original ragtime tune on a synthesized parlor piano
  (`apps/game/src/audio.ts`); game sound effects stay 8-bit.
- Admin → Page can download every item section as import-ready JSON, so real copy can be
  edited outside the site and re-imported without ever touching the repo.

## Consequences

- Admin's "Look" choice has one option until another edition is designed.
- Fonts added (self-hosted via @fontsource): UnifrakturMaguntia, Abril Fatface, Old Standard TT,
  Special Elite.
