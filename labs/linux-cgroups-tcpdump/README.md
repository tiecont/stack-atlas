# Lab · Linux cgroups v2 Throttling, Network Namespaces & `tcpdump` Packet Diagnosis

## Scenario & Incident Symptom

A latency-sensitive microservice running in a Linux container exhibits sudden **100ms tail-latency stalls** even though host CPU utilization is below 35%, while intermittent client connections fail with `connection reset by peer` (`RST`) or 1-second `SYN` retransmission spikes.

In this lab you will inspect the exact kernel primitives underneath Kubernetes containers:
1. Configure a **cgroup v2** hierarchy (`cpu.max`, `memory.high`, `memory.max`, `pids.max`) and diagnose CFS bandwidth throttling via `cpu.stat` (`nr_throttled`, `throttled_usec`).
2. Build two isolated **network namespaces** (`atlas-client` and `atlas-server`) connected by a `veth` pair, optionally injecting packet delay/loss with `tc netem`.
3. Capture and diagnose TCP `SYN` retransmissions, `RST` storms, and UDP/53 DNS timeouts using surgical `tcpdump` BPF filters and `ss -tinp`.

## Architecture & Topology

```text
/sys/fs/cgroup/atlas-lab/
  ├── cpu.max      = 50000 100000  (0.5 vCPU -> observe cpu.stat nr_throttled)
  ├── memory.high  = 48M           (soft throttle before OOM)
  ├── memory.max   = 64M           (hard ceiling -> memory.events oom_kill)
  └── pids.max     = 32            (fork-bomb protection)

netns: atlas-client (10.200.1.1/24)       netns: atlas-server (10.200.1.2/24)
   ┌─────────────┐    veth-c ◄════════► veth-s    ┌─────────────┐
   │  curl / nc  │ ──────────────────────────────►│  HTTP :8080 │
   └─────────────┘     [tcpdump BPF + tc netem]   └─────────────┘
```

## Workspace Files

- `config/cgroup-limits.env` — Declarative cgroup v2 & network namespace limits (`CPU_MAX`, `MEMORY_HIGH`, `MEMORY_MAX`, `PIDS_MAX`, `NETNS_CIDR`)
- `scripts/01-setup-cgroup-v2.sh` — Applies cgroup v2 controllers and inspects `cpu.stat` & `memory.events` (supports `--dry-run`)
- `scripts/02-setup-netns-veth.sh` — Creates `atlas-client`/`atlas-server` network namespaces + `veth` link + optional `tc netem` loss (supports `--dry-run` & `--cleanup`)
- `scripts/03-capture-and-diagnose.sh` — Prints and executes surgical `tcpdump` BPF filters (SYN/RST/FIN, DNS port 53) and `ss -tinp` socket-state inspection
- `scripts/verify.sh` — Syntax-checks all scripts, runs `--dry-run` checks, validates cgroup limit ordering & BPF filters, and emits the verification proof token

## Step-by-Step Investigation & Reproduction

1. **Dry-run the cgroup v2 and netns workflows first (safe without root):**

   ```bash
   ./scripts/01-setup-cgroup-v2.sh --dry-run
   ./scripts/02-setup-netns-veth.sh --dry-run
   ```

2. **On a Linux lab VM with root / `CAP_SYS_ADMIN` + `CAP_NET_ADMIN`, apply the cgroup and observe throttling:**

   ```bash
   sudo ./scripts/01-setup-cgroup-v2.sh
   cat /sys/fs/cgroup/atlas-lab/cpu.stat
   cat /sys/fs/cgroup/atlas-lab/memory.events
   ```

   Watch `nr_throttled` and `throttled_usec` climb when a multi-threaded burst consumes `50ms` of CPU inside a `100ms` CFS period — explaining why p99 latency jumps in `100ms` multiples even at modest average CPU utilization.

3. **Create the isolated `veth` namespaces and capture packets:**

   ```bash
   sudo ./scripts/02-setup-netns-veth.sh
   sudo ./scripts/03-capture-and-diagnose.sh --mode=plan
   sudo ip netns exec atlas-server tcpdump -i veth-s -nn -vv 'tcp[tcpflags] & (tcp-syn|tcp-rst|tcp-fin) != 0'
   ```

4. **Clean up host namespaces when finished:**

   ```bash
   sudo ./scripts/02-setup-netns-veth.sh --cleanup
   ```

## Applying the Fix

Tune `config/cgroup-limits.env` so:
- `MEMORY_HIGH` stays strictly below `MEMORY_MAX` (triggering graceful kernel page reclaim before abrupt `oom_kill`).
- `CPU_MAX` quota fits burst concurrency (or remove CPU limits on non-noisy-neighbor latency-critical workloads while keeping `cpu.weight` shares).
- `PIDS_MAX` bounds fork/thread runaway (`>= 32`).

## Verification

Run the verification script locally (no root required):

```bash
./scripts/verify.sh
```

Expected output includes:

```text
ATLAS_LAB_VERIFIED:linux-cgroups-tcpdump:<sha256-prefix>
```

## Production Takeaways

- **CFS quota throttling hits p99 latency before average CPU hits 100%:** a 4-thread burst on a `500m` (`50ms / 100ms`) container burns its entire period quota in `12.5ms` and stalls for the remaining `87.5ms`.
- **`memory.high` is a soft brake; `memory.max` is a brick wall:** pairing both gives observability and reclaim pressure before `SIGKILL` (`OOMKilled`).
- **Always capture packets with `-nn` and tight BPF filters:** disabling DNS resolution (`-nn`) avoids polluting captures with reverse-lookup traffic during live incidents.
