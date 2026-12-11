#!/usr/bin/env bash
# Values are expanded client-side on purpose (validated again on the host).
# shellcheck disable=SC2029
# CI helper: deploy one app stack to the host configured as `host` in ~/.ssh/config.
#   deploy-stack.sh <stack> <hostname> <image-tag>
# Env: GHCR_USER, GHCR_TOKEN (short-lived workflow token, used only to pull images).
#      ADMIN_AUTH (github|fake|off), ADMIN_GITHUB_CLIENT_ID, ADMIN_GITHUB_CLIENT_SECRET, ADMIN_GITHUB_IDS,
#      ADMIN_GOOGLE_CLIENT_ID, ADMIN_GOOGLE_CLIENT_SECRET, ADMIN_GOOGLE_EMAILS (optional Google sign-in),
#      CODE_PEPPER, CODE_ENC_KEY, SLIP_BASE_URL, GUEST_SESSION_UNTIL, PHOTOS_S3_* → app.env (api)
#      SITE_TITLE → web.env (web)
#      BACKUP_* → backup.env (backup; production only)
#      → written to the stack's app.env on the host (mode 600) over SSH stdin, never as arguments.
set -euo pipefail

stack=$1 hostname=$2 tag=$3
cd "$(git rev-parse --show-toplevel)"

echo "::group::pull credentials"
printf '%s' "$GHCR_TOKEN" | ssh host "docker login ghcr.io -u '$GHCR_USER' --password-stdin" >/dev/null
echo "::endgroup::"

cleanup() { ssh host 'docker logout ghcr.io >/dev/null 2>&1' || true; }
trap cleanup EXIT

echo "::group::app settings"
# env_lines KEY... → KEY=value lines for the keys that are set (values may not contain newlines).
env_lines() {
  local k v
  for k in "$@"; do
    v=${!k:-}
    [[ -z "$v" ]] && continue
    [[ "$v" == *$'\n'* || "$v" == *$'\r'* ]] && { echo "::error::$k contains a newline" >&2; exit 1; }
    printf '%s=%s\n' "$k" "$v"
  done
}
put() { ssh host "umask 077 && mkdir -p '/opt/wedding/stacks/$stack' && cat > '/opt/wedding/stacks/$stack/$1'"; }
# api: secrets + settings. web: display settings only (it never sees secrets).
env_lines ADMIN_AUTH ADMIN_GITHUB_CLIENT_ID ADMIN_GITHUB_CLIENT_SECRET ADMIN_GITHUB_IDS \
  ADMIN_GOOGLE_CLIENT_ID ADMIN_GOOGLE_CLIENT_SECRET ADMIN_GOOGLE_EMAILS \
  CODE_PEPPER CODE_ENC_KEY SLIP_BASE_URL GUEST_SESSION_UNTIL \
  PHOTOS_S3_ENDPOINT PHOTOS_S3_BUCKET PHOTOS_S3_ACCESS_KEY_ID PHOTOS_S3_SECRET_ACCESS_KEY \
  TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY | put app.env
env_lines SITE_TITLE | put web.env
# backup: only production sets these; elsewhere the file is empty and the backup service idles.
env_lines BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY \
  BACKUP_AGE_RECIPIENT BACKUP_PREFIX | put backup.env
echo "admin auth: ${ADMIN_AUTH:-off}$([[ -n ${ADMIN_GOOGLE_CLIENT_ID:-} ]] && echo " + google")"
echo "backups: $([[ -n ${BACKUP_S3_BUCKET:-} ]] && echo on || echo off)"
echo "photos: $([[ -n ${PHOTOS_S3_BUCKET:-} ]] && echo r2 || echo disk)"
echo "::endgroup::"

echo "::group::deploy $stack ($tag) → $hostname"
ssh host "wedding-deploy up '$stack' '$hostname' '$tag'" < deploy/compose.app.yaml
echo "::endgroup::"

# Smoke test through Caddy on the host (Access sits in front of the public URL, so test inside).
echo "::group::smoke"
for path in /healthz /api/healthz /api/readyz; do
  for _ in $(seq 1 15); do
    if out=$(ssh host "docker exec edge-caddy-1 wget -qO- --header 'Host: $hostname' http://127.0.0.1$path" 2>/dev/null); then
      echo "ok   $path  $out"
      continue 2
    fi
    sleep 4
  done
  echo "::error::smoke failed for $hostname$path"
  ssh host "cd /opt/wedding/stacks/$stack && docker compose -p '$stack' logs --tail=80" || true
  exit 1
done
# web → api inside the stack (catches the web app reaching another stack's api).
admin_ok=0
for _ in $(seq 1 10); do
  if ssh host "docker exec edge-caddy-1 wget -qO- --header 'Host: $hostname' http://127.0.0.1/admin" | grep -qE 'Sign in|not enabled'; then
    admin_ok=1
    break
  fi
  sleep 3
done
if [[ $admin_ok != 1 ]]; then
  echo "::error::smoke failed for $hostname/admin (web could not reach this stack's api)"
  exit 1
fi
echo "ok   /admin  (web reached this stack's api)"
echo "::endgroup::"
