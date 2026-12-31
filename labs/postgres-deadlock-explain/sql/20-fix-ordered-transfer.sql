-- Stack Atlas Lab: postgres-deadlock-explain
-- Fix: deterministic ascending primary-key lock ordering + bounded lock_timeout + idempotency.

CREATE OR REPLACE FUNCTION transfer_funds_ordered(
  p_from_id BIGINT,
  p_to_id BIGINT,
  p_amount_cents BIGINT,
  p_idempotency_key TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
DECLARE
  v_from_balance BIGINT;
  v_locked_count INT;
BEGIN
  IF p_from_id = p_to_id THEN
    RAISE EXCEPTION 'Self-transfer is not permitted (account %)', p_from_id;
  END IF;
  IF p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be positive (got %)', p_amount_cents;
  END IF;

  -- Fail fast instead of exhausting the connection pool under severe contention.
  SET LOCAL lock_timeout = '3s';

  -- Idempotency check: skip duplicate execution cleanly.
  IF EXISTS (
    SELECT 1 FROM ledger_entries
    WHERE idempotency_key = p_idempotency_key
      AND direction = 'DEBIT'
  ) THEN
    RETURN FALSE;
  END IF;

  -- Canonical lock order: ALWAYS lock rows in ascending primary-key order (LEAST -> GREATEST).
  PERFORM id
  FROM ledger_accounts
  WHERE id IN (LEAST(p_from_id, p_to_id), GREATEST(p_from_id, p_to_id))
  ORDER BY id ASC
  FOR UPDATE;

  GET DIAGNOSTICS v_locked_count = ROW_COUNT;
  IF v_locked_count <> 2 THEN
    RAISE EXCEPTION 'Both source (%) and destination (%) accounts must exist', p_from_id, p_to_id;
  END IF;

  SELECT balance_cents INTO v_from_balance
  FROM ledger_accounts
  WHERE id = p_from_id;

  IF v_from_balance < p_amount_cents THEN
    RAISE EXCEPTION 'Insufficient balance on account %: have %, need %',
      p_from_id, v_from_balance, p_amount_cents;
  END IF;

  UPDATE ledger_accounts
  SET balance_cents = balance_cents - p_amount_cents, updated_at = now()
  WHERE id = p_from_id;

  UPDATE ledger_accounts
  SET balance_cents = balance_cents + p_amount_cents, updated_at = now()
  WHERE id = p_to_id;

  INSERT INTO ledger_entries (account_id, counterparty_id, direction, amount_cents, status, idempotency_key)
  VALUES
    (p_from_id, p_to_id, 'DEBIT', p_amount_cents, 'POSTED', p_idempotency_key),
    (p_to_id, p_from_id, 'CREDIT', p_amount_cents, 'POSTED', p_idempotency_key);

  RETURN TRUE;
END;
$$;
