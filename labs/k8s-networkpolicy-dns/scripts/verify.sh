#!/usr/bin/env bash
set -euo pipefail

lab_id="k8s-networkpolicy-dns"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"
policy_manifest="${TARGET_MANIFEST:-$lab_dir/manifests/30-netpol-fixed-allow-dns-and-api.yaml}"
workloads_manifest="$lab_dir/manifests/10-workloads.yaml"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$policy_manifest" "$workloads_manifest"; do
  if [[ ! -f "$required" ]]; then
    echo "Missing required lab file: $required" >&2
    exit 1
  fi
done

# 1. Default-deny baseline must remain present
grep -q "name: default-deny-all" "$policy_manifest" || { echo "FAIL: default-deny-all policy missing" >&2; exit 1; }

# 2. CoreDNS egress must permit BOTH UDP 53 and TCP 53 to kube-system + kube-dns (AND semantics)
grep -q "kubernetes.io/metadata.name: kube-system" "$policy_manifest" || { echo "FAIL: missing kube-system namespaceSelector" >&2; exit 1; }
grep -q "k8s-app: kube-dns" "$policy_manifest" || { echo "FAIL: missing kube-dns podSelector" >&2; exit 1; }
grep -q "protocol: UDP" "$policy_manifest" || { echo "FAIL: missing UDP port 53 rule for DNS" >&2; exit 1; }
grep -q "protocol: TCP" "$policy_manifest" || { echo "FAIL: missing TCP port 53/8080 rule" >&2; exit 1; }
grep -q "port: 53" "$policy_manifest" || { echo "FAIL: missing port 53 rule" >&2; exit 1; }

# Ensure namespaceSelector and podSelector are ANDed (not two separate '- podSelector:' items for kube-dns)
if grep -qE '^\s*-\s+podSelector:\s*$' <(awk '/allow-coredns-egress/,/---/' "$policy_manifest"); then
  echo "FAIL: kube-dns rule splits namespaceSelector and podSelector into OR branches" >&2
  exit 1
fi

# 3. Scoped frontend -> backend-api TCP 8080 on both Egress and Ingress
grep -q "allow-frontend-egress-to-backend" "$policy_manifest" || { echo "FAIL: missing frontend egress policy" >&2; exit 1; }
grep -q "allow-backend-ingress-from-frontend" "$policy_manifest" || { echo "FAIL: missing backend ingress policy" >&2; exit 1; }
grep -q "port: 8080" "$policy_manifest" || { echo "FAIL: missing TCP 8080 rule" >&2; exit 1; }

# 4. Reject wildcard 0.0.0.0/0 egress
if grep -q "0.0.0.0/0" "$policy_manifest"; then
  echo "FAIL: wildcard 0.0.0.0/0 egress violates zero-trust policy" >&2
  exit 1
fi

digest="$(printf '%s\n' "$lab_id" "$(cat "$workloads_manifest" "$policy_manifest")" | hash_stdin | cut -c1-16)"
echo "All Zero-Trust NetworkPolicy and CoreDNS egress invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
