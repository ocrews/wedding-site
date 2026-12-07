# ADR-0008: Guest info content (schedule, travel, stay, FAQ, registry)

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen
- **Implements:** Spec 0001, with the changes below

## Context

Guests need logistics: schedule, how to get there, where to stay, answers to common questions.
Spec 0001 planned a public/household split per item. Since then (ADR-0007) the public site
became "title + code box only".

## Decision

- **All content is household-only.** `GET /api/guest/content` requires a guest session and is
  `private, no-store`; there is no public content endpoint. This replaces Spec 0001's per-item
  public/household split and public `.ics` (the visibility column stays, set to `household`).
- **Typed items, validated by shared Zod schemas** (`packages/schema/src/content.ts`): event,
  airport, getting-around, venue, hotel (with optional room-block code/rate/book-by), faq,
  registry. The same module drives the admin forms, so the editor and the API can't drift.
- **Plain text only.** No Markdown or HTML: React escapes everything; line breaks are kept.
  Links are `https:` only and open with `noopener noreferrer`.
- **No embedded maps.** The venue card deep-links to Apple/Google Maps by address. No API keys,
  no third-party scripts.
- **Sections are shown when published and non-empty.** Admin can hide a section.
- **Admin editor:** add/edit (optimistic concurrency via `version`), reorder, delete, publish
  toggle, and an all-or-nothing JSON import (optionally replacing a section). Every change is
  audited.
- **Guest page:** one scroll with a sticky tab bar (RSVP + sections) and scroll-spy.
- **Real content never enters git.** Researched hotels, schedule and FAQ answers are imported in
  prod `/admin`; the seed has obviously fake placeholders for staging and previews.

## Consequences

- Spec 0001's public hero/countdown and calendar `.ics` are deferred; an `.ics` for signed-in
  households can come later.
- Adding a new item type = schema + fields + renderer, all in one place each.
