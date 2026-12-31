'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  MAX_PLAYGROUND_STDIN_BYTES,
  isTerminalSubmissionStatus,
  type AiHintResponse,
  type AiHintTier,
  type AiReviewResponse,
  type Submission,
  type SubmissionRuntime,
  type SubmissionStatus,
} from '@/lib/api/client';
import { Badge, StatusPulse } from '@/components/ui/badge';
import { Drawer } from '@/components/ui/drawer';
import { ExecutionStepStack, type ExecutionStep } from '@/components/ui/execution-step-stack';
import { SplitPane } from '@/components/ui/split-pane';
import {
  ALL_PRACTICE_EXERCISES,
  EXERCISE_TRACKS,
  buildPlaygroundInput,
  buildSubmissionInput,
  findPracticeExercise,
  fromCatalogExercise,
  primarySourceFilename,
  relatedConceptGuideForExercise,
  testReferenceFilename,
  type ExerciseDifficulty,
  type ExerciseTrack,
  type PracticeExercise,
} from '../exercises';
import { computeLineDiff, parseDiagnosticLines, parseTestOutput } from '../code-syntax';
import { describeSubmissionError, type SubmissionErrorView } from '../submission-errors';
import { createSubmissionService, generateIdempotencyKey } from '../submission.service';
import styles from '../submission-workspace.module.css';
import { CodeWorkspaceEditor, HighlightedCode } from './go-code-editor';

type ReferenceFileTab = 'test' | 'secondary';
type TerminalStreamTab = 'stdout' | 'stderr';
type RuntimeFilter = 'all' | SubmissionRuntime;
type ExerciseCompletionStatus = 'solved' | 'attempted' | 'unsolved';

const RUNTIME_TABS: ReadonlyArray<{ id: RuntimeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'go', label: 'Go' },
  { id: 'python', label: 'Python' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'sql', label: 'SQL' },
];

const DRAFT_STORAGE_PREFIX = 'stack-atlas-practice-draft:';
const STATUS_STORAGE_KEY = 'stack-atlas-practice-status-map';
const utf8ByteLength = (text: string): number => new TextEncoder().encode(text).byteLength;

type SubmissionWorkspaceProps = {
  pollIntervalMs?: number;
  maxPolls?: number;
  initialExerciseId?: string;
};

function readDraft(exerciseId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${exerciseId}`);
  } catch {
    return null;
  }
}

function writeDraft(exerciseId: string, content: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${exerciseId}`, content);
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

