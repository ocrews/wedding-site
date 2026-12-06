# ADR-0003: Admin sign-in with GitHub and an allowlist

- **Status:** Accepted
- **Date:** 2026-12-06
- **Deciders:** Owen

## Context

The admin dashboard (`/admin`, `/api/admin/*`) holds the guest list, household codes, RSVPs and
planning data. Two people need it: Owen and Haley. Guests never do. The site is public, so the
admin surface must be locked down without making daily use painful on a phone.

## Decision

- Admins sign in with **GitHub** (OAuth authorization code flow with `state` + PKCE, no extra
  scopes). The API exchanges the code, reads the user's **numeric GitHub id**, and admits only
  ids present in `admin_users`. Anyone else gets 403 and nothing is stored.
- A successful sign-in creates a server-side admin session in Redis (random id, 12 h absolute
  lifetime) in a `__Host-admin` cookie: HttpOnly, Secure, SameSite=Lax. The GitHub token is
  discarded.
- One GitHub OAuth app per environment (staging, production); credentials live in GitHub
  Environments.
- Both admin GitHub accounts must have two-factor authentication on (checklist item).
- Cloudflare Access keeps guarding **staging and PR previews** as whole sites. Production
  `/admin` is not behind Access.
- Admin writes require a same-origin `Origin` header and are recorded in `audit_log`.

## Alternatives considered

| Option                                       | Why not                                                                                                                      |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare Access email PIN + app allowlist  | Works without a GitHub account, but Owen prefers GitHub sign-in, and it's one more login step on every new device.           |
| Access + GitHub (two locks)                  | Strongest, but two logins for two people on a low-traffic admin.                                                             |
| Access using GitHub as its identity provider | One login and edge-enforced, but ties admin auth to Zero Trust config instead of app code; harder to test in CI and locally. |
| Passwords / magic links                      | Password storage and email delivery to secure; GitHub already provides 2FA.                                                  |

## Consequences

- Haley needs a GitHub account with 2FA.
- Admin auth is plain app code: testable locally and in CI with a mocked GitHub.
- No edge-level gate on production `/admin`; rate limits on the callback and the allowlist are the
  controls, plus GitHub's own login protections.
- If GitHub is down, admin sign-in is down; guest RSVP is unaffected.
