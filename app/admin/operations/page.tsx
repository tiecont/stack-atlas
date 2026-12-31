import type { Metadata } from 'next';
import { AdminShell } from '@/features/administration/components/admin-shell';
import { AdminOperationsConsole } from '@/features/admin-ops/components/admin-operations-console';

export const metadata: Metadata = {
  title: 'System Operations · Admin',
  description: 'Execution queue health, DLQ/Outbox replay, and organization plan overrides.',
  robots: { index: false, follow: false },
};

export default function AdminOperationsPage() {
  return (
    <AdminShell
      activeItem="operations"
      breadcrumbs={[{ label: 'Overview', href: '/admin/' }, { label: 'System Ops' }]}
    >
      <main id="main" className="admin-main">
        <AdminOperationsConsole />
      </main>
    </AdminShell>
  );
}
