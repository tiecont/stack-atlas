import {
  api,
  isTerminalSubmissionStatus,
  type CreateSubmissionInput,
  type CreateSubmissionOptions,
  type ListSubmissionsInput,
  type Submission,
  type SubmissionListPage,
  type createApiClient,
} from '@/lib/api/client';

export type SubmissionApiTransport = Pick<
  ReturnType<typeof createApiClient>,
  'createSubmission' | 'listSubmissions' | 'getSubmission'
>;

export type PollSubmissionOptions = {
  initialSubmission?: Submission;
  pollIntervalMs?: number;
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

const DEFAULT_POLL_INTERVAL_MS = 800;
const DEFAULT_MAX_POLLS = 30;

export function createSubmissionService(client: SubmissionApiTransport = api) {
  function submitExercise(
    input: CreateSubmissionInput,
    options?: CreateSubmissionOptions,
  ): Promise<Submission> {
    return client.createSubmission(input, options);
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

  async function pollUntilTerminal(
    submissionId: string,
    options: PollSubmissionOptions = {},
  ): Promise<PollSubmissionResult> {
    const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const maxPolls = options.maxPolls ?? DEFAULT_MAX_POLLS;
    const sleep = options.sleep ?? abortableSleep;

    if (!Number.isInteger(maxPolls) || maxPolls < 1) {
      throw new TypeError('maxPolls must be a positive integer.');
    }
    if (!Number.isFinite(pollIntervalMs) || pollIntervalMs < 0) {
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
    while (attempts < maxPolls) {
      if (options.signal?.aborted) {
        throw createAbortError();
      }
      if (pollIntervalMs > 0 && (attempts > 0 || current !== undefined)) {
        await sleep(pollIntervalMs, options.signal);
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
    }

    if (!current) {
      throw new Error('Submission could not be loaded.');
    }
    return { submission: current, timedOut: true, attempts };
  }

  return Object.freeze({
    submitExercise,
    listRecentSubmissions,
    getSubmission,
    pollUntilTerminal,
  });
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
