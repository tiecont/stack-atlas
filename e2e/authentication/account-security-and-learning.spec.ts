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

test('SSO discovery resolves API origin with mode=redirect, password reset works, and MFA recovery codes + Open Badges 3.0 work end-to-end', async ({
  page,
}) => {
  let mfaEnabled = false;
  let reviewCompleted = false;
  let erased = false;
  const certificates: Array<Record<string, unknown>> = [];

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

    if (method === 'POST' && path === 'auth/sso/discover') {
      await json({
        ssoEnabled: true,
        organizationId: 'org-acme',
        organizationName: 'Acme Corp',
        providerType: 'oidc',
        authorizeUrl: '/api/v1/auth/sso/org-acme/authorize',
      });
      return;
    }
    if (method === 'POST' && path === 'auth/password-reset/request') {
      await json({ accepted: true });
      return;
    }
    if (method === 'POST' && path === 'auth/password-reset/confirm') {
      await json({ reset: true });
      return;
    }
    if (method === 'GET' && path === 'account/context') {
      await json({
        account: {
          id: 'acc-1',
          email: 'staff@acme.test',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        platformRoles: ['learner'],
        permissions: [],
        mfaEnabled,
        organizations: [],
      });
      return;
    }
    if (method === 'GET' && path === 'learning/progress') {
      await json({
        completedSlugs: ['articles/golang/types-zero-values', 'exercise:go-worker-pool'],
        evidence: [
          {
            id: 'ev-1',
            articleSlug: 'articles/golang/types-zero-values',
            evidenceType: 'CHECKPOINT_PASSED',
            recordedAt: '2026-12-20T00:00:00.000Z',
          },
          {
            id: 'ev-2',
            articleSlug: 'exercise:go-worker-pool',
            evidenceType: 'PRACTICED',
            recordedAt: '2026-12-22T00:00:00.000Z',
          },
          {
            id: 'ev-3',
            articleSlug: 'exercise:sql-cohort-retention',
            evidenceType: 'PRACTICED',
            recordedAt: '2026-12-24T00:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'learning/reviews/due') {
      await json({
        items: reviewCompleted
          ? []
          : [
              {
                id: 'rev-1',
                articleSlug: 'articles/golang/types-zero-values',
                title: 'Types, Variables và Zero Value',
                dueAt: '2026-12-30T00:00:00.000Z',
              },
            ],
      });
      return;
    }
    if (method === 'POST' && path === 'learning/reviews/rev-1/complete') {
      reviewCompleted = true;
      await json({ ok: true });
      return;
    }
    if (method === 'GET' && path === 'learning/certificates') {
      await json({ items: certificates });
      return;
    }
    if (method === 'POST' && path === 'learning/certificates/claim') {
      const issued = {
        id: 'cert-ed25519-valid-001',
        credentialType: 'PATH_MASTERY',
        subjectSlug: 'golang-backend',
        title: 'Golang Backend Engineering Mastery',
        keyId: 'ed25519-2026-primary',
        issuerDid: 'did:web:stack-atlas.local',
        issuedAt: '2026-12-30T08:00:00.000Z',
        revokedAt: null,
      };
      certificates.push(issued);
      await json(issued, 201);
      return;
    }
    if (method === 'POST' && path === 'account/mfa/setup') {
      await json({
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUrl: 'otpauth://totp/StackAtlas:staff@acme.test?secret=JBSWY3DPEHPK3PXP',
        recoveryCodes: ['ABCD-1234', 'EFGH-5678', 'IJKL-9012'],
      });
      return;
    }
    if (method === 'POST' && path === 'account/mfa/verify') {
      mfaEnabled = true;
      await json({ enabled: true });
      return;
    }
    if (method === 'POST' && path === 'account/mfa/disable') {
      mfaEnabled = false;
      await json({ enabled: false });
      return;
    }
    if (method === 'POST' && path === 'account/erase') {
      erased = true;
      await json({ erased: true });
      return;
    }
    await route.fulfill({ status: 404, headers: cors, body: '{}' });
  });

  // 1. Login SSO discovery resolves against API origin with ?mode=redirect
  await page.goto('/login/');
  await page.getByLabel('Email').fill('staff@acme.test');
  await page.getByRole('button', { name: 'Continue with Enterprise SSO' }).click();
  const ssoLink = page.getByRole('link', { name: /Sign in via Acme Corp/ });
  await expect(ssoLink).toBeVisible();
  await expect(ssoLink).toHaveAttribute(
    'href',
    /^https?:\/\/(localhost|127\.0\.0\.1):\d+\/api\/v1\/auth\/sso\/org-acme\/authorize\?mode=redirect$/,
  );

  // 2. Password reset route
  await page.goto('/reset-password/');
  await expect(page.getByRole('heading', { name: /Reset password/i })).toBeVisible();

  // 3. Account security (MFA recovery codes), FSRS, Skill Matrix domain normalization, and Open Badges 3.0
  await page.goto('/account/');
  await expect(page.getByRole('heading', { name: 'Learning Mastery Dashboard' })).toBeVisible();
  // Skill matrix maps exercise:go-worker-pool -> golang and exercise:sql-cohort-retention -> databases
  await expect(page.getByText('golang', { exact: true })).toBeVisible();
  await expect(page.getByText('databases', { exact: true })).toBeVisible();
  await expect(page.getByText('exercise:go-worker-pool')).toHaveCount(0);

  // Complete FSRS review
  await page.getByRole('button', { name: 'Good', exact: true }).click();
  await expect(page.getByText('FSRS spaced-repetition review recorded.')).toBeVisible();

  // Claim Open Badges 3.0 certificate
  await page.getByRole('button', { name: 'Claim verifiable certificate' }).click();
  await expect(page.getByText('Golang Backend Engineering Mastery')).toBeVisible();
  await expect(page.getByText('VERIFIED ED25519')).toBeVisible();

  // MFA setup displays single-use recovery codes, verifies, and disables via recovery code
  await page.getByRole('button', { name: 'Set up TOTP MFA' }).click();
  await expect(page.getByText('ABCD-1234')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download recovery codes (.txt)' })).toBeVisible();
  await page.getByLabel('Enter 6-digit authenticator code to activate MFA').fill('123456');
  await page.getByRole('button', { name: 'Verify & Enable MFA' }).click();
  await expect(
    page.getByText('Save your single-use recovery codes before leaving this page'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'I have saved these codes' }).click();
  await page.getByLabel(/Current TOTP or recovery code/).fill('ABCD-1234');
  await page.getByRole('button', { name: 'Disable MFA' }).click();
  await expect(page.getByText('TOTP Multi-Factor Authentication has been disabled.')).toBeVisible();

  // GDPR erase
  await page.getByPlaceholder('ERASE MY ACCOUNT').fill('ERASE MY ACCOUNT');
  await page.getByRole('button', { name: 'Erase account permanently' }).click();
  await expect(page).toHaveURL(/\/login\/?$/);
  expect(erased).toBe(true);

  // 4. Public Open Badges 3.0 verification pages (valid, revoked, not-found)
  await page.goto('/verify/cert-ed25519-valid-001/');
  await expect(page.getByText('CRYPTOGRAPHICALLY VERIFIED (ED25519)')).toBeVisible();
  await expect(page.getByText('did:web:stack-atlas.local')).toBeVisible();
  await expect(page.getByText('ed25519-2026-primary')).toBeVisible();

  await page.goto('/verify/cert-ed25519-revoked-002/');
  await expect(page.getByText('REVOKED', { exact: true })).toBeVisible();
  await expect(page.getByText(/Superseded by 2027 curriculum/)).toBeVisible();

  await page.goto('/verify/nonexistent-cert/');
  await expect(page.getByRole('heading', { name: 'Certificate Not Found' })).toBeVisible();
});
