import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { SubmissionWorkspace } from '@/features/submissions/components/submission-workspace';

export const metadata: Metadata = {
  title: 'Go Practice Workspace',
  description:
    'Write and test Go solutions against sandboxed go test suites in the Stack Atlas learner workspace.',
};

type PracticePageProps = {
  searchParams: Promise<{ exercise?: string }>;
};

export default async function PracticePage({ searchParams }: PracticePageProps) {
  const { exercise } = await searchParams;

  return (
    <SiteShell>
      <main id="main" className="page-shell page-shell-wide">
        <Breadcrumbs items={[{ label: 'Practice' }]} />
        <header className="page-intro">
          <span className="eyebrow">Go Execution Sandbox</span>
          <h1>Go Practice Workspace</h1>
          <p>
            Solve 18 curated Go engineering challenges across Fundamentals, Interfaces &amp; Errors,
            Concurrency, and Systems &amp; Backend against the sandboxed execution runner.
          </p>
        </header>
        <SubmissionWorkspace initialExerciseId={exercise} />
      </main>
    </SiteShell>
  );
}
