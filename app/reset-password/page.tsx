import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocaleSwitcher } from '@/features/i18n/locale-provider';
import { PasswordResetForm } from '@/features/auth/components/password-reset-form';

export const metadata: Metadata = {
  title: 'Reset password',
  robots: { index: false, follow: false },
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="reset-title">
        <div className="auth-card-topbar">
          <Link className="auth-brand" href="/">
            Stack Atlas
          </Link>
          <div className="auth-card-controls">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
        <h1 id="reset-title">Reset password</h1>
        <p className="auth-intro">
          Request a single-use reset token and choose a new password for your account.
        </p>
        <PasswordResetForm initialToken={token ?? ''} />
      </section>
    </main>
  );
}
