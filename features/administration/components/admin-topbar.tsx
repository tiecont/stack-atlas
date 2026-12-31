'use client';

import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocaleSwitcher, useLocale } from '@/features/i18n/locale-provider';

export function AdminTopbar() {
  const { t } = useLocale();
  return (
    <header className="admin-topbar">
      <span className="admin-mode-label">{t('admin.modeLabel')}</span>
      <div className="admin-topbar-actions">
        <LocaleSwitcher />
        <ThemeToggle />
        <Link className="admin-account-link" href="/account/">
          {t('nav.account')}
        </Link>
      </div>
    </header>
  );
}
