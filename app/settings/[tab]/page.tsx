import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteShell } from '@/components/site-shell';
import { SettingsPanel } from '@/features/settings/components/settings-panel';
import { isSettingsTab } from '@/features/settings/settings.service';

export const metadata: Metadata = {
  title: 'Account Settings',
  description: 'Manage profile, security, sessions, preferences, and privacy.',
  robots: { index: false, follow: false },
};

export default async function SettingsTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;
  if (!isSettingsTab(tab)) notFound();
  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <SettingsPanel initialTab={tab} />
      </main>
    </SiteShell>
  );
}
