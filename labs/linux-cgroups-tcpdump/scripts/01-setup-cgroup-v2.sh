#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source "$script_dir/../config/cgroup-limits.env"

dry_run=0
if [[ "${1:-}" == "--dry-run" ]]; then
  dry_run=1
fi

cg_path="/sys/fs/cgroup/${CGROUP_NAME}"
cpu_max="${CPU_QUOTA_US} ${CPU_PERIOD_US}"
mem_high="$(( MEMORY_HIGH_MB * 1024 * 1024 ))"
mem_max="$(( MEMORY_MAX_MB * 1024 * 1024 ))"

if (( MEMORY_HIGH_MB >= MEMORY_MAX_MB )); then
  echo "FAIL: MEMORY_HIGH_MB ($MEMORY_HIGH_MB) must be strictly less than MEMORY_MAX_MB ($MEMORY_MAX_MB)" >&2
  exit 1
fi

if (( dry_run == 1 )); then
  echo "[dry-run] mkdir -p $cg_path"
  echo "[dry-run] printf '%s\n' '$cpu_max' > $cg_path/cpu.max"
  echo "[dry-run] printf '%s\n' '$mem_high' > $cg_path/memory.high"
  echo "[dry-run] printf '%s\n' '$mem_max' > $cg_path/memory.max"
  echo "[dry-run] printf '%s\n' '$PIDS_MAX' > $cg_path/pids.max"
  echo "[dry-run] Inspect: cat $cg_path/cpu.stat && cat $cg_path/memory.events"
  exit 0
fi

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Root privileges are required for live cgroup v2 writes; pass --dry-run to preview." >&2
  exit 1
fi

if [[ ! -f /sys/fs/cgroup/cgroup.controllers ]]; then
  echo "cgroup v2 unified hierarchy not mounted at /sys/fs/cgroup" >&2
  exit 1
fi

mkdir -p "$cg_path"
echo "+cpu +memory +pids" > /sys/fs/cgroup/cgroup.subtree_control 2>/dev/null || true
printf '%s\n' "$cpu_max" > "$cg_path/cpu.max"
printf '%s\n' "$mem_high" > "$cg_path/memory.high"
printf '%s\n' "$mem_max" > "$cg_path/memory.max"
printf '%s\n' "$PIDS_MAX" > "$cg_path/pids.max"

echo "Applied cgroup v2 limits at $cg_path:"
echo "  cpu.max     = $(cat "$cg_path/cpu.max")"
echo "  memory.high = $(cat "$cg_path/memory.high")"
echo "  memory.max  = $(cat "$cg_path/memory.max")"
echo "  pids.max    = $(cat "$cg_path/pids.max")"
echo "--- cpu.stat ---"
cat "$cg_path/cpu.stat"