function clearDraft(exerciseId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${exerciseId}`);
  } catch {
    // Ignore storage failures.
  }
}

function readLocalStatusMap(): Record<string, ExerciseCompletionStatus> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STATUS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const safe: Record<string, ExerciseCompletionStatus> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === 'solved' || v === 'attempted') safe[k] = v;
    }
    return safe;
  } catch {
    return {};
  }
}

function writeLocalStatusMap(map: Record<string, ExerciseCompletionStatus>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STATUS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
  }
}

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

function runtimeDisplayName(runtime: SubmissionRuntime): string {
  switch (runtime) {
    case 'go':
      return 'Go';
    case 'python':
      return 'Python';
    case 'javascript':
      return 'JavaScript';
    case 'sql':
      return 'SQL';
  }
}

function describeTerminalStatus(
  status: SubmissionStatus,
  runtime: SubmissionRuntime,
  executionMode?: 'graded' | 'scratchpad',
): {
  headline: string;
  toneClass: string;
} {
  const label = runtimeDisplayName(runtime);
  if (executionMode === 'scratchpad' && status === 'PASSED') {
    return { headline: 'Scratchpad execution finished', toneClass: styles.terminalCardPassed };
  }
  switch (status) {
    case 'PASSED':
      return { headline: 'All tests passed', toneClass: styles.terminalCardPassed };
    case 'FAILED':
      return { headline: 'Test assertions failed', toneClass: styles.terminalCardFailed };
    case 'COMPILE_ERROR':
      return { headline: `${label} build failed to compile`, toneClass: styles.terminalCardFailed };
    case 'TIMEOUT':
      return { headline: 'Execution exceeded time limit', toneClass: styles.terminalCardFailed };
    case 'RUNTIME_ERROR':
    case 'SYSTEM_ERROR':
      return { headline: 'Runner encountered an error', toneClass: styles.terminalCardFailed };
    case 'RUNNING':
      return {
        headline:
          executionMode === 'scratchpad'
            ? `Running ${label} scratchpad…`
            : `Running sandboxed ${label} grader…`,
        toneClass: styles.terminalCardActive,
      };
    case 'QUEUED':
    case 'DRAFT':
      return {
        headline: `Queued for ${label} execution runner…`,
        toneClass: styles.terminalCardActive,
      };
  }
}

function upsertSubmission(items: readonly Submission[], next: Submission): Submission[] {
  const existingIndex = items.findIndex((item) => item.submissionId === next.submissionId);
  if (existingIndex === -1) return [next, ...items].slice(0, 15);
  return items.map((item, index) => (index === existingIndex ? next : item));
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function buildStepsForSubmission(
  submission: Submission | null,
  timestamps: Readonly<Record<string, number>>,
): ExecutionStep[] {
  if (!submission) return [];
  const label = runtimeDisplayName(submission.runtime);
  const isScratchpad = submission.executionMode === 'scratchpad';
  const isTerminal = isTerminalSubmissionStatus(submission.status);
  const isPassed = submission.status === 'PASSED';

  const queuedDone = submission.status !== 'DRAFT';
  const runningActive = submission.status === 'RUNNING';
  const runningDone = isTerminal;

  return [
    {
      id: 'queued',
      label: isScratchpad ? 'Queued scratchpad run' : 'Queued submission',
      detail: `${submission.exerciseId} · ${label}`,
      status: queuedDone ? 'success' : 'active',
      timestampMs: timestamps['QUEUED'] ?? Date.parse(submission.createdAt),
    },
    {
      id: 'running',
      label: isScratchpad
        ? `Running ${label} in isolated sandbox`
        : `Running ${label} grader suite`,
      detail: isScratchpad ? 'Ungraded scratchpad (0 evidence recorded)' : 'Public + hidden tests',
      status: runningDone ? 'success' : runningActive ? 'active' : 'pending',
      timestampMs:
        timestamps['RUNNING'] ??
        (submission.updatedAt ? Date.parse(submission.updatedAt) : undefined),
    },
    {
      id: 'terminal',
      label: isTerminal ? `Completed (${submission.status})` : 'Awaiting runner verdict',
      detail:
        submission.durationMs !== null
          ? `Duration ${submission.durationMs} ms · Exit ${submission.exitCode ?? '—'}`
          : undefined,
      status: isTerminal ? (isPassed ? 'success' : 'error') : 'pending',
      timestampMs:
        timestamps['TERMINAL'] ??
        (submission.completedAt ? Date.parse(submission.completedAt) : undefined),
    },
  ];
}

function languageForReferenceFile(
  filename: string | undefined,
  runtime: SubmissionRuntime,
): string {
  if (!filename) return runtime;
  if (filename.endsWith('.json')) return 'json';
  if (filename.endsWith('.sql')) return 'sql';
  if (filename.endsWith('.py')) return 'python';
  if (filename.endsWith('.js') || filename.endsWith('.mjs') || filename.endsWith('.ts')) {
    return 'javascript';
  }
  if (filename.endsWith('.yaml') || filename.endsWith('.yml')) return 'yaml';
  if (filename === 'go.mod') return 'go';
  return runtime;
}

export function SubmissionWorkspace({
  pollIntervalMs = 800,
  maxPolls = 30,
  initialExerciseId,
}: SubmissionWorkspaceProps) {
  const service = useMemo(() => createSubmissionService(), []);
  const [exercises, setExercises] = useState<readonly PracticeExercise[]>(ALL_PRACTICE_EXERCISES);
  const initialExercise = findPracticeExercise(
    initialExerciseId ?? ALL_PRACTICE_EXERCISES[0]!.exerciseId,
    ALL_PRACTICE_EXERCISES,
  );
  const [selectedExerciseId, setSelectedExerciseId] = useState(initialExercise.exerciseId);
  const exercise = findPracticeExercise(selectedExerciseId, exercises);
  const [sourceCode, setSourceCode] = useState(initialExercise.starterSolutionContent);
  const [draftSaved, setDraftSaved] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [runtimeFilter, setRuntimeFilter] = useState<RuntimeFilter>('all');
  const [trackFilter, setTrackFilter] = useState<ExerciseTrack | 'All'>('All');
  const [referenceTab, setReferenceTab] = useState<ReferenceFileTab>('test');
  const [terminalTab, setTerminalTab] = useState<TerminalStreamTab>('stdout');
  const [activeSubmission, setActiveSubmission] = useState<Submission | null>(null);
  const [recentSubmissions, setRecentSubmissions] = useState<Submission[]>([]);
  const [localStatusMap, setLocalStatusMap] = useState<Record<string, ExerciseCompletionStatus>>(
    {},
  );
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<SubmissionErrorView | null>(null);
  const [submitError, setSubmitError] = useState<SubmissionErrorView | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isScratchpadRunning, setIsScratchpadRunning] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [pollingTimedOut, setPollingTimedOut] = useState(false);

  // Workbench v3 state: collapsible explorer, zen mode, custom stdin, step timestamps, replay drawer, error jump
  const [explorerCollapsed, setExplorerCollapsed] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [stdinOpen, setStdinOpen] = useState(false);
  const [stdinValue, setStdinValue] = useState('');
  const [stepTimestamps, setStepTimestamps] = useState<Record<string, number>>({});
  const [replaySubmission, setReplaySubmission] = useState<Submission | null>(null);
  const [jumpToLine, setJumpToLine] = useState<{ line: number; seq: number } | null>(null);

  // Governed Socratic AI Tutor & Post-Pass Rubric Drawer state
  const [tutorOpen, setTutorOpen] = useState(false);
  const [aiHint, setAiHint] = useState<AiHintResponse | null>(null);
  const [aiReview, setAiReview] = useState<AiReviewResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const activeRunController = useRef<AbortController | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const jumpSeqRef = useRef(0);

  // Hydrate initial localStorage draft + solved status map after mount
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const saved = readDraft(initialExercise.exerciseId);
      if (saved !== null) {
        setSourceCode(saved);
        setDraftSaved(true);
      }
      setLocalStatusMap(readLocalStatusMap());
    });
    return () => {
      active = false;
    };
  }, [initialExercise.exerciseId]);

  // Global workbench shortcuts: Cmd/Ctrl+B toggles explorer, Cmd/Ctrl+Shift+F toggles Zen
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        setExplorerCollapsed((v) => !v);
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault();
        setZenMode((v) => !v);
      } else if (event.key === 'Escape' && zenMode) {
        setZenMode(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [zenMode]);

  // Load authoritative exercise catalog and recent submissions
  useEffect(() => {
    const controller = new AbortController();
    service
      .listExercises(undefined, { signal: controller.signal })
      .then((serverExercises) => {
        if (controller.signal.aborted || serverExercises.length === 0) return;
        const mapped = serverExercises.map(fromCatalogExercise);
        setExercises(mapped);
      })
      .catch(() => {
        // Keep built-in fallback catalog cleanly when API is offline or unauthenticated.
      });

    service
      .listRecentSubmissions({ limit: 15 }, { signal: controller.signal })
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

  // Autosave draft to localStorage per exercise
  useEffect(() => {
    if (sourceCode === exercise.starterSolutionContent) return;
    const timer = window.setTimeout(() => {
      writeDraft(exercise.exerciseId, sourceCode);
      setDraftSaved(true);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [exercise.exerciseId, exercise.starterSolutionContent, sourceCode]);

  const recordGradedCompletion = useCallback((submission: Submission) => {
    if (submission.executionMode === 'scratchpad') return;
    if (!isTerminalSubmissionStatus(submission.status)) return;
    setLocalStatusMap((current) => {
      const existing = current[submission.exerciseId];
      const nextStatus: ExerciseCompletionStatus =
        submission.status === 'PASSED' || existing === 'solved' ? 'solved' : 'attempted';
      if (existing === nextStatus) return current;
      const updated = { ...current, [submission.exerciseId]: nextStatus };
      writeLocalStatusMap(updated);
      return updated;
    });
  }, []);

  const exerciseStatusMap = useMemo(() => {
    const map: Record<string, ExerciseCompletionStatus> = { ...localStatusMap };
    for (const item of recentSubmissions) {
      if (item.executionMode === 'scratchpad') continue;
      if (item.status === 'PASSED') {
        map[item.exerciseId] = 'solved';
      } else if (map[item.exerciseId] !== 'solved') {
        map[item.exerciseId] = 'attempted';
      }
    }
    return map;
  }, [localStatusMap, recentSubmissions]);

  const solvedCount = useMemo(
    () => exercises.filter((item) => exerciseStatusMap[item.exerciseId] === 'solved').length,
    [exerciseStatusMap, exercises],
  );

  function selectExercise(nextId: string) {
    const nextExercise = findPracticeExercise(nextId, exercises);
    setSelectedExerciseId(nextExercise.exerciseId);
    const saved = readDraft(nextExercise.exerciseId);
    setSourceCode(saved ?? nextExercise.starterSolutionContent);
    setDraftSaved(saved !== null);
    setSubmitError(null);
    setReferenceTab('test');
    setAiHint(null);
    setAiReview(null);
    setAiError(null);
  }

  async function watchSubmission(submission: Submission, signal: AbortSignal) {
    setIsPolling(true);
    setPollingTimedOut(false);
    try {
      const result = await service.watchUntilTerminal(submission.submissionId, {
        initialSubmission: submission,
        pollIntervalMs,
        maxPolls,
        signal,
        onUpdate: (updated) => {
          const merged: Submission =
            submission.executionMode && !updated.executionMode
              ? { ...updated, executionMode: submission.executionMode }
              : updated;
          setActiveSubmission(merged);
          setRecentSubmissions((current) => upsertSubmission(current, merged));
          setStepTimestamps((prev) => {
            const now = Date.now();
            const next = { ...prev };
            if (merged.status === 'RUNNING' && !next['RUNNING']) next['RUNNING'] = now;
            if (isTerminalSubmissionStatus(merged.status) && !next['TERMINAL']) {
              next['TERMINAL'] = now;
            }
            return next;
          });
          recordGradedCompletion(merged);
          if (!merged.stdout && merged.stderr && merged.status === 'COMPILE_ERROR') {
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
    setAiReview(null);
    setStepTimestamps({ QUEUED: Date.now() });

    try {
      const idempotencyKey = generateIdempotencyKey();
      const input = buildSubmissionInput(exercise, sourceCode);
      const created = await service.submitExercise(input, {
        idempotencyKey,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const withLocalSource: Submission = created.sourceFiles
        ? created
        : { ...created, sourceFiles: input.sourceFiles };
      setActiveSubmission(withLocalSource);
      setRecentSubmissions((current) => upsertSubmission(current, withLocalSource));
      recordGradedCompletion(withLocalSource);
      setHistoryError(null);
      setIsSubmitting(false);

      if (!isTerminalSubmissionStatus(withLocalSource.status)) {
        await watchSubmission(withLocalSource, controller.signal);
      } else {
        setStepTimestamps((prev) => ({ ...prev, TERMINAL: Date.now() }));
      }
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbortError(error)) return;
      setSubmitError(describeSubmissionError(error));
      setIsSubmitting(false);
    }
  }

  async function handleRunScratchpad() {
    if (utf8ByteLength(stdinValue) > MAX_PLAYGROUND_STDIN_BYTES) {
      setSubmitError({
        kind: 'validation',
        title: 'Custom stdin exceeds 16 KiB limit',
        message: 'Trim your scratchpad standard input to 16,384 bytes or less and try again.',
      });
      return;
    }

    activeRunController.current?.abort();
    const controller = new AbortController();
    activeRunController.current = controller;

    setSubmitError(null);
    setPollingTimedOut(false);
    setTerminalTab('stdout');
    setIsScratchpadRunning(true);
    setStepTimestamps({ QUEUED: Date.now() });

    try {
      const idempotencyKey = generateIdempotencyKey();
      const input = buildPlaygroundInput(
        exercise,
        sourceCode,
        stdinValue.length > 0 ? stdinValue : undefined,
      );
      const created = await service.runScratchpad(input, {
        idempotencyKey,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const tagged: Submission = {
        ...created,
        executionMode: 'scratchpad',
        sourceFiles: created.sourceFiles ?? input.sourceFiles,
      };
      setActiveSubmission(tagged);
      setRecentSubmissions((current) => upsertSubmission(current, tagged));
      setHistoryError(null);
      setIsScratchpadRunning(false);

      if (!isTerminalSubmissionStatus(tagged.status)) {
        await watchSubmission(tagged, controller.signal);
      } else {
        setStepTimestamps((prev) => ({ ...prev, TERMINAL: Date.now() }));
      }
    } catch (error: unknown) {
      if (controller.signal.aborted || isAbortError(error)) return;
      setSubmitError(describeSubmissionError(error));
      setIsScratchpadRunning(false);
    }
  }

  async function handleRefreshSubmission() {
    if (!activeSubmission) return;
    setSubmitError(null);
    try {
      const latest = await service.getSubmission(activeSubmission.submissionId);
      setActiveSubmission(latest);
      setRecentSubmissions((current) => upsertSubmission(current, latest));
      recordGradedCompletion(latest);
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

  async function handleOpenReplay(item: Submission) {
    if (item.sourceFiles && item.sourceFiles.length > 0) {
      setReplaySubmission(item);
      return;
    }
    try {
      const detail = await service.getSubmission(item.submissionId);
      setRecentSubmissions((current) => upsertSubmission(current, detail));
      setReplaySubmission(detail);
    } catch {
      setReplaySubmission(item);
    }
  }

  async function handleRequestHint(tier: AiHintTier) {
    setTutorOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const response = await service.requestAiHint({
        exerciseId: exercise.exerciseId,
        runtime: exercise.runtime,
        sourceCode,
        tier,
        lastStderr: activeSubmission?.stderr || undefined,
        lastStdout: activeSubmission?.stdout || undefined,
      });
      setAiHint(response);
    } catch (error: unknown) {
      setAiError(
        error instanceof Error
          ? error.message
          : 'AI Tutor could not generate a hint. Sign in or check organization AI policy.',
      );
    } finally {
      setAiLoading(false);
    }
  }

  async function handleRequestReview() {
    if (!activeSubmission || activeSubmission.status !== 'PASSED') return;
    setTutorOpen(true);
    setAiLoading(true);
    setAiError(null);
    try {
      const response = await service.requestAiReview({
        exerciseId: exercise.exerciseId,
        runtime: exercise.runtime,
        sourceCode,
        submissionId: activeSubmission.submissionId,
      });
      setAiReview(response);
    } catch (error: unknown) {
      setAiError(
        error instanceof Error
          ? error.message
          : 'Post-pass rubric review is currently unavailable.',
      );
    } finally {
      setAiLoading(false);
    }
  }

  const isBusy = isSubmitting || isScratchpadRunning || isPolling;
  const primaryFile = primarySourceFilename(exercise);
  const testFile = testReferenceFilename(exercise);
  const secondaryFile =
    exercise.secondaryFilename ?? (exercise.runtime === 'go' ? 'go.mod' : undefined);
  const hasSecondaryFile = Boolean(secondaryFile && exercise.goModContent);
  const referenceContent =
    referenceTab === 'secondary' && hasSecondaryFile
      ? exercise.goModContent
      : exercise.testFileContent;
  const referenceFileName = referenceTab === 'secondary' ? secondaryFile : testFile;
  const conceptGuide = relatedConceptGuideForExercise(exercise);
  const stdinBytes = useMemo(() => utf8ByteLength(stdinValue), [stdinValue]);

  const filteredExercises = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return exercises.filter((item) => {
      if (runtimeFilter !== 'all' && item.runtime !== runtimeFilter) return false;
      if (trackFilter !== 'All' && item.track !== trackFilter) return false;
      if (!query) return true;
      return (
        item.title.toLocaleLowerCase().includes(query) ||
        item.exerciseId.toLocaleLowerCase().includes(query) ||
        item.summary.toLocaleLowerCase().includes(query) ||
        item.track.toLocaleLowerCase().includes(query) ||
        item.runtime.toLocaleLowerCase().includes(query)
      );
    });
  }, [exercises, runtimeFilter, searchQuery, trackFilter]);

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
    () =>
      activeSubmission ? parseTestOutput(activeSubmission.stdout, activeSubmission.runtime) : [],
    [activeSubmission],
  );

  const diagnostics = useMemo(
    () =>
      activeSubmission?.stderr
        ? parseDiagnosticLines(activeSubmission.stderr, activeSubmission.runtime)
        : [],
    [activeSubmission],
  );

  const executionSteps = useMemo(
    () => buildStepsForSubmission(activeSubmission, stepTimestamps),
    [activeSubmission, stepTimestamps],
  );

  const terminalStatusInfo = activeSubmission
    ? describeTerminalStatus(
        activeSubmission.status,
        activeSubmission.runtime,
        activeSubmission.executionMode,
      )
    : null;

  const replayPrimarySource = useMemo(() => {
    if (!replaySubmission?.sourceFiles || replaySubmission.sourceFiles.length === 0) return null;
    const found =
      replaySubmission.sourceFiles.find(
        (file) => file.path !== 'go.mod' && file.path !== 'schema.sql',
      ) ?? replaySubmission.sourceFiles[0];
    return found ?? null;
  }, [replaySubmission]);

  const replayDiff = useMemo(
    () => (replayPrimarySource ? computeLineDiff(replayPrimarySource.content, sourceCode) : []),
    [replayPrimarySource, sourceCode],
  );

  function triggerJumpToLine(line: number) {
    jumpSeqRef.current += 1;
    setJumpToLine({ line, seq: jumpSeqRef.current });
  }

  const leftPane = (
    <aside className={styles.ideLeftPane} aria-label="Exercise explorer and problem specification">
      <section className={styles.panel} aria-labelledby="explorer-heading">
        <div className={styles.panelHeader}>
          <div>
            <h2 id="explorer-heading">Exercise Explorer</h2>
            <p className={styles.explorerSub}>
              {exercises.length} sandboxed challenges across Go, Python, JavaScript &amp; SQL ·{' '}
              {solvedCount}/{exercises.length} solved
            </p>
          </div>
          <label className={styles.compactSelectLabel} htmlFor="practice-exercise-select">
            <span className="sr-only">Practice exercise</span>
            <select
              className={styles.select}
              id="practice-exercise-select"
              value={exercise.exerciseId}
              onChange={(event) => selectExercise(event.target.value)}
              disabled={isBusy}
            >
              {exercises.map((item) => (
                <option key={item.exerciseId} value={item.exerciseId}>
                  [{item.runtime.toUpperCase()}] {item.title} ({item.track})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.explorerControls}>
          <div className={styles.trackFilterBar} role="tablist" aria-label="Filter by runtime">
            {RUNTIME_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`runtime-tab-${tab.id}`}
                aria-selected={runtimeFilter === tab.id}
                aria-controls="exercise-catalog-panel"
                className={`${styles.filterPill}${
                  runtimeFilter === tab.id ? ` ${styles.filterPillActive}` : ''
                }`}
                onClick={() => setRuntimeFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Filter exercises"
            className={styles.searchInput}
            placeholder="Search exercises by title, runtime, track, or keyword…"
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

        <div
          className={styles.explorerList}
          id="exercise-catalog-panel"
          role="tabpanel"
          aria-labelledby={`runtime-tab-${runtimeFilter}`}
        >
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
                    const completion: ExerciseCompletionStatus =
                      exerciseStatusMap[item.exerciseId] ?? 'unsolved';
                    const statusSymbol =
                      completion === 'solved' ? '✓' : completion === 'attempted' ? '◐' : '○';
                    const statusLabel =
                      completion === 'solved'
                        ? 'Solved'
                        : completion === 'attempted'
                          ? 'Attempted'
                          : 'Unsolved';
                    const statusClass =
                      completion === 'solved'
                        ? styles.exerciseStatusSolved
                        : completion === 'attempted'
                          ? styles.exerciseStatusAttempted
                          : styles.exerciseStatusUnsolved;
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
                          <span className={styles.exerciseTitleWrap}>
                            <span
                              className={`${styles.exerciseStatusIcon} ${statusClass}`}
                              title={statusLabel}
                              aria-label={statusLabel}
                            >
                              {statusSymbol}
                            </span>
                            <span className={styles.exerciseItemTitle}>{item.title}</span>
                          </span>
                          <span className={styles.exerciseItemMeta}>
                            <span className={styles.minutesBadge}>
                              {runtimeDisplayName(item.runtime)}
                            </span>
                            <span className={difficultyBadgeClass(item.difficulty)}>
                              {item.difficulty}
                            </span>
                            <span className={styles.minutesBadge}>{item.estimatedMinutes}m</span>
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
            <span className={difficultyBadgeClass(exercise.difficulty)}>{exercise.difficulty}</span>
            <span className={styles.minutesBadge}>~{exercise.estimatedMinutes} min</span>
          </div>
          <span className={styles.runtimePill}>
            Runtime: {runtimeDisplayName(exercise.runtime)}
            {exercise.entryPackage && exercise.entryPackage !== '.'
              ? ` · ${exercise.entryPackage}`
              : ''}
          </span>
        </div>

        <h2 id="exercise-heading" className={styles.problemTitle}>
          {exercise.title}
        </h2>
        <p className={styles.problemSummary}>{exercise.summary}</p>
        <p className={styles.exerciseInstructions}>{exercise.instructions}</p>

        <div className={styles.streamBlock}>
          <Link className={styles.conceptGuideLink} href={conceptGuide.href}>
            Read concept guide: {conceptGuide.title} <span aria-hidden="true">→</span>
          </Link>
        </div>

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
            <div className={styles.tabList} role="tablist" aria-label="Read-only exercise files">
              <button
                type="button"
                role="tab"
                id="ref-tab-test"
                aria-selected={referenceTab === 'test'}
                aria-controls="ref-file-tabpanel"
                className={`${styles.tabButton}${
                  referenceTab === 'test' ? ` ${styles.tabButtonActive}` : ''
                }`}
                onClick={() => setReferenceTab('test')}
              >
                {testFile}
              </button>
              {hasSecondaryFile && secondaryFile && (
                <button
                  type="button"
                  role="tab"
                  id="ref-tab-secondary"
                  aria-selected={referenceTab === 'secondary'}
                  aria-controls="ref-file-tabpanel"
                  className={`${styles.tabButton}${
                    referenceTab === 'secondary' ? ` ${styles.tabButtonActive}` : ''
                  }`}
                  onClick={() => setReferenceTab('secondary')}
                >
                  {secondaryFile}
                </button>
              )}
            </div>
          </div>
          <pre
            id="ref-file-tabpanel"
            role="tabpanel"
            aria-labelledby={referenceTab === 'secondary' ? 'ref-tab-secondary' : 'ref-tab-test'}
            className={styles.codePreview}
          >
            <code>
              <HighlightedCode
                code={referenceContent}
                language={languageForReferenceFile(referenceFileName, exercise.runtime)}
              />
            </code>
          </pre>
        </div>
      </section>
    </aside>
  );

  const rightPane = (
    <div className={styles.ideRightPane}>
      <section className={styles.panel} aria-label="Code editor">
        <form ref={formRef} className={styles.editorForm} onSubmit={handleSubmit}>
          <CodeWorkspaceEditor
            id="go-solution-editor"
            name="solution"
            label={`Solution file (${primaryFile})`}
            filename={primaryFile}
            exerciseId={exercise.exerciseId}
            runtime={exercise.runtime}
            value={sourceCode}
            onChange={setSourceCode}
            onSubmitShortcut={() => formRef.current?.requestSubmit()}
            onScratchpadShortcut={() => void handleRunScratchpad()}
            jumpToLine={jumpToLine}
            onReset={() => {
              clearDraft(exercise.exerciseId);
              setDraftSaved(false);
              setSourceCode(exercise.starterSolutionContent);
            }}
            disabled={isBusy}
          />

          <div className={styles.actionRow}>
            <div className={styles.actionButtons}>
              {/* Submit button MUST remain the first focusable control after the editor for Escape->Tab keyboard flow */}
              <button
                className={styles.primaryButton}
                disabled={isBusy}
                type="submit"
                aria-busy={isSubmitting || isPolling}
              >
                {isSubmitting
                  ? 'Submitting…'
                  : isPolling
                    ? 'Running tests…'
                    : `Run & Submit ${runtimeDisplayName(exercise.runtime)} Code`}
              </button>
              <button
                className={styles.secondaryButton}
                disabled={isBusy}
                type="button"
                aria-busy={isScratchpadRunning}
                title="Run ungraded scratchpad (Ctrl/⌘ + ')"
                onClick={() => void handleRunScratchpad()}
              >
                {isScratchpadRunning ? 'Running scratchpad…' : "Run Scratchpad (⌘')"}
              </button>
              <button
                className={styles.secondaryButton}
                type="button"
                aria-expanded={stdinOpen}
                aria-controls="scratchpad-stdin-drawer"
                onClick={() => setStdinOpen((open) => !open)}
              >
                Custom stdin{stdinValue ? ' •' : ''}
              </button>
              <button
                className={styles.secondaryButton}
                type="button"
                aria-expanded={tutorOpen}
                aria-controls="ai-tutor-drawer"
                onClick={() => setTutorOpen((open) => !open)}
              >
                {tutorOpen ? 'Hide Socratic AI Tutor' : 'Socratic AI Tutor'}
              </button>
            </div>
            <span className={styles.idempotencyNote}>
              {draftSaved ? 'Draft autosaved locally · ' : ''}
              Server-authoritative grading · <kbd>Ctrl/⌘+Z</kbd> undo
            </span>
          </div>

          {stdinOpen && (
            <div id="scratchpad-stdin-drawer" className={styles.scratchpadDrawer}>
              <div className={styles.scratchpadHeader}>
                <label htmlFor="practice-scratchpad-stdin">
                  Scratchpad standard input (stdin, max 16 KiB)
                </label>
                <span
                  className={`${styles.scratchpadBytes}${
                    stdinBytes > MAX_PLAYGROUND_STDIN_BYTES ? ` ${styles.scratchpadBytesError}` : ''
                  }`}
                >
                  {stdinBytes.toLocaleString()} / {MAX_PLAYGROUND_STDIN_BYTES.toLocaleString()} B
                </span>
              </div>
              <textarea
                id="practice-scratchpad-stdin"
                className={styles.stdinTextarea}
                placeholder="Enter custom stdin lines passed to Run Scratchpad…"
                value={stdinValue}
                onChange={(event) => setStdinValue(event.target.value)}
                disabled={isBusy}
              />
              <span className={styles.explorerSub}>
                Scratchpad runs are ungraded and never record PRACTICED mastery evidence.
              </span>
            </div>
          )}
        </form>
      </section>

      {tutorOpen && (
        <section
          id="ai-tutor-drawer"
          className={styles.panel}
          aria-labelledby="ai-tutor-heading"
          aria-live="polite"
        >
          <div className={styles.panelHeader}>
            <div>
              <h2 id="ai-tutor-heading">Governed Socratic AI Tutor</h2>
              <p className={styles.explorerSub}>
                Progressive hints without leaking hidden tests · PII-scrubbed
              </p>
            </div>
            <div className={styles.trackFilterBar}>
              {([1, 2, 3] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={`${styles.filterPill}${
                    aiHint?.tier === tier ? ` ${styles.filterPillActive}` : ''
                  }`}
                  disabled={aiLoading}
                  onClick={() => void handleRequestHint(tier)}
                >
                  Level {tier} hint
                </button>
              ))}
              {activeSubmission?.status === 'PASSED' && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  disabled={aiLoading}
                  onClick={() => void handleRequestReview()}
                >
                  Post-Pass Rubric Review
                </button>
              )}
            </div>
          </div>

          {aiLoading && (
            <p className={styles.streamEmpty} role="status">
              Analyzing code structure and test diagnostics…
            </p>
          )}
          {aiError && (
            <p className={styles.alertText} role="alert">
              {aiError}
            </p>
          )}
          {aiHint && (
            <div className={styles.testCasesBlock}>
              <h3 className={styles.streamHeading}>Level {aiHint.tier} Socratic Guidance</h3>
              <p className={styles.exerciseInstructions}>{aiHint.hint}</p>
              {aiHint.guidingQuestions.length > 0 && (
                <ul className={styles.hintsList}>
                  {aiHint.guidingQuestions.map((question, idx) => (
                    <li key={idx}>{question}</li>
                  ))}
                </ul>
              )}
              {aiHint.policyNotice && <p className={styles.explorerSub}>{aiHint.policyNotice}</p>}
            </div>
          )}
          {aiReview && (
            <div className={styles.testCasesBlock}>
              <h3 className={styles.streamHeading}>
                Post-Pass Rubric Review · Score {aiReview.overallScore}/100
              </h3>
              <p className={styles.exerciseInstructions}>{aiReview.summary}</p>
              <ul className={styles.testCaseList}>
                {aiReview.rubric.map((item, idx) => (
                  <li key={idx} className={styles.testCaseRow}>
                    <span className={styles.testCasePass}>
                      {item.score}/{item.maxScore}
                    </span>
                    <strong>{item.criterion}</strong>
                    <span>{item.feedback}</span>
                  </li>
                ))}
              </ul>
              {aiReview.improvements.length > 0 && (
                <ul className={styles.hintsList}>
                  {aiReview.improvements.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <section
        className={styles.panel}
        aria-labelledby="execution-result-heading"
        aria-live="polite"
        aria-busy={isBusy}
      >
        <div className={styles.panelHeader}>
          <h2 id="execution-result-heading">Test Execution Terminal</h2>
          <div className={styles.terminalHeaderMeta}>
            {isPolling && <StatusPulse label="LIVE SSE" active />}
            {activeSubmission?.executionMode === 'scratchpad' && (
              <Badge tone="info">SCRATCHPAD</Badge>
            )}
            {activeSubmission && (
              <span className={statusBadgeClass(activeSubmission.status)}>
                {activeSubmission.status}
              </span>
            )}
          </div>
        </div>

        {!activeSubmission ? (
          <p className={styles.streamEmpty}>
            Submit your {runtimeDisplayName(exercise.runtime)} solution to stream a sandboxed test
            execution.
          </p>
        ) : (
          <>
            {terminalStatusInfo && (
              <div className={`${styles.terminalStatusCard} ${terminalStatusInfo.toneClass}`}>
                <strong>{terminalStatusInfo.headline}</strong>
                <span className={styles.terminalStatusMeta}>
                  Submission {activeSubmission.submissionId.slice(0, 8)} ·{' '}
                  {activeSubmission.exerciseId} · {activeSubmission.runtime}
                </span>
              </div>
            )}

            {executionSteps.length > 0 && (
              <div className={styles.streamBlock}>
                <ExecutionStepStack
                  title="Sandbox execution pipeline"
                  steps={executionSteps}
                  isRunning={!isTerminalSubmissionStatus(activeSubmission.status)}
                />
              </div>
            )}

            {pollingTimedOut && (
              <div className={`${styles.alertBox} ${styles.alertBoxWarning}`} role="status">
                <p className={styles.alertTitle}>Execution still in progress</p>
                <p className={styles.alertText}>
                  Status stream paused after {maxPolls} checks. Refresh status to inspect
                  completion.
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
                    : activeSubmission.executionMode === 'scratchpad'
                      ? 'Scratchpad'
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
                  {activeSubmission.durationMs === null ? '—' : `${activeSubmission.durationMs} ms`}
                </span>
              </div>
            </div>

            {activeSubmission.testSummary && activeSubmission.testSummary.failed > 0 && (
              <p className={styles.alertText}>
                Failed tests: {activeSubmission.testSummary.failed}
              </p>
            )}

            {diagnostics.length > 0 && (
              <div className={styles.diagnosticRow} role="group" aria-label="Compiler diagnostics">
                {diagnostics.map((diag, idx) => (
                  <button
                    key={`${diag.line}-${idx}`}
                    type="button"
                    className={styles.diagnosticChip}
                    onClick={() => triggerJumpToLine(diag.line)}
                  >
                    Jump to line {diag.line}
                    {diag.column ? `:${diag.column}` : ''}
                  </button>
                ))}
              </div>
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
                    id="stream-tab-stdout"
                    aria-selected={terminalTab === 'stdout'}
                    aria-controls="stream-tabpanel"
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
                    id="stream-tab-stderr"
                    aria-selected={terminalTab === 'stderr'}
                    aria-controls="stream-tabpanel"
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

              <div
                id="stream-tabpanel"
                role="tabpanel"
                aria-labelledby={
                  terminalTab === 'stdout' ? 'stream-tab-stdout' : 'stream-tab-stderr'
                }
              >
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
              <li key={item.submissionId} className={styles.historyItemRow}>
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
                    <strong>
                      {item.exerciseId} ({item.runtime})
                    </strong>
                    <span>
                      {item.createdAt.slice(0, 19).replace('T', ' ')}
                      {item.executionMode === 'scratchpad' ? ' · scratchpad' : ''}
                    </span>
                  </span>
                  <span className={statusBadgeClass(item.status)}>{item.status}</span>
                </button>
                <button
                  type="button"
                  className={styles.historyReplayButton}
                  onClick={() => void handleOpenReplay(item)}
                >
                  Replay / Diff
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <div className={`${styles.workspace}${zenMode ? ` ${styles.workspaceZen}` : ''}`}>
      <div className={styles.workbenchBar}>
        <div className={styles.workbenchBarGroup}>
          <button
            type="button"
            className={styles.secondaryButton}
            aria-pressed={!explorerCollapsed}
            onClick={() => setExplorerCollapsed((v) => !v)}
          >
            {explorerCollapsed ? 'Show Explorer (⌘B)' : 'Hide Explorer (⌘B)'}
          </button>
          <Badge tone="brand">
            {solvedCount}/{exercises.length} solved
          </Badge>
        </div>
        <div className={styles.workbenchBarGroup}>
          <button
            type="button"
            className={styles.secondaryButton}
            aria-pressed={zenMode}
            onClick={() => setZenMode((v) => !v)}
          >
            {zenMode ? 'Exit Zen focus' : 'Zen focus'}
          </button>
        </div>
      </div>

      {historyError?.kind === 'unauthenticated' && (
        <section className={`${styles.alertBox} ${styles.alertBoxWarning}`} role="status">
          <h2 className={styles.alertTitle}>{historyError.title}</h2>
          <p className={styles.alertText}>{historyError.message}</p>
          {historyError.loginHref && (
            <Link className={styles.loginLink} href={historyError.loginHref}>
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
            <Link className={styles.loginLink} href={submitError.loginHref}>
              Sign in
            </Link>
          )}
        </section>
      )}

      <SplitPane
        direction="horizontal"
        defaultRatio={42}
        minRatio={26}
        maxRatio={65}
        storageKey="stack-atlas-practice-split-ratio"
        collapsedFirst={explorerCollapsed}
        label="Resize problem explorer and code editor"
        className={styles.ideSplitContainer}
        first={leftPane}
        second={rightPane}
      />

      <Drawer
        open={Boolean(replaySubmission)}
        onClose={() => setReplaySubmission(null)}
        title="Submission Code Replay & Diff"
        subtitle={
          replaySubmission
            ? `${replaySubmission.exerciseId} · ${replaySubmission.status} · ${replaySubmission.createdAt.slice(0, 19).replace('T', ' ')}`
            : undefined
        }
        footer={
          replayPrimarySource ? (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setSourceCode(replayPrimarySource.content);
                setReplaySubmission(null);
              }}
            >
              Load into editor
            </button>
          ) : undefined
        }
      >
        {!replayPrimarySource ? (
          <p className={styles.streamEmpty}>Source files were not captured for this submission.</p>
        ) : (
          <div className={styles.diffContainer}>
            <h3 className={styles.streamHeading}>
              Diff vs current editor buffer ({replayPrimarySource.path})
            </h3>
            <pre className={styles.diffPre}>
              <code>
                {replayDiff.map((entry, idx) => (
                  <span
                    key={idx}
                    className={`${styles.diffLine} ${
                      entry.kind === 'add'
                        ? styles.diffLineAdd
                        : entry.kind === 'remove'
                          ? styles.diffLineRemove
                          : styles.diffLineSame
                    }`}
                  >
                    {entry.kind === 'add' ? '+ ' : entry.kind === 'remove' ? '- ' : '  '}
                    {entry.text}
                  </span>
                ))}
              </code>
            </pre>
          </div>
        )}
      </Drawer>
    </div>
  );
}
