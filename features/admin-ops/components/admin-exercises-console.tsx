'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  AdminExerciseDryRunResult,
  AdminExerciseRecord,
  SubmissionRuntime,
} from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { AdminContentError } from '@/features/admin-content/components/admin-content-error';
import { createAdminOpsService, defaultExerciseTemplates } from '../admin-ops.service';
import styles from '../admin-ops.module.css';

export function AdminExercisesConsole() {
  const service = useMemo(() => createAdminOpsService(), []);
  const [exercises, setExercises] = useState<AdminExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown | null>(null);
  const [notice, setNotice] = useState('');
  const [dryRunResult, setDryRunResult] = useState<{
    exerciseId: string;
    result: AdminExerciseDryRunResult;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create form
  const initialTemplate = defaultExerciseTemplates('go');
  const [exerciseId, setExerciseId] = useState('');
  const [title, setTitle] = useState('');
  const [track, setTrack] = useState('go-fundamentals');
  const [runtime, setRuntime] = useState<SubmissionRuntime>('go');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>(
    'Intermediate',
  );
  const [estimatedMinutes, setEstimatedMinutes] = useState(20);
  const [summary, setSummary] = useState('');
  const [instructions, setInstructions] = useState('');
  const [starterPath, setStarterPath] = useState(initialTemplate.starterFiles[0]!.path);
  const [starterContent, setStarterContent] = useState(initialTemplate.starterFiles[0]!.content);
  const [testPath, setTestPath] = useState(initialTemplate.visibleTestFiles[0]!.path);
  const [testContent, setTestContent] = useState(initialTemplate.visibleTestFiles[0]!.content);

  useEffect(() => {
    let active = true;
    void service
      .listExercises()
      .then((list) => {
        if (active) setExercises(list);
      })
      .catch((cause) => {
        if (active) setError(cause);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service]);

  function handleRuntimeChange(nextRuntime: SubmissionRuntime) {
    setRuntime(nextRuntime);
    const tpl = defaultExerciseTemplates(nextRuntime);
    setStarterPath(tpl.starterFiles[0]!.path);
    setStarterContent(tpl.starterFiles[0]!.content);
    setTestPath(tpl.visibleTestFiles[0]!.path);
    setTestContent(tpl.visibleTestFiles[0]!.content);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!exerciseId.trim() || !title.trim() || !summary.trim() || !instructions.trim()) return;
    setError(null);
    setNotice('');
    try {
      const created = await service.createExercise({
        exerciseId: exerciseId.trim(),
        exerciseVersion: 'v1',
        title: title.trim(),
        track: track.trim() || 'go-fundamentals',
        difficulty,
        estimatedMinutes,
        runtime,
        summary: summary.trim(),
        instructions: instructions.trim(),
        starterFiles: [{ path: starterPath.trim() || 'solution.go', content: starterContent }],
        visibleTestFiles: [{ path: testPath.trim() || 'solution_test.go', content: testContent }],
      });
      setExercises((prev) => [
        created,
        ...prev.filter((item) => item.exerciseId !== created.exerciseId),
      ]);
      setExerciseId('');
      setTitle('');
      setSummary('');
      setInstructions('');
      setNotice(`Exercise "${created.exerciseId}" created.`);
    } catch (cause) {
      setError(cause);
    }
  }

  async function handleDryRun(id: string) {
    setBusyId(id);
    setError(null);
    setNotice('');
    try {
      const result = await service.dryRunExercise(id);
      setDryRunResult({ exerciseId: id, result });
      setNotice(
        result.queued
          ? `Sandbox dry-run queued for ${id} (${result.status}${result.submissionId ? ` · ${result.submissionId}` : ''}).`
          : `Sandbox dry-run finished for ${id}: ${result.status}.`,
      );
    } catch (cause) {
      setError(cause);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await service.deleteExercise(id);
      setExercises((prev) => prev.filter((item) => item.exerciseId !== id));
      setNotice(`Deleted exercise ${id}.`);
    } catch (cause) {
      setError(cause);
    } finally {
      setBusyId(null);
    }
  }

  const columns: readonly DataTableColumn<AdminExerciseRecord>[] = [
    {
      id: 'id',
      header: 'Exercise',
      render: (ex) => (
        <div>
          <strong>{ex.title}</strong>
          <p className={styles.hint}>
            <code>{ex.exerciseId}</code> · {ex.exerciseVersion}
          </p>
        </div>
      ),
    },
    {
      id: 'runtime',
      header: 'Runtime & Track',
      render: (ex) => (
        <div className={styles.inlineBar}>
          <Badge tone="brand">{ex.runtime.toUpperCase()}</Badge>
          <span>{ex.track}</span>
        </div>
      ),
    },
    {
      id: 'difficulty',
      header: 'Difficulty',
      render: (ex) => <Badge tone="neutral">{ex.difficulty}</Badge>,
    },
    {
      id: 'actions',
      header: 'Sandbox & Actions',
      align: 'right',
      render: (ex) => (
        <div className={styles.inlineBar} style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={styles.secondaryBtn}
            disabled={busyId === ex.exerciseId}
            onClick={() => void handleDryRun(ex.exerciseId)}
          >
            {busyId === ex.exerciseId ? 'Running…' : 'Sandbox Dry-Run'}
          </button>
          <button
            type="button"
            className={styles.dangerBtn}
            disabled={busyId === ex.exerciseId}
            onClick={() => void handleDelete(ex.exerciseId)}
          >
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div>
          <span className="eyebrow">Execution Catalog</span>
          <h1>Exercises &amp; Sandbox Dry-Run</h1>
          <p className={styles.intro}>
            Manage multi-runtime Practice IDE exercises across Go, Python, JavaScript/Node, and SQL
            and trigger sandbox dry-runs against the isolated execution engine.
          </p>
        </div>
      </header>

      {notice && (
        <p className="auth-notice" role="status">
          {notice}
        </p>
      )}
      {error ? <AdminContentError action="manage platform exercises" error={error} /> : null}

      {dryRunResult && (
        <section className={styles.card} aria-label="Sandbox dry-run output">
          <div className={styles.inlineBar} style={{ justifyContent: 'space-between' }}>
            <h2>Dry-Run Result: {dryRunResult.exerciseId}</h2>
            <Badge
              tone={
                dryRunResult.result.passed
                  ? 'success'
                  : dryRunResult.result.queued
                    ? 'warning'
                    : 'danger'
              }
            >
              {dryRunResult.result.status}
            </Badge>
          </div>
          <pre className={styles.outputBox}>
            {dryRunResult.result.stdout ||
              dryRunResult.result.stderr ||
              (dryRunResult.result.queued
                ? `Submission ${dryRunResult.result.submissionId ?? ''} accepted by execution queue (${dryRunResult.result.status}).`
                : '(no output)')}
          </pre>
        </section>
      )}

      <section className={styles.card} aria-labelledby="new-ex-heading">
        <h2 id="new-ex-heading">Register New Exercise</h2>
        <form className={styles.formGrid} onSubmit={handleCreate}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Exercise ID
              <input
                className={styles.input}
                placeholder="go-rate-limiter"
                value={exerciseId}
                onChange={(event) => setExerciseId(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Title
              <input
                className={styles.input}
                placeholder="Token Bucket Rate Limiter"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Track
              <input
                className={styles.input}
                value={track}
                onChange={(event) => setTrack(event.target.value)}
                required
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Runtime
              <select
                className={styles.select}
                value={runtime}
                onChange={(event) => handleRuntimeChange(event.target.value as SubmissionRuntime)}
              >
                <option value="go">Go</option>
                <option value="python">Python</option>
                <option value="javascript">JavaScript / Node</option>
                <option value="sql">SQL</option>
              </select>
            </label>
            <label className={styles.field}>
              Difficulty
              <select
                className={styles.select}
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as 'Beginner' | 'Intermediate' | 'Advanced')
                }
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </label>
            <label className={styles.field}>
              Est. Minutes
              <input
                className={styles.input}
                type="number"
                min={1}
                max={240}
                value={estimatedMinutes}
                onChange={(event) => setEstimatedMinutes(Number(event.target.value))}
                required
              />
            </label>
          </div>
          <label className={styles.field}>
            Summary
            <input
              className={styles.input}
              placeholder="Concise engineering goal and invariants…"
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              required
            />
          </label>
          <label className={styles.field}>
            Instructions
            <textarea
              className={styles.textarea}
              placeholder="Detailed problem statement, constraints, and edge cases…"
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
              required
            />
          </label>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Starter File ({starterPath})
              <textarea
                className={styles.textarea}
                value={starterContent}
                onChange={(event) => setStarterContent(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Visible Test File ({testPath})
              <textarea
                className={styles.textarea}
                value={testContent}
                onChange={(event) => setTestContent(event.target.value)}
                required
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.primaryBtn}>
              Create exercise
            </button>
          </div>
        </form>
      </section>

      <section className={styles.card}>
        <h2>Registered Exercises ({exercises.length})</h2>
        {loading ? (
          <p className={styles.hint} role="status">
            Loading exercises…
          </p>
        ) : (
          <DataTable
            caption="Platform practice exercises"
            columns={columns}
            rows={exercises}
            getRowKey={(row) => row.exerciseId}
            emptyMessage="No exercises returned from API."
          />
        )}
      </section>
    </div>
  );
}
