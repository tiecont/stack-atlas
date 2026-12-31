import Link from 'next/link';
import type { ReactNode } from 'react';
import { OrgContextProvider } from '@/components/org-context';
import { SiteHeader } from '@/components/site-header';
import { LearningProgressProvider } from '@/features/progress/components/learning-progress';

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <OrgContextProvider>
      <LearningProgressProvider>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <SiteHeader />
        {children}
        <footer className="site-footer">
          <div>
            <Link className="footer-brand" href="/">
              Stack Atlas
            </Link>
            <span>Engineering knowledge, from code to infrastructure.</span>
          </div>
          <nav aria-label="Footer navigation">
            <Link href="/dashboard/" prefetch={false}>
              Dashboard
            </Link>
            <Link href="/topics/" prefetch={false}>
              Topics
            </Link>
            <Link href="/paths/" prefetch={false}>
              Learning Paths
            </Link>
            <Link href="/articles/" prefetch={false}>
              Articles
            </Link>
            <Link href="/labs/" prefetch={false}>
              Labs
            </Link>
            <Link href="/examples/" prefetch={false}>
              Examples
            </Link>
            <Link href="/practice/" prefetch={false}>
              Practice
            </Link>
            <Link href="/enterprise/" prefetch={false}>
              Enterprise
            </Link>
            <Link href="/settings/" prefetch={false}>
              Settings
            </Link>
            <Link href="/about/" prefetch={false}>
              About
            </Link>
          </nav>
          <small>Open engineering knowledge for curious builders.</small>
        </footer>
      </LearningProgressProvider>
    </OrgContextProvider>
  );
}
