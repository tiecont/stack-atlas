import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { SubmissionWorkspace } from '@/features/submissions/components/submission-workspace';

export const metadata: Metadata = {
  title: 'Multi-Runtime Practice IDE',
  description:
    'Write and test Go, Python, JavaScript, and SQL solutions against sandboxed graders with Socratic AI tutoring in Stack Atlas.',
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
          <span className="eyebrow">Multi-Runtime Execution Sandbox</span>
          <h1>Practice IDE</h1>
          <p>
            Solve curated engineering challenges across Go, Python, JavaScript, and SQL against
            server-authoritative sandboxed graders with live SSE streaming and Socratic AI tutoring.
          </p>
        </header>
        <SubmissionWorkspace initialExerciseId={exercise} />
      </main>
    </SiteShell>
  );
}
