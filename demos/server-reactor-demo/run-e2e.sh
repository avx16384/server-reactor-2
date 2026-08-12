#!/usr/bin/env bash
# Run the server-reactor-demo Playwright E2E test under the cgroup v2
# memory limit (1GB RSS) enforced by rust/scripts/memorylimit.sh.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

MEM_LIMIT="${MEM_LIMIT:-1024}"
TIMEOUT_SECS="${TIMEOUT_SECS:-180}"

# Use the project cgroup v2 memory limit runner (1GB RSS by default).
# It falls back to plain timeout when systemd-run is unavailable.
exec /home/phnics/Projects/mylab/rust/scripts/memorylimit.sh "$MEM_LIMIT" \
    timeout "${TIMEOUT_SECS}s" \
    npx tsx src/e2e-playwright.ts
