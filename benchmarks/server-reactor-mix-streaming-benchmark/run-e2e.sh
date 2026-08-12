#!/usr/bin/env bash
# Run the benchmark advanced-demo Playwright E2E test under the cgroup v2
# memory limit (1GB RSS) enforced by rust/scripts/memorylimit.sh.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

MEM_LIMIT="${MEM_LIMIT:-1024}"
TIMEOUT_SECS="${TIMEOUT_SECS:-180}"

export BENCHMARK_RESULTS="${BENCHMARK_RESULTS:-results/core-benchmark-results.json}"

exec /home/phnics/Projects/mylab/rust/scripts/memorylimit.sh "$MEM_LIMIT" \
    timeout "${TIMEOUT_SECS}s" \
    npx tsx src/advanced-demo-playwright.ts
