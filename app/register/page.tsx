import type { Metadata } from 'next';
import Link from 'next/link';
import { ThemeToggle } from '@/components/theme-toggle';
import { LocaleSwitcher } from '@/features/i18n/locale-provider';
import { AuthForm } from '@/features/auth/components/auth-form';

export const metadata: Metadata = {
  title: 'Create an account',
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="register-title">
        <div className="auth-card-topbar">
          <Link className="auth-brand" href="/">
            Stack Atlas
          </Link>
          <div className="auth-card-controls">
            <LocaleSwitcher />
            <ThemeToggle />
          </div>
        </div>
        <h1 id="register-title">Create an account</h1>
        <p className="auth-intro">Create an account to sign in to Stack Atlas.</p>
        <AuthForm mode="register" />
        <p className="auth-footnote">
          Already registered? <Link href="/login/">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
