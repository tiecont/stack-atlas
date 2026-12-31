import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, DEFAULT_SUBMISSION_LIMITS, createApiClient } from '../../lib/api/client.ts';
import {
  ALL_PRACTICE_EXERCISES,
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

test('createSubmission sends catalog payload without client graderSpec/limits and propagates trace headers', async () => {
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
  assert.ok(requests[0].headers.get('X-Request-Id'));
  assert.match(requests[0].headers.get('traceparent'), /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  assert.equal(requests[0].body.runtime, 'go');
  assert.equal(requests[0].body.graderSpec, undefined);
  assert.equal(requests[0].body.limits, undefined);
  assert.deepEqual(
    requests[0].body.sourceFiles.map((file) => file.path),
    ['go.mod', 'solution.go'],
  );

  // Optional client graderSpec & limits remain supported when explicitly supplied
  const compatInput = buildSubmissionInput(exercise, exercise.starterSolutionContent, {
    includeClientGrader: true,
  });
  await client.createSubmission(compatInput);
  assert.equal(requests[1].body.graderSpec.mode, 'go_test');
  assert.deepEqual(requests[1].body.limits, DEFAULT_SUBMISSION_LIMITS);
});

test('createSubmission supports python/javascript/sql runtimes and enforces 262_144 maxOutputBytes and test filename rejection', async () => {
  let called = false;
  const client = createApiClient('https://api.example.test/api/v1/', async (_url, options) => {
    called = true;
    const body = JSON.parse(String(options.body));
    return new Response(JSON.stringify({ ...validSubmission, runtime: body.runtime }), {
      status: 201,
    });
  });

  const pyExercise = ALL_PRACTICE_EXERCISES.find((item) => item.runtime === 'python');
  const pyRes = await client.createSubmission(
    buildSubmissionInput(pyExercise, pyExercise.starterSolutionContent),
  );
  assert.equal(pyRes.runtime, 'python');

  called = false;
  const exercise = GO_PRACTICE_EXERCISES[0];
  const baseInput = buildSubmissionInput(exercise, exercise.starterSolutionContent, {
    includeClientGrader: true,
  });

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
      sourceFiles: [{ path: 'hack_test.go', content: 'package practice' }],
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      graderSpec: {
        ...baseInput.graderSpec,
        mode: 'python_unittest',
      },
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
    client.createSubmission({
      ...baseInput,
      limits: { ...DEFAULT_SUBMISSION_LIMITS, maxOutputBytes: 262_145 },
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
  assert.equal(
    client.getSubmissionEventsUrl('sub-123'),
    'https://api.example.test/api/v1/submissions/sub-123/events',
  );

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
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      sourceFiles: [{ path: 'assertions.json', content: '{}' }],
    }),
    TypeError,
  );
  await assert.rejects(
    client.createSubmission({
      ...baseInput,
      sourceFiles: [{ path: 'seed.sql', content: 'INSERT INTO x VALUES (1);' }],
    }),
    TypeError,
  );
});

test('API client resolves SSO authorize URLs, normalizes OCSF audit events, checkpoints, and Open Badges 3.0 endpoints', async () => {
  const seen = [];
  const client = createApiClient('https://api.example.test/api/v1/', async (url, options) => {
    const parsed = new URL(String(url));
    seen.push({
      method: options.method,
      pathname: parsed.pathname,
      search: parsed.search,
      body: options.body ? JSON.parse(String(options.body)) : null,
    });
    if (parsed.pathname.endsWith('/audit-events')) {
      return new Response(
        JSON.stringify({
          format: 'ocsf',
          items: [
            {
              class_uid: 3001,
              activity_name: 'sso.updated',
              time: Date.parse('2026-12-30T12:00:00.000Z'),
              status: 'Success',
              actor: { user: { uid: 'acc-1', email_addr: 'admin@acme.test' } },
              metadata: { uid: 'evt-ocsf-1', integrity: { row_hash: 'deadbeef12345678' } },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (parsed.pathname.endsWith('/learning/checkpoints')) {
      return new Response(
        JSON.stringify({
          articleSlug: 'articles/golang/types-zero-values',
          title: 'Go Zero Values',
          passThreshold: 1,
          questions: [],
        }),
        { status: 200 },
      );
    }
    if (parsed.pathname.endsWith('/learning/checkpoints/attempt')) {
      return new Response(
        JSON.stringify({ passed: true, score: 100, totalQuestions: 1, correctCount: 1 }),
        { status: 200 },
      );
    }
    if (parsed.pathname.endsWith('/learning/certificates')) {
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    }
    if (parsed.pathname.endsWith('/learning/certificates/claim')) {
      return new Response(
        JSON.stringify({
          id: 'cert-1',
          credentialType: 'PATH_MASTERY',
          subjectSlug: 'golang-backend',
          keyId: 'kid-1',
          issuedAt: '2026-12-30T00:00:00.000Z',
        }),
        { status: 201 },
      );
    }
    if (parsed.pathname.endsWith('/credentials/cert-1/verify')) {
      return new Response(
        JSON.stringify({
          certificateId: 'cert-1',
          valid: true,
          signatureValid: true,
          revoked: false,
          status: 'VALID',
          credentialType: 'PATH_MASTERY',
          subjectSlug: 'golang-backend',
          issuerDid: 'did:web:stack-atlas.local',
          keyId: 'kid-1',
          issuedAt: '2026-12-30T00:00:00.000Z',
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  assert.equal(
    client.resolveApiEndpointUrl('/api/v1/auth/sso/org-1/authorize'),
    'https://api.example.test/api/v1/auth/sso/org-1/authorize?mode=redirect',
  );
  assert.throws(() => client.resolveApiEndpointUrl('javascript:alert(1)'), TypeError);

  const ocsfEvents = await client.listAuditEvents('org-1', { format: 'ocsf' });
  assert.equal(ocsfEvents[0].id, 'evt-ocsf-1');
  assert.equal(ocsfEvents[0].action, 'sso.updated');
  assert.equal(ocsfEvents[0].actorEmail, 'admin@acme.test');
  assert.equal(ocsfEvents[0].createdAt, '2026-12-30T12:00:00.000Z');
  assert.equal(ocsfEvents[0].rowHash, 'deadbeef12345678');

  await client.getArticleCheckpoint('articles/golang/types-zero-values');
  await client.submitCheckpointAttempt('articles/golang/types-zero-values', { q1: 0 });
  await client.recordLearningEvidence({
    articleSlug: 'articles/golang/types-zero-values',
    evidenceType: 'READ',
    score: 100,
  });
  await client.listCertificates();
  const claimed = await client.claimCertificate({
    credentialType: 'PATH_MASTERY',
    subjectSlug: 'golang-backend',
  });
  assert.equal(claimed.id, 'cert-1');
  const verified = await client.verifyCertificate('cert-1');
  assert.equal(verified.signatureValid, true);

  const checkpointReq = seen.find((r) => r.pathname.endsWith('/learning/checkpoints'));
  assert.equal(checkpointReq.search, '?slug=articles%2Fgolang%2Ftypes-zero-values');
  const attemptReq = seen.find((r) => r.pathname.endsWith('/learning/checkpoints/attempt'));
  assert.deepEqual(attemptReq.body, {
    slug: 'articles/golang/types-zero-values',
    answers: { q1: 0 },
  });
  const evidenceReq = seen.find((r) => r.pathname.endsWith('/learning/evidence'));
  assert.equal(evidenceReq.body.score, 1);
});

test('parseSubmission preserves sourceFiles for Replay/Diff and runPlayground posts to playground/run with 16 KiB stdin guard', async () => {
  let capturedBody = null;
  const client = createApiClient('https://api.example.test/api/v1/', async (url, options) => {
    const pathname = new URL(String(url)).pathname;
    if (pathname.endsWith('/playground/run') && options.method === 'POST') {
      capturedBody = JSON.parse(String(options.body));
      return new Response(
        JSON.stringify({
          ...validSubmission,
          executionMode: 'scratchpad',
          status: 'PASSED',
          exitCode: 0,
          stdout: 'sum=6\n',
          sourceFiles: capturedBody.sourceFiles,
        }),
        { status: 201 },
      );
    }
    return new Response(JSON.stringify({ items: [], unreadCount: 0 }), { status: 200 });
  });

  const run = await client.runPlayground(
    {
      runtime: 'python',
      sourceFiles: [{ path: 'solution.py', content: 'print("sum=6")\n' }],
      stdin: '1 2 3\n',
      exerciseId: 'py-rate-window',
    },
    { idempotencyKey: 'play-key-1' },
  );
  assert.equal(run.executionMode, 'scratchpad');
  assert.equal(run.stdout, 'sum=6\n');
  assert.deepEqual(run.sourceFiles, [{ path: 'solution.py', content: 'print("sum=6")\n' }]);
  assert.equal(capturedBody.stdin, '1 2 3\n');
  assert.equal('exerciseVersion' in capturedBody, false);

  // P1-7: completeReview forwards active-recall answers map when provided
  let capturedReviewBody = null;
  const reviewClient = createApiClient(
    'https://api.example.test/api/v1/',
    async (_url, options) => {
      capturedReviewBody = JSON.parse(String(options.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  );
  await reviewClient.completeReview('rev-42', 3, { q1: 2, q2: 0 });
  assert.deepEqual(capturedReviewBody, { rating: 3, answers: { q1: 2, q2: 0 } });

  // Reject oversized stdin (> 16 KiB) and forbidden learner test filenames
  await assert.rejects(
    client.runPlayground({
      runtime: 'python',
      sourceFiles: [{ path: 'solution.py', content: 'pass' }],
      stdin: 'x'.repeat(16_385),
    }),
    TypeError,
  );
  await assert.rejects(
    client.runPlayground({
      runtime: 'sql',
      sourceFiles: [{ path: 'schema.sql', content: 'CREATE TABLE t(x INT);' }],
    }),
    TypeError,
  );
});
