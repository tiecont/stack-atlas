import { ApiError } from '@/lib/api/client';

export type SubmissionErrorKind =
  | 'unauthenticated'
  | 'forbidden'
  | 'validation'
  | 'conflict'
  | 'rate-limited'
  | 'unavailable'
  | 'network';

export interface SubmissionErrorView {
  kind: SubmissionErrorKind;
  title: string;
  message: string;
  loginHref?: string;
}

export function describeSubmissionError(error: unknown): SubmissionErrorView {
  if (!(error instanceof ApiError)) {
    return {
      kind: error instanceof TypeError ? 'validation' : 'network',
      title: error instanceof TypeError ? 'Invalid submission' : 'Request failed',
      message:
        error instanceof Error && error.message
          ? error.message
          : 'The submission service could not be reached. Check your connection and try again.',
    };
  }

  switch (error.status) {
    case 401:
      return {
        kind: 'unauthenticated',
        title: 'Sign in required',
        message: 'Sign in to submit Go exercises and track execution results.',
        loginHref: '/login/',
      };
    case 403:
      return {
        kind: 'forbidden',
        title: 'Access denied',
        message: error.problem.detail || 'Your account does not have permission to submit code.',
      };
    case 400:
    case 422:
      return {
        kind: 'validation',
        title: error.problem.title || 'Invalid submission',
        message: error.problem.detail || 'Check your Go source files and try again.',
      };
    case 409:
      return {
        kind: 'conflict',
        title: error.problem.title || 'Duplicate or conflicting submission',
        message:
          error.problem.detail ||
          'This idempotency key conflicts with another submission. Try submitting again.',
      };
    case 429:
      return {
        kind: 'rate-limited',
        title: 'Too many submissions',
        message: error.problem.detail || 'Rate limit reached. Wait a moment before running again.',
      };
    default:
      if (error.status >= 500) {
        return {
          kind: 'unavailable',
          title: 'Execution service unavailable',
          message:
            error.problem.detail ||
            'The submission service is temporarily unavailable. Try again shortly.',
        };
      }
      return {
        kind: 'unavailable',
        title: error.problem.title || 'Submission request failed',
        message: error.problem.detail || `The API rejected the request (${error.status}).`,
      };
  }
}
