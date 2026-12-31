#!/usr/bin/env bash
set -euo pipefail

lab_id="kubernetes-foundations"
namespace="${NAMESPACE:-atlas-foundations}"
context="${CONTEXT:-kind-${CLUSTER_NAME:-stack-atlas}}"
kubectl_bin="${KUBECTL:-kubectl}"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"
root="$(cd "$script_dir/../../../.." && pwd)"
ns_manifest="$lab_dir/manifests/00-namespace.yaml"
deploy_manifest="$lab_dir/manifests/10-deployment.yaml"
svc_manifest="$lab_dir/manifests/20-service.yaml"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$ns_manifest" "$deploy_manifest" "$svc_manifest"; do
  if [[ ! -f "$required" ]]; then
    echo "Missing required lab file: $required" >&2
    exit 1
  fi
done

# 1. Static manifest invariants (desired replicas, selector alignment, service target)
grep -q "kind: Namespace" "$ns_manifest" || { echo "FAIL: 00-namespace.yaml missing Namespace" >&2; exit 1; }
grep -q "kind: Deployment" "$deploy_manifest" || { echo "FAIL: 10-deployment.yaml missing Deployment" >&2; exit 1; }
grep -q "replicas: 2" "$deploy_manifest" || { echo "FAIL: 10-deployment.yaml must declare replicas: 2" >&2; exit 1; }
grep -q "app.kubernetes.io/name: atlas-demo-api" "$deploy_manifest" || { echo "FAIL: deployment missing app.kubernetes.io/name label" >&2; exit 1; }
grep -q "kind: Service" "$svc_manifest" || { echo "FAIL: 20-service.yaml missing Service" >&2; exit 1; }
grep -q "app.kubernetes.io/name: atlas-demo-api" "$svc_manifest" || { echo "FAIL: service selector missing app.kubernetes.io/name" >&2; exit 1; }

# 2. Live cluster reconciliation verification when LIVE_CLUSTER=1
if [[ "${LIVE_CLUSTER:-0}" == "1" ]]; then
  "$root/scripts/ci/kubernetes/assert_lab_context.sh"
  "$kubectl_bin" --context "$context" wait --for=condition=available deployment/atlas-demo-api --namespace "$namespace" --timeout=120s
  "$kubectl_bin" --context "$context" wait --for=jsonpath='{.status.availableReplicas}'=2 deployment/atlas-demo-api --namespace "$namespace" --timeout=120s
  "$kubectl_bin" --context "$context" wait --for=condition=Ready pod --selector=app.kubernetes.io/name=atlas-demo-api --namespace "$namespace" --timeout=120s

  ready="$("$kubectl_bin" --context "$context" get deployment atlas-demo-api --namespace "$namespace" -o jsonpath='{.status.availableReplicas}')"
  if [[ "$ready" != "2" ]]; then
    echo "Expected 2 available replicas, got: ${ready:-<empty>}" >&2
    exit 1
  fi

  echo "Deployment reports two available replicas."
  "$kubectl_bin" --context "$context" get deployment,replicaset,pods,service --namespace "$namespace" -o wide
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$ns_manifest" "$deploy_manifest" "$svc_manifest")" | hash_stdin | cut -c1-16)"
echo "All Kubernetes foundations desired-state & reconciliation invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
