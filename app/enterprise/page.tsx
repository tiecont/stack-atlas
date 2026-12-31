import type { Metadata } from 'next';
import { SiteShell } from '@/components/site-shell';
import { Breadcrumbs } from '@/features/content/components/content';
import { EnterpriseConsole } from '@/features/enterprise/components/enterprise-console';

export const metadata: Metadata = {
  title: 'Enterprise Console',
  description:
    'Multi-tenant organization management, SSO/SCIM 2.0, scoped API keys, compute billing, tamper-evident audit logs, and engineering cohort mastery analytics.',
};

export default function EnterprisePage() {
  return (
    <SiteShell>
      <main id="main" className="page-shell page-shell-wide">
        <Breadcrumbs items={[{ label: 'Enterprise' }]} />
        <header className="page-intro">
          <span className="eyebrow">Stack Atlas Enterprise B2B</span>
          <h1>Enterprise Console</h1>
          <p>
            Configure multi-tenant organizations, workspaces, RBAC teams, OIDC/SAML SSO, SCIM 2.0
            provisioning, scoped API keys, compute billing quotas, and engineering manager ROI
            analytics.
          </p>
        </header>
        <EnterpriseConsole />
      </main>
    </SiteShell>
  );
}
