'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  isTerminalSubmissionStatus,
  type Submission,
  type SubmissionStatus,
} from '@/lib/api/client';
import { sitePath } from '@/lib/site-path';
import { GO_PRACTICE_EXERCISES, buildSubmissionInput, findPracticeExercise } from '../exercises';
import { describeSubmissionError, type SubmissionErrorView } from '../submission-errors';
import { createSubmissionService, generateIdempotencyKey } from '../submission.service';
import styles from '../submission-workspace.module.css';

type ReferenceFileTab = 'go.mod' | 'solution_test.go';

type SubmissionWorkspaceProps = {
  pollIntervalMs?: number;
  maxPolls?: number;
};

function statusBadgeClass(status: SubmissionStatus): string {
  if (status === 'PASSED') return `${styles.statusBadge} ${styles.statusPassed}`;
  if (status === 'QUEUED' || status === 'RUNNING' || status === 'DRAFT') {
    return `${styles.statusBadge} ${styles.statusActive}`;
  }
  return `${styles.statusBadge} ${styles.statusFailed}`;
}

function upsertSubmission(items: readonly Submission[], next: Submission): Submission[] {
  const existingIndex = items.findIndex((item) => item.submissionId === next.submissionId);
  if (existingIndex === -1) return [next, ...items].slice(0, 10);
  return items.map((item, index) => (index === existingIndex ? next : item));
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function SubmissionWorkspace({
  pollIntervalMs = 800,
  maxPolls = 30,
}: SubmissionWorkspaceProps) {
  const service = useMemo(() => createSubmissionService(), []);
  const [selectedExerciseId, setSelectedExerciseId] = useState(
    GO_PRACTICE_EXERCISES[0]!.exerciseId,
  );
  const exercise = findPracticeExercise(selectedExerciseId);
  const [sourceCode, setSourceCode] = useState(exercise.starterSolutionContent);
  const [referenceTab, setReferenceTab] = useState<ReferenceFileTab>('solution_test.go');
  const [activeSubmission, setActiveSubmission] = useState<Submission | null>(null);
  const [recentSubmissions, setRecentSubmissions] = useState<Submission[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<SubmissionErrorView | null>(null);
  const [submitError, setSubmitError] = useState<SubmissionErrorView | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);
  const activeRunController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    service
      .listRecentSubmissions({ limit: 10 }, { signal: controller.signal })
      .then((page) => {
        if (controller.signal.aborted) return;
        setRecentSubmissions(page.items);
        setHistoryError(null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setHistoryError(describeSubmissionError(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });

    return () => {
      controller.abort();
      activeRunController.current?.abort();
    };
  }, [service]);

  function selectExercise(nextId: string) {
    const nextExercise = findPracticeExercise(nextId);
    setSelectedExerciseId(nextExercise.exerciseId);
    setSourceCode(nextExercise.starterSolutionContent);
    setSubmitError(null);
  }

  async function runPolling(submission: Submission, signal: AbortSignal) {
    setIsPolling(true);
    setPollingTimedOut(false);
    try {
      const result = await service.pollUntilTerminal(submission.submissionId, {
        initialSubmission: submission,
        pollIntervalMs,
        maxPolls,
        signal,
        onUpdate: (updated) => {
          setActiveSubmission(updated);
          setRecentSubmissions((current) => upsertSubmission(current, updated));
        },
      });
      setPollingTimedOut(result.timedOut);
    } catch (error: unknown) {
      if (!signal.aborted && !isAbortError(error)) {
        setSubmitError(describeSubmissionError(error));
      }
    } finally {
      if (!signal.aborted) setIsPolling(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    activeRunController.current?.abort();
    const controller = new AbortController();
    activeRunController.current = controller;

    setSubmitError(null);
    setPollingTimedOut(false);
    setIsSubmitting(true);

    try {
      const idempotencyKey = generateIdempotencyKey();
      const input = buildSubmissionInput(exercise, sourceCode);
      const created = await service.submitExercise(input, {
        idempotencyKey,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setActiveSubmission(created);
      setRecentSubmissions((current) => upsertSubmission(current, created));
      setHistoryError(null);
      setIsSubmitting(false);

      if (!isTerminalSubmissionStatus(created.status)) {
        await runPolling(created, controller.signal);
      }
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbortError(error)) return;
      setSubmitError(describeSubmissionError(error));
      setIsSubmitting(false);
    }
  }

  async function handleRefreshSubmission() {
    if (!activeSubmission) return;
    setSubmitError(null);
    try {
      const latest = await service.getSubmission(activeSubmission.submissionId);
      setActiveSubmission(latest);
      setRecentSubmissions((current) => upsertSubmission(current, latest));
      if (isTerminalSubmissionStatus(latest.status)) {
        setPollingTimedOut(false);
      }
    } catch (error: unknown) {
      setSubmitError(describeSubmissionError(error));
    }
  }

  async function handleSelectHistory(submissionId: string) {
    setSubmitError(null);
    setPollingTimedOut(false);
    try {
      const detail = await service.getSubmission(submissionId);
      setActiveSubmission(detail);
      setRecentSubmissions((current) => upsertSubmission(current, detail));
    } catch (error: unknown) {
      setSubmitError(describeSubmissionError(error));
    }
  }

  const isBusy = isSubmitting || isPolling;
  const referenceContent =
    referenceTab === 'go.mod' ? exercise.goModContent : exercise.testFileContent;

  return (
    <div className={styles.workspace}>
      <section className={styles.panel} aria-labelledby="exercise-heading">
        <div className={styles.exerciseBar}>
          <label className={styles.selectLabel} htmlFor="practice-exercise-select">
            <span id="exercise-heading">Go exercise</span>
            <select
              className={styles.select}
              id="practice-exercise-select"
              value={exercise.exerciseId}
              onChange={(event) => selectExercise(event.target.value)}
              disabled={isBusy}
            >
              {GO_PRACTICE_EXERCISES.map((item) => (
                <option key={item.exerciseId} value={item.exerciseId}>
                  {item.title} ({item.exerciseId} · {item.exerciseVersion})
                </option>
              ))}
            </select>
          </label>
          <span className={styles.runtimePill}>Runtime: Go · {exercise.entryPackage}</span>
        </div>
        <p className={styles.exerciseInstructions}>{exercise.instructions}</p>
      </section>

      {historyError?.kind === 'unauthenticated' && (
        <section className={`${styles.alertBox} ${styles.alertBoxWarning}`} role="status">
          <h2 className={styles.alertTitle}>{historyError.title}</h2>
          <p className={styles.alertText}>{historyError.message}</p>
          {historyError.loginHref && (
            <Link className={styles.loginLink} href={sitePath(historyError.loginHref)}>
              Sign in to run code
            </Link>
          )}
        </section>
      )}

      {submitError && (
        <section className={styles.alertBox} role="alert" aria-labelledby="submission-error-title">
          <h2 className={styles.alertTitle} id="submission-error-title">
            {submitError.title}
          </h2>
          <p className={styles.alertText}>{submitError.message}</p>
          {submitError.loginHref && (
            <Link className={styles.loginLink} href={sitePath(submitError.loginHref)}>
              Sign in
            </Link>
          )}
        </section>
      )}

      <div className={styles.workspaceGrid}>
        <section className={styles.panel} aria-label="Go code editor">
          <form className={styles.editorForm} onSubmit={handleSubmit}>
            <label className={styles.editorLabel} htmlFor="go-solution-editor">
              <span>Solution file (solution.go)</span>
              <span>{exercise.exerciseId}</span>
            </label>
            <textarea
              className={styles.editorTextarea}
              id="go-solution-editor"
              name="solution"
              spellCheck={false}
              value={sourceCode}
              onChange={(event) => setSourceCode(event.target.value)}
            />
            <div className={styles.actionRow}>
              <button
                className={styles.primaryButton}
                disabled={isBusy}
                type="submit"
                aria-busy={isBusy}
              >
                {isSubmitting
                  ? 'Submitting…'
                  : isPolling
                    ? 'Running tests…'
                    : 'Run & Submit Go Code'}
              </button>
              <button
                className={styles.secondaryButton}
                disabled={isBusy}
                type="button"
                onClick={() => setSourceCode(exercise.starterSolutionContent)}
              >
                Reset starter
              </button>
            </div>
          </form>

          <div className={styles.streamBlock}>
            <div className={styles.panelHeader}>
              <h3 className={styles.streamHeading}>Starter workspace files</h3>
              <div className={styles.tabList} role="tablist" aria-label="Read-only exercise files">
                {(['solution_test.go', 'go.mod'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={referenceTab === tab}
                    className={`${styles.tabButton}${
                      referenceTab === tab ? ` ${styles.tabButtonActive}` : ''
                    }`}
                    onClick={() => setReferenceTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            <pre className={styles.codePreview}>
              <code>{referenceContent}</code>
            </pre>
          </div>
        </section>

        <div className={styles.workspace}>
          <section
            className={styles.panel}
            aria-labelledby="execution-result-heading"
            aria-live="polite"
            aria-busy={isBusy}
          >
            <div className={styles.panelHeader}>
              <h2 id="execution-result-heading">Execution result</h2>
              {activeSubmission && (
                <span className={statusBadgeClass(activeSubmission.status)}>
                  {activeSubmission.status}
                </span>
              )}
            </div>

            {!activeSubmission ? (
              <p className={styles.streamEmpty}>
                Submit your Go solution to queue a sandboxed <code>go test</code> run.
              </p>
            ) : (
              <>
                {pollingTimedOut && (
                  <div className={`${styles.alertBox} ${styles.alertBoxWarning}`} role="status">
                    <p className={styles.alertTitle}>Execution still in progress</p>
                    <p className={styles.alertText}>
                      Polling paused after {maxPolls} checks. Refresh status to inspect completion.
                    </p>
                    <div>
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={handleRefreshSubmission}
                      >
                        Refresh status
                      </button>
                    </div>
                  </div>
                )}

                <div className={styles.metricsGrid}>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>Tests</span>
                    <span className={styles.metricValue}>
                      {activeSubmission.testSummary
                        ? `${activeSubmission.testSummary.passed}/${activeSubmission.testSummary.total} passed`
                        : 'Pending'}
                    </span>
                  </div>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>Exit code</span>
                    <span className={styles.metricValue}>
                      {activeSubmission.exitCode === null ? '—' : String(activeSubmission.exitCode)}
                    </span>
                  </div>
                  <div className={styles.metricCard}>
                    <span className={styles.metricLabel}>Duration</span>
                    <span className={styles.metricValue}>
                      {activeSubmission.durationMs === null
                        ? '—'
                        : `${activeSubmission.durationMs} ms`}
                    </span>
                  </div>
                </div>

                {activeSubmission.testSummary && activeSubmission.testSummary.failed > 0 && (
                  <p className={styles.alertText}>
                    Failed tests: {activeSubmission.testSummary.failed}
                  </p>
                )}

                <div className={styles.streamBlock}>
                  <h3 className={styles.streamHeading}>
                    Stdout{activeSubmission.stdoutTruncated ? ' (truncated)' : ''}
                  </h3>
                  {activeSubmission.stdout ? (
                    <pre className={styles.codePreview}>
                      <code>{activeSubmission.stdout}</code>
                    </pre>
                  ) : (
                    <p className={styles.streamEmpty}>No standard output recorded.</p>
                  )}
                </div>

                <div className={styles.streamBlock}>
                  <h3 className={styles.streamHeading}>
                    Stderr{activeSubmission.stderrTruncated ? ' (truncated)' : ''}
                  </h3>
                  {activeSubmission.stderr ? (
                    <pre className={styles.codePreview}>
                      <code>{activeSubmission.stderr}</code>
                    </pre>
                  ) : (
                    <p className={styles.streamEmpty}>No standard error recorded.</p>
                  )}
                </div>
              </>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="recent-submissions-heading">
            <div className={styles.panelHeader}>
              <h2 id="recent-submissions-heading">Recent submissions</h2>
            </div>

            {historyLoading ? (
              <p className={styles.streamEmpty}>Loading submission history…</p>
            ) : historyError && historyError.kind !== 'unauthenticated' ? (
              <p className={styles.streamEmpty}>{historyError.message}</p>
            ) : recentSubmissions.length === 0 ? (
              <p className={styles.streamEmpty}>No submissions yet for this session.</p>
            ) : (
              <ul className={styles.historyList}>
                {recentSubmissions.map((item) => (
                  <li key={item.submissionId}>
                    <button
                      type="button"
                      className={`${styles.historyButton}${
                        activeSubmission?.submissionId === item.submissionId
                          ? ` ${styles.historyButtonActive}`
                          : ''
                      }`}
                      onClick={() => handleSelectHistory(item.submissionId)}
                    >
                      <span className={styles.historyMeta}>
                        <strong>{item.exerciseId}</strong>
                        <span>{item.createdAt.slice(0, 19).replace('T', ' ')}</span>
                      </span>
                      <span className={statusBadgeClass(item.status)}>{item.status}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
