import { ApiError, normalizeProblem } from './problem-details';
import type {
  AccountContext,
  AccountInvitation,
  AccountPreferences,
  AccountProfile,
  AccountSecurityEvent,
  AccountSessionSummary,
  AdminCheckpointRecord,
  AdminContentMetricsSummary,
  AdminExecutionDlqItem,
  AdminExecutionQueueSummary,
  AdminExerciseDryRunResult,
  AdminExerciseRecord,
  AdminOrganizationPlanUpdateResult,
  AdminOrganizationSummary,
  AdminPathRecord,
  AdminUserSummary,
  AiHintRequest,
  AiHintResponse,
  AiReviewRequest,
  AiReviewResponse,
  ApiKeyCreated,
  ApiKeySummary,
  ArticleCheckpoint,
  AuditEventRecord,
  BookmarkItem,
  BookmarkTargetType,
  CatalogExercise,
  CertificateVerificationResult,
  CheckpointAttemptResult,
  ClaimCertificateInput,
  ContentRedirectResolution,
  ContentRevisionDiff,
  CredentialEligibilityResponse,
  CredentialsJwks,
  CredentialType,
  DueReviewItem,
  LabChallengeResponse,
  LearnerActivityHeatmap,
  LearnerDashboardProjection,
  LearningEvidenceType,
  LearningProgressSummary,
  MfaSetupResult,
  NotificationItem,
  OrgAnalyticsOverview,
  OrgBillingSummary,
  OrganizationSummary,
  OrgMember,
  PathEnrollment,
  ReviewRating,
  ScimTokenCreated,
  ScimTokenSummary,
  SkillCertificateSummary,
  SsoDiscoveryResult,
  SsoProviderConfig,
  StudyNoteItem,
  SubscriptionPlan,
  TeamSummary,
  UpdateAccountPreferencesInput,
  UpdateAccountProfileInput,
  UpdateOrgGovernanceInput,
  UpsertAdminCheckpointInput,
  UpsertAdminExerciseInput,
  UpsertAdminPathInput,
  VerifyLabInput,
  VerifyLabResult,
  WorkspaceSummary,
} from './enterprise-types';

export { ApiError } from './problem-details';
export type { ProblemDetails } from './problem-details';
export * from './enterprise-types';

export const SUBMISSION_RUNTIMES = ['go', 'python', 'javascript', 'sql'] as const;
export const SUBMISSION_GRADER_MODES = [
  'go_test',
  'python_unittest',
  'node_test',
  'sql_assert',
] as const;

export const RUNTIME_TO_GRADER_MODE: Readonly<Record<SubmissionRuntime, SubmissionGraderMode>> =
  Object.freeze({
    go: 'go_test',
    python: 'python_unittest',
    javascript: 'node_test',
    sql: 'sql_assert',
  });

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

export type SubmissionRuntime = (typeof SUBMISSION_RUNTIMES)[number];
export type SubmissionGraderMode = (typeof SUBMISSION_GRADER_MODES)[number];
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

export type SubmissionExecutionMode = 'graded' | 'scratchpad';

export type CreateSubmissionInput = {
  exerciseId: string;
  exerciseVersion: string;
  runtime: SubmissionRuntime;
  sourceFiles: SubmissionFile[];
  graderSpec?: SubmissionGraderSpec;
  limits?: SubmissionLimits;
};

