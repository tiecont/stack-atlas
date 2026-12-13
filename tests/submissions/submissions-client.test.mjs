import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, DEFAULT_SUBMISSION_LIMITS, createApiClient } from '../../lib/api/client.ts';
import {
  GO_PRACTICE_EXERCISES,
  buildSubmissionInput,
} from '../../features/submissions/exercises.ts';
import { describeSubmissionError } from '../../features/submissions/submission-errors.ts';
import { createSubmissionService } from '../../features/submissions/submission.service.ts';
import fixture from '../fixtures/problem-details.v1.json' with { type: 'json' };

const validSubmission = {
  submissionId: '00000000-0000-4000-8000-000000000301',
  executionId: '00000000-0000-4000-8000-000000000401',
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

test('createSubmission sends validated Go payload with Idempotency-Key and parses response', async () => {
  const requests = [];
  const client = createApiClient('https://api.example.test/api/v1/', async (url, options) => {
    requests.push({
      url: String(url),
      method: options.method,
      headers: options.headers,
      body: options.body ? JSON.parse(String(options.body)) : null,
      credentials: options.credentials,
    });
    return new Response(JSON.stringify(validSubmission), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  });

  const exercise = GO_PRACTICE_EXERCISES[0];
  const input = buildSubmissionInput(exercise, exercise.starterSolutionContent);
  const created = await client.createSubmission(input, { idempotencyKey: 'idem-key-123' });

  assert.equal(created.submissionId, validSubmission.submissionId);
  assert.equal(created.status, 'QUEUED');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://api.example.test/api/v1/submissions');
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].credentials, 'include');
  assert.equal(requests[0].headers.get('Idempotency-Key'), 'idem-key-123');
  assert.equal(requests[0].body.runtime, 'go');
  assert.equal(requests[0].body.graderSpec.mode, 'go_test');
  assert.deepEqual(
    requests[0].body.sourceFiles.map((file) => file.path),
    ['go.mod', 'solution.go'],
  );
  assert.deepEqual(
    requests[0].body.graderSpec.testFiles.map((file) => file.path),
    ['solution_test.go'],
  );
  assert.deepEqual(requests[0].body.limits, DEFAULT_SUBMISSION_LIMITS);
});

test('createSubmission rejects unsafe file paths, path collisions, and flag-like entry packages', async () => {
  let called = false;
  const client = createApiClient('https://api.example.test/api/v1/', async () => {
    called = true;
    return new Response(JSON.stringify(validSubmission), { status: 201 });
  });

  const exercise = GO_PRACTICE_EXERCISES[0];
  const baseInput = buildSubmissionInput(exercise, exercise.starterSolutionContent);

  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      sourceFiles: [{ path: '../escape.go', content: 'package main' }],
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      sourceFiles: [{ path: '/etc/passwd', content: 'x' }],
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      graderSpec: {
        ...baseInput.graderSpec,
        testFiles: [{ path: 'solution.go', content: 'package practice' }],
      },
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      graderSpec: {
        ...baseInput.graderSpec,
        entryPackage: '-mod=readonly',
      },
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission(baseInput, { idempotencyKey: 'bad key\n' }),
    TypeError,
  );
  assert.equal(called, false);
});

