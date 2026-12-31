-- Transactional Outbox & Idempotent Consumer Schema (PostgreSQL 16+)

CREATE TABLE IF NOT EXISTS outbox_events (
  id UUID PRIMARY KEY,
  topic TEXT NOT NULL,
  partition_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PUBLISHED', 'DEAD_LETTER')),
  attempt_count INT NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  leased_until TIMESTAMPTZ,
  leased_by TEXT,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);

-- Compact partial index keeps claim queries fast even when historical PUBLISHED rows grow large.
CREATE INDEX IF NOT EXISTS idx_outbox_events_claimable
  ON outbox_events (available_at ASC, created_at ASC)
  WHERE status = 'PENDING';

-- Downstream consumer deduplication table guaranteeing exactly-once side effects under replay.
CREATE TABLE IF NOT EXISTS consumed_events (
  consumer_group TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer_group, idempotency_key)
);

-- Reference atomic lease claim query executed by each relay worker inside a short transaction:
--
-- WITH next_batch AS (
--   SELECT id
--   FROM outbox_events
--   WHERE status = 'PENDING'
--     AND available_at <= now()
--     AND (leased_until IS NULL OR leased_until < now())
--   ORDER BY available_at ASC, created_at ASC
--   FOR UPDATE SKIP LOCKED
--   LIMIT $1
-- )
-- UPDATE outbox_events AS o
-- SET leased_until = now() + ($2 * interval '1 millisecond'),
--     leased_by = $3
-- FROM next_batch
-- WHERE o.id = next_batch.id
-- RETURNING o.id, o.topic, o.partition_key, o.event_type, o.idempotency_key,
--           o.payload, o.attempt_count, o.created_at;
