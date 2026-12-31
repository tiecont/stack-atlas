export type LabDefinition = {
  id: string;
  title: string;
  directory: string;
  guide: string;
  domain: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  estimatedMinutes: number;
  summary: string;
  objectives: readonly string[];
  publicFiles: readonly string[];
};

export const labs: readonly LabDefinition[] = [
  {
    id: 'kubernetes-cluster',
    title: 'Local kind cluster',
    directory: 'kubernetes/00-cluster',
    guide: 'README.md',
    domain: 'kubernetes',
    difficulty: 'beginner',
    estimatedMinutes: 25,
    summary:
      'Bootstrap a reproducible multi-node local Kubernetes cluster with kind and pinned control-plane image digests.',
    objectives: [
      'Provision an isolated kind cluster using declarative node-role topology.',
      'Verify kubectl context guards before applying lab manifests.',
      'Inspect Kubernetes version compatibility across cluster components.',
    ],
    publicFiles: ['kind-config.yaml', 'version-matrix.yaml', 'scripts/verify.sh'],
  },
  {
    id: 'kubernetes-foundations',
    title: 'Kubernetes foundations',
    directory: 'kubernetes/01-foundations',
    guide: 'README.md',
    domain: 'kubernetes',
    difficulty: 'beginner',
    estimatedMinutes: 35,
    summary:
      'Inspect Deployment, ReplicaSet, Pod, and Service desired-state reconciliation by deleting a managed Pod and observing recovery.',
    objectives: [
      'Trace ownerReferences from Deployment to ReplicaSet to Pod.',
      'Observe controller self-healing after deleting a live Pod.',
      'Validate label selector alignment between Deployment and Service.',
    ],
    publicFiles: [
      'manifests/00-namespace.yaml',
      'manifests/10-deployment.yaml',
      'manifests/20-service.yaml',
      'scripts/delete-managed-pod.sh',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'k8s-crashloop-oom-probes',
    title: 'CrashLoopBackOff, OOMKilled & Probe Tuning',
    directory: 'k8s-crashloop-oom-probes',
    guide: 'README.md',
    domain: 'kubernetes',
    difficulty: 'intermediate',
    estimatedMinutes: 45,
    summary:
      'Diagnose Exit Code 137 OOMKills and aggressive liveness probe restart loops, then harden startup, liveness, readiness, and preStop drain.',
    objectives: [
      'Separate /health/live liveness checks from /health/ready traffic readiness.',
      'Add a startupProbe and right-size container memory requests/limits.',
      'Configure preStop drain delay and non-root securityContext hardening.',
    ],
    publicFiles: [
      'manifests/00-namespace.yaml',
      'manifests/10-deployment-broken.yaml',
      'manifests/20-deployment-fixed.yaml',
      'manifests/30-service.yaml',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'k8s-networkpolicy-dns',
    title: 'Zero-Trust NetworkPolicy & CoreDNS Egress',
    directory: 'k8s-networkpolicy-dns',
    guide: 'README.md',
    domain: 'kubernetes',
    difficulty: 'advanced',
    estimatedMinutes: 50,
    summary:
      'Troubleshoot a default-deny NetworkPolicy breaking CoreDNS lookups and east-west traffic, then craft scoped UDP/TCP 53 and TCP 8080 policies.',
    objectives: [
      'Understand independent Ingress and Egress NetworkPolicy enforcement.',
      'Combine namespaceSelector and podSelector with logical AND for kube-dns.',
      'Allow least-privilege frontend-to-backend TCP 8080 without wildcard CIDR egress.',
    ],
    publicFiles: [
      'manifests/00-namespace.yaml',
      'manifests/10-workloads.yaml',
      'manifests/20-netpol-broken-deny-all.yaml',
      'manifests/30-netpol-fixed-allow-dns-and-api.yaml',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'postgres-deadlock-explain',
    title: 'PostgreSQL Deadlocks (40P01) & EXPLAIN Tuning',
    directory: 'postgres-deadlock-explain',
    guide: 'README.md',
    domain: 'postgresql',
    difficulty: 'intermediate',
    estimatedMinutes: 45,
    summary:
      'Reproduce two-session lock-inversion deadlocks, enforce canonical primary-key lock ordering, and replace Seq Scans with a partial covering index.',
    objectives: [
      'Inspect live blocking graphs via pg_stat_activity and pg_blocking_pids.',
      'Eliminate SQLSTATE 40P01 deadlocks using ORDER BY id ASC FOR UPDATE and lock_timeout.',
      'Verify Index Only Scans with EXPLAIN (ANALYZE, BUFFERS) and INCLUDE columns.',
    ],
    publicFiles: [
      'sql/00-schema-seed.sql',
      'sql/10-reproduce-deadlock.sql',
      'sql/20-fix-ordered-transfer.sql',
      'sql/30-explain-index-tuning.sql',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'redis-stampede-eviction',
    title: 'Redis Cache Stampede & maxmemory Eviction',
    directory: 'redis-stampede-eviction',
    guide: 'README.md',
    domain: 'redis',
    difficulty: 'intermediate',
    estimatedMinutes: 45,
    summary:
      'Fix noeviction OOM failures with allkeys-lfu + lazyfree and coalesce 100+ concurrent hot-key cache misses into 1 DB query via singleflight.',
    objectives: [
      'Tune Redis maxmemory-policy allkeys-lfu and asynchronous lazyfree directives.',
      'Reproduce a thundering-herd DB spike on expired hot keys in Go.',
      'Verify singleflight coalescing and jittered TTL reduce concurrent DB hits to 1.',
    ],
    publicFiles: [
      'config/redis-broken.conf',
      'config/redis-fixed.conf',
      'go.mod',
      'cmd/stampede/main.go',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'kafka-lag-rebalance',
    title: 'Kafka Consumer Lag & Rebalance Storms',
    directory: 'kafka-lag-rebalance',
    guide: 'README.md',
    domain: 'kafka',
    difficulty: 'advanced',
    estimatedMinutes: 55,
    summary:
      'Resolve stop-the-world consumer rebalance storms and offset loss by tuning cooperative-sticky assignment, static membership, and manual commits.',
    objectives: [
      'Diagnose max.poll.interval.ms coordinator evictions and eager rebalance loops.',
      'Configure cooperative-sticky assignment with static group.instance.id membership.',
      'Enforce manual offset commits with safe heartbeat and poll-record ceilings.',
    ],
    publicFiles: [
      'compose.yaml',
      'config/consumer-broken.env',
      'config/consumer-fixed.env',
      'go.mod',
      'cmd/simulator/main.go',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'go-pprof-goroutine-leak',
    title: 'Go pprof Goroutine Leak Diagnosis',
    directory: 'go-pprof-goroutine-leak',
    guide: 'README.md',
    domain: 'golang',
    difficulty: 'intermediate',
    estimatedMinutes: 40,
    summary:
      'Profile runaway goroutine growth with net/http/pprof, fix blocked unbuffered channels and time.Tick leaks, and verify with go test -race.',
    objectives: [
      'Capture and interpret /debug/pprof/goroutine stack profiles under client timeouts.',
      'Eliminate leaks using capacity-1 buffered channels, ctx.Done(), and time.NewTicker.',
      'Prove bounded goroutine counts with an automated race-detector regression test.',
    ],
    publicFiles: [
      'go.mod',
      'cmd/leaky/leaky_server.go',
      'cmd/fixed/fixed_server.go',
      'cmd/fixed/fixed_server_test.go',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'linux-cgroups-tcpdump',
    title: 'Linux cgroups v2, netns & tcpdump Diagnosis',
    directory: 'linux-cgroups-tcpdump',
    guide: 'README.md',
    domain: 'linux',
    difficulty: 'advanced',
    estimatedMinutes: 50,
    summary:
      'Inspect CFS cpu.max throttling and memory.high/max limits in cgroups v2, wire veth network namespaces, and diagnose TCP resets with tcpdump BPF.',
    objectives: [
      'Configure cgroups v2 cpu.max, memory.high, memory.max, and pids.max controls.',
      'Build isolated client/server network namespaces bridged over a veth pair.',
      'Apply surgical tcpdump -nn BPF filters and ss -tinp socket diagnostics.',
    ],
    publicFiles: [
      'config/cgroup-limits.env',
      'scripts/01-setup-cgroup-v2.sh',
      'scripts/02-setup-netns-veth.sh',
      'scripts/03-capture-and-diagnose.sh',
      'scripts/verify.sh',
    ],
  },
  {
    id: 'otel-slo-burnrate',
    title: 'OpenTelemetry Collector & SLO Burn-Rate Alerts',
    directory: 'otel-slo-burnrate',
    guide: 'README.md',
    domain: 'observability',
    difficulty: 'advanced',
    estimatedMinutes: 50,
    summary:
      'Harden an OpenTelemetry Collector pipeline with memory_limiter, redaction, and tail sampling, paired with 14.4x/6x multi-window SLO burn-rate rules.',
    objectives: [
      'Order OTel Collector processors safely with memory_limiter first and batch last.',
      'Redact sensitive headers and enable tail sampling plus export retry queues.',
      'Author Prometheus 5m/1h (14.4x) and 30m/6h (6x) multi-window burn-rate alerts.',
    ],
    publicFiles: [
      'config/otel-collector-broken.yaml',
      'config/otel-collector-config.yaml',
      'config/prometheus-burnrate-rules.yaml',
      'scripts/verify.sh',
    ],
  },
];

export function getLab(id: string): LabDefinition | undefined {
  return labs.find((lab) => lab.id === id);
}

export function isLabPublicRoute(pathname: string): boolean {
  const route = pathname.replace(/\/$/, '');
  const guide = route.match(/^\/labs\/([^/]+)$/);
  if (guide) return getLab(guide[1]) !== undefined;

  const file = route.match(/^\/labs\/([^/]+)\/files\/(.+)$/);
  return !!file && !!getLab(file[1])?.publicFiles.includes(file[2]);
}

export function labRuntimeFiles(): string[] {
  return labs.flatMap((lab) => [
    `./labs/${lab.directory}/${lab.guide}`,
    ...lab.publicFiles.map((file) => `./labs/${lab.directory}/${file}`),
  ]);
}
