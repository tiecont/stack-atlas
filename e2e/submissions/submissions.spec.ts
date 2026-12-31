import { expect, test, type Page } from '@playwright/test';

type SubmissionMockReply = {
  status: number;
  body: unknown;
  problem?: boolean;
};

type SubmissionMockHandler = (input: {
  method: string;
  pathname: string;
  headers: Record<string, string>;
  body: unknown;
}) => SubmissionMockReply;

const baseSubmission = {
  submissionId: '00000000-0000-4000-8000-000000000701',
  executionId: '00000000-0000-4000-8000-000000000801',
  exerciseId: 'go-basics-sum',
  exerciseVersion: 'v1',
  runtime: 'go',
  status: 'QUEUED',
  exitCode: null,
  stdout: '',
  stderr: '',
  stdoutTruncated: false,
  stderrTruncated: false,
  durationMs: null,
  testSummary: null,
  createdAt: '2026-12-12T10:00:00.000Z',
  updatedAt: '2026-12-12T10:00:00.000Z',
  completedAt: null,
};

async function mockSubmissionsApi(page: Page, handler: SubmissionMockHandler) {
  await page.route('**/api/v1/submissions**', async (route) => {
    const request = route.request();
    const origin = request.headers()['origin'] ?? 'http://127.0.0.1:3001';
    const cors = {
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers':
        'content-type, accept, x-request-id, traceparent, idempotency-key',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const url = new URL(request.url());
    const rawBody = request.postData();
    const body = rawBody ? (JSON.parse(rawBody) as unknown) : null;
    const reply = handler({
      method: request.method(),
      pathname: url.pathname,
      headers: request.headers(),
      body,
    });
    await route.fulfill({
      status: reply.status,
      headers: cors,
      contentType: reply.problem ? 'application/problem+json' : 'application/json',
      body: JSON.stringify(reply.body),
    });
  });
}

test('Go practice workspace is keyboard accessible and polls QUEUED -> RUNNING -> PASSED', async ({
  page,
}) => {
  const capturedIdempotencyKeys: string[] = [];
  let pollCount = 0;

  await mockSubmissionsApi(page, ({ method, pathname, headers }) => {
    if (method === 'GET' && pathname.endsWith('/api/v1/submissions')) {
      return { status: 200, body: { items: [], nextCursor: null } };
    }
    if (method === 'POST' && pathname.endsWith('/api/v1/submissions')) {
      if (headers['idempotency-key']) {
        capturedIdempotencyKeys.push(headers['idempotency-key']);
      }
      return { status: 201, body: baseSubmission };
    }
    if (
      method === 'GET' &&
      pathname.endsWith(`/api/v1/submissions/${baseSubmission.submissionId}`)
    ) {
      pollCount += 1;
      if (pollCount === 1) {
        return { status: 200, body: { ...baseSubmission, status: 'RUNNING' } };
      }
      return {
        status: 200,
        body: {
          ...baseSubmission,
          status: 'PASSED',
          exitCode: 0,
          stdout: 'ok  \tstackatlas.local/practice\t0.009s\n',
          stderr: '',
          durationMs: 37,
          testSummary: { total: 3, passed: 3, failed: 0 },
          completedAt: '2026-12-12T10:00:02.000Z',
        },
      };
    }
    return {
      status: 404,
      problem: true,
      body: { type: 'about:blank', title: 'Not found', status: 404 },
    };
  });

  await page.goto('/practice/');
  await expect(page.getByRole('heading', { name: 'Practice IDE' })).toBeVisible();

  const editor = page.getByLabel(/Solution file \(solution\.go\)/);
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue(/func Sum\(values \[\]int\) int/);

  await page.getByRole('tab', { name: 'go.mod' }).click();
  await expect(page.getByText('module stackatlas.local/practice')).toBeVisible();
  await page.getByRole('tab', { name: 'solution_test.go' }).click();
  await expect(page.getByText('func TestSum(t *testing.T)')).toBeVisible();

  await editor.focus();
  await expect(editor).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(editor).toHaveValue(/^\tpackage practice/);
  await page.getByRole('button', { name: 'Reset starter' }).click();
  await expect(editor).toHaveValue(/^package practice/);

  await editor.focus();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  const submitButton = page.getByRole('button', { name: 'Run & Submit Go Code' });
  await expect(submitButton).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByText('PASSED').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('3/3 passed')).toBeVisible();
  await expect(page.getByText('37 ms')).toBeVisible();
  await expect(page.getByText('stackatlas.local/practice').first()).toBeVisible();
  expect(capturedIdempotencyKeys).toHaveLength(1);
  expect(capturedIdempotencyKeys[0]).toMatch(/^[0-9a-f-]{36}$/i);
});

