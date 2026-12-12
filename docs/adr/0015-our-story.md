# ADR-0015: "Our story" intro

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

Before guests see the site, the couple wants a short story: an 8-bit old man by the fire reads a
book about how they met. He is a quiet tribute to family who have passed. It should be possible
to swap the 8-bit pages for a 1–2 minute video of the couple, edit everything in admin, and let
older guests skip straight to a plain RSVP form.

## Decision

- **Two modes, chosen in Admin → Story:**
  - `pages`: an ordered list of pages, each an 8-bit scene (drawn on a canvas, no image files) or
    an uploaded clip, with a caption and a duration.
  - `video`: one full video played on the open book's pages, with an intro line from the old man
    and captions from a transcript typed in admin (`m:ss` per line, or spread evenly).
  - Video mode with no video uploaded falls back to the pages.
- **Closing card** ("In loving memory of …", names, a line) is stored in `site_settings`. Real
  names live only in the database.
- **Who must watch:** every household except test households and households with **Simple mode**
  (a per-household admin toggle, off by default). Simple mode opens the site at the RSVP form.
- **Once per device:** a `localStorage` flag. There's no skip on the first watch, but pause is
  allowed, captions are always on, and a screen-reader text version counts as watched.
  The server records the first watch per household (`story_watched_at`) for the admin tally.
- **No flash, no dead end:** the server renders a dark cover for households that must watch;
  an inline script hides it before paint on devices that have already watched, a `<noscript>`
  rule hides it without JavaScript, and if the story fails to load there is no gate at all.
- **Rewatch:** "▶ Our story" in the top bar, closable any time.
- **Video storage and delivery:** the photo bucket (ADR-0013), keys `<uuid>/clip.mp4`.
  - Uploads go in 48 MB pieces (Cloudflare caps a request at 100 MB) using S3 multipart, which
    needs equal-sized parts. Upload state is in memory with a 1 h expiry.
  - The first piece must start with an MP4 `ftyp` box.
  - Playback is household-gated with HTTP Range (206), at most 2 MB per response, so seeking works
    and API memory stays bounded. API `mem_limit` goes from 384m to 512m for upload pieces.
- **Motion and sound:** slow motion only, nothing flashes; reduced motion stills the art and shows
  captions at once. The fireside chiptune (the game's engine with a slower tune) starts muted
  behind a big "Sound on" button, and pauses while a video plays.
- **The pixel art's palette** is fixed (like the game's), not themed; the page around it uses
  design tokens.

## Consequences

- Guests watch about a minute once per device; family on several devices watch on each.
- Clearing site data or private browsing shows it again.
- Real video files live only in R2; staging/production need the photo bucket configured first.
- A browser must support the uploaded codec; H.264 MP4 (what phones export) plays everywhere.

## Update: the cinema intro (v2)

The story now opens in an old movie theatre, drawn as a 1930s sepia cartoon (vector SVG, original
art): a showman cranks a projector for about five seconds while red velvet curtains part, the lamp
comes on, and the view follows the beam and zooms into the screen. The couple's video plays on that
screen; until it is uploaded, the story pages play there instead, redrawn in the same cartoon style,
with captions shown as silent-film title cards. The 8-bit fireside room and pages are retired.
Sound (once the guest turns it on) is a projector clatter during the intro and an old-time piano,
both synthesised with Web Audio. Still mandatory once per household; no flashing; with reduced
motion the intro is a two-second still frame.
