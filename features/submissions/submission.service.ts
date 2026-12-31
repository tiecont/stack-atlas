import {
  api,
  isTerminalSubmissionStatus,
  parseSubmission,
  SUBMISSION_STATUSES,
  type AiHintRequest,
  type AiHintResponse,
  type AiReviewRequest,
  type AiReviewResponse,
  type CatalogExercise,
  type CreateSubmissionInput,
  type CreateSubmissionOptions,
  type ListSubmissionsInput,
  type PlaygroundRunInput,
  type Submission,
  type SubmissionListPage,
  type SubmissionRuntime,
  type SubmissionStatus,
  type createApiClient,
} from '@/lib/api/client';

export type SubmissionApiTransport = Pick<
  ReturnType<typeof createApiClient>,
  'createSubmission' | 'listSubmissions' | 'getSubmission'
> &
  Partial<
    Pick<
      ReturnType<typeof createApiClient>,
      | 'getSubmissionEventsUrl'
      | 'listExercises'
      | 'requestAiHint'
      | 'requestAiReview'
      | 'runPlayground'
    >
  >;

export type PollSubmissionOptions = {
  initialSubmission?: Submission;
  pollIntervalMs?: number;
  maxPollIntervalMs?: number;
  backoffFactor?: number;
  maxPolls?: number;
  signal?: AbortSignal;
  onUpdate?: (submission: Submission) => void;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

export type PollSubmissionResult = {
  submission: Submission;
  timedOut: boolean;
  attempts: number;
};

export type StreamSubmissionOptions = PollSubmissionOptions & {
  preferSse?: boolean;
  eventSourceFactory?: (url: string) => EventSourceLike;
};

export type EventSourceLike = {
  onmessage: ((event: { data: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  addEventListener?: (type: string, listener: (event: { data: string }) => void) => void;
  close: () => void;
};

const DEFAULT_POLL_INTERVAL_MS = 800;
const DEFAULT_MAX_POLL_INTERVAL_MS = 5_000;
const DEFAULT_BACKOFF_FACTOR = 1.4;
const DEFAULT_MAX_POLLS = 30;

export function createSubmissionService(client: SubmissionApiTransport = api) {
  function submitExercise(
    input: CreateSubmissionInput,
    options?: CreateSubmissionOptions,
  ): Promise<Submission> {
    return client.createSubmission(input, options);
  }

  async function runScratchpad(
    input: PlaygroundRunInput,
    options?: CreateSubmissionOptions,
  ): Promise<Submission> {
    if (!client.runPlayground) {
      throw new Error('Scratchpad playground endpoint is not configured on this transport.');
    }
    return client.runPlayground(input, options);
  }

  function listRecentSubmissions(
    input?: ListSubmissionsInput,
    options?: { signal?: AbortSignal },
  ): Promise<SubmissionListPage> {
    return client.listSubmissions(input, options);
  }

  function getSubmission(
    submissionId: string,
    options?: { signal?: AbortSignal },
  ): Promise<Submission> {
    return client.getSubmission(submissionId, options);
  }

  async function listExercises(
    filter?: { runtime?: SubmissionRuntime; track?: string; difficulty?: string },
    options?: { signal?: AbortSignal },
  ): Promise<CatalogExercise[]> {
    if (!client.listExercises) return [];
    return client.listExercises(filter, options);
  }

  async function requestAiHint(input: AiHintRequest): Promise<AiHintResponse> {
    if (!client.requestAiHint) {
      throw new Error('AI Tutor hint endpoint is not configured on this transport.');
    }
    return client.requestAiHint(input);
  }

  async function requestAiReview(input: AiReviewRequest): Promise<AiReviewResponse> {
    if (!client.requestAiReview) {
      throw new Error('AI Tutor review endpoint is not configured on this transport.');
    }
    return client.requestAiReview(input);
  }

  async function pollUntilTerminal(
    submissionId: string,
    options: PollSubmissionOptions = {},
  ): Promise<PollSubmissionResult> {
    const baseIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const maxIntervalMs = options.maxPollIntervalMs ?? DEFAULT_MAX_POLL_INTERVAL_MS;
    const backoffFactor = options.backoffFactor ?? DEFAULT_BACKOFF_FACTOR;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const sleep = options.sleep ?? abortableSleep;

    if (!Number.isInteger(maxPolls) || maxPolls < 1) {
      throw new TypeError('maxPolls must be a positive integer.');
    }
    if (!Number.isFinite(baseIntervalMs) || baseIntervalMs < 0) {
      throw new TypeError('pollIntervalMs must be a non-negative number.');
    }

    let current = options.initialSubmission;
    if (current) {
      options.onUpdate?.(current);
      if (isTerminalSubmissionStatus(current.status)) {
        return { submission: current, timedOut: false, attempts: 0 };
      }
    }

    let attempts = 0;
    let currentIntervalMs = baseIntervalMs;
    while (attempts < maxPolls) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      if (currentIntervalMs > 0 && (attempts > 0 || current !== undefined)) {
        await sleep(currentIntervalMs, options.signal);
      }
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      attempts += 1;
      current = await client.getSubmission(submissionId, { signal: options.signal });
      options.onUpdate?.(current);
      if (isTerminalSubmissionStatus(current.status)) {
        return { submission: current, timedOut: false, attempts };
      }
      if (baseIntervalMs > 0 && backoffFactor > 1) {
        currentIntervalMs = Math.min(maxIntervalMs, Math.round(currentIntervalMs * backoffFactor));
      }
    }

    if (!current) {
      throw new Error('Submission could not be loaded.');
    }
    return { submission: current, timedOut: true, attempts };
  }

  async function watchUntilTerminal(
    submissionId: string,
    options: StreamSubmissionOptions = {},
  ): Promise<PollSubmissionResult> {
    const initial = options.initialSubmission;
    if (initial) {
      options.onUpdate?.(initial);
      if (isTerminalSubmissionStatus(initial.status)) {
        return { submission: initial, timedOut: false, attempts: 0 };
      }
    }

    const factory =
      options.eventSourceFactory ??
      (typeof EventSource === 'function'
        ? (url: string): EventSourceLike => {
            const native = new EventSource(url, { withCredentials: true });
            const wrapper: EventSourceLike = {
              onmessage: null,
              onerror: null,
              addEventListener: (type, listener) => {
                native.addEventListener(type, (event) => {
                  const data =
                    event instanceof MessageEvent && typeof event.data === 'string'
                      ? event.data
                      : '';
                  listener({ data });
                });
              },
              close: () => native.close(),
            };
            native.onmessage = (event) => {
              wrapper.onmessage?.({ data: typeof event.data === 'string' ? event.data : '' });
            };
            native.onerror = (event) => {
              wrapper.onerror?.(event);
            };
            return wrapper;
          }
        : undefined);

    if (options.preferSse !== false && factory && client.getSubmissionEventsUrl) {
      const sseUrl = client.getSubmissionEventsUrl(submissionId);
      const sseOutcome = await consumeSseUntilTerminalOrFallback(
        sseUrl,
        factory,
        initial,
        options.signal,
        options.onUpdate,
      );
      if (sseOutcome.terminal) {
        // Hydrate full submission (stdout/stderr/truncation flags) if SSE delivered a partial status delta.
        let hydrated = sseOutcome.submission;
        if (!options.signal?.aborted) {
          try {
            hydrated = await client.getSubmission(submissionId, { signal: options.signal });
            options.onUpdate?.(hydrated);
          } catch {
            // Keep SSE terminal snapshot if hydration fails transiently.
          }
        }
        return { submission: hydrated, timedOut: false, attempts: sseOutcome.events };
      }
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      return pollUntilTerminal(submissionId, {
        ...options,
        initialSubmission: sseOutcome.latest ?? initial,
      });
    }

    return pollUntilTerminal(submissionId, options);
  }

  return Object.freeze({
    submitExercise,
    runScratchpad,
    listRecentSubmissions,
    getSubmission,
    listExercises,
    requestAiHint,
    requestAiReview,
    pollUntilTerminal,
    watchUntilTerminal,
  });
}

function consumeSseUntilTerminalOrFallback(
  url: string,
  factory: (url: string) => EventSourceLike,
  initial: Submission | undefined,
  signal: AbortSignal | undefined,
  onUpdate: ((submission: Submission) => void) | undefined,
): Promise<
  | { terminal: true; submission: Submission; events: number }
  | { terminal: false; latest?: Submission; events: number }
> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ terminal: false, latest: initial, events: 0 });
      return;
    }

    let settled = false;
    let latest = initial;
    let events = 0;
    let source: EventSourceLike;

    try {
      source = factory(url);
    } catch {
      resolve({ terminal: false, latest, events: 0 });
      return;
    }

    const finish = (
      outcome:
        | { terminal: true; submission: Submission; events: number }
        | { terminal: false; latest?: Submission; events: number },
    ) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      try {
        source.close();
      } catch {
        // Ignore close errors.
      }
      resolve(outcome);
    };

    const onAbort = () => finish({ terminal: false, latest, events });
    signal?.addEventListener('abort', onAbort, { once: true });

    const handlePayload = (rawData: string) => {
      if (!rawData) return;
      try {
        const parsed: unknown = JSON.parse(rawData);
        const submission = mergeSseSubmissionPayload(parsed, latest);
        if (!submission) return;
        events += 1;
        latest = submission;
        onUpdate?.(submission);
        if (isTerminalSubmissionStatus(submission.status)) {
          finish({ terminal: true, submission, events });
        }
      } catch {
        // Ignore keepalive / non-submission diagnostic frames.
      }
    };

    source.onmessage = (event) => handlePayload(event.data);
    source.addEventListener?.('submission', (event) => handlePayload(event.data));
    source.addEventListener?.('status', (event) => handlePayload(event.data));
    source.onerror = () => finish({ terminal: false, latest, events });
  });
}

