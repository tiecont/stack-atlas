import { ApiError, normalizeProblem } from './problem-details';

export { ApiError } from './problem-details';
export type { ProblemDetails } from './problem-details';

export const SUBMISSION_ACTIVE_STATUSES = ['DRAFT', 'QUEUED', 'RUNNING'] as const;
export const SUBMISSION_TERMINAL_STATUSES = [
  'PASSED',
  'FAILED',
  'COMPILE_ERROR',
  'RUNTIME_ERROR',
  'TIMEOUT',
  'SYSTEM_ERROR',
] as const;
export const SUBMISSION_STATUSES = [
  ...SUBMISSION_ACTIVE_STATUSES,
  ...SUBMISSION_TERMINAL_STATUSES,
] as const;

export type SubmissionRuntime = 'go';
export type SubmissionGraderMode = 'go_test';
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export type SubmissionTerminalStatus = (typeof SUBMISSION_TERMINAL_STATUSES)[number];

export type SubmissionFile = {
  path: string;
  content: string;
};

export type SubmissionGraderSpec = {
  mode: SubmissionGraderMode;
  entryPackage: string;
  testFiles: SubmissionFile[];
};

export type SubmissionTestSummary = {
  total: number;
  passed: number;
  failed: number;
};

export type SubmissionLimits = {
  timeoutMs: number;
  memoryMb: number;
  cpuMillicores: number;
  pidsLimit: number;
  maxOutputBytes: number;
};

export const DEFAULT_SUBMISSION_LIMITS: Readonly<SubmissionLimits> = Object.freeze({
  timeoutMs: 15_000,
  memoryMb: 256,
  cpuMillicores: 1_000,
  pidsLimit: 64,
  maxOutputBytes: 65_536,
});

export type CreateSubmissionInput = {
  exerciseId: string;
  exerciseVersion: string;
  runtime: SubmissionRuntime;
  sourceFiles: SubmissionFile[];
  graderSpec: SubmissionGraderSpec;
  limits?: SubmissionLimits;
};

export type CreateSubmissionOptions = {
  idempotencyKey?: string;
  signal?: AbortSignal;
};

export type ListSubmissionsInput = {
  exerciseId?: string;
  status?: SubmissionStatus;
  cursor?: string;
  limit?: number;
};

export type Submission = {
  submissionId: string;
  executionId: string | null;
  exerciseId: string;
  exerciseVersion: string;
  runtime: SubmissionRuntime;
  status: SubmissionStatus;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  durationMs: number | null;
  testSummary: SubmissionTestSummary | null;
  createdAt: string;
  updatedAt: string | null;
  completedAt: string | null;
};

export type SubmissionListPage = {
  items: Submission[];
  nextCursor: string | null;
};

const MAX_FILES_PER_BUCKET = 32;
const MAX_FILE_PATH_LENGTH = 255;
const MAX_FILE_CONTENT_BYTES = 262_144;
const MAX_EXERCISE_ID_LENGTH = 128;
const MAX_EXERCISE_VERSION_LENGTH = 64;
const MAX_ENTRY_PACKAGE_LENGTH = 255;
const MAX_SUBMISSION_ID_LENGTH = 128;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const CONTROL_OR_WHITESPACE_PATTERN = /[\u0000-\u0020\u007f]/;
const utf8Encoder = new TextEncoder();

export function isTerminalSubmissionStatus(status: SubmissionStatus): boolean {
  return (SUBMISSION_TERMINAL_STATUSES as readonly string[]).includes(status);
}

type RequestOptions = Omit<RequestInit, 'body' | 'method'> & {
  method?: string;
  body?: unknown;
};

