import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { LearnerDashboard } from '@/features/dashboard/components/learner-dashboard';

export const metadata: Metadata = {
  title: 'Learner Dashboard',
  description:
    'Personal engineering mastery workspace: activity heatmap, FSRS active recall, bookmarks, study notes, submission replay, and verifiable Ed25519 credentials.',
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <LearnerDashboard />
      </main>
    </SiteShell>
  );
}
