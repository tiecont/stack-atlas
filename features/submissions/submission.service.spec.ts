import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, type Submission } from '@/lib/api/client';
import {
  createSubmissionService,
  generateIdempotencyKey,
  type SubmissionApiTransport,
} from './submission.service';

const baseSubmission: Submission = {
  submissionId: '00000000-0000-4000-8000-000000000101',
  executionId: null,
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

test('submission service polls QUEUED -> RUNNING -> PASSED and stops at terminal status', async () => {
  const sequence: Submission[] = [
    { ...baseSubmission, status: 'RUNNING', executionId: '00000000-0000-4000-8000-000000000201' },
    {
      ...baseSubmission,
      status: 'PASSED',
      executionId: '00000000-0000-4000-8000-000000000201',
      exitCode: 0,
      stdout: 'ok  \tstackatlas.local/practice\t0.012s\n',
      stderr: '',
      durationMs: 48,
      testSummary: { total: 3, passed: 3, failed: 0 },
      completedAt: '2026-12-12T10:00:02.000Z',
    },
  ];
  let pollCalls = 0;
  const observedStatuses: string[] = [];

  const transport: SubmissionApiTransport = {
    createSubmission: async () => baseSubmission,
    listSubmissions: async () => ({ items: [baseSubmission], nextCursor: null }),
    getSubmission: async () => {
      const next = sequence[pollCalls];
      pollCalls += 1;
      if (!next) throw new Error('Unexpected extra poll');
      return next;
    },
  };

  const service = createSubmissionService(transport);
  const result = await service.pollUntilTerminal(baseSubmission.submissionId, {
    initialSubmission: baseSubmission,
    pollIntervalMs: 0,
    maxPolls: 5,
    onUpdate: (item) => observedStatuses.push(item.status),
  });

  assert.equal(result.timedOut, false);
  assert.equal(result.attempts, 2);
  assert.equal(result.submission.status, 'PASSED');
  assert.deepEqual(observedStatuses, ['QUEUED', 'RUNNING', 'PASSED']);
});

test('submission service stops at maxPolls with timedOut=true when execution stays active', async () => {
  const transport: SubmissionApiTransport = {
    createSubmission: async () => baseSubmission,
    listSubmissions: async () => ({ items: [], nextCursor: null }),
    getSubmission: async () => ({ ...baseSubmission, status: 'RUNNING' }),
  };

  const result = await createSubmissionService(transport).pollUntilTerminal(
    baseSubmission.submissionId,
    {
      initialSubmission: baseSubmission,
      pollIntervalMs: 0,
      maxPolls: 3,
    },
  );

  assert.equal(result.timedOut, true);
  assert.equal(result.attempts, 3);
  assert.equal(result.submission.status, 'RUNNING');
});

test('submission service cancels polling cleanly when AbortSignal fires and surfaces API errors', async () => {
  const controller = new AbortController();
  controller.abort();

  const transport: SubmissionApiTransport = {
    createSubmission: async () => {
      throw new ApiError(401, { type: 'about:blank', title: 'Unauthorized', status: 401 });
    },
    listSubmissions: async () => ({ items: [], nextCursor: null }),
    getSubmission: async () => baseSubmission,
  };

  const service = createSubmissionService(transport);
  await assert.rejects(
    service.pollUntilTerminal(baseSubmission.submissionId, {
      initialSubmission: baseSubmission,
      pollIntervalMs: 50,
      signal: controller.signal,
    }),
    (error: unknown) => error instanceof Error && error.name === 'AbortError',
  );

  const keyA = generateIdempotencyKey();
  const keyB = generateIdempotencyKey();
  assert.match(keyA, /^[0-9a-f-]{36}$/i);
  assert.notEqual(keyA, keyB);
});
