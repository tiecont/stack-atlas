-- Stack Atlas Lab: postgres-deadlock-explain
-- Compare sequential scan vs partial covering index using EXPLAIN (ANALYZE, BUFFERS).

-- 1. Baseline query plan (before index: Seq Scan + Sort across ledger_entries)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, created_at, amount_cents, direction
FROM ledger_entries
WHERE account_id = 42
  AND status = 'POSTED'
ORDER BY created_at DESC
LIMIT 25;

-- 2. Partial covering index matching filter, sort order, and projected columns
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account_posted_recent
  ON ledger_entries (account_id, created_at DESC)
  INCLUDE (id, amount_cents, direction)
  WHERE status = 'POSTED';

VACUUM ANALYZE ledger_entries;

-- 3. Tuned query plan (Index Only Scan with minimal shared hit buffers)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, created_at, amount_cents, direction
FROM ledger_entries
WHERE account_id = 42
  AND status = 'POSTED'
ORDER BY created_at DESC
LIMIT 25;
