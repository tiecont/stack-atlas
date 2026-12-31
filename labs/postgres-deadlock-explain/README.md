# Lab · PostgreSQL Deadlocks (`40P01`) & `EXPLAIN (ANALYZE, BUFFERS)` Tuning

## Scenario & Incident Symptom

Your ledger API processes concurrent account-to-account fund transfers in PostgreSQL 16. Under load, payment workers report:

- `ERROR: deadlock detected (SQLSTATE 40P01)`
- `DETAIL: Process 412 waits for ShareLock on transaction 98421; blocked by process 419.`
- Meanwhile, the account statement query `GET /accounts/{id}/entries?limit=25` spikes from `4ms` to `420ms` p99, saturating disk IOPS with sequential scans across `ledger_entries`.

In this lab you will reproduce a deterministic two-session deadlock, eliminate lock inversion via canonical row-lock ordering (`ORDER BY id ASC FOR UPDATE`) + bounded `lock_timeout`, and replace a costly sequential scan with a partial covering index verified via `EXPLAIN (ANALYZE, BUFFERS)`.

## Architecture & Topology

```text
Session 1 (Transfer 1001 -> 1002)     Session 2 (Transfer 1002 -> 1001)
  [BROKEN] Lock 1001 -> wait 1002  ╳  Lock 1002 -> wait 1001  ==> 40P01 Deadlock!

  [FIXED]  SELECT id FROM ledger_accounts WHERE id IN (1001, 1002)
           ORDER BY id ASC FOR UPDATE;
           Both sessions ALWAYS acquire row 1001 first, then row 1002 -> 0 deadlocks!
```

## Workspace Files

- `sql/00-schema-seed.sql` — Schema for `ledger_accounts`, `ledger_entries`, and deterministic 10,000-account / 50,000-entry dataset
- `sql/10-reproduce-deadlock.sql` — Two-session lock-inversion reproduction & `pg_locks` / `pg_stat_activity` inspection query
- `sql/20-fix-ordered-transfer.sql` — Deadlock-free PL/pgSQL `transfer_funds_ordered(...)` with canonical lock ordering, `lock_timeout`, and idempotency key
- `sql/30-explain-index-tuning.sql` — Before/after `EXPLAIN (ANALYZE, BUFFERS)` query plan using a partial covering index (`INCLUDE`)
- `scripts/verify.sh` — Verifies SQL invariants locally (and runs live against `DATABASE_URL` when set) and emits the proof token

## Step-by-Step Investigation & Reproduction

1. **Seed a local PostgreSQL 16 database:**

   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f sql/00-schema-seed.sql
   ```

2. **Reproduce `SQLSTATE 40P01` using two terminals (`psql` Session A & Session B):**
   Follow the numbered steps in `sql/10-reproduce-deadlock.sql`. Session A locks account `1` then tries to lock account `2`, while Session B locks account `2` then tries to lock account `1`. After `deadlock_timeout` (`1s` default), PostgreSQL aborts one transaction with `40P01`.

3. **Inspect waiting lock graphs live:**

   ```sql
   SELECT pid, wait_event_type, wait_event, pg_blocking_pids(pid) AS blocked_by, query
   FROM pg_stat_activity
   WHERE cardinality(pg_blocking_pids(pid)) > 0;
   ```

4. **Capture the slow statement query plan before indexing:**

   ```bash
   psql "$DATABASE_URL" -f sql/30-explain-index-tuning.sql
   ```

   Observe `Seq Scan on ledger_entries` with high `Buffers: shared read=...` and `Sort Method: top-N heapsort`.

## Applying the Fix

1. **Install canonical lock-ordered transfers (`sql/20-fix-ordered-transfer.sql`):**

   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f sql/20-fix-ordered-transfer.sql
   ```

   - Always lock both accounts in ascending primary key order (`WHERE id IN (p_from_id, p_to_id) ORDER BY id ASC FOR UPDATE`).
   - Enforce `SET LOCAL lock_timeout = '3s'` so lock contention fails fast instead of exhausting the connection pool.
   - Deduplicate retries cleanly via `UNIQUE (idempotency_key)` on `ledger_entries`.

2. **Create the partial covering index (`sql/30-explain-index-tuning.sql`):**

   ```sql
   CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ledger_entries_account_posted_recent
     ON ledger_entries (account_id, created_at DESC)
     INCLUDE (amount_cents, direction)
     WHERE status = 'POSTED';
   ```

   Re-run `EXPLAIN (ANALYZE, BUFFERS)` and confirm PostgreSQL switches to **`Index Only Scan`** with minimal `shared hit` buffers and `Heap Fetches: 0` (after `VACUUM`).

## Verification

Run the verification script locally (or with `DATABASE_URL=postgres://...` to execute end-to-end against PostgreSQL 16):

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:postgres-deadlock-explain:<sha256-prefix>
```

## Production Takeaways

- **Canonical lock ordering eliminates cyclic waits at the root:** whenever a transaction updates multiple rows in the same table, lock them in deterministic primary-key order.
- **Always set `lock_timeout` inside transactional workers:** unbounded waits pile up connections behind a single slow transaction and cascade into full pool exhaustion.
- **Measure `BUFFERS`, not just execution time:** `EXPLAIN (ANALYZE, BUFFERS)` reveals whether a query is fast only because pages happened to sit in RAM versus truly minimizing page touches.