test('listSubmissions and getSubmission encode requests and validate Problem Details and malformed payloads', async () => {
  const client = createApiClient('https://api.example.test/api/v1/', async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/submissions')) {
      assert.equal(parsed.searchParams.get('limit'), '10');
      assert.equal(parsed.searchParams.get('exerciseId'), 'go-basics-sum');
      assert.equal(parsed.searchParams.get('status'), 'PASSED');
      return new Response(
        JSON.stringify({
          items: [
            {
              ...validSubmission,
              status: 'PASSED',
              exitCode: 0,
              stdout: 'ok',
              durationMs: 25,
              testSummary: { total: 3, passed: 3, failed: 0 },
              completedAt: '2026-12-12T10:00:02.000Z',
            },
          ],
          nextCursor: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (parsed.pathname.endsWith('/submissions/invalid-summary')) {
      return new Response(
        JSON.stringify({
          ...validSubmission,
          status: 'FAILED',
          testSummary: { total: 2, passed: 2, failed: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        ...fixture,
        status: 429,
        title: 'Too Many Requests',
        detail: 'Submission rate limit exceeded.',
      }),
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'content-type': 'application/problem+json' },
      },
    );
  });

  const page = await client.listSubmissions({
    limit: 10,
    exerciseId: 'go-basics-sum',
    status: 'PASSED',
  });
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].status, 'PASSED');
  assert.equal(page.items[0].testSummary.passed, 3);

  await assert.rejects(client.getSubmission('invalid-summary'), TypeError);
  await assert.rejects(client.getSubmission('../secret'), TypeError);
  await assert.rejects(client.getSubmission('rate-limited'), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 429);
    const view = describeSubmissionError(error);
    assert.equal(view.kind, 'rate-limited');
    assert.equal(view.message, 'Submission rate limit exceeded.');
    return true;
  });
});

test('describeSubmissionError maps Problem Details statuses and service handles polling transitions', async () => {
  const unauthenticated = describeSubmissionError(
    new ApiError(401, { type: 'about:blank', title: 'Unauthorized', status: 401 }),
  );
  assert.equal(unauthenticated.kind, 'unauthenticated');
  assert.equal(unauthenticated.loginHref, '/login/');

  const conflict = describeSubmissionError(
    new ApiError(409, {
      type: 'about:blank',
      title: 'Conflict',
      status: 409,
      detail: 'Idempotency key reused with different payload.',
    }),
  );
  assert.equal(conflict.kind, 'conflict');
  assert.equal(conflict.message, 'Idempotency key reused with different payload.');

  const service = createSubmissionService({
    createSubmission: async () => validSubmission,
    listSubmissions: async () => ({ items: [validSubmission], nextCursor: null }),
    getSubmission: async () => ({
      ...validSubmission,
      status: 'PASSED',
      exitCode: 0,
      stdout: 'PASS',
      durationMs: 14,
      testSummary: { total: 3, passed: 3, failed: 0 },
    }),
  });
  const polled = await service.pollUntilTerminal(validSubmission.submissionId, {
    initialSubmission: validSubmission,
    pollIntervalMs: 0,
    maxPolls: 2,
  });
  assert.equal(polled.timedOut, false);
  assert.equal(polled.submission.status, 'PASSED');
});

test('submissions client parses canonical API responses using id and validates limits bounds', async () => {
  const { submissionId: canonicalId, ...restSubmission } = validSubmission;
  const apiShapeSubmission = { ...restSubmission, id: canonicalId };

  const client = createApiClient('https://api.example.test/api/v1/', async (url, options) => {
    const pathname = new URL(String(url)).pathname;
    if (pathname.endsWith('/submissions') && options.method === 'POST') {
      return new Response(JSON.stringify(apiShapeSubmission), { status: 201 });
    }
    if (pathname.endsWith('/submissions') && options.method === 'GET') {
      return new Response(JSON.stringify({ items: [apiShapeSubmission], limit: 20, offset: 0 }), {
        status: 200,
      });
    }
    return new Response(JSON.stringify(apiShapeSubmission), { status: 200 });
  });

  const exercise = GO_PRACTICE_EXERCISES[0];
  const baseInput = buildSubmissionInput(exercise, exercise.starterSolutionContent);
  const created = await client.createSubmission(baseInput);
  assert.equal(created.submissionId, canonicalId);

  const page = await client.listSubmissions({ limit: 10 });
  assert.equal(page.items[0].submissionId, canonicalId);

  const fetched = await client.getSubmission(canonicalId);
  assert.equal(fetched.submissionId, canonicalId);

  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      limits: { ...DEFAULT_SUBMISSION_LIMITS, timeoutMs: 500 },
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      limits: { ...DEFAULT_SUBMISSION_LIMITS, memoryMb: 4096 },
    }),
    TypeError,
  );
});
