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

test('learner bento /dashboard mirrors exact live NestJS DTOs & responses for onboarding, heatmap, FSRS recall, org invite, bookmarks, notes, SSE notifications, code replay, and certificate claim', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  let onboardingCompletedAt: string | null = null;
  let capturedReviewPayload: Record<string, unknown> | null = null;
  let capturedOnboardingProfilePatch: Record<string, unknown> | null = null;
  let inviteAccepted = false;
  const bookmarks: Array<Record<string, unknown>> = [
    {
      id: 'bm-1',
      targetType: 'ARTICLE',
      targetSlug: 'articles/golang/types-zero-values',
      titleSnapshot: 'Types & Zero Values',
      folderTag: 'saved',
      createdAt: '2026-12-20T00:00:00.000Z',
    },
  ];
  const notes: Array<Record<string, unknown>> = [];
  const certificates: Array<Record<string, unknown>> = [];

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
        account: {
          id: 'acc-learner',
          email: 'learner@atlas.test',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        platformRoles: ['learner'],
        permissions: [],
        mfaEnabled: true,
        organizations: [],
      });
      return;
    }
    if (method === 'GET' && path === 'account/profile') {
      await json({
        accountId: 'acc-learner',
        email: 'learner@atlas.test',
        displayName: 'Learner',
        username: 'learner',
        jobTitle: '',
        targetRole: onboardingCompletedAt ? 'backend-go' : '',
        headline: '',
        bio: '',
        avatarUrl: null,
        timezone: 'UTC',
        publicProfileEnabled: false,
        onboardingCompletedAt,
      });
      return;
    }
    if (method === 'GET' && path === 'account/preferences') {
      await json({
        accountId: 'acc-learner',
        theme: 'light',
        locale: 'en',
        weeklyGoalDays: 5,
        preferredRuntime: 'go',
        editorFontSize: 14,
        editorTabSize: 2,
        emailDigestFrequency: 'weekly',
        reducedMotionOverride: 'system',
      });
      return;
    }
    if (method === 'GET' && path === 'learner/dashboard') {
      await json({
        accountId: 'acc-learner',
        currentStreakDays: 9,
        longestStreakDays: 21,
        lastActivityDate: '2026-12-30',
        totalEvidenceCount: 30,
        masteredDomainsCount: 3,
        passedExercisesCount: 6,
        dueReviewsCount: capturedReviewPayload ? 0 : 1,
        unreadNotificationsCount: 1,
        bookmarksCount: bookmarks.length,
        notesCount: notes.length,
        unlockedCertificates: certificates,
        activeEnrollments: [{ pathId: 'golang-backend', status: 'ACTIVE' }],
      });
      return;
    }
    if (method === 'GET' && path === 'learner/activity-heatmap') {
      await json({
        days: [
          {
            date: '2026-12-28',
            articlesReadCount: 2,
            checkpointsPassedCount: 1,
            exercisesPassedCount: 0,
            reviewsCompletedCount: 0,
            scratchpadRunsCount: 0,
            activeMinutesEstimate: 25,
            xpPoints: 40,
            totalActions: 3,
          },
          {
            date: '2026-12-29',
            articlesReadCount: 3,
            checkpointsPassedCount: 1,
            exercisesPassedCount: 1,
            reviewsCompletedCount: 0,
            scratchpadRunsCount: 0,
            activeMinutesEstimate: 45,
            xpPoints: 80,
            totalActions: 5,
          },
          {
            date: '2026-12-30',
            articlesReadCount: 1,
            checkpointsPassedCount: 0,
            exercisesPassedCount: 1,
            reviewsCompletedCount: 0,
            scratchpadRunsCount: 0,
            activeMinutesEstimate: 20,
            xpPoints: 35,
            totalActions: 2,
          },
        ],
        currentStreakDays: 9,
        longestStreakDays: 21,
        lastActivityDate: '2026-12-30',
        totalXp: 155,
        activeDaysCount: 3,
      });
      return;
    }
    if (method === 'GET' && path === 'learning/progress') {
      await json({
        completedSlugs: ['articles/golang/types-zero-values'],
        evidence: [],
        tierCounts: {
          READ: 14,
          CHECKPOINT_PASSED: 8,
          PRACTICED: 6,
          APPLIED: 2,
          VERIFIED_LATER: 1,
        },
      });
      return;
    }
    if (method === 'GET' && path === 'learning/reviews/due') {
      await json({
        items: capturedReviewPayload
          ? []
          : [
              {
                id: 'rev-fsrs-1',
                articleSlug: 'articles/golang/types-zero-values',
                title: 'Zero Value Invariants',
                dueAt: '2026-12-30T00:00:00.000Z',
                stability: 4.5,
                recallQuestions: [
                  {
                    id: 'q1',
                    prompt: 'What is the zero value of a slice in Go?',
                    options: ['Empty non-nil slice', 'nil', 'Compile error', 'Zero-length array'],
                  },
                ],
              },
            ],
      });
      return;
    }
    if (method === 'POST' && path === 'learning/reviews/rev-fsrs-1/complete') {
      capturedReviewPayload = request.postDataJSON() as Record<string, unknown>;
      await json({ ok: true, verifiedLaterAwarded: true });
      return;
    }
    if (method === 'GET' && path === 'account/invitations') {
      await json({
        items: inviteAccepted
          ? []
          : [
              {
                id: 'inv-1',
                orgId: 'org-acme',
                orgName: 'Acme Platform Eng',
                orgSlug: 'acme-platform-eng',
                inviteeEmail: 'learner@atlas.test',
                role: 'MEMBER',
                teamId: null,
                status: 'PENDING',
                expiresAt: '2027-01-10T00:00:00.000Z',
                createdAt: '2026-12-29T00:00:00.000Z',
              },
            ],
      });
      return;
    }
    if (method === 'POST' && path === 'account/invitations/inv-1/accept') {
      inviteAccepted = true;
      await json({ ok: true, orgId: 'org-acme', role: 'MEMBER', decision: 'ACCEPTED' });
      return;
    }
    if (method === 'GET' && path === 'learner/bookmarks') {
      await json({ items: bookmarks });
      return;
    }
    if (method === 'PUT' && path === 'learner/bookmarks') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, ['targetType', 'targetSlug', 'titleSnapshot', 'folderTag']);
      const saved = {
        id: `bm-${bookmarks.length + 1}`,
        targetType: body['targetType'],
        targetSlug: body['targetSlug'],
        titleSnapshot: body['titleSnapshot'],
        folderTag: body['folderTag'] ?? 'saved',
        createdAt: '2026-12-30T00:00:00.000Z',
      };
      bookmarks.unshift(saved);
      await json(saved);
      return;
    }
    if (method === 'GET' && path === 'learner/notes') {
      await json({ items: notes });
      return;
    }
    if (method === 'PUT' && path === 'learner/notes') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, [
        'targetType',
        'targetSlug',
        'markdownBody',
        'pinned',
        'expectedVersion',
      ]);
      const saved = {
        id: 'note-1',
        targetType: body['targetType'],
        targetSlug: body['targetSlug'],
        markdownBody: body['markdownBody'],
        pinned: false,
        version: 1,
        createdAt: '2026-12-30T00:00:00.000Z',
        updatedAt: '2026-12-30T00:00:00.000Z',
      };
      notes.splice(0, notes.length, saved);
      await json(saved);
      return;
    }
    if (method === 'GET' && path === 'notifications') {
      await json({ items: [], unreadCount: 0 });
      return;
    }
    if (method === 'GET' && path === 'notifications/stream') {
      const ssePayload = [
        'id: notif-snap-1',
        'event: snapshot',
        `data: ${JSON.stringify({
          unreadCount: 1,
          items: [
            {
              id: 'notif-snap-1',
              category: 'credential',
              eventType: 'credentials.certificate_issued.v1',
              title: 'Live Snapshot Alert',
              body: 'Your rubric progress reached 100%.',
              actionUrl: '/dashboard/',
              metadata: {},
              readAt: null,
              createdAt: '2026-12-30T10:00:00.000Z',
            },
          ],
        })}`,
        '',
        'id: notif-live-2',
        'event: notification',
        `data: ${JSON.stringify({
          id: 'notif-live-2',
          category: 'execution',
          eventType: 'execution.submission_completed.v1',
          title: 'Live Push Alert',
          body: 'go-worker-pool passed all hidden tests.',
          actionUrl: '/practice/',
          metadata: {},
          readAt: null,
          createdAt: '2026-12-30T10:01:00.000Z',
        })}`,
        '',
        '',
      ].join('\n');
      await route.fulfill({
        status: 200,
        headers: {
          ...cors,
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache',
        },
        body: ssePayload,
      });
      return;
    }
    if (method === 'GET' && path === 'submissions') {
      await json({
        items: [
          {
            id: 'sub-replay-77',
            exerciseId: 'go-worker-pool',
            exerciseVersion: '1.0.0',
            runtime: 'go',
            status: 'PASSED',
            exitCode: 0,
            stdout: 'PASS',
            stderr: '',
            stdoutTruncated: false,
            stderrTruncated: false,
            durationMs: 142,
            testSummary: { total: 4, passed: 4, failed: 0 },
            createdAt: '2026-12-30T09:00:00.000Z',
            updatedAt: '2026-12-30T09:00:01.000Z',
            completedAt: '2026-12-30T09:00:01.000Z',
          },
        ],
        nextCursor: null,
      });
      return;
    }
    if (method === 'GET' && path === 'learning/certificates') {
      await json({ items: certificates });
      return;
    }
    if (method === 'GET' && path === 'credentials/eligibility') {
      await json({
        items: [
          {
            credentialType: 'EXERCISE_TRACK',
            subjectSlug: 'go-fundamentals',
            subjectTitle: 'Go Fundamentals Track',
            eligible: true,
            alreadyIssued: certificates.length > 0,
            revoked: false,
            certificateId: certificates[0]?.['id'] ?? null,
            progressPercent: 100,
            requirements: [
              {
                metric: 'exercises_passed',
                label: 'Exercises passed',
                current: 4,
                required: 4,
                met: true,
              },
            ],
            summary: 'All track requirements met.',
          },
        ],
      });
      return;
    }
    if (method === 'POST' && path === 'learning/certificates/claim') {
      const issued = {
        id: 'cert-v3-1',
        credentialType: 'EXERCISE_TRACK',
        subjectSlug: 'go-fundamentals',
        title: 'Go Fundamentals Track',
        keyId: 'ed25519-2026-v3',
        issuedAt: '2026-12-30T10:00:00.000Z',
      };
      certificates.push(issued);
      await json(issued, 201);
      return;
    }
    if (method === 'GET' && path === 'learning/enrollments') {
      await json({ items: [{ pathId: 'golang-backend', enrolledAt: '2026-12-10T00:00:00.000Z' }] });
      return;
    }
    if (method === 'PATCH' && path === 'account/profile') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, [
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
      ]);
      capturedOnboardingProfilePatch = body;
      onboardingCompletedAt = '2026-12-30T11:00:00.000Z';
      await json({
        accountId: 'acc-learner',
        email: 'learner@atlas.test',
        displayName: 'Learner',
        username: 'learner',
        jobTitle: '',
        targetRole: body['targetRole'] ?? 'backend-go',
        headline: '',
        bio: '',
        avatarUrl: null,
        timezone: 'UTC',
        publicProfileEnabled: false,
        onboardingCompletedAt,
      });
      return;
    }
    if (method === 'PATCH' && path === 'account/preferences') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, [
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
      ]);
      await json(body);
      return;
    }
    if (method === 'POST' && path === 'learning/enrollments') {
      await json({ pathId: 'golang-backend', enrolledAt: '2026-12-30T11:00:00.000Z' }, 201);
      return;
    }
    await json({});
  });

  await page.goto('/dashboard/');
  await expect(page.getByRole('heading', { name: /Welcome back, learner/ })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '365-Day Engineering Activity Heatmap' }),
  ).toBeVisible();
  await expect(page.getByText('Total verified actions: 10')).toBeVisible();
  await expect(page.getByText('Acme Platform Eng')).toBeVisible();
  await expect(page.getByText('Go Fundamentals Track')).toBeVisible();

  // 1. Complete 3-step onboarding wizard (must send onboardingCompleted: true)
  await expect(
    page.getByRole('heading', { name: 'Set up your Engineering Mastery Track' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Weekly Goal →' }).click();
  await page.getByRole('button', { name: 'Review plan →' }).click();
  await page.getByRole('button', { name: 'Launch my personalized workspace' }).click();
  await expect(
    page.getByText('Learning workspace configured and career path enrolled.'),
  ).toBeVisible();
  expect(capturedOnboardingProfilePatch).toEqual({
    targetRole: 'backend-go',
    onboardingCompleted: true,
  });

  // 2. Complete FSRS active-recall card with real answers (P1-7)
  await page.getByLabel('nil', { exact: true }).check();
  await page.getByRole('button', { name: /Reveal answer & rate/ }).click();
  await page.getByRole('button', { name: '[3] Good' }).click();
  await expect(page.getByText('All caught up on FSRS reviews')).toBeVisible();
  expect(capturedReviewPayload).toEqual({ rating: 3, answers: { q1: 1 } });

  // 3. Accept pending org invite
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByText('Organization invitation accepted.')).toBeVisible();

  // 4. Add bookmark and study note (verified targetSlug/titleSnapshot/markdownBody)
  await page.getByLabel('Bookmark target ID').fill('labs/k8s-crashloop-oom-probes');
  await page.getByLabel('Bookmark label').fill('OOMKill Lab');
  await page.getByRole('button', { name: 'Save bookmark' }).click();
  await expect(page.getByText('OOMKill Lab')).toBeVisible();

  await page.getByLabel('Note target ID').fill('articles/golang/types-zero-values');
  await page.getByLabel('Study note Markdown body').fill('Always initialize maps before writes.');
  await page.getByRole('button', { name: 'Save study note' }).click();
  await expect(page.getByText('Always initialize maps before writes.')).toBeVisible();

  // 5. SiteHeader Notification Bell named SSE events (event: snapshot + event: notification)
  await page.locator('.header-bell-button').click();
  await expect(page.getByText('Live Snapshot Alert')).toBeVisible();
  await expect(page.getByText('Live Push Alert')).toBeVisible();
  await page.keyboard.press('Escape');

  // 6. Code Replay deep link & Certificate eligibility claim (subjectTitle + requirements)
  await expect(page.getByRole('link', { name: 'Replay in IDE →' })).toHaveAttribute(
    'href',
    '/practice/?exercise=go-worker-pool&replay=sub-replay-77',
  );
  await page.getByRole('button', { name: 'Claim certificate' }).click();
  await expect(page.getByText('VERIFIED ED25519')).toBeVisible();

  expect(pageErrors).toEqual([]);
});
