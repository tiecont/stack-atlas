# Lab · OpenTelemetry Collector Pipeline & Multi-Window SLO Burn-Rate Alerts

## Scenario & Incident Symptom

Your SRE team suffers from two simultaneous observability failures:

1. **Collector OOM & cardinality explosion:** The OpenTelemetry Collector crashes during traffic bursts because `memory_limiter` and `batch` processors are missing, raw high-cardinality `http.target` query strings leak into Prometheus metric labels, and dropped spans vanish without `sending_queue` or `retry_on_failure`.
2. **Alert fatigue vs blind outages:** A naive static alert (`error_rate > 1% for 5m`) pages on-call engineers for harmless 3-minute blips while missing a slow 0.4% error leak that quietly burns 100% of the monthly **99.9% availability SLO error budget** (`0.001` budget).

In this lab you will harden an OpenTelemetry Collector pipeline (`memory_limiter -> attributes/redact -> tail_sampling -> batch`) and configure Google SRE **Multi-Window, Multi-Burn-Rate** Prometheus SLO rules (`14.4x` fast burn page + `6x` slow burn ticket + `3x` warning).

## Architecture & Topology

```text
Instrumented Services (OTLP gRPC :4317 / HTTP :4318)
        │
        ▼
OpenTelemetry Collector (config/otel-collector-config.yaml)
  1. memory_limiter    (FIRST: sheds load safely before OOMKill)
  2. attributes/redact (strips Authorization, cookie, raw query strings)
  3. tail_sampling     (100% errors + 100% >500ms latency + 10% baseline)
  4. batch             (coalesces exports -> lower network overhead)
        │
        ├──► OTLP Traces Backend (retry_on_failure + sending_queue)
        └──► Prometheus Scrape (:8889) ──► Multi-Window Burn-Rate Alerts
               ├── Fast Burn  14.4x (5m AND 1h -> 2% budget/hr  -> page)
               ├── Slow Burn   6.0x (30m AND 6h -> 5% budget/6h -> ticket)
               └── Long Burn   3.0x (6h AND 3d -> 10% budget/3d -> warning)
```

## Workspace Files

- `config/otel-collector-broken.yaml` — Incident collector config missing `memory_limiter`, `batch`, PII redaction, and export retry queues
- `config/otel-collector-config.yaml` — Production-hardened OTel Collector configuration with ordered processors, tail sampling, and resilient exporters
- `config/prometheus-burnrate-rules.yaml` — Recording rules + multi-window multi-burn-rate SLO alert rules for a `99.9%` 30-day availability objective
- `scripts/verify.sh` — Validates YAML structure, processor ordering (`memory_limiter` before `batch`), tail sampling, and both fast (`14.4x`) & slow (`6x`) burn-rate rules, emitting the verification proof token

## Step-by-Step Investigation & Reproduction

1. **Compare the broken and hardened OTel Collector pipelines:**

   ```bash
   diff -u config/otel-collector-broken.yaml config/otel-collector-config.yaml || true
   ```

2. **Check the three collector failure modes in `config/otel-collector-broken.yaml`:**
   - No `memory_limiter` -> burst traffic drives collector RSS past container limits, causing `OOMKilled` and telemetry blackouts.
   - No `attributes/redact` -> bearer tokens and raw URL query parameters leak into traces/metrics and explode Prometheus time-series cardinality.
   - No `sending_queue` or `retry_on_failure` -> any brief backend restart permanently drops traces.

3. **Inspect the Multi-Window Burn-Rate math in `config/prometheus-burnrate-rules.yaml`:**
   For a 30-day `99.9%` SLO, the error budget is `1 - 0.999 = 0.001` (`43.2 minutes` of 100% downtime per 30 days):
   - **Fast burn (`14.4x`):** `14.4 * 0.001 = 0.0144` (`1.44%` error rate) exhausts `2%` of the 30-day budget in **1 hour** — requires BOTH `5m` AND `1h` windows above threshold to prevent reset-time false pages.
   - **Slow burn (`6.0x`):** `6.0 * 0.001 = 0.006` (`0.6%` error rate) exhausts `5%` of the 30-day budget in **6 hours** — requires BOTH `30m` AND `6h` windows.

## Applying the Fix

Validate both YAML artifacts locally (and optionally with `otelcol-contrib validate` or `promtool check rules` if installed):

```bash
./scripts/verify.sh
```

## Verification

Run the verification script to confirm all collector & SLO burn-rate invariants:

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:otel-slo-burnrate:<sha256-prefix>
```

## Production Takeaways

- **Always place `memory_limiter` first and `batch` last in OTel pipelines:** if `batch` queues unbounded spans ahead of `memory_limiter`, the limiter cannot prevent OOM crashes.
- **Pair short and long windows on every burn-rate alert:** the long window enforces significance (`2%` or `5%` budget burn), while the short window (`1/12` of the long window) ensures the alert resolves quickly once the incident is mitigated.
- **Tail sampling requires trace-ID consistent routing:** when running multiple Collector replicas behind a load balancer, place a `loadbalancing` exporter tier ahead of the tail-sampling tier so every span of a trace lands on the same collector pod.
