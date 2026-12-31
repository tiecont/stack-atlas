#!/usr/bin/env bash
set -euo pipefail

lab_id="kubernetes-cluster"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"
root="$(cd "$script_dir/../../../.." && pwd)"
kind_cfg="$lab_dir/kind-config.yaml"
matrix_cfg="$lab_dir/version-matrix.yaml"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$kind_cfg" "$matrix_cfg"; do
  if [[ ! -f "$required" ]]; then
    echo "Missing required lab file: $required" >&2
    exit 1
  fi
done

# 1. Verify kind cluster topology & pinned digest node images
grep -q "kind: Cluster" "$kind_cfg" || { echo "FAIL: kind-config.yaml missing kind: Cluster" >&2; exit 1; }
grep -q "role: control-plane" "$kind_cfg" || { echo "FAIL: kind-config.yaml missing control-plane node" >&2; exit 1; }
worker_count="$(grep -c "role: worker" "$kind_cfg" || true)"
if (( worker_count < 2 )); then
  echo "FAIL: expected at least 2 worker nodes in kind-config.yaml (found: $worker_count)" >&2
  exit 1
fi
if grep -q ":latest" "$kind_cfg"; then
  echo "FAIL: mutable :latest tag is prohibited in kind-config.yaml" >&2
  exit 1
fi
grep -q "@sha256:" "$kind_cfg" || { echo "FAIL: kind-config.yaml must pin node image digest (@sha256:)" >&2; exit 1; }
grep -q "baseline:" "$matrix_cfg" || { echo "FAIL: version-matrix.yaml missing baseline version" >&2; exit 1; }
grep -q "@sha256:" "$matrix_cfg" || { echo "FAIL: version-matrix.yaml missing pinned node_image digest" >&2; exit 1; }

# 2. Optional live cluster verification when LIVE_CLUSTER=1
if [[ "${LIVE_CLUSTER:-0}" == "1" ]]; then
  context="${CONTEXT:-kind-${CLUSTER_NAME:-stack-atlas}}"
  kubectl_bin="${KUBECTL:-kubectl}"
  "$root/scripts/ci/kubernetes/assert_lab_context.sh"
  "$kubectl_bin" --context "$context" wait --for=condition=Ready nodes --all --timeout=120s
  "$kubectl_bin" --context "$context" get nodes -o wide
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$kind_cfg" "$matrix_cfg")" | hash_stdin | cut -c1-16)"
echo "All local kind cluster baseline & pinned-digest invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