export function createApiClient(baseUrl: string, fetchImpl: typeof fetch = fetch) {
  if (!baseUrl.trim()) throw new TypeError('An API base URL is required.');
  const base = new URL(baseUrl);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    throw new TypeError('The API base URL must use HTTP or HTTPS and cannot contain credentials.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  async function request(requestPath: string, options: RequestOptions = {}): Promise<unknown> {
    if (typeof requestPath !== 'string' || requestPath.startsWith('//')) {
      throw new TypeError('API paths must be relative to the configured base URL.');
    }
    const url = new URL(requestPath.replace(/^\/+/, ''), base);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) {
      throw new TypeError('API paths cannot escape the configured base URL.');
    }

    const headers = new Headers(options.headers);
    if (!headers.has('Accept')) headers.set('Accept', 'application/json, application/problem+json');
    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    const response = await fetchImpl(url, {
      ...options,
      method: options.method || 'GET',
      headers,
      body,
      credentials: options.credentials ?? 'include',
    });
    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      let payload: unknown;
      if (contentType.toLowerCase().includes('application/problem+json')) {
        try {
          payload = await response.json();
        } catch {
          payload = undefined;
        }
      }
      throw new ApiError(
        response.status,
        normalizeProblem(payload, response.status, response.statusText),
      );
    }
    if (response.status === 204) return null;
    const payload: unknown = await response.json();
    return payload;
  }

  async function createSubmission(
    input: CreateSubmissionInput,
    options: CreateSubmissionOptions = {},
  ): Promise<Submission> {
    const validatedBody = validateCreateSubmissionInput(input);
    const headers: Record<string, string> = {};
    if (options.idempotencyKey !== undefined) {
      headers['Idempotency-Key'] = validateBoundedIdentifier(
        options.idempotencyKey,
        'idempotencyKey',
        MAX_SUBMISSION_ID_LENGTH,
      );
    }
    const payload = await request('submissions', {
      method: 'POST',
      body: validatedBody,
      headers,
      signal: options.signal,
    });
    return parseSubmission(payload);
  }

  async function listSubmissions(
    input: ListSubmissionsInput = {},
    options: { signal?: AbortSignal } = {},
  ): Promise<SubmissionListPage> {
    const params = new URLSearchParams();
    if (input.limit !== undefined) {
      if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
        throw new TypeError('limit must be an integer between 1 and 100.');
      }
      params.set('limit', String(input.limit));
    }
    if (input.exerciseId !== undefined) {
      params.set(
        'exerciseId',
        validateBoundedIdentifier(input.exerciseId, 'exerciseId', MAX_EXERCISE_ID_LENGTH),
      );
    }
    if (input.status !== undefined) {
      params.set('status', parseSubmissionStatus(input.status));
    }
    if (input.cursor !== undefined) {
      if (typeof input.cursor !== 'string' || !input.cursor.trim() || input.cursor.length > 512) {
        throw new TypeError('cursor must be a non-empty string of at most 512 characters.');
      }
      params.set('cursor', input.cursor);
    }
    const query = params.toString();
    const payload = await request(query ? `submissions?${query}` : 'submissions', {
      method: 'GET',
      signal: options.signal,
    });
    return parseSubmissionListPage(payload);
  }

  async function getSubmission(
    submissionId: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<Submission> {
    const validatedId = validateSubmissionId(submissionId);
    const payload = await request(`submissions/${encodeURIComponent(validatedId)}`, {
      method: 'GET',
      signal: options.signal,
    });
    return parseSubmission(payload);
  }

  return Object.freeze({
    request,
    get: (requestPath: string, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'GET' }),
    post: (requestPath: string, body?: unknown, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'POST', body }),
    put: (requestPath: string, body?: unknown, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'PUT', body }),
    delete: (requestPath: string, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'DELETE' }),
    createSubmission,
    listSubmissions,
    getSubmission,
  });
}

function validateSubmissionId(value: unknown): string {
  const id = validateBoundedIdentifier(value, 'submissionId', MAX_SUBMISSION_ID_LENGTH);
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new TypeError('submissionId cannot contain path separators or traversal segments.');
  }
  return id;
}

const SUBMISSION_LIMIT_BOUNDS = Object.freeze({
  timeoutMs: [1_000, 30_000],
  memoryMb: [64, 1_024],
  cpuMillicores: [100, 2_000],
  pidsLimit: [8, 128],
  maxOutputBytes: [1_024, 1_048_576],
} as const);

function validateSubmissionLimits(value: unknown): SubmissionLimits {
  if (!isRecord(value)) {
    throw new TypeError('limits must be an object.');
  }
  const validated = {} as Record<keyof SubmissionLimits, number>;
  for (const [key, [min, max]] of Object.entries(SUBMISSION_LIMIT_BOUNDS) as Array<
    [keyof SubmissionLimits, readonly [number, number]]
  >) {
    const raw = value[key];
    if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < min || raw > max) {
      throw new TypeError(`limits.${key} must be an integer between ${min} and ${max}.`);
    }
    validated[key] = raw;
  }
  return validated;
}

