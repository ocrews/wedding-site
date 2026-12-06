# Architecture

Target end state (v2.0), with build status on every component. Real values (domain, emails,
IPs, codes) are placeholders here; they live only in GitHub settings and the database.

**Status key:** ✅ built (in a merged or open PR) · 🔜 planned for RSVP launch (v0.2–v1.0) · 🔮 later (v1.1–v2.0)

Related: [ADR-0001 monorepo](adr/0001-typescript-monorepo.md) ·
[ADR-0002 hosting and ingress](adr/0002-hosting-and-ingress.md) ·
[ADR-0003 admin sign-in](adr/0003-admin-authentication.md) ·
[infra runbook](../infra/README.md) · [Spec 0001 guest info sections](specs/0001-guest-info-sections.md)

## 1. System overview

```mermaid
flowchart LR
  subgraph clients[Clients]
    guest[Guest browser<br/>site + 8-bit game]
    admin[Owen & Haley<br/>admin in browser]
  end

  subgraph cf[Cloudflare]
    edge[Edge<br/>DNS · TLS · WAF · rate limits]
    access[Access<br/>staging + previews]
    tunnel[Tunnel]
  end

  subgraph host["Droplet (prod) · firewall: inbound 22/tcp only"]
    cfd[cloudflared]
    caddy[Caddy :80]
    sock[socket proxy :2375]
    web[web · Next.js :3000]
    api[api · Fastify :4000]
    worker[worker · BullMQ :4100 health]
    pg[(Postgres 16 :5432)]
    redis[(Redis 7 :6379)]
  end

  subgraph ext[Third-party]
    r2[(Cloudflare R2)]
    mail[Email provider]
    obs[Sentry + uptime]
    ghcr[GHCR]
  end

  subgraph delivery[Delivery]
    gha[GitHub Actions]
    iac[Terraform + Ansible]
  end

  guest -- "HTTPS 443" --> edge
  admin -- "HTTPS 443" --> edge
  edge --> tunnel
  access -.-> tunnel
  api -.->|"OAuth 443"| gh[GitHub sign-in]
  cfd -- "outbound 7844" --> tunnel
  cfd --> caddy
  caddy --> web
  caddy -- "/api/*" --> api
  caddy -.-> sock
  web -- SSR --> api
  api --> pg
  api --> redis
  worker --> pg
  worker --> redis
  worker -- "S3 443" --> r2
  worker -- 443 --> mail
  api -.-> obs
  gha -.->|"SSH 22 deploy"| host
  gha -.->|push| ghcr
  host -.->|"pull 443"| ghcr
  iac -.->|provision| host
```

| Component                       | Role                                                    | Status                                           |
| ------------------------------- | ------------------------------------------------------- | ------------------------------------------------ |
| Cloudflare edge                 | DNS, TLS, WAF, rate limits, caching of public responses | ✅ DNS · 🔜 WAF/rate-limit rules                 |
| Cloudflare Access               | Email PIN gate for staging and PR previews              | ✅ Terraform (staging, pre-launch prod)          |
| Cloudflare Tunnel + cloudflared | Only path for web traffic into the host                 | ✅                                               |
| Caddy (caddy-docker-proxy)      | Host/path routing from container labels                 | ✅                                               |
| Docker socket proxy             | Read-only Docker API for Caddy                          | ✅                                               |
| web (Next.js)                   | Guest site, `/admin` UI, game bundle                    | ✅ scaffold · 🔜 sections, RSVP, admin · 🔮 game |
| api (Fastify)                   | Public, household and admin scopes                      | ✅ scaffold + health · 🔜 everything else        |
| worker (BullMQ)                 | Email, CSV import, slip PDFs, backups, reminders        | ✅ scaffold · 🔜 jobs                            |
| Postgres 16                     | Source of truth                                         | ✅ running · 🔜 schema + migrations              |
| Redis 7                         | Sessions, rate limits, job queue                        | ✅ running · 🔜 used                             |
| R2                              | Terraform state, backups, photos, sprites               | ✅ state · 🔜 backups · 🔮 photos                |
| Email provider                  | RSVP confirmations, reminders                           | 🔜 (provider TBD)                                |
| Sentry + uptime checks          | Errors, traces, availability                            | 🔜                                               |
| GitHub Actions + GHCR           | CI, images, previews, deploys                           | ✅                                               |
| Terraform + Ansible             | DigitalOcean + Cloudflare provisioning, host config     | ✅                                               |

## 2. Network and ports

Only SSH is reachable from the internet. Web traffic arrives through the tunnel, which the host
opens outbound. Containers use two private Docker networks: `edge` (Caddy ↔ web/api) and
`internal` (apps ↔ data); the socket proxy sits on a third, `internal: true` network.

