#!/usr/bin/env bash
set -euo pipefail

lab_id="postgres-deadlock-explain"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"

schema_sql="$lab_dir/sql/00-schema-seed.sql"
fix_sql="$lab_dir/sql/20-fix-ordered-transfer.sql"
explain_sql="$lab_dir/sql/30-explain-index-tuning.sql"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$schema_sql" "$fix_sql" "$explain_sql"; do
  [[ -f "$required" ]] || { echo "Missing required SQL file: $required" >&2; exit 1; }
done

# 1. Verify canonical ascending lock order and bounded lock_timeout
grep -q "ORDER BY id ASC" "$fix_sql" || { echo "FAIL: missing deterministic ORDER BY id ASC lock ordering" >&2; exit 1; }
grep -q "FOR UPDATE" "$fix_sql" || { echo "FAIL: missing FOR UPDATE row lock in $fix_sql" >&2; exit 1; }
grep -q "SET LOCAL lock_timeout" "$fix_sql" || { echo "FAIL: missing SET LOCAL lock_timeout" >&2; exit 1; }
grep -q "LEAST(" "$fix_sql" || { echo "FAIL: missing LEAST/GREATEST canonical bounds" >&2; exit 1; }

# 2. Verify partial covering index & EXPLAIN (ANALYZE, BUFFERS)
grep -q "EXPLAIN (ANALYZE, BUFFERS)" "$explain_sql" || { echo "FAIL: missing EXPLAIN (ANALYZE, BUFFERS)" >&2; exit 1; }
grep -q "INCLUDE (" "$explain_sql" || { echo "FAIL: missing covering INCLUDE columns on index" >&2; exit 1; }
grep -q "WHERE status = 'POSTED'" "$explain_sql" || { echo "FAIL: missing partial index predicate WHERE status = 'POSTED'" >&2; exit 1; }

# 3. Optional live PostgreSQL check when DATABASE_URL is supplied
if [[ -n "${DATABASE_URL:-}" ]] && command -v psql >/dev/null 2>&1; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$schema_sql" >/dev/null
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$fix_sql" >/dev/null
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "SELECT transfer_funds_ordered(1, 2, 250, 'verify-lab-tx-1');" >/dev/null
  plan_out="$(psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$explain_sql")"
  if ! grep -q "Index" <<<"$plan_out"; then
    echo "FAIL: tuned query did not use an index scan on live database" >&2
    exit 1
  fi
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$schema_sql" "$fix_sql" "$explain_sql")" | hash_stdin | cut -c1-16)"
echo "All PostgreSQL deadlock ordering and EXPLAIN index invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