function validateCreateSubmissionInput(
  input: CreateSubmissionInput,
): CreateSubmissionInput & { limits: SubmissionLimits } {
  if (!isRecord(input)) {
    throw new TypeError('Submission payload must be an object.');
  }
  const exerciseId = validateBoundedIdentifier(
    input.exerciseId,
    'exerciseId',
    MAX_EXERCISE_ID_LENGTH,
  );
  const exerciseVersion = validateBoundedIdentifier(
    input.exerciseVersion,
    'exerciseVersion',
    MAX_EXERCISE_VERSION_LENGTH,
  );
  if (input.runtime !== 'go') {
    throw new TypeError('runtime must be "go".');
  }
  const sourceFiles = validateSubmissionFiles(input.sourceFiles, 'sourceFiles');
  const graderSpec = validateGraderSpec(input.graderSpec, sourceFiles);
  const limits = validateSubmissionLimits(input.limits ?? DEFAULT_SUBMISSION_LIMITS);

  return {
    exerciseId,
    exerciseVersion,
    runtime: 'go',
    sourceFiles,
    graderSpec,
    limits,
  };
}

function validateSubmissionFiles(value: unknown, field: string): SubmissionFile[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_FILES_PER_BUCKET) {
    throw new TypeError(`${field} must contain 1 to ${MAX_FILES_PER_BUCKET} files.`);
  }
  const seenPaths = new Set<string>();
  return value.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new TypeError(`${field}[${index}] must be an object.`);
    }
    const filePath = entry['path'];
    if (typeof filePath !== 'string' || !isSafeRelativeSubmissionPath(filePath)) {
      throw new TypeError(`${field}[${index}].path must be a safe relative POSIX path.`);
    }
    if (seenPaths.has(filePath)) {
      throw new TypeError(`${field}[${index}].path must be unique.`);
    }
    seenPaths.add(filePath);

    const content = entry['content'];
    if (typeof content !== 'string') {
      throw new TypeError(`${field}[${index}].content must be a string.`);
    }
    if (utf8Encoder.encode(content).length > MAX_FILE_CONTENT_BYTES) {
      throw new TypeError(
        `${field}[${index}].content must not exceed ${MAX_FILE_CONTENT_BYTES} UTF-8 bytes.`,
      );
    }
    return { path: filePath, content };
  });
}

function validateGraderSpec(
  value: unknown,
  sourceFiles: readonly SubmissionFile[],
): SubmissionGraderSpec {
  if (!isRecord(value)) {
    throw new TypeError('graderSpec must be an object.');
  }
  if (value['mode'] !== 'go_test') {
    throw new TypeError('graderSpec.mode must be "go_test".');
  }
  const entryPackage = validateBoundedIdentifier(
    value['entryPackage'],
    'graderSpec.entryPackage',
    MAX_ENTRY_PACKAGE_LENGTH,
  );
  if (
    entryPackage.startsWith('/') ||
    entryPackage.startsWith('-') ||
    entryPackage.includes('\\') ||
    entryPackage.includes(':') ||
    entryPackage.split('/').includes('..')
  ) {
    throw new TypeError('graderSpec.entryPackage must be a safe relative Go package selector.');
  }
  const testFiles = validateSubmissionFiles(value['testFiles'], 'graderSpec.testFiles');
  const sourcePaths = new Set(sourceFiles.map((file) => file.path));
  for (const [index, file] of testFiles.entries()) {
    if (sourcePaths.has(file.path)) {
      throw new TypeError(`graderSpec.testFiles[${index}].path must not collide with sourceFiles.`);
    }
  }
  return {
    mode: 'go_test',
    entryPackage,
    testFiles,
  };
}

