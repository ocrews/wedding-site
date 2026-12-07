#!/usr/bin/env bash
# Daily backup check (ADR-0010): the newest production backup exists, is fresh, decrypts, and
# restores into a throwaway Postgres with real rows in it. Prints counts only, never data.
# Env: BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (read-only),
#      BACKUP_AGE_IDENTITY (age private key), PGHOST/PGUSER/PGPASSWORD/PGDATABASE (restore target),
#      MAX_AGE_HOURS (default 26), BACKUP_PREFIX (default prod).
set -euo pipefail

prefix=${BACKUP_PREFIX:-prod}
max_age_h=${MAX_AGE_HOURS:-26}
s3() { aws --endpoint-url "$BACKUP_S3_ENDPOINT" --region auto "$@"; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# shellcheck disable=SC2016  # JMESPath literal, not shell
read -r key modified size < <(
  s3 s3api list-objects-v2 --bucket "$BACKUP_S3_BUCKET" --prefix "$prefix/" \
    --query 'sort_by(Contents || `[]`, &LastModified)[-1].[Key, LastModified, Size]' --output text
)
if [[ -z ${key:-} || $key == None ]]; then
  echo "::error::No backups found under $prefix/"
  exit 1
fi
age_h=$(( ($(date -u +%s) - $(date -u -d "$modified" +%s)) / 3600 ))
echo "newest: $key ($size bytes, ${age_h}h old)"
if (( age_h >= max_age_h )); then
  echo "::error::Newest backup is ${age_h}h old (limit ${max_age_h}h). Check the production backup container."
  exit 1
fi
if (( size < 512 )); then
  echo "::error::Newest backup is only $size bytes"
  exit 1
fi

s3 s3 cp --only-show-errors "s3://$BACKUP_S3_BUCKET/$key" "$work/db.dump.age"
( umask 077; printf '%s\n' "$BACKUP_AGE_IDENTITY" > "$work/key.txt" )
age --decrypt --identity "$work/key.txt" --output "$work/db.dump" "$work/db.dump.age" \
  || { echo "::error::Could not decrypt the backup (is BACKUP_AGE_IDENTITY the matching private key?)"; exit 1; }
rm -f "$work/key.txt"

pg_restore --no-owner --no-privileges --exit-on-error --dbname "${PGDATABASE:-wedding}" "$work/db.dump"
q() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
households=$(q 'select count(*) from households')
echo "restored: households=$households guests=$(q 'select count(*) from guests') rsvps=$(q 'select count(*) from rsvps') avatars=$(q 'select count(*) from avatars') migrations=$(q 'select count(*) from drizzle.__drizzle_migrations')"
if (( households == 0 )); then
  echo "::error::Restore succeeded but has no households"
  exit 1
fi
echo "backup check passed"
