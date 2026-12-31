import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { examples } from '@/lib/examples/registry';

export const metadata: Metadata = {
  title: 'Reference Architecture Examples',
  description:
    '6 production reference implementations spanning Go, NestJS/TypeScript, gRPC, PostgreSQL, Redis, Kafka Outbox, and OpenTelemetry.',
  alternates: { canonical: '/examples/' },
};

export default function ExamplesIndexPage() {
  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <Breadcrumbs items={[{ label: 'Examples' }]} />
        <header className="page-intro">
          <span className="eyebrow">Reference Codebases · {examples.length} Projects</span>
          <h1>Reference Architecture Examples</h1>
          <p>
            Inspect production-grade services, database schemas, and fault-tolerance patterns with
            downloadable source files and architectural walkthroughs.
          </p>
        </header>

        <section className="path-grid" aria-label="Reference example projects">
          {examples.map((example) => (
            <Link
              key={example.id}
              className="path-card"
              href={`/examples/${example.id}/`}
              prefetch={false}
            >
              <span className="eyebrow">
                {example.domain} · {example.language}
              </span>
              <h2>{example.title}</h2>
              <p>{example.summary}</p>
              <span className="path-meta">
                {example.highlights.length} architectural highlights · {example.publicFiles.length}{' '}
                source files
              </span>
              <span className="text-link">
                Inspect codebase <span aria-hidden="true">↗</span>
              </span>
            </Link>
          ))}
        </section>
      </main>
    </SiteShell>
  );
}
