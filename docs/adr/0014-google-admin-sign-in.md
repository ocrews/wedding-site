# ADR-0014: "Sign in with Google" for admin

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

Admin sign-in is GitHub-only (ADR-0003): an allowlist of numeric GitHub user ids. A second admin
needs access without creating a GitHub account. Sharing one login would muddle the audit log.

## Decision

- **Google as a second provider**, alongside GitHub, on stacks with real sign-in
  (`ADMIN_AUTH=github`). It's on only when all three settings are present:
  - `ADMIN_GOOGLE_CLIENT_ID` (variable)
  - `ADMIN_GOOGLE_CLIENT_SECRET` (secret)
  - `ADMIN_GOOGLE_EMAILS` (secret, because it's personal data)
- **Flow:** OpenID Connect authorization code with state (bound to a `__Host-` cookie), PKCE and a
  nonce. The callback is `/api/admin/auth/google/callback`.
  - The ID token comes straight from Google's token endpoint over TLS with our client secret, so,
    as OIDC Core §3.1.3.7 allows, we check its claims instead of its signature: issuer, audience,
    expiry and nonce. This adds no JWT library.
  - The access token is never used or stored.
- **Allowlist by verified email:**
  - The Google account must report `email_verified` and its (lowercased) email must be listed.
  - The email is re-checked on every request, like GitHub ids, so removing it and redeploying
    revokes access.
  - Removing Google sign-in entirely does too.
- **Same sessions as GitHub:** the opaque Redis session, the 12-hour lifetime and the same-origin
  checks are unchanged.
  - Sessions now record a `provider` and an `actor`, which the audit log uses. GitHub admins keep
    their numeric id; Google admins are `google:<sub>`.
  - `admin_users` gains `google_sub` and `email` (migration 0010), with exactly one identity per
    row.

## Alternatives considered

| Option                             | Why not                                                                |
| ---------------------------------- | ---------------------------------------------------------------------- |
| A GitHub account for the new admin | Fine too, but they'd rather not have one.                              |
| Cloudflare Access email codes      | Needs Terraform + verifying Access JWTs in the app; more moving parts. |
| Email magic links                  | No email sending in the stack yet.                                     |
| Shared login                       | One identity for two people; audit log can't tell them apart.          |

## Consequences

- Setup is a Google Cloud project with an OAuth client ("Web application"), authorized redirect
  URIs for staging and production, and the three settings per GitHub environment.
- Google's consent screen shows the app's name and asks only for `openid email profile`.
