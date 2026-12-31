import type { Metadata } from 'next';
import { AdminShell } from '@/features/administration/components/admin-shell';
import { AdminExercisesConsole } from '@/features/admin-ops/components/admin-exercises-console';

export const metadata: Metadata = {
  title: 'Exercises · Admin',
  description: 'Manage Practice IDE exercises and run isolated sandbox dry-runs.',
  robots: { index: false, follow: false },
};

export default function AdminExercisesPage() {
  return (
    <AdminShell
      activeItem="exercises"
      breadcrumbs={[{ label: 'Overview', href: '/admin/' }, { label: 'Exercises' }]}
    >
      <main id="main" className="admin-main">
        <AdminExercisesConsole />
      </main>
    </AdminShell>
  );
}
