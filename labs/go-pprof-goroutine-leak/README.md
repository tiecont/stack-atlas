# Lab · Go `pprof` Goroutine Leak Diagnosis & Context Cancellation

## Scenario & Incident Symptom

A Go HTTP aggregator service steadily climbs in RSS memory over 6 hours until Kubernetes terminates the pod with `OOMKilled`. Before crashing, `/metrics` and `/debug/pprof/goroutine?debug=1` reveal:

- `go_goroutines` increasing monotonically by +1 on every timed-out client request (20,000+ leaked goroutines)
- Stack dumps dominated by `chan send` blocked forever inside `cmd/leaky/leaky_server.go`
- Additional background goroutines pinned in `time.Tick` timers that can never be garbage-collected

In this lab you will inspect the leaky handler via `net/http/pprof`, understand why unbuffered channels + ignored `r.Context().Done()` + `time.Tick` leak memory permanently, compare the fixed implementation, and run a race-detector goroutine-leak regression test (`go test -race`).

## Architecture & Topology

```text
Client (timeout 15ms) ──► GET /fetch?delay=200ms
  ├── [BROKEN: cmd/leaky]
  │     spawns goroutine writing to unbuffered `ch := make(chan string)`
  │     caller returns on timeout -> nobody reads `ch` -> goroutine blocks FOREVER!
  │     + `time.Tick` allocated per request -> never stopped!
  │
  └── [FIXED: cmd/fixed]
        buffered `ch := make(chan result, 1)` + `select { case ch <- r: case <-ctx.Done(): }`
        + `time.NewTicker` with `defer ticker.Stop()` + graceful `http.Server.Shutdown`
```

## Workspace Files

- `go.mod` — Standalone Go module (`go 1.25`, zero external dependencies)
- `cmd/leaky/leaky_server.go` — Deliberately leaky HTTP server exposing `/debug/pprof/` and `/fetch`
- `cmd/fixed/fixed_server.go` — Leak-free HTTP server with context cancellation, buffered channel, stoppable ticker, and graceful shutdown
- `cmd/fixed/fixed_server_test.go` — Automated regression test proving 200 cancelled requests leave a bounded goroutine delta under `-race`
- `scripts/verify.sh` — Runs `go vet`, `go test -race`, and invariant checks, emitting the verification proof token

## Step-by-Step Investigation & Reproduction

1. **Start the leaky server on loopback:**

   ```bash
   go run ./cmd/leaky
   ```

2. **Send 100 timed-out client requests in a second terminal and inspect `pprof`:**

   ```bash
   for i in $(seq 1 100); do
     curl -s --max-time 0.02 "http://127.0.0.1:18091/fetch?delay=200ms" >/dev/null || true
   done
   curl -s "http://127.0.0.1:18091/debug/pprof/goroutine?debug=1" | head -n 40
   go tool pprof -top "http://127.0.0.1:18091/debug/pprof/goroutine"
   ```

3. **Observe the two leak signatures:**
   - **Blocked unbuffered channel send:** `leakyFetchHandler` creates `ch := make(chan string)` and returns when the request times out, leaving the spawned worker goroutine permanently parked on `ch <- payload`.
   - **Unclosed `time.Tick`:** calling `time.Tick(...)` inside a per-request loop allocates a ticker with no `Stop()` handle.

## Applying the Fix

Inspect `cmd/fixed/fixed_server.go` and verify the leak regression test:

```bash
go test -v -race -count=1 ./cmd/fixed/...
```

Key fixes in `cmd/fixed/fixed_server.go`:
- Allocate a **capacity-1 buffered channel** `make(chan fetchResult, 1)` AND `select` on `ctx.Done()` so the worker always exits even when the caller has already returned.
- Pass `r.Context()` into downstream work so slow operations abort immediately on client disconnect.
- Replace `time.Tick` with `time.NewTicker` + `defer ticker.Stop()`.
- Shut down cleanly on `SIGINT`/`SIGTERM` using `server.Shutdown(shutdownCtx)`.

## Verification

Run the verification script to execute `go vet`, `go test -race`, and invariant validation:

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:go-pprof-goroutine-leak:<sha256-prefix>
```

## Production Takeaways

- **Every spawned goroutine must have an explicit exit path:** if a parent can return early via timeout or error, either buffer the result channel to match the maximum producer count or select on `ctx.Done()`.
- **Never call `time.Tick` inside request handlers or short-lived loops:** always construct `time.NewTicker` and pair it with `defer ticker.Stop()`.
- **Bind `/debug/pprof/` to loopback or an internal admin port only:** never expose pprof endpoints on public internet ingress.
