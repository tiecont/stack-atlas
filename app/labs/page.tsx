import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { labs } from '@/lib/labs/registry';

export const metadata: Metadata = {
  title: 'Hands-on Troubleshooting Labs',
  description:
    '10 production incident, Kubernetes, PostgreSQL, Redis, Kafka, Go pprof, Linux, and OpenTelemetry hands-on labs with verifiable scripts.',
  alternates: { canonical: '/labs/' },
};

export default function LabsIndexPage() {
  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <Breadcrumbs items={[{ label: 'Labs' }]} />
        <header className="page-intro">
          <span className="eyebrow">Applied Engineering · {labs.length} Labs</span>
          <h1>Hands-on Troubleshooting Labs</h1>
          <p>
            Reproduce real production failures locally, apply deterministic fixes, and run{' '}
            <code>scripts/verify.sh</code> to earn server-verified <code>APPLIED</code> mastery
            evidence.
          </p>
        </header>

        <section className="path-grid" aria-label="Hands-on labs catalog">
          {labs.map((lab) => (
            <Link key={lab.id} className="path-card" href={`/labs/${lab.id}/`} prefetch={false}>
              <span className="eyebrow">
                {lab.domain} · {lab.difficulty} · {lab.estimatedMinutes} min
              </span>
              <h2>{lab.title}</h2>
              <p>{lab.summary}</p>
              <span className="path-meta">
                {lab.objectives.length} objectives · {lab.publicFiles.length} downloadable files
              </span>
              <span className="text-link">
                Open lab guide <span aria-hidden="true">↗</span>
              </span>
            </Link>
          ))}
        </section>
      </main>
    </SiteShell>
  );
}
