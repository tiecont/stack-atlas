import type { Metadata } from 'next';
import { AccountPanel } from '@/features/auth/components/account-panel';
import { parseWebPlatform, type WebPlatform } from '@/lib/platform/config';

export const metadata: Metadata = {
  title: 'Your account',
  robots: { index: false, follow: false },
};

function resolveCurrentPlatform(): WebPlatform {
  const configured = process.env['STACK_ATLAS_WEB_PLATFORM'];
  if (!configured) return 'learner';
  try {
    return parseWebPlatform(configured, process.env['NODE_ENV'] ?? 'production');
  } catch {
    return 'learner';
  }
}

export default function AccountPage() {
  const platform = resolveCurrentPlatform();
  return <AccountPanel platform={platform} />;
}