export type PlaygroundRunInput = {
  runtime: SubmissionRuntime;
  sourceFiles: SubmissionFile[];
  stdin?: string;
  exerciseId?: string;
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
  executionMode?: SubmissionExecutionMode;
  status: SubmissionStatus;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  stdoutTruncated: boolean;
  stderrTruncated: boolean;
  durationMs: number | null;
  testSummary: SubmissionTestSummary | null;
  sourceFiles?: SubmissionFile[];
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
export const MAX_PLAYGROUND_STDIN_BYTES = 16_384;
const MAX_EXERCISE_ID_LENGTH = 128;
const MAX_EXERCISE_VERSION_LENGTH = 64;
const MAX_ENTRY_PACKAGE_LENGTH = 255;
const MAX_SUBMISSION_ID_LENGTH = 128;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const CONTROL_OR_WHITESPACE_PATTERN = /[\u0000-\u0020\u007f]/;
const FORBIDDEN_LEARNER_TEST_FILE_PATTERN =
  /(?:^|\/)(?:.*_test\.go|test_.*\.py|.*_test\.py|.*\.(?:test|spec)\.(?:js|mjs|cjs)|schema\.sql|seed\.sql|tests\.sql|assertions\.json)$/i;
const utf8Encoder = new TextEncoder();

export function isTerminalSubmissionStatus(status: SubmissionStatus): boolean {
  return (SUBMISSION_TERMINAL_STATUSES as readonly string[]).includes(status);
}

export function isSubmissionRuntime(value: unknown): value is SubmissionRuntime {
  return typeof value === 'string' && (SUBMISSION_RUNTIMES as readonly string[]).includes(value);
}

export type RequestOptions = Omit<RequestInit, 'body' | 'method'> & {
  method?: string;
  body?: unknown;
  next?: {
    revalidate?: number | false;
    tags?: string[];
  };
};

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteCount; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createRequestId(): string {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const hex = randomHex(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}

export function createTraceparent(): string {
  const traceId = randomHex(16);
  const spanId = randomHex(8);
  return `00-${traceId}-${spanId}-01`;
}

export function createApiClient(baseUrl: string, fetchImpl: typeof fetch = fetch) {
  if (!baseUrl.trim()) throw new TypeError('An API base URL is required.');
  const base = new URL(baseUrl);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
    throw new TypeError('The API base URL must use HTTP or HTTPS and cannot contain credentials.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  function resolveUrl(requestPath: string): URL {
    if (typeof requestPath !== 'string' || requestPath.startsWith('//')) {
      throw new TypeError('API paths must be relative to the configured base URL.');
    }
    const url = new URL(requestPath.replace(/^\/+/, ''), base);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) {
      throw new TypeError('API paths cannot escape the configured base URL.');
    }
    return url;
  }

  /**
   * Resolves a relative API path (e.g. `/api/v1/auth/sso/:orgId/authorize`) or
   * absolute HTTP(S) URL safely against the configured API origin so browser
   * navigation targets the API host rather than the Next.js web origin.
   */
  function resolveApiEndpointUrl(targetUrl: string): string {
    const trimmed = targetUrl.trim();
    if (!trimmed || trimmed.startsWith('//')) {
      throw new TypeError('Invalid API redirect URL.');
    }
    const resolved = /^https?:\/\//i.test(trimmed)
      ? new URL(trimmed)
      : trimmed.startsWith('/')
        ? new URL(trimmed, base.origin)
        : new URL(trimmed, base);
    if (!['http:', 'https:'].includes(resolved.protocol)) {
      throw new TypeError('Redirect URL must use HTTP or HTTPS.');
    }
    if (
      /\/auth\/sso\/[^/]+\/authorize$/i.test(resolved.pathname) &&
      !resolved.searchParams.has('mode')
    ) {
      resolved.searchParams.set('mode', 'redirect');
    }
    return resolved.toString();
  }

  async function request(requestPath: string, options: RequestOptions = {}): Promise<unknown> {
    const url = resolveUrl(requestPath);
    const method = (options.method || 'GET').toUpperCase();

    const headers = new Headers(options.headers);
    if (!headers.has('Accept')) headers.set('Accept', 'application/json, application/problem+json');
    if (!headers.has('X-Request-Id')) headers.set('X-Request-Id', createRequestId());
    if (!headers.has('traceparent')) headers.set('traceparent', createTraceparent());

    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    } else if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      // Send `{}` + `application/json` on bodyless JSON mutations so CORS preflight and CSRF guards fire consistently.
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      body = '{}';
    }

    const response = await fetchImpl(url, {
      ...options,
      method,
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

  async function runPlayground(
    input: PlaygroundRunInput,
    options: CreateSubmissionOptions = {},
  ): Promise<Submission> {
    const validatedBody = validatePlaygroundRunInput(input);
    const headers: Record<string, string> = {};
    if (options.idempotencyKey !== undefined) {
      headers['Idempotency-Key'] = validateBoundedIdentifier(
        options.idempotencyKey,
        'idempotencyKey',
        MAX_SUBMISSION_ID_LENGTH,
      );
    }
    const payload = await request('playground/run', {
      method: 'POST',
      body: validatedBody,
      headers,
      signal: options.signal,
    });
    const parsed = parseSubmission(payload);
    return { ...parsed, executionMode: parsed.executionMode ?? 'scratchpad' };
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

  function getSubmissionEventsUrl(submissionId: string): string {
    const validatedId = validateSubmissionId(submissionId);
    return resolveUrl(`submissions/${encodeURIComponent(validatedId)}/events`).toString();
  }

  async function listExercises(
    filter: { runtime?: SubmissionRuntime; track?: string; difficulty?: string } = {},
    options: { signal?: AbortSignal } = {},
  ): Promise<CatalogExercise[]> {
    const params = new URLSearchParams();
    if (filter.runtime) params.set('runtime', filter.runtime);
    if (filter.track) params.set('track', filter.track);
    if (filter.difficulty) params.set('difficulty', filter.difficulty);
    const qs = params.toString();
    const payload = await request(qs ? `exercises?${qs}` : 'exercises', {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as CatalogExercise[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as CatalogExercise[];
    }
    return [];
  }

  async function getExercise(
    exerciseId: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<CatalogExercise> {
    const validatedId = validateBoundedIdentifier(exerciseId, 'exerciseId', MAX_EXERCISE_ID_LENGTH);
    return (await request(`exercises/${encodeURIComponent(validatedId)}`, {
      method: 'GET',
      signal: options.signal,
    })) as CatalogExercise;
  }

  async function getAdminContentMetrics(
    options: RequestOptions = {},
  ): Promise<AdminContentMetricsSummary> {
    return (await request('admin/content/metrics', {
      ...options,
      method: 'GET',
    })) as AdminContentMetricsSummary;
  }

  async function submitContentForReview(contentId: string): Promise<unknown> {
    return request(`admin/content/${encodeURIComponent(contentId)}/submit-for-review`, {
      method: 'POST',
    });
  }

  async function returnContentToDraft(contentId: string): Promise<unknown> {
    return request(`admin/content/${encodeURIComponent(contentId)}/return-to-draft`, {
      method: 'POST',
    });
  }

  async function reopenContentDraft(contentId: string): Promise<unknown> {
    return request(`admin/content/${encodeURIComponent(contentId)}/reopen-draft`, {
      method: 'POST',
    });
  }

  async function restoreContent(contentId: string): Promise<unknown> {
    return request(`admin/content/${encodeURIComponent(contentId)}/restore`, {
      method: 'POST',
    });
  }

  async function diffContentRevisions(
    contentId: string,
    fromRevisionId: string,
    toRevisionId: string,
  ): Promise<ContentRevisionDiff> {
    const params = new URLSearchParams({ fromRevisionId, toRevisionId });
    return (await request(`admin/content/${encodeURIComponent(contentId)}/diff?${params}`, {
      method: 'GET',
    })) as ContentRevisionDiff;
  }

  async function resolveContentRedirect(
    slug: string,
    options: RequestOptions = {},
  ): Promise<ContentRedirectResolution> {
    const params = new URLSearchParams({ slug });
    return (await request(`content/redirects/resolve?${params}`, {
      ...options,
      method: 'GET',
    })) as ContentRedirectResolution;
  }

  // LEARN-001 Learning & Competency endpoints
  async function getLearningProgress(
    options: { signal?: AbortSignal } = {},
  ): Promise<LearningProgressSummary> {
    return (await request('learning/progress', {
      method: 'GET',
      signal: options.signal,
    })) as LearningProgressSummary;
  }

  async function recordLearningEvidence(input: {
    articleSlug: string;
    evidenceType: LearningEvidenceType;
    score?: number;
    metadata?: Record<string, unknown>;
  }): Promise<unknown> {
    const normalizedScore =
      input.score === undefined
        ? undefined
        : input.score > 1
          ? Math.min(1, Math.max(0, Number((input.score / 100).toFixed(4))))
          : Math.min(1, Math.max(0, input.score));
    return request('learning/evidence', {
      method: 'POST',
      body: {
        articleSlug: input.articleSlug,
        evidenceType: input.evidenceType,
        ...(normalizedScore === undefined ? {} : { score: normalizedScore }),
        ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
      },
    });
  }

  async function getArticleCheckpoint(
    articleSlug: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<ArticleCheckpoint> {
    const params = new URLSearchParams({ slug: articleSlug });
    return (await request(`learning/checkpoints?${params.toString()}`, {
      method: 'GET',
      signal: options.signal,
    })) as ArticleCheckpoint;
  }

  async function submitCheckpointAttempt(
    articleSlug: string,
    answers: Record<string, number>,
  ): Promise<CheckpointAttemptResult> {
    return (await request('learning/checkpoints/attempt', {
      method: 'POST',
      body: { slug: articleSlug, answers },
    })) as CheckpointAttemptResult;
  }

  // Open Badges 3.0 / W3C Verifiable Skill Certificates
  async function listCertificates(
    options: { signal?: AbortSignal } = {},
  ): Promise<SkillCertificateSummary[]> {
    const payload = await request('learning/certificates', {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as SkillCertificateSummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as SkillCertificateSummary[];
    }
    return [];
  }

  async function claimCertificate(input: ClaimCertificateInput): Promise<SkillCertificateSummary> {
    return (await request('learning/certificates/claim', {
      method: 'POST',
      body: input,
    })) as SkillCertificateSummary;
  }

  async function verifyCertificate(
    certificateId: string,
    options: RequestOptions = {},
  ): Promise<CertificateVerificationResult> {
    const validatedId = validateBoundedIdentifier(certificateId, 'certificateId', 128);
    return (await request(`credentials/${encodeURIComponent(validatedId)}/verify`, {
      ...options,
      method: 'GET',
      cache: 'no-store',
    })) as CertificateVerificationResult;
  }

  async function getCredentialsJwks(options: RequestOptions = {}): Promise<CredentialsJwks> {
    return (await request('credentials/jwks.json', {
      ...options,
      method: 'GET',
    })) as CredentialsJwks;
  }

  async function revokeCertificate(
    orgId: string,
    certificateId: string,
    reason?: string,
  ): Promise<unknown> {
    return request(
      `organizations/${encodeURIComponent(orgId)}/credentials/${encodeURIComponent(certificateId)}/revoke`,
      {
        method: 'POST',
        body: reason ? { reason } : {},
      },
    );
  }

  async function listDueReviews(options: { signal?: AbortSignal } = {}): Promise<DueReviewItem[]> {
    const payload = await request('learning/reviews/due', {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as DueReviewItem[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as DueReviewItem[];
    }
    return [];
  }

  async function completeReview(
    reviewId: string,
    rating: ReviewRating,
    answers?: Record<string, number>,
  ): Promise<unknown> {
    const body: { rating: ReviewRating; answers?: Record<string, number> } = { rating };
    if (answers && Object.keys(answers).length > 0) {
      body.answers = answers;
    }
    return request(`learning/reviews/${encodeURIComponent(reviewId)}/complete`, {
      method: 'POST',
      body,
    });
  }

  async function getCredentialsEligibility(
    options: { signal?: AbortSignal } = {},
  ): Promise<CredentialEligibilityResponse> {
    const payload = await request('credentials/eligibility', {
      method: 'GET',
      signal: options.signal,
    });
    const rawItems =
      isRecord(payload) && Array.isArray(payload['items'])
        ? payload['items']
        : Array.isArray(payload)
          ? payload
          : [];
    const items = rawItems
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry) => {
        const rawReqs = Array.isArray(entry['requirements'])
          ? entry['requirements']
          : Array.isArray(entry['criteria'])
            ? entry['criteria']
            : [];
        const requirements = rawReqs
          .filter((req): req is Record<string, unknown> => isRecord(req))
          .map((req, idx) => ({
            metric:
              typeof req['metric'] === 'string'
                ? req['metric']
                : typeof req['key'] === 'string'
                  ? req['key']
                  : `req-${idx}`,
            label: typeof req['label'] === 'string' ? req['label'] : '',
            current: typeof req['current'] === 'number' ? req['current'] : 0,
            required: typeof req['required'] === 'number' ? req['required'] : 0,
            met: Boolean(req['met']),
          }));
        const subjectSlug = typeof entry['subjectSlug'] === 'string' ? entry['subjectSlug'] : '';
        const subjectTitle =
          typeof entry['subjectTitle'] === 'string' && entry['subjectTitle'].trim()
            ? entry['subjectTitle']
            : typeof entry['title'] === 'string' && entry['title'].trim()
              ? entry['title']
              : subjectSlug;
        return {
          credentialType: entry['credentialType'] as CredentialType,
          subjectSlug,
          subjectTitle,
          eligible: Boolean(entry['eligible']),
          alreadyIssued: Boolean(entry['alreadyIssued']),
          revoked: Boolean(entry['revoked']),
          certificateId: typeof entry['certificateId'] === 'string' ? entry['certificateId'] : null,
          progressPercent:
            typeof entry['progressPercent'] === 'number' ? entry['progressPercent'] : 0,
          requirements,
          summary: typeof entry['summary'] === 'string' ? entry['summary'] : undefined,
        };
      });
    return { items };
  }

  async function getLabChallenge(labId: string): Promise<LabChallengeResponse> {
    return (await request(`learning/labs/${encodeURIComponent(labId)}/challenge`, {
      method: 'GET',
    })) as LabChallengeResponse;
  }

  async function verifyLabCompletion(
    labId: string,
    input: VerifyLabInput,
  ): Promise<VerifyLabResult> {
    return (await request(`learning/labs/${encodeURIComponent(labId)}/verify`, {
      method: 'POST',
      body: input,
    })) as VerifyLabResult;
  }

  async function listEnrollments(
    options: { signal?: AbortSignal } = {},
  ): Promise<PathEnrollment[]> {
    const payload = await request('learning/enrollments', {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as PathEnrollment[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as PathEnrollment[];
    }
    return [];
  }

  async function enrollInPath(pathId: string): Promise<PathEnrollment> {
    return (await request('learning/enrollments', {
      method: 'POST',
      body: { pathId },
    })) as PathEnrollment;
  }

  // Account & Identity hardening endpoints
  async function getAccountContext(
    options: { signal?: AbortSignal } = {},
  ): Promise<AccountContext> {
    return (await request('account/context', {
      method: 'GET',
      signal: options.signal,
    })) as AccountContext;
  }

  async function setupMfa(): Promise<MfaSetupResult> {
    return (await request('account/mfa/setup', { method: 'POST' })) as MfaSetupResult;
  }

  async function verifyMfa(code: string): Promise<{ enabled: boolean }> {
    return (await request('account/mfa/verify', {
      method: 'POST',
      body: { code },
    })) as { enabled: boolean };
  }

  async function disableMfa(code: string): Promise<{ enabled: boolean }> {
    return (await request('account/mfa/disable', {
      method: 'POST',
      body: { code },
    })) as { enabled: boolean };
  }

  async function exportDsar(): Promise<Record<string, unknown>> {
    return (await request('account/dsar-export', { method: 'GET' })) as Record<string, unknown>;
  }

  async function eraseAccount(confirmation: string): Promise<unknown> {
    return request('account/erase', {
      method: 'POST',
      body: { confirmation },
    });
  }

  async function logoutAll(): Promise<unknown> {
    return request('auth/logout-all', { method: 'POST' });
  }

  async function requestPasswordReset(
    email: string,
  ): Promise<{ accepted: boolean; token?: string }> {
    return (await request('auth/password-reset/request', {
      method: 'POST',
      body: { email },
    })) as { accepted: boolean; token?: string };
  }

  async function confirmPasswordReset(token: string, newPassword: string): Promise<unknown> {
    return request('auth/password-reset/confirm', {
      method: 'POST',
      body: { token, newPassword },
    });
  }

  async function discoverSso(email: string): Promise<SsoDiscoveryResult> {
    return (await request('auth/sso/discover', {
      method: 'POST',
      body: { email },
    })) as SsoDiscoveryResult;
  }

  // Enterprise Organizations, SSO, SCIM, API Keys, Billing, Audit & Analytics
  async function listOrganizations(
    options: { signal?: AbortSignal } = {},
  ): Promise<OrganizationSummary[]> {
    const payload = await request('organizations', { method: 'GET', signal: options.signal });
    if (Array.isArray(payload)) return payload as OrganizationSummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as OrganizationSummary[];
    }
    return [];
  }

  async function createOrganization(input: {
    name: string;
    slug: string;
    primaryDomain?: string;
  }): Promise<OrganizationSummary> {
    return (await request('organizations', {
      method: 'POST',
      body: input,
    })) as OrganizationSummary;
  }

  async function listWorkspaces(orgId: string): Promise<WorkspaceSummary[]> {
    const payload = await request(`organizations/${encodeURIComponent(orgId)}/workspaces`, {
      method: 'GET',
    });
    if (Array.isArray(payload)) return payload as WorkspaceSummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as WorkspaceSummary[];
    }
    return [];
  }

  async function createWorkspace(
    orgId: string,
    input: { name: string; slug: string },
  ): Promise<WorkspaceSummary> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/workspaces`, {
      method: 'POST',
      body: input,
    })) as WorkspaceSummary;
  }

  async function listTeams(orgId: string): Promise<TeamSummary[]> {
    const payload = await request(`organizations/${encodeURIComponent(orgId)}/teams`, {
      method: 'GET',
    });
    if (Array.isArray(payload)) return payload as TeamSummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as TeamSummary[];
    }
    return [];
  }

  async function createTeam(
    orgId: string,
    input: { name: string; slug: string },
  ): Promise<TeamSummary> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/teams`, {
      method: 'POST',
      body: input,
    })) as TeamSummary;
  }

  async function listOrgMembers(orgId: string): Promise<OrgMember[]> {
    const payload = await request(`organizations/${encodeURIComponent(orgId)}/members`, {
      method: 'GET',
    });
    if (Array.isArray(payload)) return payload as OrgMember[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as OrgMember[];
    }
    return [];
  }

  async function inviteOrgMember(
    orgId: string,
    input: { email: string; role: string },
  ): Promise<OrgMember> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/members`, {
      method: 'POST',
      body: input,
    })) as OrgMember;
  }

  async function updateOrgMemberRole(
    orgId: string,
    memberId: string,
    role: string,
  ): Promise<OrgMember> {
    return (await request(
      `organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(memberId)}`,
      {
        method: 'PUT',
        body: { role },
      },
    )) as OrgMember;
  }

  async function updateOrgMember(
    orgId: string,
    userId: string,
    input: { role?: string; status?: string; teamId?: string | null },
  ): Promise<OrgMember> {
    return (await request(
      `organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        body: input,
      },
    )) as OrgMember;
  }

  async function removeOrgMember(orgId: string, userId: string): Promise<void> {
    await request(
      `organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  }

  async function updateOrgGovernance(
    orgId: string,
    input: UpdateOrgGovernanceInput,
  ): Promise<OrganizationSummary> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/governance`, {
      method: 'PATCH',
      body: input,
    })) as OrganizationSummary;
  }

  async function listOrgInvitations(orgId: string): Promise<AccountInvitation[]> {
    const payload = await request(`organizations/${encodeURIComponent(orgId)}/invitations`, {
      method: 'GET',
    });
    if (Array.isArray(payload)) return payload as AccountInvitation[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AccountInvitation[];
    }
    return [];
  }

  async function createOrgInvitation(
    orgId: string,
    input: { email: string; role: string },
  ): Promise<AccountInvitation> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/invitations`, {
      method: 'POST',
      body: input,
    })) as AccountInvitation;
  }

  async function revokeOrgInvitation(orgId: string, invitationId: string): Promise<void> {
    await request(
      `organizations/${encodeURIComponent(orgId)}/invitations/${encodeURIComponent(invitationId)}`,
      { method: 'DELETE' },
    );
  }

  function getSamlMetadataUrl(orgId: string): string {
    return resolveApiEndpointUrl(`auth/sso/${encodeURIComponent(orgId)}/saml/metadata`);
  }

  async function getSsoConfig(orgId: string): Promise<SsoProviderConfig | null> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/sso`, {
      method: 'GET',
    })) as SsoProviderConfig | null;
  }

  async function upsertSsoConfig(
    orgId: string,
    input: Omit<SsoProviderConfig, 'id' | 'organizationId' | 'updatedAt'> & {
      clientSecret?: string;
    },
  ): Promise<SsoProviderConfig> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/sso`, {
      method: 'PUT',
      body: input,
    })) as SsoProviderConfig;
  }

  async function listScimTokens(orgId: string): Promise<ScimTokenSummary[]> {
    const payload = await request(`organizations/${encodeURIComponent(orgId)}/scim-tokens`, {
      method: 'GET',
    });
    if (Array.isArray(payload)) return payload as ScimTokenSummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as ScimTokenSummary[];
    }
    return [];
  }

  async function createScimToken(orgId: string, name: string): Promise<ScimTokenCreated> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/scim-tokens`, {
      method: 'POST',
      body: { name },
    })) as ScimTokenCreated;
  }

  async function revokeScimToken(orgId: string, tokenId: string): Promise<unknown> {
    return request(
      `organizations/${encodeURIComponent(orgId)}/scim-tokens/${encodeURIComponent(tokenId)}`,
      { method: 'DELETE' },
    );
  }

  async function listApiKeys(orgId: string): Promise<ApiKeySummary[]> {
    const payload = await request(`organizations/${encodeURIComponent(orgId)}/api-keys`, {
      method: 'GET',
    });
    if (Array.isArray(payload)) return payload as ApiKeySummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as ApiKeySummary[];
    }
    return [];
  }

  async function createApiKey(
    orgId: string,
    input: { name: string; scopes: string[] },
  ): Promise<ApiKeyCreated> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/api-keys`, {
      method: 'POST',
      body: input,
    })) as ApiKeyCreated;
  }

  async function revokeApiKey(orgId: string, keyId: string): Promise<unknown> {
    return request(
      `organizations/${encodeURIComponent(orgId)}/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE' },
    );
  }

  async function getOrgBilling(orgId: string): Promise<OrgBillingSummary> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/billing`, {
      method: 'GET',
    })) as OrgBillingSummary;
  }

  async function updateOrgBilling(
    orgId: string,
    input: { plan?: SubscriptionPlan; seatLimit?: number; aiEnabled?: boolean },
  ): Promise<OrgBillingSummary> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/billing`, {
      method: 'PUT',
      body: input,
    })) as OrgBillingSummary;
  }

  async function listAuditEvents(
    orgId: string,
    query: { action?: string; format?: 'json' | 'ocsf'; limit?: number } = {},
  ): Promise<AuditEventRecord[]> {
    const params = new URLSearchParams();
    if (query.action) params.set('action', query.action);
    if (query.format) params.set('format', query.format);
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    const payload = await request(
      `organizations/${encodeURIComponent(orgId)}/audit-events${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
    );
    const rawItems = Array.isArray(payload)
      ? payload
      : isRecord(payload) && Array.isArray(payload['items'])
        ? payload['items']
        : [];
    return rawItems.map((entry, index) => normalizeAuditEventRecord(entry, index));
  }

  async function getOrgAnalytics(orgId: string): Promise<OrgAnalyticsOverview> {
    return (await request(`organizations/${encodeURIComponent(orgId)}/analytics/overview`, {
      method: 'GET',
    })) as OrgAnalyticsOverview;
  }

  // Governed AI Copilot endpoints
  async function requestAiHint(input: AiHintRequest): Promise<AiHintResponse> {
    return (await request('ai/hint', {
      method: 'POST',
      body: input,
    })) as AiHintResponse;
  }

  async function requestAiReview(input: AiReviewRequest): Promise<AiReviewResponse> {
    return (await request('ai/review', {
      method: 'POST',
      body: input,
    })) as AiReviewResponse;
  }

  // Notifications Inbox endpoints
  function normalizeNotification(entry: unknown): NotificationItem | null {
    if (!isRecord(entry) || typeof entry['id'] !== 'string') return null;
    const category = typeof entry['category'] === 'string' ? entry['category'] : undefined;
    const eventType = typeof entry['eventType'] === 'string' ? entry['eventType'] : undefined;
    const type =
      typeof entry['type'] === 'string' ? entry['type'] : (category ?? eventType ?? 'SYSTEM');
    return {
      id: entry['id'],
      type,
      category,
      eventType,
      title: typeof entry['title'] === 'string' ? entry['title'] : '',
      body: typeof entry['body'] === 'string' ? entry['body'] : '',
      actionUrl: typeof entry['actionUrl'] === 'string' ? entry['actionUrl'] : null,
      metadata: isRecord(entry['metadata']) ? entry['metadata'] : undefined,
      readAt: typeof entry['readAt'] === 'string' ? entry['readAt'] : null,
      createdAt:
        typeof entry['createdAt'] === 'string' ? entry['createdAt'] : new Date().toISOString(),
    };
  }

  async function listNotifications(
    options: { signal?: AbortSignal; limit?: number } = {},
  ): Promise<{ items: NotificationItem[]; unreadCount: number }> {
    const qs = options.limit ? `?limit=${encodeURIComponent(String(options.limit))}` : '';
    const payload = await request(`notifications${qs}`, {
      method: 'GET',
      signal: options.signal,
    });
    const rawItems =
      isRecord(payload) && Array.isArray(payload['items'])
        ? payload['items']
        : Array.isArray(payload)
          ? payload
          : [];
    const items = rawItems
      .map(normalizeNotification)
      .filter((item): item is NotificationItem => item !== null);
    const unreadCount =
      isRecord(payload) && typeof payload['unreadCount'] === 'number'
        ? payload['unreadCount']
        : items.filter((item) => !item.readAt).length;
    return { items, unreadCount };
  }

  async function markNotificationRead(notificationId: string): Promise<unknown> {
    const validatedId = validateBoundedIdentifier(notificationId, 'notificationId', 128);
    return request(`notifications/${encodeURIComponent(validatedId)}/read`, {
      method: 'POST',
    });
  }

  async function markAllNotificationsRead(): Promise<unknown> {
    return request('notifications/read-all', { method: 'POST' });
  }

  function getNotificationsStreamUrl(): string {
    return resolveApiEndpointUrl('notifications/stream');
  }

  // Wave C1 Account Self-Service endpoints
  async function getAccountProfile(
    options: { signal?: AbortSignal } = {},
  ): Promise<AccountProfile> {
    return (await request('account/profile', {
      method: 'GET',
      signal: options.signal,
    })) as AccountProfile;
  }

  async function updateAccountProfile(input: UpdateAccountProfileInput): Promise<AccountProfile> {
    return (await request('account/profile', {
      method: 'PATCH',
      body: input,
    })) as AccountProfile;
  }

  async function getAccountPreferences(
    options: { signal?: AbortSignal } = {},
  ): Promise<AccountPreferences> {
    return (await request('account/preferences', {
      method: 'GET',
      signal: options.signal,
    })) as AccountPreferences;
  }

  async function updateAccountPreferences(
    input: UpdateAccountPreferencesInput,
  ): Promise<AccountPreferences> {
    return (await request('account/preferences', {
      method: 'PATCH',
      body: input,
    })) as AccountPreferences;
  }

  async function changePassword(input: {
    currentPassword: string;
    newPassword: string;
  }): Promise<unknown> {
    return request('account/password', { method: 'POST', body: input });
  }

  async function requestEmailChange(input: { newEmail: string; currentPassword: string }): Promise<{
    requested?: boolean;
    accepted?: boolean;
    pendingEmail?: string;
    expiresAt?: string;
  }> {
    return (await request('account/email/request', {
      method: 'POST',
      body: input,
    })) as { requested?: boolean; accepted?: boolean; pendingEmail?: string; expiresAt?: string };
  }

  async function confirmEmailChange(input: {
    otp: string;
  }): Promise<{ updated?: boolean; email: string }> {
    return (await request('account/email/confirm', {
      method: 'POST',
      body: { otp: input.otp },
    })) as { updated?: boolean; email: string };
  }

  async function listAccountSessions(
    options: { signal?: AbortSignal } = {},
  ): Promise<AccountSessionSummary[]> {
    const payload = await request('account/sessions', { method: 'GET', signal: options.signal });
    const rawItems = Array.isArray(payload)
      ? payload
      : isRecord(payload) && Array.isArray(payload['items'])
        ? payload['items']
        : [];
    return rawItems
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry) => ({
        sessionId:
          typeof entry['sessionId'] === 'string'
            ? entry['sessionId']
            : typeof entry['id'] === 'string'
              ? entry['id']
              : '',
        isCurrent: Boolean(entry['isCurrent']),
        deviceLabel:
          typeof entry['deviceLabel'] === 'string' && entry['deviceLabel'].trim()
            ? entry['deviceLabel']
            : 'Browser Session',
        browser: typeof entry['browser'] === 'string' ? entry['browser'] : null,
        os: typeof entry['os'] === 'string' ? entry['os'] : null,
        browserFamily: typeof entry['browserFamily'] === 'string' ? entry['browserFamily'] : null,
        osFamily: typeof entry['osFamily'] === 'string' ? entry['osFamily'] : null,
        ipHash: typeof entry['ipHash'] === 'string' ? entry['ipHash'] : null,
        createdAt:
          typeof entry['createdAt'] === 'string' ? entry['createdAt'] : new Date().toISOString(),
        lastSeenAt:
          typeof entry['lastSeenAt'] === 'string'
            ? entry['lastSeenAt']
            : typeof entry['createdAt'] === 'string'
              ? entry['createdAt']
              : new Date().toISOString(),
        expiresAt: typeof entry['expiresAt'] === 'string' ? entry['expiresAt'] : null,
      }))
      .filter((entry) => entry.sessionId.length > 0);
  }

  async function revokeAccountSession(sessionId: string): Promise<void> {
    const id = validateBoundedIdentifier(sessionId, 'sessionId', 128);
    await request(`account/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async function listAccountSecurityEvents(
    options: { signal?: AbortSignal; limit?: number } = {},
  ): Promise<AccountSecurityEvent[]> {
    const qs = options.limit ? `?limit=${encodeURIComponent(String(options.limit))}` : '';
    const payload = await request(`account/security-events${qs}`, {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as AccountSecurityEvent[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AccountSecurityEvent[];
    }
    return [];
  }

  async function listAccountInvitations(
    options: { signal?: AbortSignal } = {},
  ): Promise<AccountInvitation[]> {
    const payload = await request('account/invitations', {
      method: 'GET',
      signal: options.signal,
    });
    const rawItems = Array.isArray(payload)
      ? payload
      : isRecord(payload) && Array.isArray(payload['items'])
        ? payload['items']
        : [];
    return rawItems
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry) => ({
        id: typeof entry['id'] === 'string' ? entry['id'] : '',
        orgId:
          typeof entry['orgId'] === 'string'
            ? entry['orgId']
            : typeof entry['organizationId'] === 'string'
              ? entry['organizationId']
              : '',
        orgName:
          typeof entry['orgName'] === 'string'
            ? entry['orgName']
            : typeof entry['organizationName'] === 'string'
              ? entry['organizationName']
              : 'Organization',
        orgSlug:
          typeof entry['orgSlug'] === 'string'
            ? entry['orgSlug']
            : typeof entry['organizationSlug'] === 'string'
              ? entry['organizationSlug']
              : undefined,
        inviteeEmail:
          typeof entry['inviteeEmail'] === 'string'
            ? entry['inviteeEmail']
            : typeof entry['email'] === 'string'
              ? entry['email']
              : '',
        role: typeof entry['role'] === 'string' ? entry['role'] : 'MEMBER',
        teamId: typeof entry['teamId'] === 'string' ? entry['teamId'] : null,
        status: typeof entry['status'] === 'string' ? entry['status'] : 'PENDING',
        invitedByEmail:
          typeof entry['invitedByEmail'] === 'string' ? entry['invitedByEmail'] : null,
        expiresAt: typeof entry['expiresAt'] === 'string' ? entry['expiresAt'] : null,
        createdAt:
          typeof entry['createdAt'] === 'string' ? entry['createdAt'] : new Date().toISOString(),
      }))
      .filter((entry) => entry.id.length > 0);
  }

  async function acceptAccountInvitation(invitationId: string): Promise<unknown> {
    const id = validateBoundedIdentifier(invitationId, 'invitationId', 128);
    return request(`account/invitations/${encodeURIComponent(id)}/accept`, { method: 'POST' });
  }

  async function declineAccountInvitation(invitationId: string): Promise<unknown> {
    const id = validateBoundedIdentifier(invitationId, 'invitationId', 128);
    return request(`account/invitations/${encodeURIComponent(id)}/decline`, { method: 'POST' });
  }

  // Wave C1 Learner Workspace endpoints
  async function getLearnerDashboard(
    options: { signal?: AbortSignal } = {},
  ): Promise<LearnerDashboardProjection> {
    return (await request('learner/dashboard', {
      method: 'GET',
      signal: options.signal,
    })) as LearnerDashboardProjection;
  }

  async function getLearnerActivityHeatmap(
    options: { signal?: AbortSignal; days?: number } = {},
  ): Promise<LearnerActivityHeatmap> {
    const qs = options.days ? `?days=${encodeURIComponent(String(options.days))}` : '';
    const payload = await request(`learner/activity-heatmap${qs}`, {
      method: 'GET',
      signal: options.signal,
    });
    const record = isRecord(payload) ? payload : {};
    const rawDays = Array.isArray(record['days']) ? record['days'] : [];
    const days = rawDays
      .filter((day): day is Record<string, unknown> => isRecord(day))
      .map((day) => {
        const totalActions =
          typeof day['totalActions'] === 'number'
            ? day['totalActions']
            : typeof day['count'] === 'number'
              ? day['count']
              : 0;
        return {
          date: typeof day['date'] === 'string' ? day['date'] : '',
          totalActions,
          articlesReadCount:
            typeof day['articlesReadCount'] === 'number' ? day['articlesReadCount'] : undefined,
          checkpointsPassedCount:
            typeof day['checkpointsPassedCount'] === 'number'
              ? day['checkpointsPassedCount']
              : undefined,
          exercisesPassedCount:
            typeof day['exercisesPassedCount'] === 'number'
              ? day['exercisesPassedCount']
              : undefined,
          reviewsCompletedCount:
            typeof day['reviewsCompletedCount'] === 'number'
              ? day['reviewsCompletedCount']
              : undefined,
          scratchpadRunsCount:
            typeof day['scratchpadRunsCount'] === 'number' ? day['scratchpadRunsCount'] : undefined,
          activeMinutesEstimate:
            typeof day['activeMinutesEstimate'] === 'number'
              ? day['activeMinutesEstimate']
              : undefined,
          xpPoints: typeof day['xpPoints'] === 'number' ? day['xpPoints'] : undefined,
        };
      })
      .filter((day) => day.date.length > 0);
    const totalActions =
      typeof record['totalActions'] === 'number'
        ? record['totalActions']
        : days.reduce((sum, day) => sum + day.totalActions, 0);
    return {
      days,
      currentStreakDays:
        typeof record['currentStreakDays'] === 'number' ? record['currentStreakDays'] : 0,
      longestStreakDays:
        typeof record['longestStreakDays'] === 'number' ? record['longestStreakDays'] : 0,
      lastActivityDate:
        typeof record['lastActivityDate'] === 'string' ? record['lastActivityDate'] : null,
      totalXp: typeof record['totalXp'] === 'number' ? record['totalXp'] : undefined,
      activeDaysCount:
        typeof record['activeDaysCount'] === 'number' ? record['activeDaysCount'] : undefined,
      totalActions,
    };
  }

  async function listBookmarks(
    options: { signal?: AbortSignal; folderTag?: string } = {},
  ): Promise<BookmarkItem[]> {
    const qs = options.folderTag ? `?folderTag=${encodeURIComponent(options.folderTag)}` : '';
    const payload = await request(`learner/bookmarks${qs}`, {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as BookmarkItem[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as BookmarkItem[];
    }
    return [];
  }

  async function upsertBookmark(input: {
    targetType: BookmarkTargetType;
    targetSlug: string;
    titleSnapshot: string;
    folderTag?: string;
  }): Promise<BookmarkItem> {
    const body: {
      targetType: BookmarkTargetType;
      targetSlug: string;
      titleSnapshot: string;
      folderTag?: string;
    } = {
      targetType: input.targetType,
      targetSlug: input.targetSlug,
      titleSnapshot: input.titleSnapshot,
    };
    if (input.folderTag?.trim()) {
      body.folderTag = input.folderTag.trim();
    }
    return (await request('learner/bookmarks', {
      method: 'PUT',
      body,
    })) as BookmarkItem;
  }

  async function deleteBookmark(targetType: BookmarkTargetType, targetSlug: string): Promise<void> {
    const params = new URLSearchParams({ targetType, targetSlug });
    await request(`learner/bookmarks?${params.toString()}`, { method: 'DELETE' });
  }

  async function listStudyNotes(
    options: { signal?: AbortSignal; targetType?: BookmarkTargetType; targetSlug?: string } = {},
  ): Promise<StudyNoteItem[]> {
    const params = new URLSearchParams();
    if (options.targetType) params.set('targetType', options.targetType);
    if (options.targetSlug) params.set('targetSlug', options.targetSlug);
    const qs = params.toString();
    const payload = await request(`learner/notes${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      signal: options.signal,
    });
    if (Array.isArray(payload)) return payload as StudyNoteItem[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as StudyNoteItem[];
    }
    return [];
  }

  async function upsertStudyNote(input: {
    targetType: BookmarkTargetType;
    targetSlug: string;
    markdownBody: string;
    pinned?: boolean;
    expectedVersion?: number;
  }): Promise<StudyNoteItem> {
    const body: {
      targetType: BookmarkTargetType;
      targetSlug: string;
      markdownBody: string;
      pinned?: boolean;
      expectedVersion?: number;
    } = {
      targetType: input.targetType,
      targetSlug: input.targetSlug,
      markdownBody: input.markdownBody,
    };
    if (input.pinned !== undefined) body.pinned = input.pinned;
    if (input.expectedVersion !== undefined) body.expectedVersion = input.expectedVersion;
    return (await request('learner/notes', {
      method: 'PUT',
      body,
    })) as StudyNoteItem;
  }

  async function deleteStudyNote(
    targetType: BookmarkTargetType,
    targetSlug: string,
  ): Promise<void> {
    const params = new URLSearchParams({ targetType, targetSlug });
    await request(`learner/notes?${params.toString()}`, { method: 'DELETE' });
  }

  // Wave D1 Platform Admin Ops endpoints
  async function changeContentRoute(
    contentId: string,
    input: { baseSlug: string; slug: string },
  ): Promise<unknown> {
    return request(`admin/content/${encodeURIComponent(contentId)}/change-route`, {
      method: 'POST',
      body: input,
    });
  }

  async function listAdminUsers(
    query: { search?: string; status?: string; limit?: number; offset?: number } = {},
  ): Promise<AdminUserSummary[]> {
    const params = new URLSearchParams();
    if (query.search) params.set('search', query.search);
    if (query.status) params.set('status', query.status);
    if (query.limit) params.set('limit', String(query.limit));
    if (query.offset !== undefined) params.set('offset', String(query.offset));
    const qs = params.toString();
    const payload = await request(`admin/users${qs ? `?${qs}` : ''}`, { method: 'GET' });
    const rawItems = Array.isArray(payload)
      ? payload
      : isRecord(payload) && Array.isArray(payload['items'])
        ? payload['items']
        : [];
    return rawItems
      .filter((entry): entry is Record<string, unknown> => isRecord(entry))
      .map((entry) => ({
        id: typeof entry['id'] === 'string' ? entry['id'] : '',
        email: typeof entry['email'] === 'string' ? entry['email'] : '',
        status: typeof entry['status'] === 'string' ? entry['status'] : 'ACTIVE',
        mfaEnabled: Boolean(entry['mfaEnabled']),
        platformRoles: Array.isArray(entry['platformRoles'])
          ? entry['platformRoles'].filter((role): role is string => typeof role === 'string')
          : [],
        orgCount: typeof entry['orgCount'] === 'number' ? entry['orgCount'] : 0,
        createdAt:
          typeof entry['createdAt'] === 'string' ? entry['createdAt'] : new Date().toISOString(),
      }))
      .filter((entry) => entry.id.length > 0);
  }

  async function updateAdminUserStatus(
    userId: string,
    input: { status: 'ACTIVE' | 'SUSPENDED' },
  ): Promise<{ id: string; email: string; status: string }> {
    return (await request(`admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: { status: input.status },
    })) as { id: string; email: string; status: string };
  }

  async function grantAdminUserRole(userId: string, roleKey: string): Promise<unknown> {
    return request(
      `admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleKey)}`,
      { method: 'PUT' },
    );
  }

  async function revokeAdminUserRole(userId: string, roleKey: string): Promise<unknown> {
    return request(
      `admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleKey)}`,
      { method: 'DELETE' },
    );
  }

  async function listAdminExercises(): Promise<AdminExerciseRecord[]> {
    const payload = await request('admin/exercises', { method: 'GET' });
    if (Array.isArray(payload)) return payload as AdminExerciseRecord[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AdminExerciseRecord[];
    }
    return [];
  }

  async function createAdminExercise(
    input: UpsertAdminExerciseInput & { exerciseId: string },
  ): Promise<AdminExerciseRecord> {
    return (await request('admin/exercises', {
      method: 'POST',
      body: input,
    })) as AdminExerciseRecord;
  }

  async function updateAdminExercise(
    exerciseId: string,
    input: UpsertAdminExerciseInput,
  ): Promise<AdminExerciseRecord> {
    return (await request(`admin/exercises/${encodeURIComponent(exerciseId)}`, {
      method: 'PUT',
      body: input,
    })) as AdminExerciseRecord;
  }

  async function deleteAdminExercise(exerciseId: string): Promise<void> {
    await request(`admin/exercises/${encodeURIComponent(exerciseId)}`, { method: 'DELETE' });
  }

  async function dryRunAdminExercise(
    exerciseId: string,
    input: { sourceFiles?: SubmissionFile[]; stdin?: string } = {},
  ): Promise<AdminExerciseDryRunResult> {
    const payload = await request(`admin/exercises/${encodeURIComponent(exerciseId)}/dry-run`, {
      method: 'POST',
      body: input,
    });
    const record = isRecord(payload) ? payload : {};
    const status = typeof record['status'] === 'string' ? record['status'] : 'QUEUED';
    const submissionId =
      typeof record['id'] === 'string'
        ? record['id']
        : typeof record['submissionId'] === 'string'
          ? record['submissionId']
          : undefined;
    return {
      id: submissionId,
      submissionId,
      exerciseId: typeof record['exerciseId'] === 'string' ? record['exerciseId'] : exerciseId,
      runtime:
        typeof record['runtime'] === 'string'
          ? (record['runtime'] as SubmissionRuntime)
          : undefined,
      status,
      passed: typeof record['passed'] === 'boolean' ? record['passed'] : status === 'PASSED',
      queued:
        typeof record['queued'] === 'boolean'
          ? record['queued']
          : status === 'QUEUED' || status === 'RUNNING',
      stdout: typeof record['stdout'] === 'string' ? record['stdout'] : '',
      stderr: typeof record['stderr'] === 'string' ? record['stderr'] : '',
      durationMs: typeof record['durationMs'] === 'number' ? record['durationMs'] : null,
      testSummary: isRecord(record['testSummary'])
        ? {
            total: Number(record['testSummary']['total'] ?? 0),
            passed: Number(record['testSummary']['passed'] ?? 0),
            failed: Number(record['testSummary']['failed'] ?? 0),
          }
        : null,
    };
  }

  async function listAdminPaths(): Promise<AdminPathRecord[]> {
    const payload = await request('admin/paths', { method: 'GET' });
    if (Array.isArray(payload)) return payload as AdminPathRecord[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AdminPathRecord[];
    }
    return [];
  }

  async function createAdminPath(
    input: UpsertAdminPathInput & { id: string },
  ): Promise<AdminPathRecord> {
    return (await request('admin/paths', { method: 'POST', body: input })) as AdminPathRecord;
  }

  async function updateAdminPath(
    pathId: string,
    input: UpsertAdminPathInput,
  ): Promise<AdminPathRecord> {
    return (await request(`admin/paths/${encodeURIComponent(pathId)}`, {
      method: 'PUT',
      body: input,
    })) as AdminPathRecord;
  }

  async function deleteAdminPath(pathId: string): Promise<void> {
    await request(`admin/paths/${encodeURIComponent(pathId)}`, { method: 'DELETE' });
  }

  async function listAdminCheckpoints(): Promise<AdminCheckpointRecord[]> {
    const payload = await request('admin/checkpoints', { method: 'GET' });
    if (Array.isArray(payload)) return payload as AdminCheckpointRecord[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AdminCheckpointRecord[];
    }
    return [];
  }

  async function createAdminCheckpoint(
    input: UpsertAdminCheckpointInput,
  ): Promise<AdminCheckpointRecord> {
    return (await request('admin/checkpoints', {
      method: 'POST',
      body: input,
    })) as AdminCheckpointRecord;
  }

  async function updateAdminCheckpoint(
    checkpointId: string,
    input: UpsertAdminCheckpointInput,
  ): Promise<AdminCheckpointRecord> {
    return (await request(`admin/checkpoints/${encodeURIComponent(checkpointId)}`, {
      method: 'PUT',
      body: input,
    })) as AdminCheckpointRecord;
  }

  async function deleteAdminCheckpoint(checkpointId: string): Promise<void> {
    await request(`admin/checkpoints/${encodeURIComponent(checkpointId)}`, { method: 'DELETE' });
  }

  async function listAdminOrganizations(): Promise<AdminOrganizationSummary[]> {
    const payload = await request('admin/organizations', { method: 'GET' });
    if (Array.isArray(payload)) return payload as AdminOrganizationSummary[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AdminOrganizationSummary[];
    }
    return [];
  }

  async function updateAdminOrganizationPlan(
    orgId: string,
    input: {
      planTier: SubscriptionPlan;
      seatLimit?: number;
      monthlyComputeCredits?: number;
      grantCredits?: number;
    },
  ): Promise<AdminOrganizationPlanUpdateResult> {
    const body: {
      planTier: SubscriptionPlan;
      seatLimit?: number;
      monthlyComputeCredits?: number;
      grantCredits?: number;
    } = { planTier: input.planTier };
    if (input.seatLimit !== undefined) body.seatLimit = input.seatLimit;
    if (input.monthlyComputeCredits !== undefined) {
      body.monthlyComputeCredits = input.monthlyComputeCredits;
    }
    if (input.grantCredits !== undefined) body.grantCredits = input.grantCredits;
    return (await request(`admin/organizations/${encodeURIComponent(orgId)}/plan`, {
      method: 'PATCH',
      body,
    })) as AdminOrganizationPlanUpdateResult;
  }

  async function getAdminExecutionQueue(): Promise<AdminExecutionQueueSummary> {
    const payload = await request('admin/execution/queue', { method: 'GET' });
    const record = isRecord(payload) ? payload : {};
    const rawByStatus = isRecord(record['submissionsByStatus'])
      ? (record['submissionsByStatus'] as Record<string, number>)
      : {};
    const execOutbox = isRecord(record['executionOutbox']) ? record['executionOutbox'] : {};
    const domOutbox = isRecord(record['domainOutbox']) ? record['domainOutbox'] : {};
    const mailOutbox = isRecord(record['emailOutbox']) ? record['emailOutbox'] : {};
    const recentSubmissions = Array.isArray(record['recentSubmissions'])
      ? (record['recentSubmissions'] as AdminExecutionQueueSummary['recentSubmissions'])
      : [];
    return {
      submissionsByStatus: rawByStatus,
      executionOutbox: {
        pending: Number(execOutbox['pending'] ?? 0),
        retrying: Number(execOutbox['retrying'] ?? 0),
      },
      domainOutbox: {
        pending: Number(domOutbox['pending'] ?? 0),
        deadLettered: Number(domOutbox['deadLettered'] ?? 0),
      },
      emailOutbox: {
        pending: Number(mailOutbox['pending'] ?? 0),
        deadLettered: Number(mailOutbox['deadLettered'] ?? 0),
      },
      recentSubmissions,
    };
  }

  async function listAdminExecutionDlq(): Promise<AdminExecutionDlqItem[]> {
    const payload = await request('admin/execution/dlq', { method: 'GET' });
    if (Array.isArray(payload)) return payload as AdminExecutionDlqItem[];
    if (isRecord(payload) && Array.isArray(payload['items'])) {
      return payload['items'] as AdminExecutionDlqItem[];
    }
    return [];
  }

  async function replayAdminExecutionDlq(itemId: string): Promise<unknown> {
    return request(`admin/execution/dlq/${encodeURIComponent(itemId)}/replay`, { method: 'POST' });
  }

  async function retryAdminExecutionOutbox(itemId: string): Promise<unknown> {
    return request(`admin/execution/outbox/${encodeURIComponent(itemId)}/retry`, {
      method: 'POST',
    });
  }

  return Object.freeze({
    request,
    resolveApiEndpointUrl,
    get: (requestPath: string, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'GET' }),
    post: (requestPath: string, body?: unknown, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'POST', body }),
    put: (requestPath: string, body?: unknown, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'PUT', body }),
    patch: (requestPath: string, body?: unknown, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'PATCH', body }),
    delete: (requestPath: string, options?: RequestOptions) =>
      request(requestPath, { ...options, method: 'DELETE' }),
    createSubmission,
    runPlayground,
    listSubmissions,
    getSubmission,
    getSubmissionEventsUrl,
    listExercises,
    getExercise,
    getAdminContentMetrics,
    submitContentForReview,
    returnContentToDraft,
    reopenContentDraft,
    restoreContent,
    diffContentRevisions,
    resolveContentRedirect,
    changeContentRoute,
    getLearningProgress,
    recordLearningEvidence,
    getArticleCheckpoint,
    submitCheckpointAttempt,
    listCertificates,
    claimCertificate,
    verifyCertificate,
    getCredentialsJwks,
    getCredentialsEligibility,
    revokeCertificate,
    listDueReviews,
    completeReview,
    listEnrollments,
    enrollInPath,
    getLabChallenge,
    verifyLabCompletion,
    getAccountContext,
    getAccountProfile,
    updateAccountProfile,
    getAccountPreferences,
    updateAccountPreferences,
    changePassword,
    requestEmailChange,
    confirmEmailChange,
    listAccountSessions,
    revokeAccountSession,
    listAccountSecurityEvents,
    listAccountInvitations,
    acceptAccountInvitation,
    declineAccountInvitation,
    setupMfa,
    verifyMfa,
    disableMfa,
    exportDsar,
    eraseAccount,
    logoutAll,
    requestPasswordReset,
    confirmPasswordReset,
    discoverSso,
    getLearnerDashboard,
    getLearnerActivityHeatmap,
    listBookmarks,
    upsertBookmark,
    deleteBookmark,
    listStudyNotes,
    upsertStudyNote,
    deleteStudyNote,
    listOrganizations,
    createOrganization,
    listWorkspaces,
    createWorkspace,
    listTeams,
    createTeam,
    listOrgMembers,
    inviteOrgMember,
    updateOrgMemberRole,
    updateOrgMember,
    removeOrgMember,
    updateOrgGovernance,
    listOrgInvitations,
    createOrgInvitation,
    revokeOrgInvitation,
    getSsoConfig,
    upsertSsoConfig,
    getSamlMetadataUrl,
    listScimTokens,
    createScimToken,
    revokeScimToken,
    listApiKeys,
    createApiKey,
    revokeApiKey,
    getOrgBilling,
    updateOrgBilling,
    listAuditEvents,
    getOrgAnalytics,
    requestAiHint,
    requestAiReview,
    listNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    getNotificationsStreamUrl,
    listAdminUsers,
    updateAdminUserStatus,
    grantAdminUserRole,
    revokeAdminUserRole,
    listAdminExercises,
    createAdminExercise,
    updateAdminExercise,
    deleteAdminExercise,
    dryRunAdminExercise,
    listAdminPaths,
    createAdminPath,
    updateAdminPath,
    deleteAdminPath,
    listAdminCheckpoints,
    createAdminCheckpoint,
    updateAdminCheckpoint,
    deleteAdminCheckpoint,
    listAdminOrganizations,
    updateAdminOrganizationPlan,
    getAdminExecutionQueue,
    listAdminExecutionDlq,
    replayAdminExecutionDlq,
    retryAdminExecutionOutbox,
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
  maxOutputBytes: [1_024, 262_144],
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

