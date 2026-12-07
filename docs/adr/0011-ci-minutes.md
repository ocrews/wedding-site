# ADR-0011: Keep CI within the free Actions allowance

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

On 2026-12-07 a busy day of pushes used ~1,040 Linux minutes. The account's Actions budget was
$0, so GitHub stopped starting runs (they queued or failed to start with no message) until the
budget was raised. Each PR push ran CI, a compose smoke test (building its own images), four
image builds + scans and a preview deploy, Security, and CodeQL; a release tag then rebuilt the
same images `main` had already built for that commit.

## Decision

- **Docs-only changes** (`docs/**`, `*.md`) skip CI, Security, Preview and the staging deploy.
  Release tags always deploy (path filters don't apply to tags). No checks are required on
  `main`, so skipped runs never block a merge.
- **The compose smoke test** moves to `smoke.yml`: on PRs it runs only when the Compose/Docker
  setup, lockfile or migrations change (every PR already gets a real boot test from its preview
  deploy); it always runs on `main`.
- **Images are reused** when the tag already exists in GHCR (a release of a commit `main` built):
  no rebuild and no re-scan; the weekly Security run catches newly published CVEs.
- Superseded PR runs were already cancelled; CodeQL stays on GitHub's default setup (weekly + on
  pushes), which can't be tuned per path.
- Keep a small Actions budget (e.g. $5) with "stop at limit" on, so an unusually busy day pauses
  CI instead of silently queueing forever at $0.

## Consequences

- Fewer minutes per push; releases deploy faster.
- A Docker/Compose problem introduced only by app code is caught by the PR's preview deploy or by
  the smoke run on `main`, not by a PR smoke run.
