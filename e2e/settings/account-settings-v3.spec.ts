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

function assertOnlyAllowedKeys(body: Record<string, unknown>, allowed: readonly string[]) {
  const unexpected = Object.keys(body).filter((key) => !allowed.includes(key));
  expect(unexpected, `Unexpected non-whitelisted DTO keys: ${unexpected.join(', ')}`).toEqual([]);
}

const UPDATE_PROFILE_ALLOWED_KEYS = [
  'displayName',
  'username',
  'jobTitle',
  'targetRole',
  'headline',
  'bio',
  'avatarUrl',
  'location',
  'githubHandle',
  'linkedinUrl',
  'timezone',
  'publicProfileEnabled',
  'onboardingCompleted',
] as const;

const UPDATE_PREFERENCES_ALLOWED_KEYS = [
  'theme',
  'locale',
  'weeklyGoalDays',
  'dailyGoalMinutes',
  'preferredRuntime',
  'editorFontSize',
  'editorTabSize',
  'editorKeybindings',
  'emailNotificationsEnabled',
  'emailDigestFrequency',
  'inAppNotificationsEnabled',
  'reducedMotionOverride',
] as const;

test('5-tab /settings mirrors exact live NestJS DTOs for profile, email OTP, MFA QR, sessionId revoke, and preferences', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  let revokedSessionId: string | null = null;
  let passwordChanged = false;
  let capturedEmailConfirmBody: Record<string, unknown> | null = null;
  let capturedProfilePatch: Record<string, unknown> | null = null;
  let capturedPrefsPatch: Record<string, unknown> | null = null;
  const sessions = [
    {
      sessionId: 'sess-current',
      isCurrent: true,
      deviceLabel: 'Chrome Linux',
      browser: 'Chrome',
      os: 'Linux',
      browserFamily: 'Chrome',
      osFamily: 'Linux',
      ipHash: '9f86d081884c7d659a2feaa0c55ad015',
      createdAt: '2026-12-30T08:00:00.000Z',
      lastSeenAt: '2026-12-30T09:10:00.000Z',
      expiresAt: '2027-01-06T08:00:00.000Z',
    },
    {
      sessionId: 'sess-mobile',
      isCurrent: false,
      deviceLabel: 'Safari iOS',
      browser: 'Safari',
      os: 'iOS',
      browserFamily: 'Safari',
      osFamily: 'iOS',
      ipHash: 'e3b0c44298fc1c149afbf4c8996fb924',
      createdAt: '2026-12-28T08:00:00.000Z',
      lastSeenAt: '2026-12-29T12:00:00.000Z',
      expiresAt: '2027-01-04T08:00:00.000Z',
    },
  ];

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
        account: {
          id: 'acc-1',
          email: 'staff@atlas.test',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        platformRoles: ['learner'],
        permissions: [],
        mfaEnabled: false,
        organizations: [],
      });
      return;
    }
    if (method === 'GET' && path === 'account/profile') {
      await json({
        accountId: 'acc-1',
        email: 'staff@atlas.test',
        displayName: 'Staff Eng',
        username: 'staff-eng',
        jobTitle: 'Principal SRE',
        targetRole: 'sre-kubernetes',
        headline: 'Kubernetes & Go',
        bio: '',
        avatarUrl: null,
        timezone: 'UTC',
        publicProfileEnabled: false,
        onboardingCompletedAt: '2026-12-15T00:00:00.000Z',
      });
      return;
    }
    if (method === 'PATCH' && path === 'account/profile') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, UPDATE_PROFILE_ALLOWED_KEYS);
      capturedProfilePatch = body;
      await json({
        accountId: 'acc-1',
        email: 'staff@atlas.test',
        displayName: 'Staff Eng',
        username: 'staff-eng',
        jobTitle: 'Principal SRE',
        targetRole: 'sre-kubernetes',
        headline: 'Kubernetes & Go',
        bio: '',
        avatarUrl: null,
        timezone: 'UTC',
        publicProfileEnabled: false,
        onboardingCompletedAt: '2026-12-15T00:00:00.000Z',
        ...body,
      });
      return;
    }
    if (method === 'GET' && path === 'account/preferences') {
      await json({
        accountId: 'acc-1',
        theme: 'light',
        locale: 'en',
        weeklyGoalDays: 5,
        dailyGoalMinutes: 30,
        preferredRuntime: 'go',
        editorFontSize: 14,
        editorTabSize: 2,
        editorKeybindings: 'default',
        emailNotificationsEnabled: true,
        emailDigestFrequency: 'weekly',
        inAppNotificationsEnabled: true,
        reducedMotionOverride: 'system',
      });
      return;
    }
    if (method === 'PATCH' && path === 'account/preferences') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, UPDATE_PREFERENCES_ALLOWED_KEYS);
      capturedPrefsPatch = body;
      await json({
        accountId: 'acc-1',
        theme: 'light',
        locale: 'en',
        weeklyGoalDays: 5,
        preferredRuntime: 'go',
        editorFontSize: 14,
        editorTabSize: 2,
        editorKeybindings: 'default',
        emailDigestFrequency: 'weekly',
        reducedMotionOverride: 'system',
        ...body,
      });
      return;
    }
    if (method === 'POST' && path === 'account/password') {
      passwordChanged = true;
      await json({ ok: true });
      return;
    }
    if (method === 'POST' && path === 'account/email/request') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, ['newEmail', 'currentPassword']);
      await json({
        requested: true,
        pendingEmail: body['newEmail'],
        expiresAt: '2026-12-30T10:00:00.000Z',
      });
      return;
    }
    if (method === 'POST' && path === 'account/email/confirm') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, ['otp']);
      capturedEmailConfirmBody = body;
      await json({ updated: true, email: 'staff-next@atlas.test' });
      return;
    }
    if (method === 'POST' && path === 'account/mfa/setup') {
      await json({
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUrl: 'otpauth://totp/StackAtlas:staff@atlas.test?secret=JBSWY3DPEHPK3PXP',
        recoveryCodes: ['AAAA-1111', 'BBBB-2222'],
      });
      return;
    }
    if (method === 'GET' && path === 'account/sessions') {
      await json({ items: sessions });
      return;
    }
    if (method === 'DELETE' && path === 'account/sessions/sess-mobile') {
      revokedSessionId = 'sess-mobile';
      await json({ revoked: true, sessionId: 'sess-mobile' });
      return;
    }
    if (method === 'GET' && path === 'account/security-events') {
      await json({
        items: [
          {
            id: 'sec-1',
            action: 'auth.login.succeeded',
            outcome: 'succeeded',
            ipAddress: '127.0.0.1',
            createdAt: '2026-12-30T08:00:00.000Z',
          },
        ],
      });
      return;
    }
    await json({});
  });

  await page.goto('/settings/');
  await expect(page.getByRole('heading', { name: 'Account Settings' })).toBeVisible();

  // Tab 1: Profile + CRIT-10 allowlist + publicProfileEnabled DTO check
  await page.getByLabel(/Avatar URL/).fill('https://evil.tracker.example/pixel.png');
  await expect(page.getByText(/Only HTTPS URLs on avatars\.githubusercontent\.com/)).toBeVisible();
  await page.getByLabel(/Avatar URL/).fill('https://avatars.githubusercontent.com/u/1?v=4');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile updated.')).toBeVisible();
  expect(capturedProfilePatch?.['publicProfileEnabled']).toBe(false);
  expect('publicProfile' in (capturedProfilePatch ?? {})).toBe(false);

  // Tab 2: Security (Password + Email OTP `{ otp }` + QR MFA SVG)
  await page.getByRole('tab', { name: 'Security & MFA' }).click();
  await page.getByLabel('Current Password', { exact: true }).fill('OldPassword123!');
  await page.getByLabel('New Password', { exact: true }).fill('CorrectHorseBattery99!');
  await expect(page.getByText('Very strong')).toBeVisible();
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText('Password updated cleanly.')).toBeVisible();
  expect(passwordChanged).toBe(true);

  await page.getByLabel('New Email Address').fill('staff-next@atlas.test');
  await page.getByLabel('Confirm Current Password').fill('CorrectHorseBattery99!');
  await page.getByRole('button', { name: 'Send 6-digit OTP verification' }).click();
  await expect(page.getByText(/6-digit verification code/)).toBeVisible();
  const otpInputs = page
    .getByRole('group', { name: 'Email change verification code' })
    .locator('input');
  for (let i = 0; i < 6; i += 1) {
    await otpInputs.nth(i).fill(String(i + 1));
  }
  await expect(
    page.getByText('Primary account email updated to staff-next@atlas.test.'),
  ).toBeVisible();
  expect(capturedEmailConfirmBody).toEqual({ otp: '123456' });

  await page.getByRole('button', { name: 'Enable TOTP MFA' }).click();
  await expect(page.locator('svg[aria-label="TOTP MFA setup QR code"]')).toBeVisible();

  // Tab 3: Active Sessions (sessionId + ipHash) & Security Log
  await page.getByRole('tab', { name: /Sessions & Audit/ }).click();
  await expect(page.getByText('Safari iOS')).toBeVisible();
  await expect(page.getByText('auth.login.succeeded')).toBeVisible();
  await page.getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByText('Session revoked.')).toBeVisible();
  expect(revokedSessionId).toBe('sess-mobile');

  // Tab 4: Preferences (Theme + Locale + strict reducedMotionOverride & emailDigestFrequency)
  await page.getByRole('tab', { name: 'Preferences' }).click();
  const prefsPanel = page.getByRole('tabpanel', { name: 'Preferences' });
  await prefsPanel.getByLabel('Color Theme').selectOption('dark');
  await prefsPanel.getByLabel('Interface Language').selectOption('vi');
  await prefsPanel.getByLabel('Email Digest Frequency').selectOption('never');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('Workspace preferences saved.')).toBeVisible();
  expect(capturedPrefsPatch?.['emailDigestFrequency']).toBe('never');
  expect(capturedPrefsPatch?.['reducedMotionOverride']).toBe('system');

  expect(pageErrors).toEqual([]);
});
