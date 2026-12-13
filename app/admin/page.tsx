import type { Metadata } from 'next';
import { AdminOverview } from '@/features/administration/components/admin-overview';
import { AdminShell } from '@/features/administration/components/admin-shell';

export const metadata: Metadata = {
  title: 'Admin workspace',
  robots: { index: false, follow: false },
};

export default function AdminHomePage() {
  return (
    <AdminShell activeItem="overview" breadcrumbs={[{ label: 'Overview' }]}>
      <main className="admin-main">
        <AdminOverview />
      </main>
    </AdminShell>
  );
}
