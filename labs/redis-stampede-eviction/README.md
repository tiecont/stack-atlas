# Lab · Redis Cache Stampede (Thundering Herd) & `maxmemory` Eviction Policy

## Scenario & Incident Symptom

At the top of every hour, hundreds of product catalog cache keys expire simultaneously. Within 500 milliseconds:

- PostgreSQL CPU spikes to 100% as 200+ identical queries hit the primary database for the same hot SKU (`thundering herd` / `cache stampede`).
- Simultaneously, Redis begins returning `OOM command not allowed when used memory > 'maxmemory'` because `maxmemory-policy` was left at the default `noeviction` on a cache instance.
- Large expired keys cause occasional 40ms Redis event-loop stalls because synchronous `DEL` / eviction frees memory on the main thread.

In this lab you will compare a misconfigured `redis-broken.conf` against a hardened LFU + lazy-free `redis-fixed.conf`, and run a Go singleflight + jittered-TTL stampede simulator demonstrating how request coalescing reduces 200 concurrent DB misses to exactly **1** database query.

## Architecture & Topology

```text
200 Concurrent Callers for hot key "sku:atlas-pro" (expired)
  ├── [BROKEN] Naive cache-aside -> 200 misses -> 200 DB queries -> DB overload!
  └── [FIXED]  Singleflight Coalescer + Jittered TTL (±15%) + Redis allkeys-lfu
                 └── 1 leader queries DB -> 199 peers share result -> 1 DB query!
```

## Workspace Files

- `config/redis-broken.conf` — Broken cache configuration (`noeviction`, synchronous eviction, low `maxmemory`)
- `config/redis-fixed.conf` — Production cache configuration (`allkeys-lfu`, `lazyfree-lazy-eviction yes`, `activedefrag yes`, slowlog)
- `go.mod` — Standalone Go module (`go 1.25`, zero external dependencies)
- `cmd/stampede/main.go` — Runnable Go benchmark harness comparing `-mode=broken` vs `-mode=fixed` under high concurrency
- `scripts/verify.sh` — Validates `redis-fixed.conf` settings, compiles and runs `-mode=fixed` asserting `db_hits == 1`, and emits the verification proof token

## Step-by-Step Investigation & Reproduction

1. **Inspect the Redis eviction bug:**

   ```bash
   diff -u config/redis-broken.conf config/redis-fixed.conf || true
   ```

   Notice `maxmemory-policy noeviction` rejects every `SET` once memory fills, turning a cache-full condition into a total write outage.

2. **Reproduce the cache stampede locally with Go:**

   ```bash
   go run ./cmd/stampede -mode=broken -callers=200 -db-latency=40ms
   ```

   Observe `db_hits=200` for a single cold/expired key — every concurrent goroutine floods the primary database.

3. **Optional live Redis memory check (if Docker is available):**

   ```bash
   docker run --rm -p 16379:6379 -v "$PWD/config/redis-fixed.conf:/usr/local/etc/redis/redis.conf:ro" \
     redis:7.4-alpine redis-server /usr/local/etc/redis/redis.conf
   ```

## Applying the Fix

1. **Switch Redis to LFU eviction with asynchronous lazy freeing (`config/redis-fixed.conf`):**
   - `maxmemory-policy allkeys-lfu` keeps genuinely hot keys resident under Zipfian traffic instead of evicting them during one-off table scans.
   - `lazyfree-lazy-eviction yes` and `lazyfree-lazy-expire yes` offload large object deallocation to background bio threads.
2. **Coalesce concurrent cache misses & jitter TTLs (`cmd/stampede/main.go -mode=fixed`):**

   ```bash
   go run ./cmd/stampede -mode=fixed -callers=200 -db-latency=40ms
   ```

   Observe `db_hits=1`, `coalesced=199`, and jittered expiry spread across `[0.85 * TTL, 1.15 * TTL]`.

## Verification

Run the verification script to validate both `config/redis-fixed.conf` and the Go singleflight implementation:

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:redis-stampede-eviction:<sha256-prefix>
```

## Production Takeaways

- **Never use `noeviction` on a pure cache instance:** reserve `noeviction` for durable state/queue workloads; caches should use `allkeys-lfu` (or `volatile-lfu` if non-expiring metadata shares the cluster).
- **Singleflight is per-process, not cluster-wide:** across N replicas, singleflight caps worst-case DB load to at most N queries instead of N * concurrency; combine with jittered TTLs and probabilistic early refresh (XFetch) to prevent synchronized expirations.
- **Always enable `lazyfree-lazy-*` in Redis 7+:** synchronous eviction of large hashes/sets blocks the single-threaded command loop.