function validateCreateSubmissionInput(input: CreateSubmissionInput): CreateSubmissionInput {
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
  if (!isSubmissionRuntime(input.runtime)) {
    throw new TypeError(`runtime must be one of ${SUBMISSION_RUNTIMES.join(', ')}.`);
  }
  const sourceFiles = validateSubmissionFiles(input.sourceFiles, 'sourceFiles', true);

  const payload: CreateSubmissionInput = {
    exerciseId,
    exerciseVersion,
    runtime: input.runtime,
    sourceFiles,
  };

  if (input.graderSpec !== undefined) {
    payload.graderSpec = validateGraderSpec(input.graderSpec, input.runtime, sourceFiles);
  }
  if (input.limits !== undefined) {
    payload.limits = validateSubmissionLimits(input.limits);
  }

  return payload;
}

function validatePlaygroundRunInput(input: PlaygroundRunInput): PlaygroundRunInput {
  if (!isRecord(input)) {
    throw new TypeError('Playground run payload must be an object.');
  }
  if (!isSubmissionRuntime(input.runtime)) {
    throw new TypeError(`runtime must be one of ${SUBMISSION_RUNTIMES.join(', ')}.`);
  }
  const sourceFiles = validateSubmissionFiles(input.sourceFiles, 'sourceFiles', true);
  const payload: PlaygroundRunInput = {
    runtime: input.runtime,
    sourceFiles,
  };
  if (input.stdin !== undefined) {
    if (typeof input.stdin !== 'string') {
      throw new TypeError('stdin must be a string.');
    }
    if (utf8Encoder.encode(input.stdin).length > MAX_PLAYGROUND_STDIN_BYTES) {
      throw new TypeError(`stdin must not exceed ${MAX_PLAYGROUND_STDIN_BYTES} UTF-8 bytes.`);
    }
    payload.stdin = input.stdin;
  }
  if (input.exerciseId !== undefined) {
    payload.exerciseId = validateBoundedIdentifier(
      input.exerciseId,
      'exerciseId',
      MAX_EXERCISE_ID_LENGTH,
    );
  }
  return payload;
}

