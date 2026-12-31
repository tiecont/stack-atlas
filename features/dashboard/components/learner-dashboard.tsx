'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ApiError,
  type BookmarkTargetType,
  type CredentialType,
  type ReviewRating,
  type Submission,
  type SubmissionRuntime,
} from '@/lib/api/client';
import { ActivityHeatmap } from '@/components/ui/activity-heatmap';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { BentoCard, BentoGrid } from '@/components/ui/bento-grid';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { ProgressRing } from '@/components/ui/progress-ring';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import {
  buildLinkedInCertificateShareUrl,
  buildReplayHref,
  computeWeeklyGoalPercent,
  createDashboardService,
  type DashboardSnapshot,
} from '../dashboard.service';
import { FsrsReviewDeck } from './fsrs-review-deck';
import { OnboardingWizard } from './onboarding-wizard';
import styles from '../dashboard.module.css';

type TimeWindow = '7d' | '30d' | '90d' | '12m';

function submissionStatusTone(status: string): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'PASSED') return 'success';
  if (status === 'FAILED' || status === 'COMPILE_ERROR' || status === 'RUNTIME_ERROR') {
    return 'danger';
  }
  if (status === 'QUEUED' || status === 'RUNNING' || status === 'TIMEOUT') return 'warning';
  return 'neutral';
}

