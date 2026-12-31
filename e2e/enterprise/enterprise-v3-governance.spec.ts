import { expect, test } from '@playwright/test';

function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers':
      'content-type, accept, x-request-id, traceparent, idempotency-key',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  };
}

test('enterprise v3 console exposes cohorts, member team PATCH & DELETE, SAML 2.0 XML/cert, AI ZDR governance, pricing cards, and org cert revocation', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  let teamPatch: Record<string, unknown> | null = null;
  let removedUserId: string | null = null;
  let governancePatch: Record<string, unknown> | null = null;
  let revokedCertId: string | null = null;

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const cors = corsHeaders(request.headers()['origin'] ?? 'http://127.0.0.1:3001');
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1\//, '');
    const method = request.method();
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });

    if (method === 'GET' && path === 'account/context') {
      await json({
        account: { id: 'acc-1', email: 'owner@acme.test', createdAt: '2026-12-01T00:00:00.000Z' },
        platformRoles: [],
        permissions: [],
        mfaEnabled: true,
        organizations: [
          { organizationId: 'org-1', name: 'Acme Cloud', slug: 'acme-cloud', role: 'ORG_OWNER' },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'organizations') {
      await json({
        items: [
          {
            id: 'org-1',
            name: 'Acme Cloud',
            slug: 'acme-cloud',
            primaryDomain: 'acme.test',
            zeroDataRetention: false,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/teams') {
      await json({
        items: [
          {
            id: 'team-sre',
            organizationId: 'org-1',
            name: 'Platform SRE',
            slug: 'platform-sre',
            memberCount: 5,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/members') {
      await json({
        items: [
          {
            id: 'mem-2',
            accountId: 'acc-eng-2',
            email: 'eng2@acme.test',
            role: 'MEMBER',
            teamId: null,
            joinedAt: '2026-12-10T00:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'PATCH' && path === 'organizations/org-1/members/acc-eng-2') {
      teamPatch = request.postDataJSON() as Record<string, unknown>;
      await json({
        id: 'mem-2',
        accountId: 'acc-eng-2',
        email: 'eng2@acme.test',
        role: 'MEMBER',
        teamId: teamPatch['teamId'],
        joinedAt: '2026-12-10T00:00:00.000Z',
      });
      return;
    }
    if (method === 'DELETE' && path === 'organizations/org-1/members/acc-eng-2') {
      removedUserId = 'acc-eng-2';
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (method === 'PATCH' && path === 'organizations/org-1/governance') {
      governancePatch = request.postDataJSON() as Record<string, unknown>;
      await json({
        id: 'org-1',
        name: 'Acme Cloud',
        slug: 'acme-cloud',
        zeroDataRetention: Boolean(governancePatch['zeroDataRetention']),
        byoLlmEndpoint: governancePatch['byoLlmEndpoint'] ?? null,
        createdAt: '2026-12-01T00:00:00.000Z',
      });
      return;
    }
    if (method === 'POST' && path === 'organizations/org-1/credentials/cert-99/revoke') {
      revokedCertId = 'cert-99';
      await json({ revoked: true });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/billing') {
      await json({
        organizationId: 'org-1',
        plan: 'TEAM',
        status: 'ACTIVE',
        seatLimit: 50,
        seatsUsed: 12,
        computeCreditsTotal: 1000,
        computeCreditsUsed: 100,
        computeCreditsRemaining: 900,
        aiEnabled: true,
        ssoEnabled: true,
        scimEnabled: true,
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/analytics/overview') {
      await json({
        organizationId: 'org-1',
        activeLearners: 10,
        totalMembers: 12,
        avgMasteryRate: 82,
        submissionsPassed: 40,
        submissionsTotal: 45,
        dueReviewsCount: 3,
        skillMatrix: [],
        cohorts: [{ teamName: 'Platform SRE', members: 5, completionRate: 88, passRate: 94 }],
      });
      return;
    }
    await json({ items: [] });
  });

  await page.goto('/enterprise/');
  await expect(page.getByRole('heading', { name: /Team Cohort Completion/ })).toBeVisible();
  await expect(page.getByText('Platform SRE')).toBeVisible();
  await expect(page.getByText('94%')).toBeVisible();

  // Members tab: team PATCH & member DELETE
  await page.getByRole('tab', { name: 'Teams & Members RBAC' }).click();
  await page.getByLabel('Team for eng2@acme.test').selectOption('team-sre');
  await expect(page.getByText('Member team assignment updated.')).toBeVisible();
  expect(teamPatch).toEqual({ teamId: 'team-sre' });
  await page.getByRole('button', { name: 'Remove eng2@acme.test' }).click();
  await expect(page.getByText('Removed eng2@acme.test from organization.')).toBeVisible();
  expect(removedUserId).toBe('acc-eng-2');

  // SSO tab: SAML 2.0 XML metadata download & X.509 cert field
  await page.getByRole('tab', { name: 'SSO & SCIM 2.0' }).click();
  await page.getByLabel('Protocol').selectOption('saml');
  await expect(page.getByLabel(/IdP Signing X\.509 Certificate/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Download Service Provider \(SP\) SAML 2\.0 Metadata XML/ }),
  ).toBeVisible();

  // Billing tab: Pricing cards & AI ZDR governance
  await page.getByRole('tab', { name: 'Plan & Compute Credits' }).click();
  await expect(page.getByLabel('Subscription plan comparison')).toBeVisible();
  await page.getByLabel(/Enforce Zero-Data-Retention/).check();
  await page.getByLabel(/BYO-LLM HTTPS Endpoint/).fill('https://llm.acme.internal/v1/chat');
  await page.getByRole('button', { name: 'Save AI governance policy' }).click();
  await expect(page.getByText('AI Governance & Zero-Data-Retention policy saved.')).toBeVisible();
  expect(governancePatch).toEqual({
    zeroDataRetention: true,
    byoLlmEndpoint: 'https://llm.acme.internal/v1/chat',
  });

  // Audit tab: Org certificate revocation
  await page.getByRole('tab', { name: 'Immutable Audit Log' }).click();
  await page.getByLabel('Certificate UUID to revoke').fill('cert-99');
  await page.getByLabel('Revocation reason').fill('Superseded');
  await page.getByRole('button', { name: 'Revoke certificate' }).click();
  await expect(page.getByText(/Organization skill certificate revoked/)).toBeVisible();
  expect(revokedCertId).toBe('cert-99');

  expect(pageErrors).toEqual([]);
});
