#!/usr/bin/env bash
set -euo pipefail

lab_id="otel-slo-burnrate"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"

otel_cfg="${TARGET_OTEL_CONFIG:-$lab_dir/config/otel-collector-config.yaml}"
prom_rules="${TARGET_PROM_RULES:-$lab_dir/config/prometheus-burnrate-rules.yaml}"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$otel_cfg" "$prom_rules"; do
  [[ -f "$required" ]] || { echo "Missing required YAML config: $required" >&2; exit 1; }
done

# 1. Verify OTel Collector hardening: memory_limiter FIRST, redaction, tail_sampling, batch, retry & queue
grep -q "memory_limiter:" "$otel_cfg" || { echo "FAIL: memory_limiter processor missing" >&2; exit 1; }
grep -q "tail_sampling:" "$otel_cfg" || { echo "FAIL: tail_sampling processor missing" >&2; exit 1; }
grep -q "retry_on_failure:" "$otel_cfg" || { echo "FAIL: retry_on_failure exporter setting missing" >&2; exit 1; }
grep -q "sending_queue:" "$otel_cfg" || { echo "FAIL: sending_queue exporter setting missing" >&2; exit 1; }
grep -q "processors: \[memory_limiter,.*batch\]" "$otel_cfg" || {
  echo "FAIL: memory_limiter must be first and batch last in pipeline processors" >&2
  exit 1
}

# 2. Verify Prometheus Multi-Window Multi-Burn-Rate SLO rules (14.4x fast + 6x slow)
grep -q "14.4 \* 0.001" "$prom_rules" || { echo "FAIL: fast-burn 14.4x threshold missing" >&2; exit 1; }
grep -q "6 \* 0.001" "$prom_rules" || { echo "FAIL: slow-burn 6x threshold missing" >&2; exit 1; }
grep -q "error_ratio_rate5m" "$prom_rules" || { echo "FAIL: 5m short window recording rule missing" >&2; exit 1; }
grep -q "error_ratio_rate1h" "$prom_rules" || { echo "FAIL: 1h long window recording rule missing" >&2; exit 1; }
grep -q "error_ratio_rate30m" "$prom_rules" || { echo "FAIL: 30m short window recording rule missing" >&2; exit 1; }
grep -q "error_ratio_rate6h" "$prom_rules" || { echo "FAIL: 6h long window recording rule missing" >&2; exit 1; }
grep -q "severity: page" "$prom_rules" || { echo "FAIL: fast-burn page severity label missing" >&2; exit 1; }
grep -q "runbook_url:" "$prom_rules" || { echo "FAIL: runbook_url annotation missing" >&2; exit 1; }

digest="$(printf '%s\n' "$lab_id" "$(cat "$otel_cfg" "$prom_rules")" | hash_stdin | cut -c1-16)"
echo "All OpenTelemetry Collector & Multi-Window SLO Burn-Rate invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
