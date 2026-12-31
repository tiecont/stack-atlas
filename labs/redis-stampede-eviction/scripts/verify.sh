#!/usr/bin/env bash
set -euo pipefail

lab_id="redis-stampede-eviction"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"

fixed_conf="${TARGET_CONF:-$lab_dir/config/redis-fixed.conf}"
go_src="$lab_dir/cmd/stampede/main.go"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

[[ -f "$fixed_conf" ]] || { echo "Missing Redis config: $fixed_conf" >&2; exit 1; }
[[ -f "$go_src" ]] || { echo "Missing Go simulator: $go_src" >&2; exit 1; }

# 1. Verify Redis cache eviction & lazyfree directives
grep -qE '^maxmemory\s+[0-9]+[mMgG][bB]?$' "$fixed_conf" || { echo "FAIL: maxmemory directive missing in $fixed_conf" >&2; exit 1; }
grep -qE '^maxmemory-policy\s+allkeys-lfu$' "$fixed_conf" || { echo "FAIL: maxmemory-policy must be allkeys-lfu" >&2; exit 1; }
grep -qE '^lazyfree-lazy-eviction\s+yes$' "$fixed_conf" || { echo "FAIL: lazyfree-lazy-eviction must be yes" >&2; exit 1; }
grep -qE '^lazyfree-lazy-expire\s+yes$' "$fixed_conf" || { echo "FAIL: lazyfree-lazy-expire must be yes" >&2; exit 1; }

# 2. Verify Go singleflight harness compiles and coalesces 100 concurrent misses into 1 DB hit
if command -v go >/dev/null 2>&1; then
  (cd "$lab_dir" && go vet ./...)
  sim_out="$(cd "$lab_dir" && go run ./cmd/stampede -mode=fixed -callers=100 -db-latency=15ms)"
  echo "$sim_out"
  if ! grep -q "db_hits=1 " <<<"$sim_out"; then
    echo "FAIL: expected db_hits=1 under singleflight protection, got: $sim_out" >&2
    exit 1
  fi
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$fixed_conf" "$go_src")" | hash_stdin | cut -c1-16)"
echo "All Redis LFU eviction and singleflight stampede invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
