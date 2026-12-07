#!/bin/sh
# pg_dump (custom format) → age (public key only; this host can't decrypt) → R2. Streams; no
# plaintext touches disk. Never prints data, only the object name and size.
set -eu
# shellcheck disable=SC3040  # busybox ash (Alpine) supports pipefail
set -o pipefail

ts=$(date -u +%Y-%m-%dT%H%M%SZ)
obj="${BACKUP_PREFIX:-prod}/$ts.dump.age"

pg_dump -h "${PGHOST:-postgres}" -U "${PGUSER:-wedding}" -d "${PGDATABASE:-wedding}" \
  --format=custom --no-owner --no-privileges \
  | age --encrypt --recipient "$BACKUP_AGE_RECIPIENT" \
  | rclone rcat --quiet "r2:$BACKUP_S3_BUCKET/$obj"

size=$(rclone size --json "r2:$BACKUP_S3_BUCKET/$obj" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')
if [ "${size:-0}" -lt 512 ]; then
  echo "backup: FAILED, $obj is only ${size:-0} bytes" >&2
  exit 1
fi
echo "backup: ok $obj ($size bytes)"
