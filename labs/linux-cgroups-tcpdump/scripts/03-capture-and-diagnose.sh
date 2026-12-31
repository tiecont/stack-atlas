#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
source "$script_dir/../config/cgroup-limits.env"

mode="plan"
if [[ "${1:-}" == "--mode=live" ]]; then
  mode="live"
fi

# Surgical BPF filters avoiding DNS reverse-lookup noise (-nn)
bpf_tcp_control='tcp[tcpflags] & (tcp-syn|tcp-rst|tcp-fin) != 0'
bpf_dns_traffic='port 53 and (udp or tcp)'

if [[ "$mode" == "plan" ]]; then
  echo "=== Diagnostic Capture Plan ==="
  echo "1. Capture TCP SYN/RST/FIN handshakes & abrupt resets:"
  echo "   sudo ip netns exec $NETNS_SERVER tcpdump -i $VETH_SERVER -nn -vv -c 50 '$bpf_tcp_control'"
  echo "2. Capture DNS UDP/TCP 53 queries & timeouts:"
  echo "   sudo ip netns exec $NETNS_CLIENT tcpdump -i $VETH_CLIENT -nn -vv -c 50 '$bpf_dns_traffic'"
  echo "3. Inspect kernel TCP state, cwnd, rtt, and retransmits via ss:"
  echo "   sudo ip netns exec $NETNS_CLIENT ss -tinp"
  exit 0
fi

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Root privileges are required for live packet capture; run without --mode=live to print the diagnostic plan." >&2
  exit 1
fi

ip netns exec "$NETNS_CLIENT" ss -tinp
ip netns exec "$NETNS_SERVER" tcpdump -i "$VETH_SERVER" -nn -vv -c 20 "$bpf_tcp_control"
