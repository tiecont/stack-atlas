import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { SubmissionWorkspace } from '@/features/submissions/components/submission-workspace';

export const metadata: Metadata = {
  title: 'Go Practice Workspace',
  description:
    'Write and test Go solutions against sandboxed go test suites in the Stack Atlas learner workspace.',
};

export default function PracticePage() {
  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <Breadcrumbs items={[{ label: 'Practice' }]} />
        <header className="page-intro">
          <span className="eyebrow">Go Execution Sandbox</span>
          <h1>Go Practice Workspace</h1>
          <p>
            Edit starter Go packages, submit your solution with an idempotent request key, and
            inspect live test results from the sandboxed execution runner.
          </p>
        </header>
        <SubmissionWorkspace />
      </main>
    </SiteShell>
  );
}
