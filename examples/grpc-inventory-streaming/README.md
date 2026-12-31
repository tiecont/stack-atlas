# grpc-inventory-streaming

Production-grade **gRPC Inventory & Streaming** reference architecture in Go + Protobuf demonstrating unary idempotent stock reservations, server-streaming real-time inventory updates with backpressure eviction, and strict `grpc-timeout` deadline propagation interceptors.

## Architecture & RPC Flow

```text
Client (grpc-timeout: 1500m, x-request-id, traceparent)
        │
        ▼
Deadline & Telemetry Interceptor (internal/interceptor/deadline.go)
  ├── Parses gRPC timeout units (H/M/S/m/u/n), clamps to [10ms .. 30s]
  ├── Injects request ID + W3C traceparent into context
  └── Maps context.DeadlineExceeded -> grpc-status=4 (DEADLINE_EXCEEDED)
        │
        ├──► ReserveStock (Unary, idempotency_key + expected_version)
        └──► WatchStockLevels (Server-Streaming, bounded per-subscriber buffer)
               └── Drops slow subscribers cleanly instead of blocking writers!
```

## Key Invariants

1. **Bounded deadline enforcement on every RPC:** Missing or oversized `grpc-timeout` headers are clamped to a safe server ceiling (`MaxUnaryTimeout`), preventing slow callers from pinning server goroutines indefinitely.
2. **Idempotent + version-checked reservations:** `ReserveStock` deduplicates retries via `idempotency_key` and prevents lost updates via optimistic `expected_version`.
3. **Slow-consumer isolation on streams:** Every `WatchStockLevels` subscriber owns a bounded channel buffer (`chan StockEvent, 16`); if a slow consumer fails to drain, the broker evicts that subscriber with `RESOURCE_EXHAUSTED` rather than stalling broadcast writes for healthy peers.
4. **Graceful stream draining:** On `SIGTERM`, the server cancels the stream shutdown context so clients receive a clean `UNAVAILABLE` / EOF signal and reconnect to healthy pods.

## Trade-Offs

| Pattern | Benefit | Cost / Mitigation |
| :--- | :--- | :--- |
| Server-side bounded timeout clamping | Protects downstream DB/CPU from runaway requests | Document max RPC deadlines clearly in `.proto` comments |
| Bounded subscriber channel + eviction | Prevents OOM & head-of-line blocking across streams | Clients must resume from last seen `version` / snapshot on reconnect |

## File Map

- `go.mod` — Standalone Go 1.25 module (zero external dependencies)
- `proto/inventory.proto` — Canonical Proto3 RPC contract (`ReserveStock`, `WatchStockLevels`, `SyncWarehouseAdjustments`)
- `internal/interceptor/deadline.go` — `grpc-timeout` parser, deadline enforcement, correlation metadata, and structured RPC telemetry interceptor
- `cmd/server/main.go` — Runnable streaming RPC server implementing stock reservations, NDJSON server-streaming `WatchStockLevels`, `/healthz`, and graceful shutdown

## Local Run & Test

```bash
go vet ./...
go run ./cmd/server
```

Test unary reservation + streaming watch in another terminal:

```bash
curl -s -X POST http://127.0.0.1:18102/atlas.inventory.v1.InventoryService/ReserveStock \
  -H 'Content-Type: application/json' \
  -H 'grpc-timeout: 2000m' \
  -d '{"sku":"SKU-ATLAS-100","quantity":2,"idempotency_key":"req-001","expected_version":1}'
```
