-- Stack Atlas Lab: postgres-deadlock-explain
-- Reproduce SQLSTATE 40P01 (deadlock detected) by running Session A and Session B interleaved.
--
-- STEP 1 (Session A):
--   BEGIN;
--   UPDATE ledger_accounts SET balance_cents = balance_cents - 500, updated_at = now() WHERE id = 1;
--
-- STEP 2 (Session B):
--   BEGIN;
--   UPDATE ledger_accounts SET balance_cents = balance_cents - 500, updated_at = now() WHERE id = 2;
--
-- STEP 3 (Session A — blocks waiting for Session B's row lock on id = 2):
--   UPDATE ledger_accounts SET balance_cents = balance_cents + 500, updated_at = now() WHERE id = 2;
--
-- STEP 4 (Session B — closes the cycle waiting for Session A's row lock on id = 1):
--   UPDATE ledger_accounts SET balance_cents = balance_cents + 500, updated_at = now() WHERE id = 1;
--   --> PostgreSQL aborts one session after deadlock_timeout with ERROR: 40P01 deadlock detected!

-- Diagnostic query: run in Session C while Step 3 is waiting to inspect the blocking graph.
SELECT
  a.pid,
  a.usename,
  a.state,
  a.wait_event_type,
  a.wait_event,
  pg_blocking_pids(a.pid) AS blocking_pids,
  left(a.query, 120) AS active_query
FROM pg_stat_activity AS a
WHERE a.datname = current_database()
  AND cardinality(pg_blocking_pids(a.pid)) > 0
ORDER BY a.query_start;