export function LearnerDashboard() {
  const service = useMemo(() => createDashboardService(), []);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('12m');
  const [wizardDismissed, setWizardDismissed] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Bookmarks form
  const [bmType, setBmType] = useState<BookmarkTargetType>('ARTICLE');
  const [bmTarget, setBmTarget] = useState('');
  const [bmTitle, setBmTitle] = useState('');

  // Study notes form
  const [noteTargetType, setNoteTargetType] = useState<BookmarkTargetType>('ARTICLE');
  const [noteTargetId, setNoteTargetId] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [editingNoteVersion, setEditingNoteVersion] = useState<number | undefined>(undefined);

  // Submission filters
  const [submissionFilter, setSubmissionFilter] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    service
      .loadSnapshot(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setSnapshot(loaded);
        setUnauthenticated(false);
        setError('');
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 401) {
          setUnauthenticated(true);
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Unable to load learner dashboard.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [service, refreshTick]);

  const heatmapDays = useMemo(() => {
    const days = (snapshot?.heatmap.days ?? []).map((day) => ({
      date: day.date,
      count: day.totalActions,
    }));
    if (timeWindow === '7d') return days.slice(-7);
    if (timeWindow === '30d') return days.slice(-30);
    if (timeWindow === '90d') return days.slice(-90);
    return days;
  }, [snapshot?.heatmap.days, timeWindow]);

  const filteredSubmissions = useMemo(() => {
    const list = snapshot?.submissions ?? [];
    const q = submissionFilter.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.exerciseId.toLowerCase().includes(q) ||
        item.runtime.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q),
    );
  }, [snapshot?.submissions, submissionFilter]);

  const submissionColumns = useMemo<readonly DataTableColumn<Submission>[]>(
    () => [
      {
        id: 'exercise',
        header: 'Exercise',
        render: (row) => <strong>{row.exerciseId}</strong>,
      },
      {
        id: 'runtime',
        header: 'Runtime',
        render: (row) => <code>{row.runtime.toUpperCase()}</code>,
      },
      {
        id: 'status',
        header: 'Status',
        render: (row) => <Badge tone={submissionStatusTone(row.status)}>{row.status}</Badge>,
      },
      {
        id: 'duration',
        header: 'Duration',
        align: 'right',
        render: (row) => (row.durationMs != null ? `${row.durationMs}ms` : '—'),
      },
      {
        id: 'date',
        header: 'Submitted',
        render: (row) => row.createdAt.slice(0, 10),
      },
      {
        id: 'replay',
        header: 'Replay',
        align: 'right',
        render: (row) => (
          <Link className="text-link" href={buildReplayHref(row.exerciseId, row.submissionId)}>
            Replay in IDE →
          </Link>
        ),
      },
    ],
    [],
  );

  async function handleCompleteReview(
    reviewId: string,
    rating: ReviewRating,
    answers?: Record<string, number>,
  ) {
    await service.completeReview(reviewId, rating, answers);
    setSnapshot((current) =>
      current
        ? {
            ...current,
            dueReviews: current.dueReviews.filter((item) => item.id !== reviewId),
          }
        : current,
    );
  }

  async function handleInvitationAction(invitationId: string, action: 'accept' | 'decline') {
    setError('');
    try {
      if (action === 'accept') {
        await service.acceptInvitation(invitationId);
        setNotice('Organization invitation accepted.');
      } else {
        await service.declineInvitation(invitationId);
        setNotice('Organization invitation declined.');
      }
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update invitation.');
    }
  }

  async function handleAddBookmark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bmTarget.trim()) return;
    setError('');
    try {
      const saved = await service.upsertBookmark({
        targetType: bmType,
        targetSlug: bmTarget.trim(),
        titleSnapshot: bmTitle.trim() || bmTarget.trim(),
      });
      setSnapshot((current) =>
        current
          ? {
              ...current,
              bookmarks: [saved, ...current.bookmarks.filter((item) => item.id !== saved.id)],
            }
          : current,
      );
      setBmTarget('');
      setBmTitle('');
      setNotice('Bookmark saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save bookmark.');
    }
  }

  async function handleRemoveBookmark(targetType: BookmarkTargetType, targetSlug: string) {
    setError('');
    try {
      await service.deleteBookmark(targetType, targetSlug);
      setSnapshot((current) =>
        current
          ? {
              ...current,
              bookmarks: current.bookmarks.filter(
                (item) => !(item.targetType === targetType && item.targetSlug === targetSlug),
              ),
            }
          : current,
      );
      setNotice('Bookmark removed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove bookmark.');
    }
  }

  async function handleSaveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!noteTargetId.trim() || !noteBody.trim()) return;
    setError('');
    try {
      const saved = await service.upsertStudyNote({
        targetType: noteTargetType,
        targetSlug: noteTargetId.trim(),
        markdownBody: noteBody.trim(),
        ...(editingNoteVersion !== undefined ? { expectedVersion: editingNoteVersion } : {}),
      });
      setSnapshot((current) =>
        current
          ? {
              ...current,
              notes: [
                saved,
                ...current.notes.filter(
                  (item) =>
                    !(item.targetType === saved.targetType && item.targetSlug === saved.targetSlug),
                ),
              ],
            }
          : current,
      );
      setNoteTargetId('');
      setNoteBody('');
      setEditingNoteVersion(undefined);
      setNotice(`Study note saved (v${saved.version}).`);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setError(
          'Note conflict (409): this study note changed in another session. Refresh to load the latest version.',
        );
      } else {
        setError(cause instanceof Error ? cause.message : 'Could not save study note.');
      }
    }
  }

  async function handleDeleteNote(targetType: BookmarkTargetType, targetSlug: string) {
    setError('');
    try {
      await service.deleteStudyNote(targetType, targetSlug);
      setSnapshot((current) =>
        current
          ? {
              ...current,
              notes: current.notes.filter(
                (item) => !(item.targetType === targetType && item.targetSlug === targetSlug),
              ),
            }
          : current,
      );
      setNotice('Study note deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete study note.');
    }
  }

  async function handleClaimCertificate(credentialType: CredentialType, subjectSlug: string) {
    setError('');
    try {
      const issued = await service.claimCertificate(credentialType, subjectSlug);
      setSnapshot((current) =>
        current
          ? {
              ...current,
              certificates: [
                issued,
                ...current.certificates.filter((item) => item.id !== issued.id),
              ],
            }
          : current,
      );
      setNotice(`Ed25519 certificate issued for ${subjectSlug}.`);
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Eligibility criteria not yet satisfied.');
    }
  }

  function handleDownloadJsonLd(cert: DashboardSnapshot['certificates'][number]) {
    const payload = cert.credentialJsonLd ?? {
      '@context': ['https://www.w3.org/ns/credentials/v2'],
      type: ['VerifiableCredential', 'OpenBadgeCredential'],
      id: cert.id,
      credentialType: cert.credentialType,
      subjectSlug: cert.subjectSlug,
      keyId: cert.keyId,
      issuedAt: cert.issuedAt,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/ld+json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `stack-atlas-certificate-${cert.subjectSlug}.jsonld`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopyVerifyUrl(certId: string) {
    const verifyUrl = `${window.location.origin}/verify/${encodeURIComponent(certId)}/`;
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setNotice('Verification link copied to clipboard.');
    } catch {
      setNotice(`Verification URL: ${verifyUrl}`);
    }
  }

  async function handleCompleteOnboarding(input: {
    targetRole: string;
    pathId: string;
    weeklyGoalDays: number;
    preferredRuntime: SubmissionRuntime;
  }) {
    const completedAt = await service.completeOnboarding(input);
    setSnapshot((current) =>
      current
        ? {
            ...current,
            summary: {
              ...current.summary,
              onboardingCompletedAt: completedAt,
              targetRole: input.targetRole,
              weeklyGoalDays: input.weeklyGoalDays,
            },
          }
        : current,
    );
    setNotice('Learning workspace configured and career path enrolled.');
    setRefreshTick((n) => n + 1);
  }

  if (loading) {
    return (
      <div className={styles.workspace} aria-busy="true" role="status">
        <Skeleton height={88} />
        <BentoGrid>
          <BentoCard span={6}>
            <Skeleton height={160} />
          </BentoCard>
          <BentoCard span={6}>
            <Skeleton height={160} />
          </BentoCard>
        </BentoGrid>
      </div>
    );
  }

  if (unauthenticated || !snapshot) {
    return (
      <section className={styles.heroBar} aria-labelledby="dashboard-signin-heading">
        <div>
          <span className="eyebrow">Personal Mastery Workspace</span>
          <h1 id="dashboard-signin-heading" className={styles.heroTitle}>
            Sign in to open your Learner Dashboard
          </h1>
          <p className={styles.heroSubtitle}>
            Track your 365-day engineering activity heatmap, FSRS active-recall queue, bookmarks,
            study notes, code replay history, and Ed25519 credentials.
          </p>
        </div>
        <div className={styles.heroActions}>
          <Link className="button button-primary" href="/login/">
            Sign in
          </Link>
          <Link className="button button-secondary" href="/register/">
            Create account
          </Link>
        </div>
      </section>
    );
  }

  const { summary, context } = snapshot;
  const email = context.account.email;
  const displayHandle = email.split('@')[0] || 'Engineer';
  const weeklyPercent = computeWeeklyGoalPercent(
    summary.activeDaysThisWeek,
    summary.weeklyGoalDays,
  );
  const pendingInvitations = snapshot.invitations.filter((inv) => inv.status === 'PENDING');
  const showOnboarding = !wizardDismissed && !summary.onboardingCompletedAt;

  return (
    <div className={styles.workspace}>
      <header className={styles.heroBar}>
        <div className={styles.heroIdentity}>
          <Avatar name={email} size={46} />
          <div>
            <span className="eyebrow">Learner Dashboard</span>
            <h1 className={styles.heroTitle}>Welcome back, {displayHandle}</h1>
            <p className={styles.heroSubtitle}>
              {summary.targetRole ? `Track: ${summary.targetRole} · ` : ''}
              {summary.currentStreakDays}d active streak · {summary.dueReviewsCount} FSRS review
              {summary.dueReviewsCount === 1 ? '' : 's'} due
            </p>
          </div>
        </div>
        <div className={styles.heroActions}>
          <SegmentedControl
            label="Dashboard activity window"
            value={timeWindow}
            onChange={(next) => setTimeWindow(next as TimeWindow)}
            options={[
              { value: '7d', label: '7d' },
              { value: '30d', label: '30d' },
              { value: '90d', label: 'Quarter' },
              { value: '12m', label: '12m' },
            ]}
          />
          <Link className="button button-primary" href="/practice/">
            Open Practice IDE
          </Link>
          <Link className="button button-secondary" href="/settings/">
            Settings
          </Link>
        </div>
      </header>

      {notice && (
        <p className="auth-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}

      {showOnboarding && (
        <OnboardingWizard
          onComplete={handleCompleteOnboarding}
          onDismiss={() => setWizardDismissed(true)}
        />
      )}

      <BentoGrid>
        <BentoCard span={6} aria-labelledby="hero-mastery-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="hero-mastery-heading" className={styles.cardTitle}>
                Weekly Mastery &amp; Streak
              </h2>
              <p className={styles.cardHint}>
                Server-verified learning telemetry across articles, checkpoints, labs, and code
                submissions.
              </p>
            </div>
            <Badge tone="brand">{summary.currentStreakDays}d streak</Badge>
          </div>
          <div className={styles.goalLayout}>
            <ProgressRing
              value={weeklyPercent}
              size={92}
              label="Weekly study goal progress"
              sublabel={`${summary.activeDaysThisWeek}/${summary.weeklyGoalDays}d`}
            />
            <div className={styles.metricStrip} style={{ flex: 1 }}>
              <div className={styles.metricTile}>
                <span className="sr-only">Articles read</span>
                <span className={styles.metricLabel}>Read</span>
                <span className={styles.metricValue}>{summary.articlesRead}</span>
              </div>
              <div className={styles.metricTile}>
                <span className={styles.metricLabel}>Checkpoints</span>
                <span className={styles.metricValue}>{summary.checkpointsPassed}</span>
              </div>
              <div className={styles.metricTile}>
                <span className={styles.metricLabel}>Exercises</span>
                <span className={styles.metricValue}>{summary.exercisesSolved}</span>
              </div>
              <div className={styles.metricTile}>
                <span className={styles.metricLabel}>Labs Applied</span>
                <span className={styles.metricValue}>{summary.labsVerified}</span>
              </div>
            </div>
          </div>
        </BentoCard>

        <BentoCard span={6} aria-labelledby="continue-path-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="continue-path-heading" className={styles.cardTitle}>
                Continue Learning Path
              </h2>
              <p className={styles.cardHint}>
                {summary.continuePath
                  ? `${summary.continuePath.completedCount} of ${summary.continuePath.totalCount} lessons completed`
                  : 'Enroll in one of 8 structured career paths to track module mastery.'}
              </p>
            </div>
            <Badge tone="info">{snapshot.enrollments.length} enrolled</Badge>
          </div>

          {summary.continuePath ? (
            <div className={styles.formGrid}>
              <strong>{summary.continuePath.title}</strong>
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-label="Path completion"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  summary.continuePath.totalCount > 0
                    ? Math.round(
                        (summary.continuePath.completedCount / summary.continuePath.totalCount) *
                          100,
                      )
                    : 0
                }
              >
                <span
                  className={styles.progressFill}
                  style={{
                    width: `${
                      summary.continuePath.totalCount > 0
                        ? Math.round(
                            (summary.continuePath.completedCount /
                              summary.continuePath.totalCount) *
                              100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div className={styles.inlineActions}>
                <Link
                  className="button button-primary"
                  href={
                    summary.continuePath.nextArticleSlug
                      ? `/${summary.continuePath.nextArticleSlug.replace(/^\/|\/$/g, '')}/?path=${encodeURIComponent(summary.continuePath.pathId)}`
                      : `/paths/${encodeURIComponent(summary.continuePath.pathId)}/`
                  }
                >
                  {summary.continuePath.nextArticleTitle
                    ? `Resume: ${summary.continuePath.nextArticleTitle}`
                    : 'Continue path →'}
                </Link>
                <Link
                  className="button button-secondary"
                  href={`/paths/${encodeURIComponent(summary.continuePath.pathId)}/`}
                >
                  View syllabus
                </Link>
              </div>
            </div>
          ) : (
            <div className={styles.inlineActions}>
              <Link className="button button-primary" href="/paths/golang-backend/">
                Start Golang Backend Path
              </Link>
              <Link className="button button-secondary" href="/paths/">
                Browse all 8 paths
              </Link>
              <Link className="button button-secondary" href="/labs/">
                Explore 10 Labs
              </Link>
            </div>
          )}
        </BentoCard>

        <BentoCard span={12} aria-labelledby="activity-heatmap-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="activity-heatmap-heading" className={styles.cardTitle}>
                365-Day Engineering Activity Heatmap
              </h2>
              <p className={styles.cardHint}>
                Longest streak: {snapshot.heatmap.longestStreakDays} days · Total verified actions:{' '}
                {snapshot.heatmap.totalActions}
              </p>
            </div>
            <Badge tone="neutral">{timeWindow.toUpperCase()}</Badge>
          </div>
          <ActivityHeatmap days={heatmapDays} label={`Learning activity heatmap (${timeWindow})`} />
        </BentoCard>

        <BentoCard span={7} aria-labelledby="waiting-queue-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="waiting-queue-heading" className={styles.cardTitle}>
                Waiting for you · FSRS Active Recall
              </h2>
              <p className={styles.cardHint}>
                Complete recall prompts before rating to promote retention evidence to{' '}
                <code>VERIFIED_LATER</code>.
              </p>
            </div>
            <Badge tone={snapshot.dueReviews.length > 0 ? 'warning' : 'success'}>
              {snapshot.dueReviews.length} due
            </Badge>
          </div>
          <FsrsReviewDeck reviews={snapshot.dueReviews} onComplete={handleCompleteReview} />
        </BentoCard>

        <BentoCard span={5} aria-labelledby="pending-invites-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="pending-invites-heading" className={styles.cardTitle}>
                Pending Organization Invitations
              </h2>
              <p className={styles.cardHint}>Accept or decline team invitations with 1 click.</p>
            </div>
            <Badge tone={pendingInvitations.length > 0 ? 'brand' : 'neutral'}>
              {pendingInvitations.length} pending
            </Badge>
          </div>
          {pendingInvitations.length === 0 ? (
            <p className={styles.emptyState}>No pending organization invitations right now.</p>
          ) : (
            <ul className={styles.queueList}>
              {pendingInvitations.map((inv) => (
                <li key={inv.id} className={styles.queueItem}>
                  <div>
                    <strong>{inv.orgName}</strong>
                    <p className={styles.cardHint}>
                      Role: <code>{inv.role}</code>
                      {inv.invitedByEmail ? ` · Invited by ${inv.invitedByEmail}` : ''}
                    </p>
                  </div>
                  <div className={styles.inlineActions}>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() => void handleInvitationAction(inv.id, 'accept')}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => void handleInvitationAction(inv.id, 'decline')}
                    >
                      Decline
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </BentoCard>

        <BentoCard span={6} aria-labelledby="bookmarks-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="bookmarks-heading" className={styles.cardTitle}>
                Bookmarks ({snapshot.bookmarks.length})
              </h2>
              <p className={styles.cardHint}>
                Pin articles, paths, exercises, labs, and reference examples for quick return.
              </p>
            </div>
          </div>
          <form className={styles.formRow} onSubmit={handleAddBookmark}>
            <select
              aria-label="Bookmark target type"
              className={styles.select}
              value={bmType}
              onChange={(event) => setBmType(event.target.value as BookmarkTargetType)}
            >
              <option value="ARTICLE">Article</option>
              <option value="PATH">Path</option>
              <option value="EXERCISE">Exercise</option>
              <option value="LAB">Lab</option>
              <option value="EXAMPLE">Example</option>
            </select>
            <input
              aria-label="Bookmark target ID"
              className={styles.input}
              placeholder="e.g. articles/golang/types-zero-values"
              value={bmTarget}
              onChange={(event) => setBmTarget(event.target.value)}
              required
            />
            <input
              aria-label="Bookmark label"
              className={styles.input}
              placeholder="Label (optional)"
              value={bmTitle}
              onChange={(event) => setBmTitle(event.target.value)}
            />
            <button type="submit" className={styles.primaryBtn}>
              Save bookmark
            </button>
          </form>
          {snapshot.bookmarks.length === 0 ? (
            <p className={styles.emptyState}>No bookmarks saved yet.</p>
          ) : (
            <ul className={styles.queueList}>
              {snapshot.bookmarks.map((bm) => (
                <li key={bm.id} className={styles.queueItem}>
                  <div>
                    <Badge tone="neutral">{bm.targetType}</Badge>{' '}
                    <strong>{bm.titleSnapshot || bm.targetSlug}</strong>
                  </div>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    onClick={() => void handleRemoveBookmark(bm.targetType, bm.targetSlug)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </BentoCard>

        <BentoCard span={6} aria-labelledby="study-notes-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="study-notes-heading" className={styles.cardTitle}>
                Personal Markdown Study Notes ({snapshot.notes.length})
              </h2>
              <p className={styles.cardHint}>
                Private notes synced with optimistic version locking (HTTP 409 safe).
              </p>
            </div>
          </div>
          <form className={styles.formGrid} onSubmit={handleSaveNote}>
            <div className={styles.formRow}>
              <select
                aria-label="Note target type"
                className={styles.select}
                value={noteTargetType}
                onChange={(event) => setNoteTargetType(event.target.value as BookmarkTargetType)}
              >
                <option value="ARTICLE">Article</option>
                <option value="PATH">Path</option>
                <option value="EXERCISE">Exercise</option>
                <option value="LAB">Lab</option>
                <option value="EXAMPLE">Example</option>
              </select>
              <input
                aria-label="Note target ID"
                className={styles.input}
                placeholder="Target slug or ID"
                value={noteTargetId}
                onChange={(event) => {
                  setNoteTargetId(event.target.value);
                  setEditingNoteVersion(undefined);
                }}
                required
              />
            </div>
            <textarea
              aria-label="Study note Markdown body"
              className={styles.textarea}
              placeholder="Write invariants, failure modes, or key production rules…"
              value={noteBody}
              onChange={(event) => setNoteBody(event.target.value)}
              required
            />
            <div className={styles.inlineActions}>
              <button type="submit" className={styles.primaryBtn}>
                {editingNoteVersion !== undefined
                  ? `Update note (v${editingNoteVersion})`
                  : 'Save study note'}
              </button>
              {editingNoteVersion !== undefined && (
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => {
                    setNoteTargetId('');
                    setNoteBody('');
                    setEditingNoteVersion(undefined);
                  }}
                >
                  Cancel edit
                </button>
              )}
            </div>
          </form>

          {snapshot.notes.length > 0 && (
            <div className={styles.formGrid}>
              {snapshot.notes.map((note) => (
                <article key={note.id} className={styles.noteCard}>
                  <div className={styles.cardHeader} style={{ marginBottom: 0 }}>
                    <div>
                      <Badge tone="info">{note.targetType}</Badge>{' '}
                      <strong>{note.targetSlug}</strong>
                    </div>
                    <div className={styles.inlineActions}>
                      <Badge tone="neutral">v{note.version}</Badge>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => {
                          setNoteTargetType(note.targetType);
                          setNoteTargetId(note.targetSlug);
                          setNoteBody(note.markdownBody);
                          setEditingNoteVersion(note.version);
                        }}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={styles.dangerBtn}
                        onClick={() => void handleDeleteNote(note.targetType, note.targetSlug)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p className={styles.noteBody}>{note.markdownBody}</p>
                </article>
              ))}
            </div>
          )}
        </BentoCard>

        <BentoCard span={12} aria-labelledby="submission-history-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="submission-history-heading" className={styles.cardTitle}>
                Recent Code Submissions &amp; Replay
              </h2>
              <p className={styles.cardHint}>
                Open any graded or scratchpad run directly inside the Practice IDE Workbench.
              </p>
            </div>
            <input
              type="search"
              aria-label="Filter submissions"
              className={styles.input}
              style={{ maxWidth: 260 }}
              placeholder="Filter by exercise, runtime, status…"
              value={submissionFilter}
              onChange={(event) => setSubmissionFilter(event.target.value)}
            />
          </div>
          <DataTable
            caption="Recent sandbox submissions"
            columns={submissionColumns}
            rows={filteredSubmissions}
            getRowKey={(row) => row.submissionId}
            emptyMessage="No sandbox submissions yet. Launch the Practice IDE to solve your first challenge."
          />
        </BentoCard>

        <BentoCard span={12} aria-labelledby="certificate-wallet-heading">
          <div className={styles.cardHeader}>
            <div>
              <h2 id="certificate-wallet-heading" className={styles.cardTitle}>
                Verifiable Certificate Wallet &amp; Rubric Progress (Ed25519 Open Badges 3.0)
              </h2>
              <p className={styles.cardHint}>
                Certificates unlock automatically as you satisfy multi-tier evidence rubrics.
              </p>
            </div>
            <Badge tone="success">{snapshot.certificates.length} issued</Badge>
          </div>

          {snapshot.eligibility.length > 0 && (
            <div className={styles.eligibilityGrid}>
              {snapshot.eligibility.slice(0, 6).map((item) => (
                <article
                  key={`${item.credentialType}:${item.subjectSlug}`}
                  className={styles.eligibilityCard}
                >
                  <div className={styles.cardHeader} style={{ marginBottom: 0 }}>
                    <div>
                      <strong>{item.subjectTitle}</strong>
                      <p className={styles.cardHint}>
                        {item.credentialType} · <code>{item.subjectSlug}</code>
                      </p>
                    </div>
                    <Badge tone={item.eligible ? 'success' : 'neutral'}>
                      {item.progressPercent}%
                    </Badge>
                  </div>
                  <div
                    className={styles.progressTrack}
                    role="progressbar"
                    aria-label={`${item.subjectTitle} eligibility`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={item.progressPercent}
                  >
                    <span
                      className={styles.progressFill}
                      style={{ width: `${item.progressPercent}%` }}
                    />
                  </div>
                  <ul className={styles.criteriaList}>
                    {(item.requirements ?? []).map((req) => (
                      <li key={req.metric} className={styles.criteriaRow}>
                        <span>{req.label}</span>
                        <strong>
                          {req.current}/{req.required} {req.met ? '✓' : ''}
                        </strong>
                      </li>
                    ))}
                  </ul>
                  {item.eligible && !item.alreadyIssued && (
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() =>
                        void handleClaimCertificate(item.credentialType, item.subjectSlug)
                      }
                    >
                      Claim certificate
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}

          {snapshot.certificates.length > 0 && (
            <ul className={styles.queueList}>
              {snapshot.certificates.map((cert) => {
                const verifyHref = `/verify/${encodeURIComponent(cert.id)}/`;
                const verifyFullUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}${verifyHref}`
                    : verifyHref;
                return (
                  <li key={cert.id} className={styles.queueItem}>
                    <div>
                      <strong>{cert.title || cert.subjectSlug}</strong>{' '}
                      <Badge tone={cert.revokedAt ? 'danger' : 'success'}>
                        {cert.revokedAt ? 'REVOKED' : 'VERIFIED ED25519'}
                      </Badge>
                      <p className={styles.cardHint}>
                        Key <code>{cert.keyId}</code> · Issued {cert.issuedAt.slice(0, 10)}
                      </p>
                    </div>
                    <div className={styles.inlineActions}>
                      <Link className={styles.secondaryBtn} href={verifyHref}>
                        Verify page
                      </Link>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => void handleCopyVerifyUrl(cert.id)}
                      >
                        Copy verify URL
                      </button>
                      <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => handleDownloadJsonLd(cert)}
                      >
                        Download JSON-LD
                      </button>
                      <a
                        className={styles.secondaryBtn}
                        href={buildLinkedInCertificateShareUrl(cert, verifyFullUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Add to LinkedIn ↗
                      </a>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </BentoCard>
      </BentoGrid>
    </div>
  );
}
