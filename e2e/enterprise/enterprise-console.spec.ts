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

test('enterprise console renders all 6 tabs, invites MEMBER role, handles OCSF audit safely, and protects billing plan mutations', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  let invitedPayload: Record<string, unknown> | null = null;
  let billingPatch: Record<string, unknown> | null = null;
  let aiEnabled = true;
  const members = [
    {
      id: 'mem-1',
      accountId: 'acc-1',
      email: 'owner@acme.test',
      role: 'ORG_OWNER',
      joinedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  const scimTokens: Array<{
    id: string;
    name: string;
    prefix: string;
    createdAt: string;
    revokedAt: string | null;
  }> = [];
  const apiKeys: Array<{
    id: string;
    name: string;
    prefix: string;
    scopes: string[];
    createdAt: string;
    revokedAt: string | null;
  }> = [];

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const cors = corsHeaders(request.headers()['origin'] ?? 'http://127.0.0.1:3001');
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1\//, '');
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
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/workspaces') {
      await json({
        items: [
          {
            id: 'ws-1',
            organizationId: 'org-1',
            name: 'Platform Core',
            slug: 'platform-core',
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
            id: 'team-1',
            organizationId: 'org-1',
            name: 'SRE',
            slug: 'sre',
            memberCount: 6,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/members') {
      await json({ items: members });
      return;
    }
    if (method === 'POST' && path === 'organizations/org-1/members') {
      invitedPayload = request.postDataJSON() as Record<string, unknown>;
      const added = {
        id: 'mem-2',
        accountId: 'acc-2',
        email: String(invitedPayload['email']),
        role: String(invitedPayload['role']),
        joinedAt: '2026-12-30T00:00:00.000Z',
      };
      members.push(added);
      await json(added, 201);
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/sso') {
      await json({
        organizationId: 'org-1',
        providerType: 'oidc',
        issuerUrl: 'https://idp.acme.test',
        clientId: 'client-1',
        domains: ['acme.test', 'acme.io'],
        enforced: true,
        enabled: true,
      });
      return;
    }
    if (method === 'PUT' && path === 'organizations/org-1/sso') {
      const body = request.postDataJSON() as Record<string, unknown>;
      await json({ organizationId: 'org-1', ...body });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/scim-tokens') {
      await json({ items: scimTokens });
      return;
    }
    if (method === 'POST' && path === 'organizations/org-1/scim-tokens') {
      const body = request.postDataJSON() as { name: string };
      const created = {
        id: 'scim-1',
        name: body.name,
        prefix: 'scim_live_',
        token: 'scim_live_secret_token_once',
        createdAt: '2026-12-30T00:00:00.000Z',
        revokedAt: null,
      };
      scimTokens.push(created);
      await json(created, 201);
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/api-keys') {
      await json({ items: apiKeys });
      return;
    }
    if (method === 'POST' && path === 'organizations/org-1/api-keys') {
      const body = request.postDataJSON() as { name: string; scopes: string[] };
      const created = {
        id: 'key-1',
        name: body.name,
        prefix: 'sa_live_',
        scopes: body.scopes,
        key: 'sa_live_generated_secret_key',
        createdAt: '2026-12-30T00:00:00.000Z',
        revokedAt: null,
      };
      apiKeys.push(created);
      await json(created, 201);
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
        computeCreditsUsed: 250,
        computeCreditsRemaining: 750,
        aiEnabled,
        ssoEnabled: true,
        scimEnabled: true,
      });
      return;
    }
    if (method === 'PUT' && path === 'organizations/org-1/billing') {
      billingPatch = request.postDataJSON() as Record<string, unknown>;
      if (typeof billingPatch['aiEnabled'] === 'boolean') {
        aiEnabled = billingPatch['aiEnabled'];
      }
      await json({
        organizationId: 'org-1',
        plan: 'TEAM',
        status: 'ACTIVE',
        seatLimit: 50,
        seatsUsed: 12,
        computeCreditsTotal: 1000,
        computeCreditsUsed: 250,
        computeCreditsRemaining: 750,
        aiEnabled,
        ssoEnabled: true,
        scimEnabled: true,
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/audit-events') {
      if (url.searchParams.get('format') === 'ocsf') {
        await json({
          format: 'ocsf',
          items: [
            {
              class_uid: 3001,
              activity_name: 'sso.updated',
              time: Date.parse('2026-12-30T11:22:33.000Z'),
              status: 'Success',
              actor: { user: { uid: 'acc-1', email_addr: 'owner@acme.test' } },
              metadata: {
                uid: 'evt-ocsf-1',
                integrity: { row_hash: 'abcdef0123456789abcdef' },
              },
            },
          ],
        });
        return;
      }
      await json({
        format: 'json',
        items: [
          {
            id: 'evt-1',
            action: 'org.created',
            actorId: 'acc-1',
            actorEmail: 'owner@acme.test',
            outcome: 'succeeded',
            rowHash: '11223344556677889900',
            createdAt: '2026-12-30T10:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'organizations/org-1/analytics/overview') {
      await json({
        organizationId: 'org-1',
        activeLearners: 10,
        totalMembers: 12,
        avgMasteryRate: 78,
        submissionsPassed: 45,
        submissionsTotal: 50,
        dueReviewsCount: 6,
        skillMatrix: [
          {
            domain: 'golang',
            learnersStarted: 10,
            learnersPracticed: 8,
            learnersVerified: 5,
            avgScore: 91,
          },
        ],
      });
      return;
    }
    await route.fulfill({ status: 404, headers: cors, body: '{}' });
  });

  await page.goto('/enterprise/');
  await expect(
    page.getByRole('heading', { name: /Engineering Manager Skill Matrix/ }),
  ).toBeVisible();
  // Verify avgMasteryRate renders as 78% (NOT 7800%)
  await expect(page.getByText('78%', { exact: true })).toBeVisible();
  await expect(page.getByText('7800%')).toHaveCount(0);

  // Members tab: default role MEMBER, invite succeeds with canonical API role
  await page.getByRole('tab', { name: 'Teams & Members RBAC' }).click();
  await expect(page.getByLabel('Role', { exact: true })).toHaveValue('MEMBER');
  await page.getByLabel('Member email').fill('new.eng@acme.test');
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByText('Invited new.eng@acme.test as MEMBER.')).toBeVisible();
  expect(invitedPayload).toEqual({ email: 'new.eng@acme.test', role: 'MEMBER' });

  // SSO & SCIM tab
  await page.getByRole('tab', { name: 'SSO & SCIM 2.0' }).click();
  await expect(page.getByLabel('Verified Email Domains (comma-separated)')).toHaveValue(
    'acme.test, acme.io',
  );
  await page.getByLabel('SCIM token name').fill('Okta Prod');
  await page.getByRole('button', { name: 'Generate SCIM token' }).click();
  await expect(page.getByText('scim_live_secret_token_once')).toBeVisible();

  // API keys tab
  await page.getByRole('tab', { name: 'Scoped API Keys' }).click();
  await page.getByLabel('Key Name').fill('CI Metrics');
  await page.getByRole('button', { name: 'Create scoped API key' }).click();
  await expect(page.getByText('sa_live_generated_secret_key')).toBeVisible();

  // Billing tab: ordinary org owner sees AI toggle + Stripe notice, NO self-upgrade button
  await page.getByRole('tab', { name: 'Plan & Compute Credits' }).click();
  await expect(page.getByRole('button', { name: 'Switch to ENTERPRISE' })).toHaveCount(0);
  await expect(page.getByText(/Stripe Billing \/ Platform Admin/)).toBeVisible();
  await page.getByRole('button', { name: /AI Copilot: Enabled/ }).click();
  await expect(page.getByText(/AI Socratic Tutor disabled/)).toBeVisible();
  expect(billingPatch).toEqual({ aiEnabled: false });

  // Audit tab: switching to OCSF schema renders cleanly without crashing
  await page.getByRole('tab', { name: 'Immutable Audit Log' }).click();
  await expect(page.getByText('org.created')).toBeVisible();
  await page.getByLabel('Audit format').selectOption('ocsf');
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await expect(page.getByText('sso.updated')).toBeVisible();
  await expect(page.getByText('OCSF v1.1')).toBeVisible();
  await expect(page.getByText('2026-12-30 11:22:33')).toBeVisible();
  expect(pageErrors).toEqual([]);
});
