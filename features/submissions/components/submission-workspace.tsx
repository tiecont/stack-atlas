'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  isTerminalSubmissionStatus,
  type Submission,
  type SubmissionStatus,
} from '@/lib/api/client';
import { sitePath } from '@/lib/site-path';
import {
  EXERCISE_TRACKS,
  GO_PRACTICE_EXERCISES,
  buildSubmissionInput,
  findPracticeExercise,
  type ExerciseDifficulty,
  type ExerciseTrack,
  type PracticeExercise,
} from '../exercises';
import { parseGoTestOutput } from '../go-syntax';
import { describeSubmissionError, type SubmissionErrorView } from '../submission-errors';
import { createSubmissionService, generateIdempotencyKey } from '../submission.service';
import styles from '../submission-workspace.module.css';
import { GoCodeEditor, GoHighlightedCode } from './go-code-editor';

type ReferenceFileTab = 'go.mod' | 'solution_test.go';
type TerminalStreamTab = 'stdout' | 'stderr';

type SubmissionWorkspaceProps = {
  pollIntervalMs?: number;
  maxPolls?: number;
  initialExerciseId?: string;
};

function statusBadgeClass(status: SubmissionStatus): string {
  if (status === 'PASSED') return `${styles.statusBadge} ${styles.statusPassed}`;
  if (status === 'QUEUED' || status === 'RUNNING' || status === 'DRAFT') {
    return `${styles.statusBadge} ${styles.statusActive}`;
  }
  return `${styles.statusBadge} ${styles.statusFailed}`;
}

function difficultyBadgeClass(difficulty: ExerciseDifficulty): string {
  if (difficulty === 'Beginner') return `${styles.difficultyBadge} ${styles.difficultyBeginner}`;
  if (difficulty === 'Intermediate')
    return `${styles.difficultyBadge} ${styles.difficultyIntermediate}`;
  return `${styles.difficultyBadge} ${styles.difficultyAdvanced}`;
}

