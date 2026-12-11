# ADR-0016: Code sign-in guard

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** Owen

## Context

Household codes are a word plus four characters (about 118 million possibilities). Sign-in was
limited to 10 tries per address per 15 minutes. That stops one person, but someone with many
addresses (a botnet, or one IPv6 connection that owns a whole /64 block of addresses) could
guess much faster across the ~100 real codes.

## Decision

- **IPv6 counts by /64.** The rate limit and failure counts use the address's /64 block for
  IPv6 (one connection usually owns the whole block); IPv4 addresses count one by one. Keys
  are hashed; no address is stored as-is.
- **Wrong codes are counted** per address (15 min) and site-wide (10 min), in Redis.
- **Cloudflare Turnstile**, when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set:
  - after 2 wrong codes from an address, its next try needs a Turnstile token;
  - during a site-wide spike (50+ wrong codes in 10 minutes), every sign-in needs one.
    The API answers `challenge_required` with the site key; the page loads Turnstile only then,
    and resends the code with the token. The token is checked with Cloudflare's siteverify.
- **Without Turnstile**, a spike cuts each address to 3 tries until it calms down.
- A spike is logged once as a warning (`event: login_spike`).
- A correct code clears that address's count.

## Consequences

- Guests who type their code right never see a check. A guest who mistypes twice sees one
  quick, usually invisible check.
- Guessing at scale needs to beat Turnstile on every attempt during a spike.
- Turnstile is free; it needs a widget made in Cloudflare and two GitHub settings per
  environment. Unset, the site still works (per-address limits only).
