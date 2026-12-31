#!/usr/bin/env bash
set -euo pipefail

lab_id="linux-cgroups-tcpdump"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
lab_dir="$(cd "$script_dir/.." && pwd)"

limits_env="$lab_dir/config/cgroup-limits.env"
s1="$lab_dir/scripts/01-setup-cgroup-v2.sh"
s2="$lab_dir/scripts/02-setup-netns-veth.sh"
s3="$lab_dir/scripts/03-capture-and-diagnose.sh"

hash_stdin() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

for required in "$limits_env" "$s1" "$s2" "$s3"; do
  [[ -f "$required" ]] || { echo "Missing required lab file: $required" >&2; exit 1; }
done

# 1. Syntax-validate every shell script
bash -n "$s1" "$s2" "$s3"

# 2. Validate cgroup v2 & netns config invariants
# shellcheck source=/dev/null
source "$limits_env"
(( CPU_QUOTA_US > 0 && CPU_PERIOD_US >= 10000 )) || { echo "FAIL: invalid CPU_QUOTA_US/CPU_PERIOD_US" >&2; exit 1; }
(( MEMORY_HIGH_MB > 0 && MEMORY_HIGH_MB < MEMORY_MAX_MB )) || { echo "FAIL: MEMORY_HIGH_MB must be < MEMORY_MAX_MB" >&2; exit 1; }
(( PIDS_MAX >= 16 )) || { echo "FAIL: PIDS_MAX must be >= 16" >&2; exit 1; }

# 3. Execute dry-run & capture plan safely without root
bash "$s1" --dry-run | grep -q "memory.high" || { echo "FAIL: cgroup dry-run missing memory.high" >&2; exit 1; }
bash "$s2" --dry-run | grep -q "veth peer name" || { echo "FAIL: netns dry-run missing veth setup" >&2; exit 1; }
plan_out="$(bash "$s3")"
grep -q "tcp-syn|tcp-rst|tcp-fin" <<<"$plan_out" || { echo "FAIL: capture plan missing TCP control BPF filter" >&2; exit 1; }
grep -q -- "-nn" <<<"$plan_out" || { echo "FAIL: tcpdump must pass -nn to suppress reverse DNS lookups" >&2; exit 1; }

digest="$(printf '%s\n' "$lab_id" "$(cat "$limits_env" "$s1" "$s2" "$s3")" | hash_stdin | cut -c1-16)"
echo "All Linux cgroups v2, netns, and tcpdump BPF invariants passed."
echo "ATLAS_LAB_VERIFIED:${lab_id}:${digest}"
if [[ -n "${ATLAS_LAB_NONCE:-}" ]]; then
  challenge_sig="$(printf '%s' "${lab_id}:${ATLAS_LAB_NONCE}" | hash_stdin)"
  echo "ATLAS_LAB_CHALLENGE:${lab_id}:${challenge_sig}"
fi
