#!/usr/bin/env bash
# Upload a local kirana-tasks.json snapshot to a Tasks workspace.
# Usage: TASKS_URL=https://example TASKS_SYNC_TOKEN=... ./scripts/companion-sync.sh kirana-tasks.json
set -euo pipefail
FILE="${1:-kirana-tasks.json}"
URL="${TASKS_URL:?set TASKS_URL}"
TOKEN="${TASKS_SYNC_TOKEN:?set TASKS_SYNC_TOKEN}"
curl -sS -X POST "${URL%/}/api/sync" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  --data-binary @"${FILE}"
echo
