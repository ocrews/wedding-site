#!/bin/sh
# Runs one backup at start, then every night at BACKUP_AT (UTC, HH:MM). Idles when not configured,
# which is every stack except production. A failed run is logged and retried the next night; the
# Backups workflow catches a missing or stale backup and emails the repo owner.
set -eu

need="BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY BACKUP_AGE_RECIPIENT"
for v in $need; do
  if [ -z "$(printenv "$v" || true)" ]; then
    echo "backup: not configured on this stack ($v unset); idling"
    while :; do sleep 86400; done
  fi
done

# rclone remote "r2", configured from the environment only (nothing written to disk).
export RCLONE_CONFIG_R2_TYPE=s3
export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
export RCLONE_CONFIG_R2_ENDPOINT="$BACKUP_S3_ENDPOINT"
export RCLONE_CONFIG_R2_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
# The token is scoped to objects in one bucket, so don't try to check or create the bucket.
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
export RCLONE_CONFIG=/dev/null

until pg_isready -q -h "${PGHOST:-postgres}" -U "${PGUSER:-wedding}"; do sleep 2; done

run() { backup.sh || echo "backup: FAILED (will retry at the next scheduled run)"; }
run
at=${BACKUP_AT:-08:30}
while :; do
  now=$(date -u +%s)
  next=$(date -u -d "$(date -u +%Y-%m-%d) $at:00" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  echo "backup: next run at $(date -u -d "@$next" '+%Y-%m-%d %H:%M') UTC"
  sleep $((next - now))
  run
done
