'use client';

import { useEffect, useRef, useState } from 'react';
import { BlockRenderer } from '@/features/content-renderer';
import type { ContentRevisionDiff } from '@/lib/api/client';
import {
  createAdminContentService,
  type ContentItem,
  type ContentRevision,
  type ContentRevisionSummary,
} from '../admin-content.service';
import { describeAdminContentError } from '../admin-content-errors';
import styles from '../admin-content.module.css';
import { AdminContentError } from './admin-content-error';

const service = createAdminContentService();

type WorkflowAction =
  'submit_review' | 'return_draft' | 'reopen_draft' | 'publish' | 'archive' | 'restore';

type WorkflowOutcome =
  | { kind: 'published'; revisionNumber: number; verified: true }
  | { kind: 'published'; revisionNumber: number; verified: false; message: string }
  | { kind: 'archived'; archivedAt: string | null }
  | { kind: 'transitioned'; heading: string; detail: string };

function hasPermission(permissions: readonly string[] | null, required: string[]): boolean {
  if (!permissions) return true;
  if (permissions.includes('*') || permissions.includes('admin:*')) return true;
  return required.some((perm) => permissions.includes(perm));
}

export function AdminContentPublishingWorkflow({
  item,
  revisions,
  refreshing,
  onRefresh,
}: {
  item: ContentItem;
  revisions: ContentRevisionSummary[];
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const initialRevisionId = item.latestRevisionId ?? revisions[0]?.revisionId ?? '';
  const [selection, setSelection] = useState<{
    contentId: string;
    latestRevisionId: string | null;
    revisionId: string;
  }>();
  const selectedRevisionId =
    selection?.contentId === item.contentId && selection.latestRevisionId === item.latestRevisionId
      ? selection.revisionId
      : initialRevisionId;
  const [previewResult, setPreviewResult] = useState<
    | { contentId: string; revisionId: string; revision: ContentRevision; error: null }
    | { contentId: string; revisionId: string; revision: null; error: unknown }
  >();
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [confirmAction, setConfirmAction] = useState<WorkflowAction | null>(null);
  const [operation, setOperation] = useState<WorkflowAction | null>(null);
  const [actionError, setActionError] = useState<{ action: WorkflowAction; cause: unknown }>();
  const [outcome, setOutcome] = useState<WorkflowOutcome>();
  const [diffBaseId, setDiffBaseId] = useState<string>(revisions[1]?.revisionId ?? '');
  const [diffResult, setDiffResult] = useState<ContentRevisionDiff | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [diffError, setDiffError] = useState<unknown | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const preview =
    previewResult?.contentId === item.contentId && previewResult.revisionId === selectedRevisionId
      ? previewResult
      : undefined;
  const selectedSummary = revisions.find((revision) => revision.revisionId === selectedRevisionId);
  const busy = operation !== null || refreshing;

  useEffect(() => {
    let active = true;
    void service.getAccountPermissions().then((perms) => {
      if (active) setPermissions(perms);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedRevisionId) return;
    let active = true;
    void service
      .getRevision(item.contentId, selectedRevisionId)
      .then((revision) => {
        if (active)
          setPreviewResult({
            contentId: item.contentId,
            revisionId: selectedRevisionId,
            revision,
            error: null,
          });
      })
      .catch((cause: unknown) => {
        if (active)
          setPreviewResult({
            contentId: item.contentId,
            revisionId: selectedRevisionId,
            revision: null,
            error: cause,
          });
      });
    return () => {
      active = false;
    };
  }, [item.contentId, selectedRevisionId]);

  function chooseAction(action: WorkflowAction) {
    setActionError(undefined);
    setOutcome(undefined);
    setConfirmAction(action);
    dialogRef.current?.showModal();
  }

  async function handleCompareRevisions() {
    if (!diffBaseId || !selectedRevisionId || diffBaseId === selectedRevisionId) return;
    setDiffLoading(true);
    setDiffError(null);
    try {
      const diff = await service.diffRevisions(item.contentId, diffBaseId, selectedRevisionId);
      setDiffResult(diff);
    } catch (cause) {
      setDiffError(cause);
      setDiffResult(null);
    } finally {
      setDiffLoading(false);
    }
  }

  async function confirm() {
    const action = confirmAction;
    if (!action || busy || (!selectedRevisionId && action === 'publish')) return;
    setOperation(action);
    setActionError(undefined);
    setOutcome(undefined);
    try {
      if (action === 'submit_review') {
        await service.submitForReview(item.contentId);
        setOutcome({
          kind: 'transitioned',
          heading: 'Submitted for editorial review',
          detail: 'Status moved from DRAFT to IN_REVIEW. A reviewer can now publish or return it.',
        });
        onRefresh();
      } else if (action === 'return_draft') {
        await service.returnToDraft(item.contentId);
        setOutcome({
          kind: 'transitioned',
          heading: 'Returned to draft',
          detail: 'Status moved from IN_REVIEW back to DRAFT for additional edits.',
        });
        onRefresh();
      } else if (action === 'reopen_draft') {
        await service.reopenDraft(item.contentId);
        setOutcome({
          kind: 'transitioned',
          heading: 'Draft reopened',
          detail:
            'Status moved to DRAFT so new revisions can be authored while live content stays served.',
        });
        onRefresh();
      } else if (action === 'restore') {
        await service.restoreContent(item.contentId);
        setOutcome({
          kind: 'transitioned',
          heading: 'Content restored to draft',
          detail: 'Status moved from ARCHIVED back to DRAFT.',
        });
        onRefresh();
      } else if (action === 'publish') {
        const published = await service.publishRevision(item.contentId, selectedRevisionId);
        if (published.contentId !== item.contentId || published.revisionId !== selectedRevisionId) {
          throw new TypeError('The API published a different content revision than requested.');
        }
        onRefresh();
        try {
          const publicContent = await service.getPublicContent(item.slug);
          const verified =
            publicContent.contentId === item.contentId &&
            publicContent.slug === item.slug &&
            publicContent.publishedRevisionId === selectedRevisionId;
          setOutcome(
            verified
              ? { kind: 'published', revisionNumber: published.revisionNumber, verified: true }
              : {
                  kind: 'published',
                  revisionNumber: published.revisionNumber,
                  verified: false,
                  message:
                    publicContent.contentId !== item.contentId || publicContent.slug !== item.slug
                      ? 'Public read returned another content item.'
                      : `Public read still serves revision ${publicContent.publishedRevisionId}.`,
                },
          );
        } catch (cause) {
          setOutcome({
            kind: 'published',
            revisionNumber: published.revisionNumber,
            verified: false,
            message: describeAdminContentError(cause, 'verify the published revision').message,
          });
        }
      } else {
        const archived = await service.archiveContent(item.contentId);
        if (archived.contentId !== item.contentId || archived.status !== 'ARCHIVED') {
          throw new TypeError('The API did not confirm that this content item was archived.');
        }
        setOutcome({ kind: 'archived', archivedAt: archived.archivedAt });
        onRefresh();
      }
    } catch (cause) {
      setActionError({ action, cause });
    } finally {
      setOperation(null);
      setConfirmAction(null);
      if (dialogRef.current?.open) dialogRef.current.close();
    }
  }

  const canUpdate = hasPermission(permissions, ['content:update', 'content:create']);
  const canPublish = hasPermission(permissions, ['content:publish']);
  const canArchive = hasPermission(permissions, ['content:archive']);

  return (
    <section aria-labelledby="publishing-workflow-heading" className={styles.workflowSection}>
      <div className={styles.sectionHeader}>
        <h2 id="publishing-workflow-heading">Preview, diff, and publishing lifecycle</h2>
        {item.publishedRevisionId && (
          <span className={styles.publishedMark}>
            Published revision {revisionNumberLabel(revisions, item.publishedRevisionId)}
          </span>
        )}
      </div>

      <div className={styles.workflowToolbar}>
        <label className={styles.fieldLabel} htmlFor="preview-revision">
          Revision to preview
          <select
            className={styles.select}
            disabled={busy || revisions.length === 0}
            id="preview-revision"
            onChange={(event) => {
              setSelection({
                contentId: item.contentId,
                latestRevisionId: item.latestRevisionId,
                revisionId: event.target.value,
              });
              setActionError(undefined);
              setOutcome(undefined);
              setDiffResult(null);
            }}
            value={selectedRevisionId}
          >
            {revisions.map((revision) => (
              <option key={revision.revisionId} value={revision.revisionId}>
                Revision {revision.revisionNumber}
                {revision.publishedAt ? ' · Published' : ''}
              </option>
            ))}
          </select>
        </label>

        <div className={styles.workflowActions}>
          {item.status === 'DRAFT' && canUpdate && (
            <button
              className={styles.primaryButton}
              disabled={busy || !selectedSummary}
              onClick={() => chooseAction('submit_review')}
              type="button"
            >
              Submit for review
            </button>
          )}
          {item.status === 'IN_REVIEW' && canPublish && (
            <button
              className={styles.primaryButton}
              disabled={busy || !selectedSummary || !preview?.revision}
              onClick={() => chooseAction('publish')}
              type="button"
            >
              Publish selected revision
            </button>
          )}
          {item.status === 'IN_REVIEW' && canUpdate && (
            <button
              className={styles.secondaryButton}
              disabled={busy}
              onClick={() => chooseAction('return_draft')}
              type="button"
            >
              Return to draft
            </button>
          )}
          {item.status === 'PUBLISHED' && canUpdate && (
            <button
              className={styles.secondaryButton}
              disabled={busy}
              onClick={() => chooseAction('reopen_draft')}
              type="button"
            >
              Reopen draft
            </button>
          )}
          {item.status === 'PUBLISHED' && canPublish && (
            <button
              className={styles.primaryButton}
              disabled={
                busy ||
                !selectedSummary ||
                !preview?.revision ||
                selectedRevisionId === item.publishedRevisionId
              }
              onClick={() => chooseAction('publish')}
              type="button"
            >
              {selectedRevisionId === item.publishedRevisionId
                ? 'Currently live revision'
                : 'Republish selected revision'}
            </button>
          )}
          {item.status !== 'ARCHIVED' && canArchive && (
            <button
              className={styles.dangerButton}
              disabled={busy}
              onClick={() => chooseAction('archive')}
              type="button"
            >
              Archive content
            </button>
          )}
          {item.status === 'ARCHIVED' && (canUpdate || canArchive) && (
            <button
              className={styles.primaryButton}
              disabled={busy}
              onClick={() => chooseAction('restore')}
              type="button"
            >
              Restore to draft
            </button>
          )}
        </div>
      </div>

      {revisions.length >= 2 && (
        <div className={styles.workflowToolbar}>
          <label className={styles.fieldLabel} htmlFor="diff-base-revision">
            Compare against revision
            <select
              className={styles.select}
              disabled={diffLoading}
              id="diff-base-revision"
              onChange={(event) => {
                setDiffBaseId(event.target.value);
                setDiffResult(null);
              }}
              value={diffBaseId}
            >
              <option value="">Select baseline revision…</option>
              {revisions
                .filter((revision) => revision.revisionId !== selectedRevisionId)
                .map((revision) => (
                  <option key={revision.revisionId} value={revision.revisionId}>
                    R{revision.revisionNumber}
                    {revision.publishedAt ? ' · Published' : ''}
                  </option>
                ))}
            </select>
          </label>
          <div className={styles.workflowActions}>
            <button
              className={styles.secondaryButton}
              disabled={diffLoading || !diffBaseId || diffBaseId === selectedRevisionId}
              onClick={() => void handleCompareRevisions()}
              type="button"
            >
              {diffLoading ? 'Comparing…' : 'Compare block diff'}
            </button>
          </div>
        </div>
      )}

      {diffError ? <AdminContentError action="compare revisions" error={diffError} /> : null}
      {diffResult && <RevisionDiffPanel diff={diffResult} />}

      {item.status === 'ARCHIVED' && (
        <p className={styles.notice} role="status">
          Archived{item.archivedAt ? ` on ${formatDate(item.archivedAt)}` : ''}. Restore to draft to
          resume editing or republishing.
        </p>
      )}
      {actionError && (
        <AdminContentError
          action={describeActionLabel(actionError.action)}
          error={actionError.cause}
        />
      )}
      {outcome?.kind === 'transitioned' && (
        <section aria-live="polite" className={styles.workflowSuccess} role="status">
          <h3>{outcome.heading}</h3>
          <p>{outcome.detail}</p>
        </section>
      )}
      {outcome?.kind === 'published' && (
        <section
          aria-live="polite"
          className={outcome.verified ? styles.workflowSuccess : styles.workflowWarning}
          role={outcome.verified ? 'status' : 'alert'}
        >
          <h3>Revision {outcome.revisionNumber} published</h3>
          <p>
            {outcome.verified
              ? 'Public content now serves this revision.'
              : `Publication succeeded, but public verification did not match: ${outcome.message}`}
          </p>
        </section>
      )}
      {outcome?.kind === 'archived' && (
        <p className={styles.workflowSuccess} role="status">
          Content archived{outcome.archivedAt ? ` on ${formatDate(outcome.archivedAt)}` : ''}.
        </p>
      )}

      {preview && preview.revision === null && (
        <AdminContentError action="load the selected revision preview" error={preview.error} />
      )}
      {!selectedRevisionId && <p className={styles.fieldHint}>No revisions are available.</p>}
      {selectedRevisionId && !preview && (
        <p aria-live="polite" className={styles.fieldHint} role="status">
          Loading revision preview…
        </p>
      )}
      {preview?.revision && (
        <div className={styles.previewSurface}>
          <header className={styles.previewHeading}>
            <h3>{preview.revision.document.title}</h3>
            <p>{preview.revision.document.description}</p>
          </header>
          <BlockRenderer document={preview.revision.document} mode="preview" />
        </div>
      )}

      <dialog
        aria-labelledby="workflow-confirm-heading"
        className={styles.workflowDialog}
        onClose={() => setConfirmAction(null)}
        ref={dialogRef}
      >
        <h2 id="workflow-confirm-heading">
          {confirmHeading(confirmAction, selectedSummary?.revisionNumber)}
        </h2>
        <p>{confirmDescription(confirmAction)}</p>
        <div className={styles.formFooter}>
          <button
            className={styles.secondaryButton}
            disabled={operation !== null}
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            Cancel
          </button>
          <button
            className={confirmAction === 'archive' ? styles.dangerButton : styles.primaryButton}
            disabled={operation !== null}
            onClick={() => void confirm()}
            type="button"
          >
            {operation ? 'Working…' : confirmButtonLabel(confirmAction)}
          </button>
        </div>
      </dialog>
    </section>
  );
}

function formatDiffPayload(value: unknown): string {
  if (value === undefined || value === null) return '(empty)';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function RevisionDiffPanel({ diff }: { diff: ContentRevisionDiff }) {
  const modified = diff.changes.filter((change) => change.kind !== 'unchanged');
  return (
    <section className={styles.previewSurface} aria-label="Revision block diff">
      <div className={styles.sectionHeader}>
        <h3>
          Block diff ({diff.changes.filter((c) => c.kind === 'added').length} added,{' '}
          {diff.changes.filter((c) => c.kind === 'modified').length} modified,{' '}
          {diff.changes.filter((c) => c.kind === 'removed').length} removed)
        </h3>
        {diff.titleChanged && <span className={styles.publishedMark}>Title changed</span>}
        {diff.descriptionChanged && (
          <span className={styles.publishedMark}>Description changed</span>
        )}
      </div>
      {modified.length === 0 ? (
        <p className={styles.fieldHint}>No block changes between these two revisions.</p>
      ) : (
        <ol className={styles.revisionList}>
          {modified.map((change) => (
            <li
              key={`${change.kind}:${change.blockId}`}
              className={styles.revisionItem}
              style={{ display: 'grid', gap: 8 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <strong>{change.kind.toUpperCase()}</strong>
                <code>{change.blockId}</code>
                <span className={styles.revisionMeta}>
                  {change.beforeType && change.afterType && change.beforeType !== change.afterType
                    ? `${change.beforeType} → ${change.afterType}`
                    : (change.afterType ?? change.beforeType ?? 'block')}
                </span>
              </div>
              {(change.before !== undefined || change.after !== undefined) && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 10,
                  }}
                >
                  <div>
                    <small className={styles.revisionMeta}>Before</small>
                    <pre
                      style={{
                        margin: '4px 0 0',
                        padding: 10,
                        borderRadius: 8,
                        border: '1px solid var(--danger-border)',
                        background: 'var(--danger-bg)',
                        color: 'var(--danger-fg)',
                        fontSize: 12,
                        overflowX: 'auto',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {formatDiffPayload(change.before)}
                    </pre>
                  </div>
                  <div>
                    <small className={styles.revisionMeta}>After</small>
                    <pre
                      style={{
                        margin: '4px 0 0',
                        padding: 10,
                        borderRadius: 8,
                        border: '1px solid var(--success-border)',
                        background: 'var(--success-bg)',
                        color: 'var(--success-fg)',
                        fontSize: 12,
                        overflowX: 'auto',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {formatDiffPayload(change.after)}
                    </pre>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function describeActionLabel(action: WorkflowAction): string {
  switch (action) {
    case 'submit_review':
      return 'submit content for review';
    case 'return_draft':
      return 'return content to draft';
    case 'reopen_draft':
      return 'reopen content as draft';
    case 'publish':
      return 'publish this revision';
    case 'archive':
      return 'archive content';
    case 'restore':
      return 'restore archived content';
  }
}

function confirmHeading(action: WorkflowAction | null, revisionNumber?: number): string {
  switch (action) {
    case 'submit_review':
      return 'Submit draft for review?';
    case 'return_draft':
      return 'Return content to draft?';
    case 'reopen_draft':
      return 'Reopen draft for new edits?';
    case 'restore':
      return 'Restore archived content to draft?';
    case 'publish':
      return `Publish revision ${revisionNumber ?? ''}?`;
    case 'archive':
    default:
      return 'Archive this content?';
  }
}

function confirmDescription(action: WorkflowAction | null): string {
  switch (action) {
    case 'submit_review':
      return 'This moves the item from DRAFT to IN_REVIEW so an authorized reviewer can publish it.';
    case 'return_draft':
      return 'This returns the item from IN_REVIEW to DRAFT for further authoring changes.';
    case 'reopen_draft':
      return 'This transitions the item to DRAFT so you can append new revisions without unpublishing the current live revision.';
    case 'restore':
      return 'This restores the archived item to DRAFT status.';
    case 'publish':
      return 'The selected immutable revision will become the public version.';
    case 'archive':
    default:
      return 'This content will no longer be available through public content reads.';
  }
}

function confirmButtonLabel(action: WorkflowAction | null): string {
  switch (action) {
    case 'submit_review':
      return 'Submit for review';
    case 'return_draft':
      return 'Return to draft';
    case 'reopen_draft':
      return 'Reopen draft';
    case 'restore':
      return 'Restore to draft';
    case 'publish':
      return 'Publish revision';
    case 'archive':
    default:
      return 'Archive content';
  }
}

function revisionNumberLabel(revisions: ContentRevisionSummary[], revisionId: string): string {
  const revision = revisions.find((candidate) => candidate.revisionId === revisionId);
  return revision ? `R${revision.revisionNumber}` : revisionId.slice(0, 8);
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}
