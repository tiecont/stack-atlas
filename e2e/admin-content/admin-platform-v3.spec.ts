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

test('6-section Obsidian /admin console mirrors exact live NestJS DTOs & responses for users, exercises, paths/checkpoints, DLQ, and org plans', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  let replayedDlqId: string | null = null;
  let updatedPlanTier: string | null = null;
  let createdCheckpointPost = false;

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const cors = corsHeaders(request.headers()['origin'] ?? 'http://127.0.0.1:3102');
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

    if (method === 'GET' && path === 'admin/users') {
      expect(url.searchParams.has('q')).toBe(false);
      await json({
        items: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            email: 'root@atlas.test',
            status: 'ACTIVE',
            mfaEnabled: true,
            platformRoles: ['platform-admin'],
            orgCount: 2,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
          {
            id: '00000000-0000-4000-8000-000000000002',
            email: 'dev@atlas.test',
            status: 'ACTIVE',
            mfaEnabled: false,
            platformRoles: ['learner'],
            orgCount: 1,
            createdAt: '2026-12-10T00:00:00.000Z',
          },
        ],
        total: 2,
      });
      return;
    }
    if (method === 'PATCH' && path === 'admin/users/00000000-0000-4000-8000-000000000002/status') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, ['status']);
      await json({
        id: '00000000-0000-4000-8000-000000000002',
        email: 'dev@atlas.test',
        status: body['status'],
      });
      return;
    }
    if (
      method === 'PUT' &&
      path === 'admin/users/00000000-0000-4000-8000-000000000002/roles/content-editor'
    ) {
      await json({
        userId: '00000000-0000-4000-8000-000000000002',
        platformRoles: ['learner', 'content-editor'],
      });
      return;
    }
    if (method === 'GET' && path === 'admin/exercises') {
      await json({
        items: [
          {
            exerciseId: 'go-worker-pool',
            exerciseVersion: 'v1',
            title: 'Bounded Worker Pool',
            track: 'go-concurrency',
            difficulty: 'Intermediate',
            estimatedMinutes: 25,
            summary: 'Implement a bounded worker pool',
            instructions: 'Use channels and WaitGroup',
            runtime: 'go',
            graderMode: 'go_test',
            entryPackage: '.',
            starterFiles: [{ path: 'pool.go', content: 'package main\n' }],
            visibleTestFiles: [{ path: 'pool_test.go', content: 'package main\n' }],
          },
        ],
      });
      return;
    }
    if (method === 'POST' && path === 'admin/exercises/go-worker-pool/dry-run') {
      await json({
        id: 'sub-dryrun-99',
        exerciseId: 'go-worker-pool',
        runtime: 'go',
        status: 'QUEUED',
        stdout: '',
        stderr: '',
        createdAt: '2026-12-30T10:00:00.000Z',
      });
      return;
    }
    if (method === 'GET' && path === 'admin/paths') {
      await json({
        items: [
          {
            id: 'golang-backend',
            title: 'Golang Backend Engineering',
            summary: 'Go track',
            description: 'Go track',
            level: 'Intermediate',
            estimatedHours: 24,
            domains: ['golang'],
            modules: [],
          },
        ],
      });
      return;
    }
    if (method === 'POST' && path === 'admin/paths') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, [
        'id',
        'title',
        'summary',
        'description',
        'level',
        'estimatedHours',
        'domains',
        'modules',
      ]);
      await json({ ...body, updatedAt: '2026-12-30T10:00:00.000Z' }, 201);
      return;
    }
    if (method === 'GET' && path === 'admin/checkpoints') {
      await json({ items: [] });
      return;
    }
    if (method === 'POST' && path === 'admin/checkpoints') {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, [
        'articleSlug',
        'title',
        'passingScore',
        'orgId',
        'status',
        'questions',
      ]);
      expect('source' in body).toBe(false);
      createdCheckpointPost = true;
      await json(
        {
          id: '00000000-0000-4000-8000-000000000099',
          version: 1,
          source: 'cms',
          ...body,
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:00.000Z',
        },
        201,
      );
      return;
    }
    if (method === 'GET' && path === 'admin/execution/queue') {
      await json({
        submissionsByStatus: { QUEUED: 2, RUNNING: 1, PASSED: 18, FAILED: 1 },
        executionOutbox: { pending: 1, retrying: 0 },
        domainOutbox: { pending: 0, deadLettered: replayedDlqId ? 0 : 1 },
        emailOutbox: { pending: 0, deadLettered: 0 },
        recentSubmissions: [
          {
            id: 'sub-1',
            exerciseId: 'go-worker-pool',
            runtime: 'go',
            executionMode: 'graded',
            status: 'PASSED',
            createdAt: '2026-12-30T09:00:00.000Z',
          },
        ],
      });
      return;
    }
    if (method === 'GET' && path === 'admin/execution/dlq') {
      await json({
        items: replayedDlqId
          ? []
          : [
              {
                id: '00000000-0000-4000-8000-000000000077',
                source: 'domain_events_outbox',
                eventType: 'execution.submission_completed.v1',
                aggregateId: 'sub-77',
                attempts: 5,
                lastError: 'sandbox transient timeout',
                failedAt: '2026-12-30T09:00:00.000Z',
              },
            ],
      });
      return;
    }
    if (
      method === 'POST' &&
      path === 'admin/execution/dlq/00000000-0000-4000-8000-000000000077/replay'
    ) {
      replayedDlqId = '00000000-0000-4000-8000-000000000077';
      await json({ replayed: true, source: 'domain_events_outbox' });
      return;
    }
    if (method === 'GET' && path === 'admin/organizations') {
      await json({
        items: [
          {
            id: '00000000-0000-4000-8000-000000000055',
            name: 'Acme Cloud',
            slug: 'acme-cloud',
            primaryDomain: 'acme.test',
            planTier: updatedPlanTier ?? 'TEAM',
            subscriptionStatus: 'ACTIVE',
            seatLimit: 50,
            monthlyComputeCredits: 5000,
            activeMembers: 14,
            totalSubmissions: 120,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        total: 1,
      });
      return;
    }
    if (
      method === 'PATCH' &&
      path === 'admin/organizations/00000000-0000-4000-8000-000000000055/plan'
    ) {
      const body = request.postDataJSON() as Record<string, unknown>;
      assertOnlyAllowedKeys(body, [
        'planTier',
        'seatLimit',
        'monthlyComputeCredits',
        'grantCredits',
      ]);
      updatedPlanTier = String(body['planTier']);
      await json({
        orgId: '00000000-0000-4000-8000-000000000055',
        planTier: updatedPlanTier,
        seatLimit: 50,
        monthlyComputeCredits: 5000,
        grantedCredits: 0,
      });
      return;
    }
    await json({ items: [] });
  });

  // 1. Users & Roles (platformRoles + orgCount + status without reason)
  await page.goto('/admin/users/');
  await expect(page.getByRole('heading', { name: 'Users & Roles' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'System Ops' })).toBeVisible();
  const rootRow = page.locator('tr', { hasText: 'root@atlas.test' });
  await expect(rootRow.getByRole('button', { name: 'platform-admin' })).toBeDisabled();
  const devRow = page.locator('tr', { hasText: 'dev@atlas.test' });
  await devRow.getByRole('button', { name: 'content-editor' }).click();
  await expect(page.getByText('Granted content-editor on dev@atlas.test.')).toBeVisible();
  await devRow.getByRole('button', { name: 'Suspend' }).click();
  await expect(page.getByText('Updated dev@atlas.test to SUSPENDED.')).toBeVisible();

  // 2. Exercises & Sandbox Dry-Run (real QUEUED submission response)
  await page.getByRole('link', { name: 'Exercises' }).click();
  await expect(page.getByRole('heading', { name: /Exercises & Sandbox Dry-Run/ })).toBeVisible();
  await page.getByRole('button', { name: 'Sandbox Dry-Run' }).click();
  await expect(page.getByText(/Submission sub-dryrun-99 accepted/)).toBeVisible();

  // 3. Paths & Authored Checkpoints (POST /admin/checkpoints without source)
  await page.getByRole('link', { name: 'Paths & Checkpoints' }).click();
  await expect(
    page.getByRole('heading', { name: /Learning Paths & Authored Checkpoints/ }),
  ).toBeVisible();
  await page.getByLabel('Checkpoint Title').fill('Zero Values Check');
  await page.getByLabel('Question Prompt (EN)').fill('What is the zero value of an int?');
  await page.getByRole('button', { name: 'Save checkpoint' }).click();
  await expect(page.getByText(/Authored checkpoint saved/)).toBeVisible();
  expect(createdCheckpointPost).toBe(true);

  // 4. System Operations: real queue/DLQ/org shapes
  await page.getByRole('link', { name: 'System Ops' }).click();
  await expect(page.getByRole('heading', { name: /System Operations/ })).toBeVisible();
  await expect(page.getByText('sandbox transient timeout')).toBeVisible();
  await page.getByRole('button', { name: 'Replay DLQ' }).click();
  await expect(
    page.getByText('Requeued domain_events_outbox record 00000000-0000-4000-8000-000000000077.'),
  ).toBeVisible();
  expect(replayedDlqId).toBe('00000000-0000-4000-8000-000000000077');
  await page.getByLabel('Plan for Acme Cloud').selectOption('ENTERPRISE');
  await expect(page.getByText('Updated organization "Acme Cloud" to ENTERPRISE.')).toBeVisible();
  expect(updatedPlanTier).toBe('ENTERPRISE');

  expect(pageErrors).toEqual([]);
});
