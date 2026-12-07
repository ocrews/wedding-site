# ADR-0007: Guest sign-in and RSVP

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

Guests get a printed slip (ADR-0006). Scanning it or typing its code must sign the household in
and lead straight to the RSVP. ~80 households, mostly on phones, many not technical. Nothing
about the wedding may be visible without a code.

## Decision

- **Public page = title + code box only.** The title comes from `SITE_TITLE` (per environment;
  nothing real in the repo). No date, place or names without a code.
- **Slip link** is `/#code=CODE`. The page reads the fragment in the browser, removes it from the
  address bar, and posts it once to `POST /api/guest/login`. Typed codes are normalized (case,
  spaces, dashes).
- **Anti-enumeration:** unknown, malformed and revoked codes get the identical response; every
  attempt does a digest lookup; 10 attempts per client IP per 15 minutes.
- **Session:** random token in `__Host-hh` (HttpOnly, Secure, SameSite=Lax), stored hashed in
  Redis with the code's digest. It lasts until `GUEST_SESSION_UNTIL` (the day after the
  wedding; capped at 400 days by browsers). Reissuing or revoking a code ends its sessions.
- **RSVP = one submission per household** (`PUT /api/guest/rsvp`) that replaces the previous
  answer: yes/no for every named guest (required), optional email and dietary note, extras up to
  `max_extra_guests` (named, adult/kid), up to 6 song requests (DJ or karaoke; karaoke needs a
  singer). Guests can change it any time.
- **Correctness:** idempotency key per attempt (a retried submit replays the stored response; a
  reused key with a different body is rejected); `households.version` for optimistic concurrency
  (two people in a household answering at once → the second gets 409 and the latest answers);
  the extra-guest cap is enforced in the API and by the database trigger.
- **Gating:** every guest response is `Cache-Control: private, no-store` (the home page too);
  guest responses never include the household label, notes, code or other households; writes
  require a same-origin `Origin`. Tests prove each of these.
- **Theme:** tokens switched to emerald/forest green + gold.

## Alternatives considered

| Option                             | Why not                                                      |
| ---------------------------------- | ------------------------------------------------------------ |
| Code in path/query (`/c/CODE`)     | Lands in logs, history sync and `Referer`                    |
| Per-guest answers saved one by one | More requests and partial states; households answer together |
| Short sessions (30 days)           | Guests come back for details; re-entering a code is friction |
| Email magic links                  | We don't have guests' emails until they RSVP                 |

## Consequences

- Launch (making the main domain public) is a separate, approved infra step.
- Admin sees answers in `/admin`; RSVP exports and reminders come later.
