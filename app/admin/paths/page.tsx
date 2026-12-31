import type { Metadata } from 'next';
import { AdminShell } from '@/features/administration/components/admin-shell';
import { AdminPathsConsole } from '@/features/admin-ops/components/admin-paths-console';

export const metadata: Metadata = {
  title: 'Paths & Checkpoints · Admin',
  description: 'Manage career learning paths and bilingual authored checkpoints.',
  robots: { index: false, follow: false },
};

export default function AdminPathsPage() {
  return (
    <AdminShell
      activeItem="paths"
      breadcrumbs={[{ label: 'Overview', href: '/admin/' }, { label: 'Paths & Checkpoints' }]}
    >
      <main id="main" className="admin-main">
        <AdminPathsConsole />
      </main>
    </AdminShell>
  );
}
