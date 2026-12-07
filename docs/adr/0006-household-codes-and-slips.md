# ADR-0006: Household codes, guest-list import and printed slips

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Owen

## Context

Each invitation envelope gets a printed slip with a code; the code is the guest's only login.
The guest list exists as a short note (one line per household, "Name +N"), not a full database.
Slips go out by the end of December, so the import → codes → PDF path has to be dependable and
the codes must keep working for months.

## Decision

- **Code format `WORD-XXXX`**: 128 nature/glow words + 4 characters from a
  31-character alphabet with no `0 O 1 I L`. About 26.6 bits; with per-IP rate limits on lookup
  (PR D) and ~80 live codes, guessing is impractical. Input is normalized (case, spaces, dashes).
- **Storage:** HMAC-SHA256 digest (unique index, for lookup) + AES-256-GCM ciphertext with the
  household id as associated data (so admins can reprint; a ciphertext copied to another row
  fails to decrypt). Keys are derived with HKDF from two random secrets, `CODE_PEPPER` and
  `CODE_ENC_KEY`, required on staging/production; previews use fixed dev keys (fake data only).
  **Production keys must never change once slips are printed.**
- **Import:** CSV, one row per household: `household, guests (;-separated), extra_guests, notes`.
  Preview first, then apply. Household names are unique (case-insensitive), so re-uploading an
  updated list only adds new households and never changes an existing code. Bad rows are
  reported by line and block the import.
- **Guests:** named invitees are created from the list; everyone else (spouses, kids, plus-ones)
  is an "extra" the household adds at RSVP, up to `max_extra_guests` (now 0–10).
- **Slips:** US Letter PDF, 2 × 5 slips of 3.5" × 2" with crop marks. Each slip: QR code,
  "Scan to RSVP", the site host, the code, and a tiny envelope number (`households.number`). No
  names, so a lost slip doesn't say whose it is. The QR encodes `SLIP_BASE_URL/#code=CODE`: the
  code rides in the URL **fragment**, which browsers never send to servers or in `Referer`.
  `SLIP_BASE_URL` must be the launch domain in production.
- **Admin API:** every route needs an admin session; writes need a same-origin `Origin`;
  household edits use the `version` column (409 on conflict). Revealing, reissuing, revoking and
  printing codes are audited; codes never appear in logs or the audit log.
- **Libraries:** `pdf-lib` (PDF) and `qrcode` (QR matrix, drawn as vectors). Both pure JS, used
  only for the admin PDF.

## Alternatives considered

| Option                        | Why not                                                                |
| ----------------------------- | ---------------------------------------------------------------------- |
| Codes only, no guest list     | Can't match slips to envelopes, chase non-responders, or greet by name |
| Random 8-char codes           | Harder to read aloud and type than a word + 4                          |
| Hash only (no ciphertext)     | A lost slip would need a new code instead of a reprint                 |
| Code in the URL path or query | Ends up in server/proxy logs, browser history sync and `Referer`       |
| Names on slips                | A dropped slip would identify the household                            |
| Headless-Chrome PDF           | Heavy runtime dependency for one admin download                        |

## Consequences

- Household login (PR D) reads `#code=` client-side and posts it; it must also accept typed codes.
- Losing `CODE_ENC_KEY` means codes can't be reprinted (they still work); losing `CODE_PEPPER`
  means every printed code stops working. Both are kept in Bitwarden.
