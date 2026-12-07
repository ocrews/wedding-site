#!/usr/bin/env bash
# Filter for public CI logs: replaces IPv4 and IPv6 addresses with a placeholder.
# Used on Terraform output, which prints new resource IDs (e.g. reserved IPs) before
# ::add-mask:: can know them.
set -euo pipefail
sed -E \
  -e 's/\b((25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\b/[ip-redacted]/g' \
  -e 's/\b[0-9a-fA-F]{1,4}(:{1,2}[0-9a-fA-F]{1,4}){2,7}(::)?/[ip-redacted]/g'
