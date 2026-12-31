-- Stack Atlas Lab: postgres-deadlock-explain
-- Schema and deterministic seed dataset for deadlock + EXPLAIN (ANALYZE, BUFFERS) exercises.

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id BIGINT PRIMARY KEY,
  owner_code TEXT NOT NULL UNIQUE,
  balance_cents BIGINT NOT NULL CHECK (balance_cents >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES ledger_accounts(id),
  counterparty_id BIGINT NOT NULL REFERENCES ledger_accounts(id),
  direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'POSTED', 'VOIDED')),
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_ledger_entries_idem_dir UNIQUE (idempotency_key, direction)
);

INSERT INTO ledger_accounts (id, owner_code, balance_cents)
SELECT g, 'ACCT-' || lpad(g::text, 6, '0'), 1000000
FROM generate_series(1, 10000) AS g
ON CONFLICT (id) DO NOTHING;

INSERT INTO ledger_entries (account_id, counterparty_id, direction, amount_cents, status, idempotency_key, created_at)
SELECT
  ((g - 1) % 10000) + 1 AS account_id,
  ((g + 13) % 10000) + 1 AS counterparty_id,
  CASE WHEN g % 2 = 0 THEN 'CREDIT' ELSE 'DEBIT' END AS direction,
  (100 + (g % 9500))::BIGINT AS amount_cents,
  CASE
    WHEN g % 20 = 0 THEN 'VOIDED'
    WHEN g % 10 = 0 THEN 'PENDING'
    ELSE 'POSTED'
  END AS status,
  'seed-tx-' || g::text AS idempotency_key,
  now() - ((50000 - g) * interval '15 seconds') AS created_at
FROM generate_series(1, 50000) AS g
ON CONFLICT (idempotency_key, direction) DO NOTHING;

VACUUM ANALYZE ledger_accounts;
VACUUM ANALYZE ledger_entries;
