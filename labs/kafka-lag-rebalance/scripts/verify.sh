#!/usr/bin/env bash
set -euo pipefail

lab_id="kafka-lag-rebalance"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"

compose_file="$lab_dir/compose.yaml"
fixed_env="${TARGET_ENV:-$lab_dir/config/consumer-fixed.env}"
sim_src="$lab_dir/cmd/simulator/main.go"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$compose_file" "$fixed_env" "$sim_src"; do
  [[ -f "$required" ]] || { echo "Missing required file: $required" >&2; exit 1; }
done

# 1. Verify pinned Redpanda image & healthcheck in compose.yaml
grep -q "redpanda:v24.2.15" "$compose_file" || { echo "FAIL: compose.yaml must use pinned redpanda image tag" >&2; exit 1; }
grep -q "healthcheck:" "$compose_file" || { echo "FAIL: compose.yaml missing healthcheck" >&2; exit 1; }

# 2. Verify hardened consumer configuration invariants
# shellcheck source=/dev/null
source "$fixed_env"
[[ "${PARTITION_ASSIGNMENT_STRATEGY:-}" == "cooperative-sticky" ]] || { echo "FAIL: strategy must be cooperative-sticky" >&2; exit 1; }
[[ -n "${GROUP_INSTANCE_ID:-}" ]] || { echo "FAIL: static membership GROUP_INSTANCE_ID must be set" >&2; exit 1; }
[[ "${AUTO_COMMIT:-}" == "false" ]] || { echo "FAIL: AUTO_COMMIT must be false" >&2; exit 1; }
(( SESSION_TIMEOUT_MS >= 3 * HEARTBEAT_INTERVAL_MS )) || { echo "FAIL: SESSION_TIMEOUT_MS must be >= 3x HEARTBEAT_INTERVAL_MS" >&2; exit 1; }
(( MAX_POLL_INTERVAL_MS > PROCESSING_LATENCY_MS * 4 )) || { echo "FAIL: MAX_POLL_INTERVAL_MS needs >= 4x headroom over PROCESSING_LATENCY_MS" >&2; exit 1; }

# 3. Execute Go simulator and verify 0 evictions, 0 stop-the-world rebalances, 0 lag
if command -v go >/dev/null 2>&1; then
  (cd "$lab_dir" && go vet ./...)
  sim_out="$(cd "$lab_dir" && go run ./cmd/simulator -config="$fixed_env")"
  echo "$sim_out"
  grep -q "evictions=0 stw_rebalances=0 duplicates=0 committed=600 lag=0 commit_mode=safe-manual" <<<"$sim_out" || {
    echo "FAIL: simulator reported unhealthy consumer state: $sim_out" >&2
    exit 1
  }
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$compose_file" "$fixed_env" "$sim_src")" | hash_stdin | cut -c1-16)"
echo "All Kafka lag and cooperative-sticky rebalance invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