| Component       | Listens                    | Reachable from                  | Notes                                            |
| --------------- | -------------------------- | ------------------------------- | ------------------------------------------------ |
| Cloudflare edge | 443 (80 → 443)             | Internet                        | TLS terminates here                              |
| sshd            | 22/tcp                     | Internet, key only              | Only inbound port; fail2ban; `AllowUsers deploy` |
| cloudflared     | outbound 7844 (QUIC/HTTP2) | n/a (no listener)               | Metrics :2000 inside its container               |
| Caddy           | 80                         | `edge` network                  | Plain HTTP inside the host                       |
| web             | 3000                       | `edge` + `internal`             |                                                  |
| api             | 4000                       | `edge` + `internal`             | `/healthz`, `/readyz`                            |
| worker          | 4100 (health only)         | `internal`                      |                                                  |
| Postgres        | 5432                       | `internal`                      | Password generated on the host                   |
| Redis           | 6379                       | `internal`                      |                                                  |
| Socket proxy    | 2375                       | `socket` (internal)             | `POST=0`; containers, networks, events only      |
| Egress          | 443                        | to R2, GHCR, email, Sentry, apt |                                                  |

Local development (Compose) binds 3000, 4000 and 5432 to `127.0.0.1` only.

## 3. Trust levels and authorization

| Actor                      | Public content | Household content (venue, block codes, parking) | RSVP               | Admin API | Hosts                 |
| -------------------------- | -------------- | ----------------------------------------------- | ------------------ | --------- | --------------------- |
| Anyone                     | yes            | no                                              | no                 | no        | no                    |
| Household (code session)   | yes            | yes                                             | own household only | no        | no                    |
| Admin (GitHub + allowlist) | yes            | yes                                             | all, audited       | yes       | no                    |
| GitHub Actions             | no             | no                                              | no                 | no        | `deploy` user via SSH |
| Owen (operator)            | yes            | yes                                             | yes                | yes       | SSH + Infra workflow  |

Rules:

- Authorization is enforced in the API. Household-only rows are filtered out of responses; the
  UI hiding things is never the control.
- Every household query is scoped by the session's `household_id`; guests in an RSVP must belong
  to it. Tests prove unauthenticated and revoked sessions never receive household data.
- Admin and guest sessions are separate scopes; a guest session can never call `/api/admin/*`.

### Guest sign-in (household code) 🔜

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant CF as Cloudflare
  participant A as api
  participant R as Redis
  participant P as Postgres
  B->>CF: GET /c/MOSS-7K4Q (slip QR) or POST /api/session {code}
  CF->>A: via tunnel + Caddy
  A->>R: rate limit (10 / 15 min per IP, global ceiling)
  A->>P: find household by HMAC-SHA256(code, pepper)
  alt valid and active
    A->>R: store session (256-bit random id, 30-day sliding)
    A-->>B: Set-Cookie __Host-hh (HttpOnly, Secure, SameSite=Lax), 303 → /
  else unknown or revoked
    A-->>B: same shape and timing, generic error
  end
```

- Codes: 4-letter word + 4 chars from an unambiguous alphabet. Stored as an HMAC digest for
  lookup plus an AES-256-GCM copy so admin can reprint a slip.
- The deep-link route redirects immediately so the code leaves the address bar, and sends
  `Referrer-Policy: no-referrer`.
- Revoking a code deletes its sessions; status is rechecked on every request.

### Admin sign-in (GitHub + allowlist) 🔜

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as api
  participant G as GitHub
  participant R as Redis
  participant P as Postgres
  B->>A: GET /admin (no admin session)
  A-->>B: 302 to GitHub authorize (state + PKCE, no extra scopes)
  B->>G: sign in (GitHub 2FA)
  G-->>B: 302 /api/admin/auth/callback?code&state
  B->>A: callback
  A->>A: check state + PKCE verifier
  A->>G: exchange code (client secret), GET /user
  A->>P: numeric GitHub user id in admin_users?
  alt allowlisted
    A->>R: admin session (random id, 12 h absolute)
    A-->>B: Set-Cookie __Host-admin (HttpOnly, Secure, SameSite=Lax), 303 → /admin
  else not allowlisted
    A-->>B: 403, nothing stored
  end
```

- Allowlist keys on the **numeric GitHub user id**, not the username, which can change.
- One GitHub OAuth app per environment (callback URLs differ); client id/secret in GitHub
  Environments.
- No GitHub token is kept after sign-in: the app needs the identity, not API access.
- Both admin GitHub accounts must have 2FA on; GitHub can't report that to an OAuth app, so it's
  a checklist item, not a code check.
- Admin session is separate from guest sessions; every admin write lands in `audit_log` (actor,
  entity, action, before, after). Mutating admin requests also require a same-origin `Origin`.
- Cloudflare Access still guards staging and PR previews (whole site), not production `/admin`.

## 4. Data flows

**RSVP 🔜**

1. Form or game sends JSON with an `Idempotency-Key`.
2. API checks the household session and guest membership; Zod validates.
3. One transaction writes `rsvps` with a `version` check (optimistic concurrency) plus an audit row.
4. Worker sends the guest a confirmation and the couple a summary.
5. A retry with the same key returns the first result. Edits allowed until the deadline.