function isSafeRelativeSubmissionPath(value: string): boolean {
  if (
    value.length === 0 ||
    value.length > MAX_FILE_PATH_LENGTH ||
    CONTROL_CHAR_PATTERN.test(value) ||
    value.startsWith('/') ||
    value.endsWith('/') ||
    value.includes('\\') ||
    value.includes(':')
  ) {
    return false;
  }
  return value
    .split('/')
    .every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

export function parseSubmission(value: unknown): Submission {
  if (!isRecord(value)) {
    throw new TypeError('Submission response must be an object.');
  }
  const rawSubmissionId = value['submissionId'] ?? value['id'];
  const submissionId = validateBoundedIdentifier(
    rawSubmissionId,
    'submission.submissionId',
    MAX_SUBMISSION_ID_LENGTH,
  );
  const executionId =
    value['executionId'] === undefined || value['executionId'] === null
      ? null
      : validateBoundedIdentifier(
          value['executionId'],
          'submission.executionId',
          MAX_SUBMISSION_ID_LENGTH,
        );
  const exerciseId = validateBoundedIdentifier(
    value['exerciseId'],
    'submission.exerciseId',
    MAX_EXERCISE_ID_LENGTH,
  );
  const exerciseVersion = validateBoundedIdentifier(
    value['exerciseVersion'],
    'submission.exerciseVersion',
    MAX_EXERCISE_VERSION_LENGTH,
  );
  if (value['runtime'] !== 'go') {
    throw new TypeError('submission.runtime must be "go".');
  }
  const status = parseSubmissionStatus(value['status']);
  const exitCode =
    value['exitCode'] === undefined || value['exitCode'] === null
      ? null
      : safeInteger(value['exitCode'], 'submission.exitCode');
  const stdout =
    value['stdout'] === undefined || value['stdout'] === null
      ? ''
      : requireStringField(value['stdout'], 'submission.stdout');
  const stderr =
    value['stderr'] === undefined || value['stderr'] === null
      ? ''
      : requireStringField(value['stderr'], 'submission.stderr');
  const stdoutTruncated =
    value['stdoutTruncated'] === undefined
      ? false
      : requireBooleanField(value['stdoutTruncated'], 'submission.stdoutTruncated');
  const stderrTruncated =
    value['stderrTruncated'] === undefined
      ? false
      : requireBooleanField(value['stderrTruncated'], 'submission.stderrTruncated');
  const durationMs =
    value['durationMs'] === undefined || value['durationMs'] === null
      ? null
      : nonNegativeInteger(value['durationMs'], 'submission.durationMs');
  const testSummary =
    value['testSummary'] === undefined || value['testSummary'] === null
      ? null
      : parseTestSummary(value['testSummary']);
  const createdAt = parseIsoDateField(value['createdAt'], 'submission.createdAt');
  const updatedAt =
    value['updatedAt'] === undefined || value['updatedAt'] === null
      ? null
      : parseIsoDateField(value['updatedAt'], 'submission.updatedAt');
  const completedAt =
    value['completedAt'] === undefined || value['completedAt'] === null
      ? null
      : parseIsoDateField(value['completedAt'], 'submission.completedAt');

  return {
    submissionId,
    executionId,
    exerciseId,
    exerciseVersion,
    runtime: 'go',
    status,
    exitCode,
    stdout,
    stderr,
    stdoutTruncated,
    stderrTruncated,
    durationMs,
    testSummary,
    createdAt,
    updatedAt,
    completedAt,
  };
}

export function parseSubmissionListPage(value: unknown): SubmissionListPage {
  if (!isRecord(value) || !Array.isArray(value['items'])) {
    throw new TypeError('Submission list response must include an items array.');
  }
  const rawNextCursor = value['nextCursor'];
  let nextCursor: string | null = null;
  if (rawNextCursor !== undefined && rawNextCursor !== null) {
    if (typeof rawNextCursor !== 'string' || !rawNextCursor.trim()) {
      throw new TypeError('submission list nextCursor must be a non-empty string or null.');
    }
    nextCursor = rawNextCursor;
  }
  return {
    items: value['items'].map(parseSubmission),
    nextCursor,
  };
}

function parseSubmissionStatus(value: unknown): SubmissionStatus {
  if (typeof value === 'string' && (SUBMISSION_STATUSES as readonly string[]).includes(value)) {
    return value as SubmissionStatus;
  }
  throw new TypeError(`submission.status must be one of ${SUBMISSION_STATUSES.join(', ')}.`);
}

function parseTestSummary(value: unknown): SubmissionTestSummary {
  if (!isRecord(value)) {
    throw new TypeError('submission.testSummary must be an object.');
  }
  const total = nonNegativeInteger(value['total'], 'submission.testSummary.total');
  const passed = nonNegativeInteger(value['passed'], 'submission.testSummary.passed');
  const failed = nonNegativeInteger(value['failed'], 'submission.testSummary.failed');
  if (passed + failed > total) {
    throw new TypeError('submission.testSummary passed + failed must not exceed total.');
  }
  return { total, passed, failed };
}

function validateBoundedIdentifier(value: unknown, field: string, maxLength: number): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maxLength ||
    CONTROL_OR_WHITESPACE_PATTERN.test(value)
  ) {
    throw new TypeError(
      `${field} must be a non-empty string of at most ${maxLength} characters without whitespace or control characters.`,
    );
  }
  return value;
}

function requireStringField(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new TypeError(`${field} must be a string.`);
  return value;
}

function requireBooleanField(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new TypeError(`${field} must be a boolean.`);
  return value;
}

function safeInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError(`${field} must be a safe integer.`);
  }
  return value;
}

function nonNegativeInteger(value: unknown, field: string): number {
  const integer = safeInteger(value, field);
  if (integer < 0) throw new TypeError(`${field} must be a non-negative integer.`);
  return integer;
}

function parseIsoDateField(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || !Number.isFinite(Date.parse(value))) {
    throw new TypeError(`${field} must be a valid ISO date string.`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const api = createApiClient(
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1/',
);