function describeTerminalStatus(status: SubmissionStatus): {
  headline: string;
  toneClass: string;
} {
  switch (status) {
    case 'PASSED':
      return { headline: 'All tests passed', toneClass: styles.terminalCardPassed };
    case 'FAILED':
      return { headline: 'Test assertions failed', toneClass: styles.terminalCardFailed };
    case 'COMPILE_ERROR':
      return { headline: 'Go build failed to compile', toneClass: styles.terminalCardFailed };
    case 'TIMEOUT':
      return { headline: 'Execution exceeded time limit', toneClass: styles.terminalCardFailed };
    case 'RUNTIME_ERROR':
    case 'SYSTEM_ERROR':
      return { headline: 'Runner encountered an error', toneClass: styles.terminalCardFailed };
    case 'RUNNING':
      return { headline: 'Running sandboxed go test…', toneClass: styles.terminalCardActive };
    case 'QUEUED':
    case 'DRAFT':
      return { headline: 'Queued for Go execution runner…', toneClass: styles.terminalCardActive };
  }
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
  initialExerciseId,
}: SubmissionWorkspaceProps) {
  const service = useMemo(() => createSubmissionService(), []);
  const initialExercise = findPracticeExercise(
    initialExerciseId ?? GO_PRACTICE_EXERCISES[0]!.exerciseId,
  );
  const [selectedExerciseId, setSelectedExerciseId] = useState(initialExercise.exerciseId);
  const exercise = findPracticeExercise(selectedExerciseId);
  const [sourceCode, setSourceCode] = useState(initialExercise.starterSolutionContent);
  const [searchQuery, setSearchQuery] = useState('');
  const [trackFilter, setTrackFilter] = useState<ExerciseTrack | 'All'>('All');
  const [referenceTab, setReferenceTab] = useState<ReferenceFileTab>('solution_test.go');
  const [terminalTab, setTerminalTab] = useState<TerminalStreamTab>('stdout');
  const [activeSubmission, setActiveSubmission] = useState<Submission | null>(null);
  const [recentSubmissions, setRecentSubmissions] = useState<Submission[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<SubmissionErrorView | null>(null);
  const [submitError, setSubmitError] = useState<SubmissionErrorView | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);
  const activeRunController = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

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
          if (!updated.stdout && updated.stderr && updated.status === 'COMPILE_ERROR') {
            setTerminalTab('stderr');
          }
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
    setTerminalTab('stdout');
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
      if (!detail.stdout && detail.stderr) {
        setTerminalTab('stderr');
      } else {
        setTerminalTab('stdout');
      }
    } catch (error: unknown) {
      setSubmitError(describeSubmissionError(error));
    }
  }

  const isBusy = isSubmitting || isPolling;
  const referenceContent =
    referenceTab === 'go.mod' ? exercise.goModContent : exercise.testFileContent;

  const filteredExercises = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return GO_PRACTICE_EXERCISES.filter((item) => {
      if (trackFilter !== 'All' && item.track !== trackFilter) return false;
      if (!query) return true;
      return (
        item.title.toLocaleLowerCase().includes(query) ||
        item.exerciseId.toLocaleLowerCase().includes(query) ||
        item.summary.toLocaleLowerCase().includes(query) ||
        item.track.toLocaleLowerCase().includes(query)
      );
    });
  }, [searchQuery, trackFilter]);

  const groupedExercises = useMemo(() => {
    const groups = new Map<ExerciseTrack, PracticeExercise[]>();
    for (const track of EXERCISE_TRACKS) groups.set(track, []);
    for (const item of filteredExercises) {
      groups.get(item.track)?.push(item);
    }
    return EXERCISE_TRACKS.map((track) => ({
      track,
      items: groups.get(track) ?? [],
    })).filter((group) => group.items.length > 0);
  }, [filteredExercises]);

  const parsedTestCases = useMemo(
    () => (activeSubmission ? parseGoTestOutput(activeSubmission.stdout) : []),
    [activeSubmission],
  );

  const terminalStatusInfo = activeSubmission
    ? describeTerminalStatus(activeSubmission.status)
    : null;

  return (
    <div className={styles.workspace}>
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

      <div className={styles.ideSplitGrid}>
        <aside
          className={styles.ideLeftPane}
          aria-label="Exercise explorer and problem specification"
        >
          <section className={styles.panel} aria-labelledby="explorer-heading">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="explorer-heading">Exercise Explorer</h2>
                <p className={styles.explorerSub}>
                  {GO_PRACTICE_EXERCISES.length} curated Go challenges across 4 tracks
                </p>
              </div>
              <label className={styles.compactSelectLabel} htmlFor="practice-exercise-select">
                <span className="sr-only">Go exercise</span>
                <select
                  className={styles.select}
                  id="practice-exercise-select"
                  value={exercise.exerciseId}
                  onChange={(event) => selectExercise(event.target.value)}
                  disabled={isBusy}
                >
                  {GO_PRACTICE_EXERCISES.map((item) => (
                    <option key={item.exerciseId} value={item.exerciseId}>
                      {item.title} ({item.track})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className={styles.explorerControls}>
              <input
                type="search"
                aria-label="Filter Go exercises"
                className={styles.searchInput}
                placeholder="Search exercises by title, track, or keyword…"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              <div className={styles.trackFilterBar} role="group" aria-label="Filter by track">
                {(['All', ...EXERCISE_TRACKS] as const).map((track) => (
                  <button
                    key={track}
                    type="button"
                    aria-pressed={trackFilter === track}
                    className={`${styles.filterPill}${
                      trackFilter === track ? ` ${styles.filterPillActive}` : ''
                    }`}
                    onClick={() => setTrackFilter(track)}
                  >
                    {track}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.explorerList} role="region" aria-label="Exercise catalog">
              {groupedExercises.length === 0 ? (
                <p className={styles.streamEmpty}>No exercises match your current filter.</p>
              ) : (
                groupedExercises.map(({ track, items }) => (
                  <div key={track} className={styles.trackGroup}>
                    <div className={styles.trackGroupHeader}>
                      <span>{track}</span>
                      <span>{items.length}</span>
                    </div>
                    <ul className={styles.exerciseList}>
                      {items.map((item) => {
                        const selected = item.exerciseId === exercise.exerciseId;
                        return (
                          <li key={item.exerciseId}>
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-current={selected ? 'true' : undefined}
                              className={`${styles.exerciseItemButton}${
                                selected ? ` ${styles.exerciseItemButtonActive}` : ''
                              }`}
                              onClick={() => selectExercise(item.exerciseId)}
                            >
                              <span className={styles.exerciseItemTitle}>{item.title}</span>
                              <span className={styles.exerciseItemMeta}>
                                <span className={difficultyBadgeClass(item.difficulty)}>
                                  {item.difficulty}
                                </span>
                                <span className={styles.minutesBadge}>
                                  {item.estimatedMinutes}m
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="exercise-heading">
            <div className={styles.problemHeader}>
              <div className={styles.problemBadges}>
                <span className={styles.trackPill}>{exercise.track}</span>
                <span className={difficultyBadgeClass(exercise.difficulty)}>
                  {exercise.difficulty}
                </span>
                <span className={styles.minutesBadge}>~{exercise.estimatedMinutes} min</span>
              </div>
              <span className={styles.runtimePill}>
                {exercise.entryPackage === '.'
                  ? 'Runtime: Go · Root package'
                  : `Runtime: Go · ${exercise.entryPackage}`}
              </span>
            </div>

            <h2 id="exercise-heading" className={styles.problemTitle}>
              {exercise.title}
            </h2>
            <p className={styles.problemSummary}>{exercise.summary}</p>
            <p className={styles.exerciseInstructions}>{exercise.instructions}</p>

            {exercise.hints.length > 0 && (
              <details className={styles.hintsAccordion}>
                <summary className={styles.hintsSummary}>Hints ({exercise.hints.length})</summary>
                <ol className={styles.hintsList}>
                  {exercise.hints.map((hint, index) => (
                    <li key={index}>
                      {hint.split(/(`[^`]+`)/g).map((part, partIndex) =>
                        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
                          <code key={partIndex} className={styles.hintCode}>
                            {part.slice(1, -1)}
                          </code>
                        ) : (
                          part
                        ),
                      )}
                    </li>
                  ))}
                </ol>
              </details>
            )}

            <div className={styles.streamBlock}>
              <div className={styles.panelHeader}>
                <h3 className={styles.streamHeading}>Starter workspace files</h3>
                <div
                  className={styles.tabList}
                  role="tablist"
                  aria-label="Read-only exercise files"
                >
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
                <code>
                  {referenceTab === 'solution_test.go' ? (
                    <GoHighlightedCode code={referenceContent} />
                  ) : (
                    referenceContent
                  )}
                </code>
              </pre>
            </div>
          </section>
        </aside>

        <div className={styles.ideRightPane}>
          <section className={styles.panel} aria-label="Go code editor">
            <form ref={formRef} className={styles.editorForm} onSubmit={handleSubmit}>
              <GoCodeEditor
                id="go-solution-editor"
                name="solution"
                label="Solution file (solution.go)"
                filename="solution.go"
                exerciseId={exercise.exerciseId}
                value={sourceCode}
                onChange={setSourceCode}
                onSubmitShortcut={() => formRef.current?.requestSubmit()}
                onReset={() => setSourceCode(exercise.starterSolutionContent)}
                disabled={isBusy}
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
                <span className={styles.idempotencyNote}>
                  Protected with <code>Idempotency-Key</code> · Press <kbd>Esc</kbd> then{' '}
                  <kbd>Tab</kbd> to jump to submit
                </span>
              </div>
            </form>
          </section>

          <section
            className={styles.panel}
            aria-labelledby="execution-result-heading"
            aria-live="polite"
            aria-busy={isBusy}
          >
            <div className={styles.panelHeader}>
              <h2 id="execution-result-heading">Test Execution Terminal</h2>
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
                {terminalStatusInfo && (
                  <div className={`${styles.terminalStatusCard} ${terminalStatusInfo.toneClass}`}>
                    <strong>{terminalStatusInfo.headline}</strong>
                    <span className={styles.terminalStatusMeta}>
                      Submission {activeSubmission.submissionId.slice(0, 8)} ·{' '}
                      {activeSubmission.exerciseId}
                    </span>
                  </div>
                )}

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

                {parsedTestCases.length > 0 && (
                  <div className={styles.testCasesBlock}>
                    <h3 className={styles.streamHeading}>Test case breakdown</h3>
                    <ul className={styles.testCaseList}>
                      {parsedTestCases.map((tc, index) => (
                        <li key={`${tc.name}-${index}`} className={styles.testCaseRow}>
                          <span
                            className={
                              tc.status === 'PASS'
                                ? styles.testCasePass
                                : tc.status === 'FAIL'
                                  ? styles.testCaseFail
                                  : styles.testCaseSkip
                            }
                          >
                            {tc.status}
                          </span>
                          <code className={styles.testCaseName}>{tc.name}</code>
                          {tc.duration && (
                            <span className={styles.testCaseDuration}>{tc.duration}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className={styles.streamBlock}>
                  <div className={styles.panelHeader}>
                    <div
                      className={styles.tabList}
                      role="tablist"
                      aria-label="Execution output streams"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={terminalTab === 'stdout'}
                        className={`${styles.tabButton}${
                          terminalTab === 'stdout' ? ` ${styles.tabButtonActive}` : ''
                        }`}
                        onClick={() => setTerminalTab('stdout')}
                      >
                        Stdout{activeSubmission.stdoutTruncated ? ' (truncated)' : ''}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={terminalTab === 'stderr'}
                        className={`${styles.tabButton}${
                          terminalTab === 'stderr' ? ` ${styles.tabButtonActive}` : ''
                        }`}
                        onClick={() => setTerminalTab('stderr')}
                      >
                        Stderr{activeSubmission.stderr ? ' •' : ''}
                        {activeSubmission.stderrTruncated ? ' (truncated)' : ''}
                      </button>
                    </div>
                  </div>

                  {terminalTab === 'stdout' ? (
                    activeSubmission.stdout ? (
                      <pre className={styles.codePreview}>
                        <code>{activeSubmission.stdout}</code>
                      </pre>
                    ) : (
                      <p className={styles.streamEmpty}>No standard output recorded.</p>
                    )
                  ) : activeSubmission.stderr ? (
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
