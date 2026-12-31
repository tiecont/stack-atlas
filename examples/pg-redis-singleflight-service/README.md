# pg-redis-singleflight-service

Production-grade **Cache-Aside + Singleflight Request Coalescing** service in Go demonstrating stampede resistance, TTL jitter, negative caching, and probabilistic early expiration (XFetch) in front of PostgreSQL.

## Architecture & Read Path

```text
Concurrent GET /v1/products/{sku}
        │
        ▼
SingleflightRepo.GetProduct(ctx, sku)
  ├── 1. Cache Hit?
  │     ├── Negative tombstone (`ErrNotFound`) -> return 404 immediately
  │     ├── Fresh entry -> return cached product (if near expiry, async XFetch refresh)
  │     └── Expired / Miss -> continue
  ├── 2. In-process FlightGroup[Product] coalescing
  │     └── Only ONE goroutine queries PostgreSQL using a detached bounded loadCtx
  │         so a single cancelled HTTP caller never aborts 50 waiting peers!
  └── 3. Cache Write with ±15% Jittered TTL (or short Negative TTL for 404s)
```

## Key Invariants

1. **Detached singleflight load context:** If Caller A initiates the singleflight DB load and disconnects after `10ms`, Caller B–Z still receive the result because the shared load runs under `context.WithoutCancel` + a bounded server timeout (`LoadTimeout`), while each caller individually selects on its own `r.Context().Done()`.
2. **Cache penetration defense (Negative Caching):** Missing SKUs (`ErrNotFound`) are cached with a short negative TTL (`NegativeTTL`, e.g. `15s`) so scrapers requesting random IDs cannot bypass Redis and hammer PostgreSQL.
3. **Synchronized expiration prevention:** Every positive write applies `±15%` TTL jitter, and hot keys close to expiration trigger a single non-blocking background refresh (XFetch) before hitting hard expiry.
4. **Graceful degradation on cache failure:** Redis/cache read errors increment `CacheErrors` and fall through cleanly to PostgreSQL via singleflight instead of failing user requests.

## Trade-Offs

| Mechanism | Benefit | Cost / Mitigation |
| :--- | :--- | :--- |
| Negative caching (`ErrNotFound`) | Stops cache-penetration attacks against PG | Newly created SKUs must invalidate negative cache keys immediately on write |
| Detached load context in singleflight | Prevents one client timeout from cascading into N retries | Bound detached load timeout strictly (e.g. `3s`) so slow DB queries stay capped |

## File Map

- `go.mod` — Standalone Go 1.25 module (zero external dependencies)
- `internal/cache/singleflight_repo.go` — Generic `FlightGroup`, `SingleflightRepo`, TTL jitter, negative caching, XFetch early refresh, and atomic telemetry
- `cmd/api/main.go` — Runnable HTTP API (`/v1/products/{sku}`, `/v1/cache/stats`, `/healthz`, `/readyz`) with in-memory TTL cache + simulated PostgreSQL store

## Local Run & Test

```bash
go vet ./...
go run ./cmd/api
```

```bash
curl -s http://127.0.0.1:18103/v1/products/atlas-pro
curl -s http://127.0.0.1:18103/v1/cache/stats
```
