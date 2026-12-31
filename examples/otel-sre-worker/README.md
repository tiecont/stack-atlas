# otel-sre-worker

Production-grade **OpenTelemetry-Instrumented Background Worker** in Go demonstrating W3C `traceparent` propagation, trace-correlated structured JSON logging (`log/slog`), bounded async OTLP/HTTP span batching, Prometheus OpenMetrics SLO instrumentation, and graceful drain on `SIGTERM`.

## Architecture & Telemetry Correlation

```text
Job Envelope (W3C traceparent: 00-<trace_id>-<parent_span_id>-01)
        │
        ▼
Worker Pool (bounded concurrency semaphore + per-job deadline)
  ├── Telemetry.StartSpan(ctx, "job.process", traceparent)
  │     ├── Structured JSON log automatically enriched with `trace_id` & `span_id`
  │     ├── Prometheus counters & latency histogram (`sre_worker_jobs_total`, `_duration_seconds`)
  │     └── Non-blocking enqueue to bounded OTLP/HTTP JSON span exporter
  └── Admin HTTP Server (:18104)
        ├── GET /metrics  -> Prometheus OpenMetrics text format
        ├── GET /healthz  -> Process liveness
        └── GET /readyz   -> Draining-aware readiness probe
```

## Key Invariants

1. **Three-pillar correlation by construction:** Every worker job extracts or mints a W3C `trace_id` + `span_id`, attaching both fields to the span record and every `slog` log line emitted during that job.
2. **Non-blocking telemetry backpressure:** Span export uses a bounded channel (`queueSize=256`); if the OTel Collector is unreachable, excess spans increment `sre_worker_dropped_spans_total` instead of blocking or OOM-killing business jobs.
3. **SLO-ready RED metrics:** Exposes `sre_worker_jobs_total{status="ok|error"}` and cumulative histogram buckets `sre_worker_job_duration_seconds_bucket{le=...}` ready for Multi-Window Burn-Rate alerts.
4. **Zero-loss graceful shutdown:** On `SIGTERM`, `/readyz` immediately flips to `503`, the worker waits for in-flight jobs to drain within its shutdown budget, and flushes the final OTLP span batch before exit.

## Trade-Offs

| Decision | Benefit | Cost / Mitigation |
| :--- | :--- | :--- |
| Drop-on-full span ring buffer | Observability outages never degrade business job latency | Alert on `rate(sre_worker_dropped_spans_total[5m]) > 0` |
| Bounded worker semaphore | Predictable CPU/memory ceiling under queue bursts | Scale horizontally via HPA on queue depth + burn rate |

## File Map

- `go.mod` — Standalone Go 1.25 module (zero external dependencies)
- `internal/telemetry/otel.go` — W3C `traceparent` parser, span recorder, async OTLP/HTTP JSON batch exporter, trace-aware `slog.Logger` helper, and Prometheus metrics registry
- `cmd/worker/main.go` — Runnable concurrent SRE job worker with `/metrics`, `/healthz`, `/readyz`, and graceful `SIGTERM` drain

## Local Run & Inspect

```bash
go vet ./...
OTEL_SERVICE_NAME=billing-reconciler go run ./cmd/worker
```

Inspect live Prometheus metrics in another terminal:

```bash
curl -s http://127.0.0.1:18104/metrics
```
