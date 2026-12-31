import type { Metadata } from 'next';
import { AdminShell } from '@/features/administration/components/admin-shell';
import { AdminUsersConsole } from '@/features/admin-ops/components/admin-users-console';

export const metadata: Metadata = {
  title: 'Users & Roles · Admin',
  description: 'Platform user governance, RBAC role assignments, and account locks.',
  robots: { index: false, follow: false },
};

export default function AdminUsersPage() {
  return (
    <AdminShell
      activeItem="users"
      breadcrumbs={[{ label: 'Overview', href: '/admin/' }, { label: 'Users & Roles' }]}
    >
      <main id="main" className="admin-main">
        <AdminUsersConsole />
      </main>
    </AdminShell>
  );
}
