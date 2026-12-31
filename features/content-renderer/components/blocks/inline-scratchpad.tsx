'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import {
  ApiError,
  MAX_PLAYGROUND_STDIN_BYTES,
  api,
  isTerminalSubmissionStatus,
  type Submission,
  type SubmissionRuntime,
} from '@/lib/api/client';
import {
  createSubmissionService,
  generateIdempotencyKey,
} from '@/features/submissions/submission.service';

function filenameForRuntime(runtime: SubmissionRuntime): string {
  switch (runtime) {
    case 'python':
      return 'main.py';
    case 'javascript':
      return 'main.mjs';
    case 'sql':
      return 'query.sql';
    case 'go':
    default:
      return 'main.go';
  }
}

export function InlineScratchpad({
  runtime,
  initialCode,
  exerciseId,
}: {
  runtime: SubmissionRuntime;
  initialCode: string;
  exerciseId?: string;
}) {
  const editorId = useId();
  const stdinId = useId();
  const abortRef = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(initialCode);
  const [stdin, setStdin] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Submission | null>(null);
  const [error, setError] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function handleRun() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setNeedsAuth(false);
    if (new TextEncoder().encode(stdin).byteLength > MAX_PLAYGROUND_STDIN_BYTES) {
      setError('Custom stdin input cannot exceed 16 KiB.');
      return;
    }
    setRunning(true);
    try {
      const service = createSubmissionService();
      const sourceFiles = [{ path: filenameForRuntime(runtime), content: code }];
      if (runtime === 'go') {
        sourceFiles.unshift({
          path: 'go.mod',
          content: 'module stackatlas.local/scratchpad\n\ngo 1.24\n',
        });
      }
      const created = await api.runPlayground(
        {
          runtime,
          sourceFiles,
          ...(stdin.length > 0 ? { stdin } : {}),
          ...(exerciseId ? { exerciseId } : {}),
        },
        { idempotencyKey: generateIdempotencyKey(), signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setResult(created);
      if (!isTerminalSubmissionStatus(created.status)) {
        const final = await service.watchUntilTerminal(created.submissionId, {
          initialSubmission: created,
          signal: controller.signal,
          pollIntervalMs: 500,
          maxPolls: 20,
          onUpdate: (next) => {
            if (!controller.signal.aborted) setResult(next);
          },
        });
        if (!controller.signal.aborted) setResult(final.submission);
      }
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 401) {
        setNeedsAuth(true);
        setError('Sign in to execute snippets in the isolated sandbox.');
      } else {
        setError(
          cause instanceof Error ? cause.message : 'Unable to run snippet in sandbox right now.',
        );
      }
    } finally {
      if (!controller.signal.aborted) setRunning(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="content-code-run"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Hide Scratchpad' : 'Run in Scratchpad'}
      </button>

      {open && (
        <div className="inline-scratchpad" role="region" aria-label="Inline scratchpad playground">
          <label className="sr-only" htmlFor={editorId}>
            Editable {runtime} scratchpad code
          </label>
          <textarea
            id={editorId}
            className="inline-scratchpad-editor"
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <label htmlFor={stdinId}>
            <span className="sr-only">Standard input (stdin, optional)</span>
            <textarea
              id={stdinId}
              className="inline-scratchpad-stdin"
              placeholder="Optional stdin lines passed to your snippet…"
              value={stdin}
              onChange={(event) => setStdin(event.target.value)}
            />
          </label>
          <div className="inline-scratchpad-controls">
            <button
              type="button"
              className="button button-primary"
              disabled={running}
              onClick={() => void handleRun()}
            >
              {running ? 'Running in sandbox…' : 'Run snippet'}
            </button>
            <Link
              className="text-link"
              href={
                exerciseId ? `/practice/?exercise=${encodeURIComponent(exerciseId)}` : '/practice/'
              }
            >
              Open full Practice IDE →
            </Link>
          </div>
          {error && (
            <p className="auth-error" role="alert">
              {error}{' '}
              {needsAuth && (
                <Link className="text-link" href="/login/">
                  Sign in
                </Link>
              )}
            </p>
          )}
          {result && (
            <pre className="inline-scratchpad-output" role="status" aria-live="polite">
              <code>
                {result.stdout ||
                  result.stderr ||
                  `Exited (${result.status}, code ${result.exitCode ?? '—'}).`}
              </code>
            </pre>
          )}
        </div>
      )}
    </>
  );
}