**Content 🔜** (see [Spec 0001](specs/0001-guest-info-sections.md))

1. Admin edits, drafts, publishes; versioned and audited.
2. Public responses contain only `visibility = public` items; edge-cacheable for 60 s.
3. Household responses add household items and send `Cache-Control: private, no-store`.

**Photos and guestbook 🔮**

1. API issues a short-lived presigned PUT to a private R2 bucket.
2. Browser uploads directly to R2.
3. Worker strips EXIF/location, makes thumbnails, queues for moderation.
4. Approved photos served to households through signed, expiring URLs.

**Delivery ✅**

1. PR: lint, typecheck, tests, PII guard, gitleaks, compose smoke test, infra lint.
2. PR images → GHCR → preview at `pr-N.<domain>` behind Access; removed on close.
3. Merge to `main` → staging. Tag `v*` → production after approval.
4. Deploy SSHes in as `deploy`, pulls images, `docker compose up --wait`, smoke-tests through Caddy.

## 5. Security controls

| Layer        | Controls                                                                                                                                                                 | Status                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Edge         | TLS (Universal SSL), WAF managed rules, rate limit on `/api/session` and admin callback, Access on staging/previews, origin IP never in DNS                              | ✅ TLS/Access/tunnel · 🔜 WAF + rate-limit rules, HSTS |
| Host         | Firewall inbound 22 only; SSH key-only, no root, `AllowUsers deploy`, fail2ban; unattended upgrades; bounded logs; socket proxy                                          | ✅                                                     |
| App          | Zod on all input; env validated at boot; CSP with nonces, `frame-ancestors 'none'`; CSRF via SameSite + Origin check + JSON-only writes; no bodies/cookies/codes in logs | ✅ headers, env · 🔜 rest                              |
| Data         | Codes as HMAC + AES-GCM; nightly `pg_dump` encrypted with age → private R2, 30-day retention, monthly restore test; staging uses fake data only                          | 🔜                                                     |
| Supply chain | Actions pinned to SHAs; Dependabot; image pins checked in CI; secrets only in GitHub Environments; PII guard + private denylist                                          | ✅ · 🔜 Trivy/CodeQL                                   |

## 6. Secrets

| Secret                                                  | Stored in                                          | Used by                  |
| ------------------------------------------------------- | -------------------------------------------------- | ------------------------ |
| Code pepper, code encryption key                        | GitHub Environment → host `.env` (0600)            | api                      |
| Postgres password                                       | Generated on the host at first deploy              | api, worker              |
| Tunnel token                                            | Terraform output → host `.env` via Ansible         | cloudflared              |
| DigitalOcean, Cloudflare API tokens                     | GitHub secrets                                     | Infra, Preview workflows |
| Deploy SSH keys (one per stack)                         | GitHub Environments                                | Deploy, Preview, Infra   |
| R2 keys (state, backups, photos; separate per bucket)   | GitHub secrets / host `.env`                       | Terraform, worker        |
| Email provider, Sentry keys                             | GitHub Environment → host `.env`                   | worker, api              |
| GitHub OAuth client id/secret (one app per environment) | GitHub Environment → host `.env`                   | api admin sign-in        |
| Admin allowlist (GitHub user ids)                       | `admin_users` table, seeded from a GitHub variable | api                      |
| Admin session signing key                               | GitHub Environment → host `.env`                   | api                      |

## 7. Data model

| Area          | Tables                                                                                                                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guests        | `households` (code digest + ciphertext, status, extra-guest allowance), `guests`, `events`, `event_invitations`, `rsvps`, `dietary_tags`, `song_requests`, `characters` 🔮 |
| Content       | `content_sections`, `content_items` (typed JSONB, `visibility` public/household, `version`)                                                                                |
| Planning      | `admin_users`, `vendors`, `vendor_payments`, `budget_items`, `tasks`                                                                                                       |
| Memories      | `memories` 🔮                                                                                                                                                              |
| Cross-cutting | `audit_log`                                                                                                                                                                |

## 8. Operations

| Concern           | Approach                                                                                                        | Status |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | ------ |
| Health            | `/healthz` (liveness) on all apps, `/readyz` (Postgres + Redis) on api; Compose healthchecks; deploy smoke test | ✅     |
| Host metrics      | DigitalOcean CPU / memory / disk alerts                                                                         | ✅     |
| Errors and traces | Sentry, OpenTelemetry                                                                                           | 🔜     |
| Uptime            | External check on the public site and `/healthz`                                                                | 🔜     |
| Backups           | Nightly encrypted `pg_dump` → R2, tested restores                                                               | 🔜     |
| Load              | k6: 200 households RSVPing within 10 minutes                                                                    | 🔜     |
| AWS exit          | EC2 (same Ansible), RDS, S3; tunnel and app unchanged                                                           | 🔮     |
