'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AdminCheckpointRecord, AdminPathRecord } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { AdminContentError } from '@/features/admin-content/components/admin-content-error';
import { createAdminOpsService } from '../admin-ops.service';
import styles from '../admin-ops.module.css';

export function AdminPathsConsole() {
  const service = useMemo(() => createAdminOpsService(), []);
  const [paths, setPaths] = useState<AdminPathRecord[]>([]);
  const [checkpoints, setCheckpoints] = useState<AdminCheckpointRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown | null>(null);
  const [notice, setNotice] = useState('');

  // Path form
  const [pathId, setPathId] = useState('');
  const [pathTitle, setPathTitle] = useState('');
  const [pathDescription, setPathDescription] = useState('');
  const [pathDomain, setPathDomain] = useState('golang');

  // Authored checkpoint editor
  const [cpSlug, setCpSlug] = useState('articles/golang/types-zero-values');
  const [cpTitle, setCpTitle] = useState('');
  const [cpPrompt, setCpPrompt] = useState('');
  const [cpPromptVi, setCpPromptVi] = useState('');
  const [cpOptions, setCpOptions] = useState('Option A\nOption B\nOption C\nOption D');
  const [cpCorrectIndex, setCpCorrectIndex] = useState(0);
  const [cpExplanation, setCpExplanation] = useState('');
  const [cpAnchor, setCpAnchor] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      service.listPaths().catch(() => []),
      service.listCheckpoints().catch(() => []),
    ])
      .then(([pathList, cpList]) => {
        if (!active) return;
        setPaths(pathList);
        setCheckpoints(cpList);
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

  async function handleCreatePath(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pathId.trim() || !pathTitle.trim()) return;
    setError(null);
    setNotice('');
    try {
      const desc = pathDescription.trim() || pathTitle.trim();
      const created = await service.createPath({
        id: pathId.trim(),
        title: pathTitle.trim(),
        summary: desc,
        description: desc,
        level: 'Intermediate',
        domains: pathDomain.trim() ? [pathDomain.trim()] : [],
      });
      setPaths((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      setPathId('');
      setPathTitle('');
      setPathDescription('');
      setNotice(`Learning path "${created.title}" saved.`);
    } catch (cause) {
      setError(cause);
    }
  }

  async function handleSaveCheckpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cpSlug.trim() || !cpTitle.trim() || !cpPrompt.trim()) return;
    setError(null);
    setNotice('');
    const parsedOptions = cpOptions
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    try {
      const saved = await service.createCheckpoint({
        articleSlug: cpSlug.trim(),
        title: cpTitle.trim(),
        passingScore: 70,
        status: 'PUBLISHED',
        questions: [
          {
            id: 'q1',
            prompt: cpPrompt.trim(),
            ...(cpPromptVi.trim() ? { promptVi: cpPromptVi.trim() } : {}),
            options: parsedOptions.length >= 2 ? parsedOptions : ['Option A', 'Option B'],
            correctIndex: cpCorrectIndex,
            ...(cpExplanation.trim() ? { explanation: cpExplanation.trim() } : {}),
            ...(cpAnchor.trim() ? { sectionAnchor: cpAnchor.trim() } : {}),
          },
        ],
      });
      setCheckpoints((prev) => [saved, ...prev.filter((item) => item.id !== saved.id)]);
      setNotice(`Authored checkpoint saved for ${saved.articleSlug}.`);
    } catch (cause) {
      setError(cause);
    }
  }

  const pathColumns: readonly DataTableColumn<AdminPathRecord>[] = [
    {
      id: 'title',
      header: 'Career Learning Path',
      render: (row) => (
        <div>
          <strong>{row.title}</strong>
          <p className={styles.hint}>
            <code>{row.id}</code>
          </p>
        </div>
      ),
    },
    {
      id: 'domain',
      header: 'Domains',
      render: (row) => (
        <Badge tone="info">
          {row.domains && row.domains.length > 0 ? row.domains.join(', ') : 'multi-domain'}
        </Badge>
      ),
    },
    {
      id: 'level',
      header: 'Level',
      render: (row) => <Badge tone="success">{row.level || 'Intermediate'}</Badge>,
    },
    {
      id: 'action',
      header: 'Action',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          className={styles.dangerBtn}
          onClick={() =>
            void service
              .deletePath(row.id)
              .then(() => setPaths((prev) => prev.filter((item) => item.id !== row.id)))
              .catch(setError)
          }
        >
          Delete
        </button>
      ),
    },
  ];

  const checkpointColumns: readonly DataTableColumn<AdminCheckpointRecord>[] = [
    {
      id: 'slug',
      header: 'Article Checkpoint',
      render: (row) => (
        <div>
          <strong>{row.title}</strong>
          <p className={styles.hint}>
            <code>{row.articleSlug}</code>
          </p>
        </div>
      ),
    },
    {
      id: 'questions',
      header: 'Questions',
      align: 'right',
      render: (row) => (Array.isArray(row.questions) ? row.questions.length : 0),
    },
    {
      id: 'source',
      header: 'Status & Source',
      render: (row) => (
        <div className={styles.inlineBar}>
          <Badge tone={row.status === 'PUBLISHED' ? 'success' : 'neutral'}>{row.status}</Badge>
          <Badge tone="neutral">{row.source || 'cms'}</Badge>
        </div>
      ),
    },
    {
      id: 'action',
      header: 'Action',
      align: 'right',
      render: (row) => (
        <button
          type="button"
          className={styles.dangerBtn}
          onClick={() =>
            void service
              .deleteCheckpoint(row.id)
              .then(() => setCheckpoints((prev) => prev.filter((item) => item.id !== row.id)))
              .catch(setError)
          }
        >
          Delete
        </button>
      ),
    },
  ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div>
          <span className="eyebrow">Curriculum &amp; Assessment</span>
          <h1>Learning Paths &amp; Authored Checkpoints</h1>
          <p className={styles.intro}>
            Curate career learning paths and author bilingual comprehension checkpoints persisted
            directly into PostgreSQL.
          </p>
        </div>
      </header>

      {notice && (
        <p className="auth-notice" role="status">
          {notice}
        </p>
      )}
      {error ? <AdminContentError action="manage paths and checkpoints" error={error} /> : null}

      <section className={styles.card} aria-labelledby="admin-paths-form-heading">
        <h2 id="admin-paths-form-heading">Create Learning Path</h2>
        <form className={styles.formGrid} onSubmit={handleCreatePath}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Path ID
              <input
                className={styles.input}
                placeholder="platform-reliability-track"
                value={pathId}
                onChange={(event) => setPathId(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Title
              <input
                className={styles.input}
                placeholder="Platform Reliability Engineering"
                value={pathTitle}
                onChange={(event) => setPathTitle(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Primary Domain
              <input
                className={styles.input}
                value={pathDomain}
                onChange={(event) => setPathDomain(event.target.value)}
              />
            </label>
          </div>
          <label className={styles.field}>
            Description
            <input
              className={styles.input}
              placeholder="Core invariants, labs, and capstone mastery rubric…"
              value={pathDescription}
              onChange={(event) => setPathDescription(event.target.value)}
            />
          </label>
          <div>
            <button type="submit" className={styles.primaryBtn}>
              Save learning path
            </button>
          </div>
        </form>
        {!loading && (
          <DataTable
            caption="Learning paths"
            columns={pathColumns}
            rows={paths}
            getRowKey={(row) => row.id}
            emptyMessage="No database-authored learning paths yet."
          />
        )}
      </section>

      <section className={styles.card} aria-labelledby="admin-checkpoint-form-heading">
        <h2 id="admin-checkpoint-form-heading">Author Bilingual Checkpoint</h2>
        <form className={styles.formGrid} onSubmit={handleSaveCheckpoint}>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Article Slug
              <input
                className={styles.input}
                value={cpSlug}
                onChange={(event) => setCpSlug(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Checkpoint Title
              <input
                className={styles.input}
                placeholder="Zero Values Checkpoint"
                value={cpTitle}
                onChange={(event) => setCpTitle(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Section Anchor (optional)
              <input
                className={styles.input}
                placeholder="zero-values"
                value={cpAnchor}
                onChange={(event) => setCpAnchor(event.target.value)}
              />
            </label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Question Prompt (EN)
              <input
                className={styles.input}
                placeholder="What is the zero value of a Go slice?"
                value={cpPrompt}
                onChange={(event) => setCpPrompt(event.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Question Prompt (VI, optional)
              <input
                className={styles.input}
                placeholder="Giá trị zero value của slice trong Go là gì?"
                value={cpPromptVi}
                onChange={(event) => setCpPromptVi(event.target.value)}
              />
            </label>
          </div>
          <label className={styles.field}>
            Options (one per line)
            <textarea
              className={styles.textarea}
              value={cpOptions}
              onChange={(event) => setCpOptions(event.target.value)}
            />
          </label>
          <div className={styles.formRow}>
            <label className={styles.field}>
              Correct Option Index (0-based)
              <input
                className={styles.input}
                type="number"
                min={0}
                max={3}
                value={cpCorrectIndex}
                onChange={(event) => setCpCorrectIndex(Number(event.target.value))}
              />
            </label>
            <label className={styles.field}>
              Explanation
              <input
                className={styles.input}
                placeholder="Explain why the invariant holds in production…"
                value={cpExplanation}
                onChange={(event) => setCpExplanation(event.target.value)}
              />
            </label>
          </div>
          <div>
            <button type="submit" className={styles.primaryBtn}>
              Save checkpoint
            </button>
          </div>
        </form>

        <DataTable
          caption="Authored checkpoints"
          columns={checkpointColumns}
          rows={checkpoints}
          getRowKey={(row) => row.id}
          emptyMessage="No checkpoints loaded yet."
        />
      </section>
    </div>
  );
}
