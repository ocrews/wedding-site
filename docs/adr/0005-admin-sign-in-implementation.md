# ADR-0005: Admin sign-in implementation (amends ADR-0003)

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Owen

## Context

ADR-0003 chose GitHub sign-in with an allowlist for `/admin`. Building it raised three questions:
which kind of GitHub app, how PR previews sign in (their hostnames come and go), and where the
allowlist lives.

## Decision

- **GitHub App, not OAuth App**, one per environment (`staging`, `production`). GitHub Apps allow
  up to 10 redirect URIs, so production can list both the pre-launch and launch hostnames. The
  app requests no permissions, has no webhook, is never installed, and has no private key: only
  the client id + secret are used, for user sign-in. The user token is revoked right after
  reading `/user`.
- **Allowlist is the `ADMIN_GITHUB_IDS` environment variable** (numeric ids, per GitHub
  Environment). Every request re-checks it, so removing an id and redeploying revokes access.
  `admin_users` records who has signed in (and the audit log records each login); it is not the
  source of truth.
- **Admins: Owen only for now.** Haley only needs the guest-facing site. Adding an admin is a
  variable change plus a redeploy.
- **PR previews use a fake admin** (`ADMIN_AUTH=fake`): a same-origin POST signs in
  "Test Admin (Fake)". Env validation refuses `fake` on any stack except `pr-N`, `local`, `test`,
  so staging/production fail to boot if misconfigured. Previews stay behind Cloudflare Access and
  hold only fake data.
- **Rate limit:** 20 sign-in attempts per client IP per 10 minutes (Redis counter keyed by a
  hash of `CF-Connecting-IP`).
- **Secrets reach the host** as `app.env` (mode 600) in the stack directory, written by CI over
  SSH stdin on every deploy. Same path for future secrets (code pepper/encryption key).
- **Logs** never include query strings (OAuth `code`, later household codes), headers or cookies.

## Alternatives considered

| Option                          | Why not                                                           |
| ------------------------------- | ----------------------------------------------------------------- |
| OAuth App                       | One callback URL; prod would need re-pointing at launch           |
| Previews bounce through staging | Extra redirect hop and cross-host state for throwaway stacks      |
| Allowlist in `admin_users` only | Needs a bootstrap path to add the first admin; env var is simpler |

## Consequences

- Admin sign-in on staging/production turns on when that environment has
  `ADMIN_GITHUB_CLIENT_ID`; until then it's `off`.
- The rate limit trusts `CF-Connecting-IP`, which holds only because the api is reachable solely
  through the tunnel. Revisit if that changes.
