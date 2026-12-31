# Lab · Kafka Consumer Lag Explosion & Rebalance Storms

## Scenario & Incident Symptom

Your `orders-fulfillment` Kafka consumer group falls behind by 250,000 messages during peak checkout traffic. Operators observe:

- Continuous `Revoking previously assigned partitions` / `Rebalancing group` log loops every 10 seconds
- `CommitFailedException: Offset commit cannot be completed since the consumer is not part of an active group`
- Duplicate downstream order shipments after every rebalance because `enable.auto.commit=true` committed offsets out of order with processing
- Rolling deployments trigger stop-the-world pauses across all 12 partitions for 30+ seconds

In this lab you will reproduce a `max.poll.interval.ms` rebalance storm, transition from eager range rebalancing to **`cooperative-sticky` + static group membership (`group.instance.id`)**, enforce manual commit after idempotent processing, and verify zero evictions and zero lag drift.

## Architecture & Topology

```text
Redpanda / Kafka Topic: orders.events.v1 (12 partitions)
        │
        ├── [BROKEN] Eager Range + max.poll.interval=5s < batch_time=6.5s
        │            -> Coordinator evicts worker -> Stop-The-World rebalance loop!
        │
        └── [FIXED]  cooperative-sticky + group.instance.id (static membership)
                     + max.poll.records=100 + max.poll.interval=300s
                     + manual commit after idempotent handler -> 0 evictions!
```

## Workspace Files

- `compose.yaml` — Pinned Redpanda (`v24.2.15`) single-node Kafka-compatible broker for local `rpk` experiments
- `config/consumer-broken.env` — Misconfigured consumer settings triggering rebalance storms and auto-commit drift
- `config/consumer-fixed.env` — Production-safe `cooperative-sticky` + static membership + manual commit config
- `go.mod` — Standalone Go module (`go 1.25`, zero external dependencies)
- `cmd/simulator/main.go` — Deterministic Go consumer-group rebalance & lag simulator driven directly by the `.env` config files
- `scripts/verify.sh` — Validates `compose.yaml`, config safety bounds, and simulator execution under `consumer-fixed.env`, outputting the verification proof token

## Step-by-Step Investigation & Reproduction

1. **Optional: Boot the local Redpanda broker and create a 12-partition topic:**

   ```bash
   docker compose -f compose.yaml up -d
   docker compose -f compose.yaml exec redpanda rpk topic create orders.events.v1 -p 12 -r 1
   docker compose -f compose.yaml exec redpanda rpk group describe orders-fulfillment
   ```

2. **Reproduce the rebalance storm using the deterministic Go simulator:**

   ```bash
   go run ./cmd/simulator -config=config/consumer-broken.env
   ```

   Observe why the group thrashes:
   - `PROCESSING_LATENCY_MS=6500` exceeds `MAX_POLL_INTERVAL_MS=5000`, so the group coordinator declares the consumer dead mid-batch and revokes all partitions.
   - `PARTITION_ASSIGNMENT_STRATEGY=range` triggers an **eager stop-the-world rebalance** revoking every member's partitions simultaneously.
   - `AUTO_COMMIT=true` commits unprocessed records before crashes or rebalances complete.

## Applying the Fix

Compare `config/consumer-broken.env` with `config/consumer-fixed.env` and re-run the simulator:

```bash
diff -u config/consumer-broken.env config/consumer-fixed.env || true
go run ./cmd/simulator -config=config/consumer-fixed.env
```

Key production invariants in `config/consumer-fixed.env`:
- `PARTITION_ASSIGNMENT_STRATEGY=cooperative-sticky` migrates only the minimal partitions needed without halting unaffected workers.
- `GROUP_INSTANCE_ID=orders-worker-1` enables **static membership**, avoiding unnecessary rebalances during brief pod restarts within `session.timeout.ms`.
- `MAX_POLL_RECORDS=100` and `MAX_POLL_INTERVAL_MS=300000` guarantee each poll batch finishes well inside the coordinator watchdog budget.
- `SESSION_TIMEOUT_MS=45000` is >= 3x `HEARTBEAT_INTERVAL_MS=5000` (giving 3+ missed heartbeats of GC/network headroom).
- `AUTO_COMMIT=false` ensures offsets are committed strictly after durable, idempotent processing.

## Verification

Run the verification script to validate config invariants, `compose.yaml`, and zero-eviction consumer simulation:

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:kafka-lag-rebalance:<sha256-prefix>
```

## Production Takeaways

- **Separate poll liveness from business processing time:** cap `max.poll.records` so worst-case batch duration stays below 25% of `max.poll.interval.ms`.
- **Default to `cooperative-sticky` + static membership (`group.instance.id`)** for stateful or high-throughput consumer groups running on Kubernetes StatefulSets.
- **Monitor both consumer lag AND rebalance rate:** a rising rebalance counter often explains sudden lag spikes long before CPU or broker saturation appears.
