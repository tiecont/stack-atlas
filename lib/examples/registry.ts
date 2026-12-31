export type ExampleDefinition = {
  id: string;
  title: string;
  directory: string;
  guide: string;
  domain: string;
  language: string;
  summary: string;
  highlights: readonly string[];
  publicFiles: readonly string[];
};

export const examples: readonly ExampleDefinition[] = [
  {
    id: 'atlas-demo-api',
    title: 'atlas-demo-api',
    directory: 'atlas-demo-api',
    guide: 'README.md',
    domain: 'kubernetes',
    language: 'Go',
    summary:
      'Dependency-free Go HTTP test workload with split liveness/readiness endpoints, bounded CPU/memory triggers, graceful SIGTERM drain, and unit tests.',
    highlights: [
      'Separate /health/live and /health/ready endpoints with /toggle-ready switch',
      'Graceful SIGTERM readiness flip and 15-second in-flight HTTP drain',
      'Minimal non-root scratch Dockerfile and race-tested HTTP handlers',
    ],
    publicFiles: [
      '.dockerignore',
      'Dockerfile',
      'Makefile',
      'cmd/server/main.go',
      'cmd/server/main_test.go',
      'go.mod',
    ],
  },
  {
    id: 'go-outbox-kafka-relay',
    title: 'Go Transactional Outbox & Kafka Relay',
    directory: 'go-outbox-kafka-relay',
    guide: 'README.md',
    domain: 'kafka',
    language: 'Go',
    summary:
      'Horizontally scalable PostgreSQL transactional outbox relay using FOR UPDATE SKIP LOCKED leases, idempotency keys, exponential backoff, and dead-lettering.',
    highlights: [
      'Atomic FOR UPDATE SKIP LOCKED batch leasing with crash-recoverable leased_until',
      'Partial PENDING index and consumed_events deduplication schema',
      'Capped jittered backoff, dead-letter quarantine, and graceful SIGTERM shutdown',
    ],
    publicFiles: [
      'go.mod',
      'schema.sql',
      'internal/outbox/relay.go',
      'cmd/relay/main.go',
    ],
  },
  {
    id: 'nestjs-modular-rls-api',
    title: 'NestJS Modular Monolith with Dual-Principal RLS',
    directory: 'nestjs-modular-rls-api',
    guide: 'README.md',
    domain: 'nestjs',
    language: 'TypeScript',
    summary:
      'NestJS orders bounded context enforcing fail-closed PostgreSQL FORCE RLS via SET LOCAL app.current_org_id and app.current_account_id inside a transactional Unit-of-Work.',
    highlights: [
      'Dual-Principal UUID-validated set_config(..., true) Unit-of-Work safe for connection pools',
      'Single-transaction idempotent order creation + domain_events_outbox insert',
      'Optimistic concurrency control (version check) on order status transitions',
    ],
    publicFiles: [
      'package.json',
      'src/database/rls-uow.service.ts',
      'src/modules/orders/orders.controller.ts',
      'src/modules/orders/orders.service.ts',
    ],
  },
  {
    id: 'grpc-inventory-streaming',
    title: 'gRPC Inventory & Streaming RPC Service',
    directory: 'grpc-inventory-streaming',
    guide: 'README.md',
    domain: 'grpc',
    language: 'Go',
    summary:
      'Protobuf contract and Go streaming RPC service implementing unary idempotent stock reservations, server-streaming stock feeds with slow-consumer eviction, and grpc-timeout interceptors.',
    highlights: [
      'Canonical Proto3 contract covering unary, server-streaming, and bidi-streaming RPCs',
      'grpc-timeout parser & bounded deadline clamping interceptor with request correlation',
      'Bounded per-subscriber stream buffers evicting slow consumers without blocking writers',
    ],
    publicFiles: [
      'go.mod',
      'proto/inventory.proto',
      'internal/interceptor/deadline.go',
      'cmd/server/main.go',
    ],
  },
  {
    id: 'pg-redis-singleflight-service',
    title: 'PostgreSQL + Redis Singleflight Cache-Aside Service',
    directory: 'pg-redis-singleflight-service',
    guide: 'README.md',
    domain: 'redis',
    language: 'Go',
    summary:
      'Stampede-resistant cache-aside repository combining generic FlightGroup request coalescing, detached load contexts, negative caching, TTL jitter, and XFetch early refresh.',
    highlights: [
      'Detached bounded load context prevents a cancelled caller from aborting coalesced peers',
      'Negative caching defends PostgreSQL from missing-key penetration bursts',
      '±15% TTL jitter and probabilistic early refresh (XFetch) eliminate expiry cliffs',
    ],
    publicFiles: [
      'go.mod',
      'internal/cache/singleflight_repo.go',
      'cmd/api/main.go',
    ],
  },
  {
    id: 'otel-sre-worker',
    title: 'OpenTelemetry-Instrumented SRE Worker',
    directory: 'otel-sre-worker',
    guide: 'README.md',
    domain: 'observability',
    language: 'Go',
    summary:
      'Production background job worker correlating W3C traceparent spans, trace-enriched JSON slog logs, non-blocking OTLP/HTTP span batching, and Prometheus SLO histograms.',
    highlights: [
      'W3C traceparent propagation into both OTLP span batches and structured JSON logs',
      'Drop-on-full bounded export channel protects worker latency during collector outages',
      'Prometheus OpenMetrics RED/SLO counters, latency histogram, and SIGTERM drain flush',
    ],
    publicFiles: [
      'go.mod',
      'internal/telemetry/otel.go',
      'cmd/worker/main.go',
    ],
  },
];

export function getExample(id: string): ExampleDefinition | undefined {
  return examples.find((example) => example.id === id);
}

export function isExamplePublicRoute(pathname: string): boolean {
  const route = pathname.replace(/\/$/, '');
  const guide = route.match(/^\/examples\/([^/]+)$/);
  if (guide) return getExample(guide[1]) !== undefined;

  const file = route.match(/^\/examples\/([^/]+)\/files\/(.+)$/);
  return !!file && !!getExample(file[1])?.publicFiles.includes(file[2]);
}

export function exampleRuntimeFiles(): string[] {
  return examples.flatMap((example) => [
    `./examples/${example.directory}/${example.guide}`,
    ...example.publicFiles.map((file) => `./examples/${example.directory}/${file}`),
  ]);
}
