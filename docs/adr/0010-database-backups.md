# ADR-0010: Encrypted database backups

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

Production Postgres holds the only copy of RSVPs, characters and messages. The droplet has
weekly DigitalOcean snapshots, but those are a week apart, live with the same provider and account
as the server, and restore the whole machine rather than the database. We want daily,
off-provider copies that a compromised server can neither read nor delete, plus proof that they
actually restore.

## Decision

- **Nightly dump in the stack.** A small `backup` service in the app compose (Postgres 16 image +
  `age` + `rclone`) runs `pg_dump --format=custom` at start and every night at 08:30 UTC. It
  streams the dump through `age` to R2, so plaintext never touches disk. It idles unless
  `backup.env` configures it, and only the production deploy writes that file.
- **Encryption with age.** The server only has the **public** key (`BACKUP_AGE_RECIPIENT`), so it
  can write backups but not read them. The private key lives in the `backups` GitHub environment
  (for restore tests) and in Owen's password manager.
- **R2 bucket `wedding-db-backups`**, managed by Terraform (production env):
  - Lifecycle: objects are deleted at 30 days; incomplete multipart uploads at 1 day.
  - Bucket lock: an object can't be deleted or overwritten for 28 days, so even with the
    server's write token, an attacker can't wipe recent backups.
- **Two bucket-scoped tokens**, created by hand in the Cloudflare dashboard:
  - The server gets _Object Read & Write_ (in the `production` environment secrets).
  - The check gets _Object Read only_ (in the `backups` environment secrets).
- **Daily verification** (`Backups` workflow, 14:23 UTC):
  - Fails if the newest backup is missing, older than 26 hours or suspiciously small.
  - Decrypts it and restores it into a throwaway Postgres.
  - Fails if there are no households.
  - Prints row counts only.
  - GitHub emails the owner when a scheduled run fails.

## Alternatives considered

| Option                          | Why not                                                                  |
| ------------------------------- | ------------------------------------------------------------------------ |
| Shared passphrase (gpg/openssl) | The server would hold the secret that decrypts every backup.             |
| Host cron/systemd via Ansible   | Every change needs an Infra run; the compose service ships with deploys. |
| aws-cli in the image            | Much bigger image; rclone streams to R2 natively.                        |
| healthchecks.io dead-man switch | Another account; the GitHub check also proves restores work.             |
| Monthly restore test only       | The dump is small; restoring daily costs nothing and catches more.       |
| DigitalOcean snapshots alone    | Weekly, same provider and account, whole-disk restore.                   |

## Consequences

- R2 free tier covers this (a few MB/day × 30 days; reads in the daily check are free egress).
- The newest backup is at most ~24h old, so up to a day of changes could be lost. If that's not
  enough around the RSVP deadline, we can raise the frequency by changing `BACKUP_AT` to a list
  or adding WAL archiving.
- The `backups` environment has no approval gate (so the schedule can run); it holds only the
  read token and the decryption key.
- Losing the age private key means losing the backups. Keep the password-manager copy.

## Restore runbook (production)

1. **Download and decrypt** on a trusted machine (rclone remote `r2` set up with the read-only
   token, or the R2 dashboard's download button):
   ```bash
   rclone ls r2:wedding-db-backups/prod/               # pick a file, newest last
   rclone copy r2:wedding-db-backups/prod/<file> .
   age -d -i key.txt -o db.dump <file>                 # key.txt from the password manager
   ```
2. **Stop writers** on the host so nothing changes mid-restore:
   ```bash
   cd /opt/wedding/stacks/production && docker compose -p production stop api worker web
   ```
3. **Restore** into the stack's Postgres (replaces existing objects):
   ```bash
   docker compose -p production cp db.dump postgres:/tmp/db.dump
   docker compose -p production exec postgres \
     pg_restore -U wedding -d wedding --clean --if-exists --no-owner /tmp/db.dump
   docker compose -p production exec postgres rm /tmp/db.dump
   ```
4. **Start the app** (`docker compose -p production start api worker web`), check `/admin`, then
   delete `db.dump` and the encrypted file from the trusted machine.