function validateSubmissionFiles(
  value: unknown,
  field: string,
  forbidTestNames = false,
): SubmissionFile[] {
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
    if (forbidTestNames && FORBIDDEN_LEARNER_TEST_FILE_PATTERN.test(filePath)) {
      throw new TypeError(`${field}[${index}].path cannot submit test filenames.`);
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
  runtime: SubmissionRuntime,
  sourceFiles: readonly SubmissionFile[],
): SubmissionGraderSpec {
  if (!isRecord(value)) {
    throw new TypeError('graderSpec must be an object.');
  }
  const expectedMode = RUNTIME_TO_GRADER_MODE[runtime];
  if (value['mode'] !== expectedMode) {
    throw new TypeError(`graderSpec.mode must be "${expectedMode}" for runtime "${runtime}".`);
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
    entryPackage.split('/').includes('..') ||
    entryPackage.includes('//')
  ) {
    throw new TypeError('graderSpec.entryPackage must be a safe relative package selector.');
  }
  const testFiles = validateSubmissionFiles(value['testFiles'], 'graderSpec.testFiles', false);
  const sourcePaths = new Set(sourceFiles.map((file) => file.path));
  for (const [index, file] of testFiles.entries()) {
    if (sourcePaths.has(file.path)) {
      throw new TypeError(`graderSpec.testFiles[${index}].path must not collide with sourceFiles.`);
    }
  }
  return {
    mode: expectedMode,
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
  const runtime = value['runtime'];
  if (!isSubmissionRuntime(runtime)) {
    throw new TypeError(`submission.runtime must be one of ${SUBMISSION_RUNTIMES.join(', ')}.`);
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

  const rawExecutionMode = value['executionMode'] ?? value['execution_mode'];
  const executionMode: SubmissionExecutionMode | undefined =
    rawExecutionMode === 'scratchpad' || rawExecutionMode === 'graded'
      ? rawExecutionMode
      : undefined;

  const rawSourceFiles = value['sourceFiles'] ?? value['source_files'];
  let sourceFiles: SubmissionFile[] | undefined;
  if (Array.isArray(rawSourceFiles)) {
    const parsedFiles: SubmissionFile[] = [];
    for (const entry of rawSourceFiles) {
      if (
        isRecord(entry) &&
        typeof entry['path'] === 'string' &&
        typeof entry['content'] === 'string' &&
        isSafeRelativeSubmissionPath(entry['path'])
      ) {
        parsedFiles.push({ path: entry['path'], content: entry['content'] });
      }
    }
    if (parsedFiles.length > 0) {
      sourceFiles = parsedFiles;
    }
  }

  return {
    submissionId,
    executionId,
    exerciseId,
    exerciseVersion,
    runtime,
    ...(executionMode ? { executionMode } : {}),
    status,
    exitCode,
    stdout,
    stderr,
    stdoutTruncated,
    stderrTruncated,
    durationMs,
    testSummary,
    ...(sourceFiles ? { sourceFiles } : {}),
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

export function normalizeAuditEventRecord(value: unknown, index = 0): AuditEventRecord {
  if (!isRecord(value)) {
    return {
      id: `audit-${index}`,
      action: 'unknown',
      actorId: null,
      outcome: 'unknown',
      createdAt: '',
      format: 'json',
    };
  }

  // OCSF v1.1 schema shape: { class_uid, activity_name, time (epoch ms), status, actor, metadata }
  if ('activity_name' in value || 'class_uid' in value) {
    const metadata = isRecord(value['metadata']) ? value['metadata'] : undefined;
    const integrity =
      metadata && isRecord(metadata['integrity']) ? metadata['integrity'] : undefined;
    const actor = isRecord(value['actor']) ? value['actor'] : undefined;
    const actorUser = actor && isRecord(actor['user']) ? actor['user'] : undefined;
    const resources = Array.isArray(value['resources']) ? value['resources'] : [];
    const primaryResource = isRecord(resources[0]) ? resources[0] : undefined;
    const rawTime = value['time'];
    const createdAt =
      typeof rawTime === 'number' && Number.isFinite(rawTime)
        ? new Date(rawTime).toISOString()
        : typeof rawTime === 'string'
          ? rawTime
          : '';
    return {
      id:
        typeof metadata?.['uid'] === 'string'
          ? metadata['uid']
          : typeof value['id'] === 'string'
            ? value['id']
            : `ocsf-${index}-${String(rawTime ?? '')}`,
      action: typeof value['activity_name'] === 'string' ? value['activity_name'] : 'unknown',
      actorId: typeof actorUser?.['uid'] === 'string' ? actorUser['uid'] : null,
      actorEmail:
        typeof actorUser?.['email_addr'] === 'string'
          ? actorUser['email_addr']
          : typeof actorUser?.['name'] === 'string'
            ? actorUser['name']
            : null,
      targetType: typeof primaryResource?.['type'] === 'string' ? primaryResource['type'] : null,
      targetId: typeof primaryResource?.['uid'] === 'string' ? primaryResource['uid'] : null,
      outcome: typeof value['status'] === 'string' ? value['status'] : 'unknown',
      rowHash: typeof integrity?.['row_hash'] === 'string' ? integrity['row_hash'] : undefined,
      prevHash:
        typeof integrity?.['prev_hash'] === 'string'
          ? integrity['prev_hash']
          : integrity?.['prev_hash'] === null
            ? null
            : undefined,
      metadata: isRecord(value['unmapped']) ? value['unmapped'] : undefined,
      createdAt,
      format: 'ocsf',
      rawOcsf: value,
    };
  }

  return {
    id: typeof value['id'] === 'string' ? value['id'] : `audit-${index}`,
    action: typeof value['action'] === 'string' ? value['action'] : 'unknown',
    actorId:
      typeof value['actorId'] === 'string'
        ? value['actorId']
        : typeof value['actorAccountId'] === 'string'
          ? value['actorAccountId']
          : null,
    actorEmail: typeof value['actorEmail'] === 'string' ? value['actorEmail'] : null,
    targetType:
      typeof value['targetType'] === 'string'
        ? value['targetType']
        : typeof value['resourceType'] === 'string'
          ? value['resourceType']
          : null,
    targetId:
      typeof value['targetId'] === 'string'
        ? value['targetId']
        : typeof value['resourceId'] === 'string'
          ? value['resourceId']
          : null,
    outcome: typeof value['outcome'] === 'string' ? value['outcome'] : 'unknown',
    rowHash: typeof value['rowHash'] === 'string' ? value['rowHash'] : undefined,
    prevHash:
      typeof value['prevHash'] === 'string'
        ? value['prevHash']
        : value['prevHash'] === null
          ? null
          : undefined,
    metadata: isRecord(value['metadata']) ? value['metadata'] : undefined,
    createdAt: typeof value['createdAt'] === 'string' ? value['createdAt'] : '',
    format: value['format'] === 'ocsf' ? 'ocsf' : 'json',
    ...(isRecord(value['rawOcsf']) ? { rawOcsf: value['rawOcsf'] } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const api = createApiClient(
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1/',
);
