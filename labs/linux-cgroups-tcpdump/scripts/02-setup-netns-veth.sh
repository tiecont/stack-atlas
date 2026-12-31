#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source "$script_dir/../config/cgroup-limits.env"

mode="apply"
case "${1:-}" in
  --dry-run) mode="dry-run" ;;
  --cleanup) mode="cleanup" ;;
  "") mode="apply" ;;
  *)
    echo "Usage: $0 [--dry-run|--cleanup]" >&2
    exit 2
    ;;
esac

if [[ "$mode" == "dry-run" ]]; then
  echo "[dry-run] ip netns add $NETNS_CLIENT && ip netns add $NETNS_SERVER"
  echo "[dry-run] ip link add $VETH_CLIENT type veth peer name $VETH_SERVER"
  echo "[dry-run] ip link set $VETH_CLIENT netns $NETNS_CLIENT && ip link set $VETH_SERVER netns $NETNS_SERVER"
  echo "[dry-run] ip -n $NETNS_CLIENT addr add $CLIENT_IP dev $VETH_CLIENT && ip -n $NETNS_CLIENT link set $VETH_CLIENT up"
  echo "[dry-run] ip -n $NETNS_SERVER addr add $SERVER_IP dev $VETH_SERVER && ip -n $NETNS_SERVER link set $VETH_SERVER up"
  echo "[dry-run] ip netns exec $NETNS_SERVER tc qdisc replace dev $VETH_SERVER root netem delay ${NETEM_DELAY_MS}ms loss ${NETEM_LOSS_PCT}%"
  exit 0
fi

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Root privileges are required for live netns operations; pass --dry-run to preview." >&2
  exit 1
fi

if [[ "$mode" == "cleanup" ]]; then
  ip netns del "$NETNS_CLIENT" 2>/dev/null || true
  ip netns del "$NETNS_SERVER" 2>/dev/null || true
  echo "Cleaned up network namespaces $NETNS_CLIENT and $NETNS_SERVER."
  exit 0
fi

ip netns del "$NETNS_CLIENT" 2>/dev/null || true
ip netns del "$NETNS_SERVER" 2>/dev/null || true

ip netns add "$NETNS_CLIENT"
ip netns add "$NETNS_SERVER"
ip link add "$VETH_CLIENT" type veth peer name "$VETH_SERVER"
ip link set "$VETH_CLIENT" netns "$NETNS_CLIENT"
ip link set "$VETH_SERVER" netns "$NETNS_SERVER"

ip -n "$NETNS_CLIENT" link set lo up
ip -n "$NETNS_SERVER" link set lo up
ip -n "$NETNS_CLIENT" addr add "$CLIENT_IP" dev "$VETH_CLIENT"
ip -n "$NETNS_CLIENT" link set "$VETH_CLIENT" up
ip -n "$NETNS_SERVER" addr add "$SERVER_IP" dev "$VETH_SERVER"
ip -n "$NETNS_SERVER" link set "$VETH_SERVER" up

if command -v tc >/dev/null 2>&1; then
  ip netns exec "$NETNS_SERVER" tc qdisc replace dev "$VETH_SERVER" root netem delay "${NETEM_DELAY_MS}ms" loss "${NETEM_LOSS_PCT}%"
fi

echo "Namespaces ready: $NETNS_CLIENT ($CLIENT_IP) <-> $NETNS_SERVER ($SERVER_IP)"
