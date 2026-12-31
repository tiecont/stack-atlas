#!/usr/bin/env bash
set -euo pipefail

lab_id="k8s-crashloop-oom-probes"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"
fixed_manifest="${TARGET_MANIFEST:-$lab_dir/manifests/20-deployment-fixed.yaml}"
service_manifest="$lab_dir/manifests/30-service.yaml"
namespace_manifest="$lab_dir/manifests/00-namespace.yaml"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$namespace_manifest" "$fixed_manifest" "$service_manifest"; do
  if [[ ! -f "$required" ]]; then
    echo "Missing required lab file: $required" >&2
    exit 1
  fi
done

# 1. Verify split probes: startupProbe + livenessProbe (/health/live) + readinessProbe (/health/ready)
grep -q "startupProbe:" "$fixed_manifest" || { echo "FAIL: startupProbe is missing in $fixed_manifest" >&2; exit 1; }
grep -q "livenessProbe:" "$fixed_manifest" || { echo "FAIL: livenessProbe is missing in $fixed_manifest" >&2; exit 1; }
grep -q "readinessProbe:" "$fixed_manifest" || { echo "FAIL: readinessProbe is missing in $fixed_manifest" >&2; exit 1; }
grep -q "path: /health/live" "$fixed_manifest" || { echo "FAIL: livenessProbe must target /health/live" >&2; exit 1; }
grep -q "path: /health/ready" "$fixed_manifest" || { echo "FAIL: readinessProbe must target /health/ready" >&2; exit 1; }

# 2. Verify livenessProbe does not point to /health/ready
if awk '/livenessProbe:/,/readinessProbe:/' "$fixed_manifest" | grep -q "/health/ready"; then
  echo "FAIL: livenessProbe must not check /health/ready" >&2
  exit 1
fi

# 3. Verify memory limit is >= 128Mi
mem_limit="$(awk '/limits:/{in_lim=1; next} in_lim && /memory:/{print $2; exit}' "$fixed_manifest")"
mem_mi="${mem_limit%Mi}"
if [[ "$mem_limit" != *Mi ]] || ! [[ "$mem_mi" =~ ^[0-9]+$ ]] || (( mem_mi < 128 )); then
  echo "FAIL: memory limit must be >= 128Mi (found: ${mem_limit:-unset})" >&2
  exit 1
fi

# 4. Verify graceful shutdown & non-root hardening
grep -q "terminationGracePeriodSeconds:" "$fixed_manifest" || { echo "FAIL: terminationGracePeriodSeconds missing" >&2; exit 1; }
grep -q "runAsNonRoot: true" "$fixed_manifest" || { echo "FAIL: runAsNonRoot must be true" >&2; exit 1; }
grep -q "allowPrivilegeEscalation: false" "$fixed_manifest" || { echo "FAIL: allowPrivilegeEscalation must be false" >&2; exit 1; }

# 5. Optional live cluster verification when LIVE_CLUSTER=1
if [[ "${LIVE_CLUSTER:-0}" == "1" ]]; then
  context="${CONTEXT:-kind-${CLUSTER_NAME:-stack-atlas}}"
  namespace="${NAMESPACE:-atlas-crashloop-lab}"
  kubectl --context "$context" wait --for=condition=Available deployment/atlas-demo-api -n "$namespace" --timeout=120s
  restarts="$(kubectl --context "$context" get pods -n "$namespace" -l app.kubernetes.io/name=atlas-demo-api -o jsonpath='{range .items[*]}{.status.containerStatuses[0].restartCount}{"\n"}{end}' | awk '{s+=$1} END {print s+0}')"
  if (( restarts > 0 )); then
    echo "FAIL: pods experienced $restarts restarts under fixed deployment" >&2
    exit 1
  fi
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$namespace_manifest" "$fixed_manifest" "$service_manifest")" | hash_stdin | cut -c1-16)"
echo "All crashloop/OOM/probe invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
