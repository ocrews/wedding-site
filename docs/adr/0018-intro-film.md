# ADR-0018: An intro film before the story

- Status: accepted
- Date: 2026-12-12

## Context

The couple made a short opening film (a silent-era picture palace: the projectionist cranks, the
curtains part, a title card) to play before their own video. Browsers block sound until the
visitor taps, and the opening music matters. The film is real media, so it lives in object
storage like the other story videos, never in the repo.

## Decision

- A third story upload slot, **the intro film** (`target: 'film'`), uploaded in pieces like the
  full video and stored at a fresh object id each time. `site_settings.story` gains server-set
  `filmId`/`filmBytes`; saving the other settings keeps them. Admin can remove it.
- Guests stream it from `/guest/story/video/film` with HTTP ranges, household-gated and
  `private, no-store`, same as the other clips (tested).
- With a film, the player opens on a silent-film "Kindly take your seat" card. Its button starts
  the film inside the tap, so it plays with sound; a link starts it muted. The film replaces the
  old man's intro line. The couple's video then fades up from black (no book frame). Without the
  couple's video the story pages follow the film, as before.
- The closing card is a silent-film title card for every mode (white on black, double rule, grain,
  a gentle flicker that stops with reduced motion).
- The film's free 3D models are CC BY 4.0, so the guest site footer credits their artists; the
  music is a 1921 recording, public domain in the US.

## Consequences

- One more object in storage and one more route to the existing streaming code; no schema
  migration (settings are JSON).
- The first watch still can't be skipped; the film counts toward reaching the closing card.
