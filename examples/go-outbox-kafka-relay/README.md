# go-outbox-kafka-relay

Production-grade **Transactional Outbox Relay** reference implementation in Go demonstrating atomic domain-state + event durability without dual-write inconsistencies.

## Architecture & Data Flow

```text
API Request
   │
   ▼  (Single PostgreSQL Transaction)
┌──────────────────────────────────────────────────────────┐
│ 1. INSERT/UPDATE domain aggregate (e.g. orders)          │
│ 2. INSERT INTO outbox_events (status='PENDING',          │
│      partition_key, idempotency_key, payload)            │
└──────────────────────────────────────────────────────────┘
   │
   ▼  (Relay Workers — Horizontally Scalable)
┌──────────────────────────────────────────────────────────┐
│ SELECT ... FROM outbox_events                            │
│ WHERE status = 'PENDING' AND available_at <= now()       │
│   AND (leased_until IS NULL OR leased_until < now())     │
│ ORDER BY created_at ASC                                  │
│ FOR UPDATE SKIP LOCKED LIMIT $batch                      │
│   --> Lease rows (`leased_until = now() + $lease`)       │
│   --> Publish to Kafka keyed by `partition_key`          │
│   --> Mark `PUBLISHED` OR exponential backoff / `DEAD`   │
└──────────────────────────────────────────────────────────┘
```

## Key Production Invariants

1. **Zero dual-write races:** Domain state and outbox rows commit in the same ACID transaction; events never publish for rolled-back transactions and never vanish if Kafka is unreachable during the HTTP call.
2. **Lock-free horizontal scaling (`FOR UPDATE SKIP LOCKED`):** Multiple relay pods pull disjoint batches concurrently without blocking on each other's row locks.
3. **Crash-recoverable leases (`leased_until`):** If a relay pod crashes mid-publish, another relay automatically reclaims the expired lease once `leased_until < now()`.
4. **At-least-once delivery + idempotent consumers:** Every event carries a deterministic `idempotency_key` (`UNIQUE` in `consumed_events`) so downstream consumers deduplicate replays safely.
5. **Bounded retries + Dead-Letter quarantine:** Transient broker errors back off exponentially with jitter; poison messages exceeding `MaxAttempts` transition cleanly to `DEAD_LETTER` without stalling healthy partitions.

## Trade-Offs

| Design Choice | Benefit | Cost / Mitigation |
| :--- | :--- | :--- |
| Polling `FOR UPDATE SKIP LOCKED` | Zero Debezium/WAL-connector operational overhead; works on any managed PG | Adds 100–500ms publish latency; mitigate with partial index on `PENDING` rows |
| Row-level leases vs holding TX open during Kafka publish | Never holds PostgreSQL locks across network I/O | Requires lease expiry recovery & consumer-side `idempotency_key` dedup |
| Partition-keyed publishing (`aggregate_id`) | Preserves per-entity ordering inside a Kafka partition | Hot aggregates can skew one partition; avoid global singleton keys |

## File Map

- `go.mod` — Standalone Go 1.25 module (zero external dependencies)
- `schema.sql` — PostgreSQL DDL for `outbox_events` (partial index), `consumed_events` dedup table, and claim query
- `internal/outbox/relay.go` — Lease-based relay engine (`ClaimBatch`, publish, ack/nack with capped exponential backoff, dead-lettering, atomic metrics)
- `cmd/relay/main.go` — Runnable relay worker with env-based configuration, `/healthz` + `/readyz` HTTP probes, and `SIGTERM` graceful drain

## Local Run & Verification

```bash
go vet ./...
go run ./cmd/relay
```

Environment variables (no hardcoded credentials):
- `RELAY_ADDR` (default `127.0.0.1:18101`) — Health/readiness server address
- `RELAY_POLL_INTERVAL` (default `250ms`) — Idle poll interval
- `RELAY_BATCH_SIZE` (default `50`) — Maximum events claimed per tick
- `RELAY_LEASE_TTL` (default `30s`) — Lease duration before crash recovery
- `RELAY_MAX_ATTEMPTS` (default `6`) — Attempts before dead-letter transition
