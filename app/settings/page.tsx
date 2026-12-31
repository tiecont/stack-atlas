import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { SettingsPanel } from '@/features/settings/components/settings-panel';

export const metadata: Metadata = {
  title: 'Account Settings',
  description:
    'Manage profile, password, email OTP, TOTP MFA, active sessions, preferences, and privacy.',
  robots: { index: false, follow: false },
};

export default function SettingsPage() {
  return (
    <SiteShell>
      <main id="main" className="page-shell">
        <SettingsPanel initialTab="profile" />
      </main>
    </SiteShell>
  );
}