export function mergeSseSubmissionPayload(
  parsed: unknown,
  base: Submission | undefined,
): Submission | null {
  try {
    return parseSubmission(parsed);
  } catch {
    if (!base || typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const rawStatus = record['status'];
    if (
      typeof rawStatus !== 'string' ||
      !(SUBMISSION_STATUSES as readonly string[]).includes(rawStatus)
    ) {
      return null;
    }
    const merged: Record<string, unknown> = {
      ...base,
      submissionId:
        typeof record['submissionId'] === 'string'
          ? record['submissionId']
          : typeof record['id'] === 'string'
            ? record['id']
            : base.submissionId,
      status: rawStatus as SubmissionStatus,
    };
    if ('executionId' in record) merged['executionId'] = record['executionId'];
    if ('exitCode' in record) merged['exitCode'] = record['exitCode'];
    if ('stdout' in record && typeof record['stdout'] === 'string') {
      merged['stdout'] = record['stdout'];
    }
    if ('stderr' in record && typeof record['stderr'] === 'string') {
      merged['stderr'] = record['stderr'];
    }
    if ('stdoutTruncated' in record && typeof record['stdoutTruncated'] === 'boolean') {
      merged['stdoutTruncated'] = record['stdoutTruncated'];
    }
    if ('stderrTruncated' in record && typeof record['stderrTruncated'] === 'boolean') {
      merged['stderrTruncated'] = record['stderrTruncated'];
    }
    if ('durationMs' in record) merged['durationMs'] = record['durationMs'];
    if ('testSummary' in record) merged['testSummary'] = record['testSummary'];
    if ('sourceFiles' in record) merged['sourceFiles'] = record['sourceFiles'];
    if ('executionMode' in record) merged['executionMode'] = record['executionMode'];
    if ('updatedAt' in record) merged['updatedAt'] = record['updatedAt'];
    if ('completedAt' in record) merged['completedAt'] = record['completedAt'];
    return parseSubmission(merged);
  }
}

export function generateIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    throw new Error('Web Crypto API is required to generate an idempotency key.');
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(createAbortError());
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createAbortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('Submission polling aborted.', 'AbortError');
  }
  const error = new Error('Submission polling aborted.');
  error.name = 'AbortError';
  return error;
}
