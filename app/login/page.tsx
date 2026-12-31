import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocaleSwitcher } from '@/features/i18n/locale-provider';
import { AuthForm } from '@/features/auth/components/auth-form';

export const metadata: Metadata = {
  title: 'Sign in',
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <div className="auth-card-topbar">
          <Link className="auth-brand" href="/">
            Stack Atlas
          </Link>
          <div className="auth-card-controls">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
        <h1 id="login-title">Sign in</h1>
        <p className="auth-intro">Use your Stack Atlas account or Enterprise SSO to continue.</p>
        <AuthForm mode="login" />
        <p className="auth-footnote">
          New here? <Link href="/register/">Create an account</Link>
        </p>
      </section>
    </main>
  );
}
