import { expect, test } from '@playwright/test';

function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers':
      'content-type, accept, x-request-id, traceparent, idempotency-key',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
  };
}

test('Practice IDE loads authoritative multi-runtime exercises, streams SSE partial frames with full stdout hydration, and runs Socratic AI Tutor', async ({
  page,
}) => {
  const submissionId = '00000000-0000-4000-8000-000000000901';
  const serverCatalog = [
    {
      exerciseId: 'py-rate-window',
      exerciseVersion: 'v1',
      title: 'Sliding Window Rate Limiter',
      track: 'Backend Python',
      difficulty: 'Intermediate',
      estimatedMinutes: 12,
      summary: 'Implement a per-key sliding-window rate limiter using collections.deque.',
      instructions: 'Implement SlidingWindowLimiter(max_requests, window_seconds).',
      hints: ['Use collections.deque per key.'],
      runtime: 'python',
      graderMode: 'python_unittest',
      entryPackage: '.',
      starterFiles: [
        {
          path: 'solution.py',
          content: 'class SlidingWindowLimiter:\n    pass\n',
        },
      ],
      visibleTestFiles: [
        {
          path: 'test_solution.py',
          content: 'import unittest\n',
        },
      ],
    },
    {
      exerciseId: 'sql-cohort-retention',
      exerciseVersion: 'v1',
      title: 'Active User Cohort Retention',
      track: 'SQL & Data Engineering',
      difficulty: 'Intermediate',
      estimatedMinutes: 15,
      summary: 'Compute returning users per signup month.',
      instructions: 'Return (cohort_month, active_users).',
      hints: ['Use strftime.'],
      runtime: 'sql',
      graderMode: 'sql_assert',
      entryPackage: '.',
      starterFiles: [{ path: 'solution.sql', content: 'SELECT 1;\n' }],
      visibleTestFiles: [
        { path: 'schema.sql', content: 'CREATE TABLE users (id INTEGER PRIMARY KEY);\n' },
        {
          path: 'assertions.json',
          content: '{"assertions":[{"name":"cohort","expected_columns":["cohort_month"]}]}',
        },
      ],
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

    if (method === 'GET' && path === 'exercises') {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({ items: serverCatalog }),
      });
      return;
    }
    if (method === 'GET' && path === 'submissions') {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], nextCursor: null }),
      });
      return;
    }
    if (method === 'POST' && path === 'submissions') {
      await route.fulfill({
        status: 201,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          submissionId,
          executionId: '00000000-0000-4000-8000-000000000902',
          exerciseId: 'py-rate-window',
          exerciseVersion: 'v1',
          runtime: 'python',
          status: 'QUEUED',
          exitCode: null,
          stdout: '',
          stderr: '',
          stdoutTruncated: false,
          stderrTruncated: false,
          durationMs: null,
          testSummary: null,
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:00.000Z',
          completedAt: null,
        }),
      });
      return;
    }
    if (method === 'GET' && path === `submissions/${submissionId}/events`) {
      // Partial SSE status delta without stdout/exerciseId — verifies Web merges and hydrates via GET
      const sseBody = [
        `event: status`,
        `data: ${JSON.stringify({ submissionId, status: 'RUNNING', updatedAt: '2026-12-30T10:00:01.000Z' })}`,
        '',
        `event: status`,
        `data: ${JSON.stringify({ submissionId, status: 'PASSED', exitCode: 0, durationMs: 31, testSummary: { total: 2, passed: 2, failed: 0 }, completedAt: '2026-12-30T10:00:02.000Z' })}`,
        '',
      ].join('\n');
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'cache-control': 'no-cache' },
        contentType: 'text/event-stream',
        body: sseBody,
      });
      return;
    }
    if (method === 'GET' && path === `submissions/${submissionId}`) {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          submissionId,
          executionId: '00000000-0000-4000-8000-000000000902',
          exerciseId: 'py-rate-window',
          exerciseVersion: 'v1',
          runtime: 'python',
          status: 'PASSED',
          exitCode: 0,
          stdout:
            'test_enforces_quota_and_recovers (test_solution.TestSlidingWindowLimiter) ... ok\n',
          stderr: '',
          stdoutTruncated: false,
          stderrTruncated: false,
          durationMs: 31,
          testSummary: { total: 2, passed: 2, failed: 0 },
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:02.000Z',
          completedAt: '2026-12-30T10:00:02.000Z',
        }),
      });
      return;
    }
    if (method === 'POST' && path === 'ai/hint') {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          tier: 1,
          hint: 'Pop expired timestamps from the left of the deque before checking len(dq).',
          guidingQuestions: ['What inequality removes timestamps strictly outside the window?'],
          policyNotice: 'PII scrubbed · zero hidden tests exposed.',
        }),
      });
      return;
    }
    if (method === 'POST' && path === 'ai/review') {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify({
          summary: 'Clean O(1) amortized eviction using collections.deque.',
          overallScore: 94,
          rubric: [
            {
              criterion: 'Time Complexity',
              score: 5,
              maxScore: 5,
              feedback: 'Amortized O(1) per allow() call.',
            },
          ],
          improvements: ['Consider bounding inactive keys to prevent unbounded memory growth.'],
        }),
      });
      return;
    }
    await route.fulfill({ status: 404, headers: cors, body: '{}' });
  });

  await page.goto('/practice/?exercise=py-rate-window');
  // Server catalog replaced fallback catalog (2 exercises)
  await expect(page.getByText(/2 sandboxed challenges/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sliding Window Rate Limiter' })).toBeVisible();

  // Check SQL tab & schema.sql + assertions.json rendering
  await page.getByRole('tab', { name: 'SQL', exact: true }).click();
  await page.getByRole('button', { name: /Active User Cohort Retention/ }).click();
  await expect(page.getByRole('tab', { name: 'assertions.json' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'schema.sql' })).toBeVisible();

  // Switch back to Python and submit via SSE + stdout hydration
  await page.getByRole('tab', { name: 'Python', exact: true }).click();
  await page.getByRole('button', { name: /Sliding Window Rate Limiter/ }).click();
  await page.getByRole('button', { name: 'Run & Submit Python Code' }).click();

  await expect(page.getByText('All tests passed')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/test_enforces_quota_and_recovers/).first()).toBeVisible();

  // Governed Socratic AI Tutor L1 hint & Post-Pass Rubric Review
  await page.getByRole('button', { name: 'Socratic AI Tutor' }).click();
  await page.getByRole('button', { name: 'Level 1 hint' }).click();
  await expect(page.getByText(/Pop expired timestamps from the left of the deque/)).toBeVisible();

  await page.getByRole('button', { name: /Post-Pass Rubric Review/i }).click();
  await expect(
    page.getByText(/Clean O\(1\) amortized eviction using collections\.deque\./),
  ).toBeVisible();
});
