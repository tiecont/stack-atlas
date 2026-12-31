'use client';

import Link from 'next/link';
import { SiteShell } from '@/components/site-shell';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <SiteShell>
      <main id="main" className="page-shell" role="alert">
        <section className="page-intro">
          <span className="eyebrow">Application error</span>
          <h1>Something went wrong</h1>
          <p>
            An unexpected error interrupted this page. You can retry safely or return to the Stack
            Atlas home page.
          </p>
          {error.digest && (
            <p className="empty-state">
              Reference ID: <code>{error.digest}</code>
            </p>
          )}
          <div className="hero-actions">
            <button className="button button-primary" onClick={reset} type="button">
              Try again
            </button>
            <Link className="button button-secondary" href="/">
              Return home
            </Link>
          </div>
        </section>
      </main>
    </SiteShell>
  );
}