test('Go practice workspace surfaces unauthenticated 401 state and Problem Details API errors', async ({
  page,
}) => {
  await mockSubmissionsApi(page, ({ method, pathname }) => {
    if (method === 'GET' && pathname.endsWith('/api/v1/submissions')) {
      return {
        status: 401,
        problem: true,
        body: { type: 'about:blank', title: 'Unauthorized', status: 401 },
      };
    }
    if (method === 'POST' && pathname.endsWith('/api/v1/submissions')) {
      return {
        status: 429,
        problem: true,
        body: {
          type: 'about:blank',
          title: 'Too Many Requests',
          status: 429,
          detail: 'Rate limit reached for Go submissions.',
        },
      };
    }
    return {
      status: 404,
      problem: true,
      body: { type: 'about:blank', title: 'Not found', status: 404 },
    };
  });

  await page.goto('/practice/');
  await expect(page.getByRole('heading', { name: 'Sign in required' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in to run code' })).toHaveAttribute(
    'href',
    '/login/',
  );

  await page.getByRole('button', { name: 'Run & Submit Go Code' }).click();
  await expect(page.getByRole('alert', { name: 'Too many submissions' })).toContainText(
    'Rate limit reached for Go submissions.',
  );
});

test('navigation and Go articles link cleanly to the Go Practice Workspace', async ({ page }) => {
  await mockSubmissionsApi(page, () => ({
    status: 200,
    body: { items: [], nextCursor: null },
  }));

  await page.goto('/articles/golang/types-zero-values/');
  const practiceLink = page.getByRole('link', { name: 'Open Practice Workspace' });
  await expect(practiceLink).toHaveAttribute('href', '/practice/');
  const challengeLink = page.getByRole('link', { name: /Challenge:/ });
  await expect(challengeLink).toHaveAttribute('href', /\/practice\/\?exercise=/);
  await practiceLink.click();
  await expect(page).toHaveURL(/\/practice\/$/);
  await expect(page.getByRole('heading', { name: 'Practice IDE' })).toBeVisible();
});

test('Go Practice IDE supports ?exercise= deep-linking, track filtering, hints, and Ctrl+Enter submit', async ({
  page,
}) => {
  await mockSubmissionsApi(page, ({ method, pathname }) => {
    if (method === 'GET' && pathname.endsWith('/api/v1/submissions')) {
      return { status: 200, body: { items: [], nextCursor: null } };
    }
    if (method === 'POST' && pathname.endsWith('/api/v1/submissions')) {
      return {
        status: 201,
        body: {
          ...baseSubmission,
          exerciseId: 'go-worker-pool',
          status: 'PASSED',
          exitCode: 0,
          stdout: '--- PASS: TestProcessPool (0.02s)\nok\tstackatlas.local/practice\t0.021s\n',
          durationMs: 42,
          testSummary: { total: 1, passed: 1, failed: 0 },
          completedAt: '2026-12-12T10:00:02.000Z',
        },
      };
    }
    return {
      status: 404,
      problem: true,
      body: { type: 'about:blank', title: 'Not found', status: 404 },
    };
  });

  await page.goto('/practice/?exercise=go-worker-pool');
  await expect(page.getByRole('heading', { name: 'Worker Pool Fan-Out' })).toBeVisible();
  const editor = page.getByLabel(/Solution file \(solution\.go\)/);
  await expect(editor).toHaveValue(/func ProcessPool/);

  // Hints accordion toggles cleanly
  await page.getByText(/Hints \(2\)/).click();
  await expect(page.getByText(/atomic\.Int64/)).toBeVisible();

  // Ctrl+Enter submits solution
  await editor.focus();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('All tests passed')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('code').filter({ hasText: /^TestProcessPool$/ })).toBeVisible();

  // Track filter narrows exercise explorer
  await page.getByRole('button', { name: 'Systems & Backend', exact: true }).click();
  await expect(page.getByRole('button', { name: /Middleware Chain/ })).toBeVisible();
});
