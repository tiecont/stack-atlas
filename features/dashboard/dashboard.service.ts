import {
  api,
  type AccountContext,
  type AccountInvitation,
  type AccountPreferences,
  type AccountProfile,
  type BookmarkItem,
  type BookmarkTargetType,
  type CredentialEligibilityItem,
  type CredentialType,
  type DueReviewItem,
  type LearnerActivityHeatmap,
  type LearnerDashboardProjection,
  type LearnerDashboardSummary,
  type LearningProgressSummary,
  type PathEnrollment,
  type ReviewRating,
  type SkillCertificateSummary,
  type StudyNoteItem,
  type Submission,
  type SubmissionRuntime,
  type createApiClient,
} from '@/lib/api/client';

export type DashboardApiTransport = Pick<
  ReturnType<typeof createApiClient>,
  | 'getAccountContext'
  | 'getAccountProfile'
  | 'getAccountPreferences'
  | 'getLearnerDashboard'
  | 'getLearnerActivityHeatmap'
  | 'getLearningProgress'
  | 'listDueReviews'
  | 'completeReview'
  | 'listAccountInvitations'
  | 'acceptAccountInvitation'
  | 'declineAccountInvitation'
  | 'listBookmarks'
  | 'upsertBookmark'
  | 'deleteBookmark'
  | 'listStudyNotes'
  | 'upsertStudyNote'
  | 'deleteStudyNote'
  | 'listSubmissions'
  | 'listCertificates'
  | 'claimCertificate'
  | 'getCredentialsEligibility'
  | 'listEnrollments'
  | 'enrollInPath'
  | 'updateAccountProfile'
  | 'updateAccountPreferences'
>;

export type DashboardSnapshot = {
  context: AccountContext;
  summary: LearnerDashboardSummary;
  heatmap: LearnerActivityHeatmap;
  progress: LearningProgressSummary | null;
  dueReviews: DueReviewItem[];
  invitations: AccountInvitation[];
  bookmarks: BookmarkItem[];
  notes: StudyNoteItem[];
  submissions: Submission[];
  certificates: SkillCertificateSummary[];
  eligibility: CredentialEligibilityItem[];
  enrollments: PathEnrollment[];
};

export const TARGET_ROLE_TRACKS: ReadonlyArray<{
  role: string;
  label: string;
  pathId: string;
  runtime: SubmissionRuntime;
  summary: string;
}> = [
  {
    role: 'backend-go',
    label: 'Backend Go Engineer',
    pathId: 'golang-backend',
    runtime: 'go',
    summary: 'Go concurrency, memory model, services, gRPC, and production reliability.',
  },
  {
    role: 'sre-kubernetes',
    label: 'Kubernetes & SRE Platform',
    pathId: 'kubernetes-engineer',
    runtime: 'go',
    summary: 'Control plane, scheduling, probes, NetworkPolicies, and SLO burn rates.',
  },
  {
    role: 'distributed-systems',
    label: 'Distributed Systems Architect',
    pathId: 'distributed-systems-architect',
    runtime: 'go',
    summary: 'Consensus, replication, idempotency, outbox patterns, and fault isolation.',
  },
  {
    role: 'fullstack-nestjs',
    label: 'Fullstack NestJS / TypeScript',
    pathId: 'nestjs-typescript-architecture',
    runtime: 'javascript',
    summary: 'Modular monoliths, PostgreSQL FORCE RLS, DI lifecycles, and clean APIs.',
  },
  {
    role: 'data-postgresql',
    label: 'Data & PostgreSQL Internals',
    pathId: 'database-caching-internals',
    runtime: 'sql',
    summary: 'MVCC, locking, EXPLAIN ANALYZE, indexing, and Redis stampede defense.',
  },
];

export function computeWeeklyGoalPercent(activeDays: number, goalDays: number): number {
  if (!Number.isFinite(goalDays) || goalDays <= 0) return 0;
  if (!Number.isFinite(activeDays) || activeDays <= 0) return 0;
  return Math.min(100, Math.round((activeDays / goalDays) * 100));
}

export function buildReplayHref(exerciseId: string, submissionId: string): string {
  return `/practice/?exercise=${encodeURIComponent(exerciseId)}&replay=${encodeURIComponent(submissionId)}`;
}

export function buildFallbackDashboardSummary(input: {
  projection?: LearnerDashboardProjection | null;
  profile?: AccountProfile | null;
  preferences?: AccountPreferences | null;
  progress: LearningProgressSummary | null;
  dueReviews: readonly DueReviewItem[];
  invitations: readonly AccountInvitation[];
  bookmarks: readonly BookmarkItem[];
  notes: readonly StudyNoteItem[];
  certificates: readonly SkillCertificateSummary[];
  enrollments?: readonly PathEnrollment[];
  heatmap: LearnerActivityHeatmap;
}): LearnerDashboardSummary {
  const evidence = input.progress?.evidence ?? [];
  const tierCounts = input.progress?.tierCounts;
  const articlesRead =
    typeof tierCounts?.READ === 'number'
      ? tierCounts.READ
      : evidence.filter((item) => item.evidenceType === 'READ').length;
  const checkpointsPassed =
    typeof tierCounts?.CHECKPOINT_PASSED === 'number'
      ? tierCounts.CHECKPOINT_PASSED
      : evidence.filter((item) => item.evidenceType === 'CHECKPOINT_PASSED').length;
  const practicedCount =
    typeof tierCounts?.PRACTICED === 'number'
      ? tierCounts.PRACTICED
      : evidence.filter((item) => item.evidenceType === 'PRACTICED').length;
  const labsVerified =
    typeof tierCounts?.APPLIED === 'number'
      ? tierCounts.APPLIED
      : evidence.filter((item) => item.evidenceType === 'APPLIED').length;

  const projection = input.projection ?? null;
  const firstEnrollmentPathId =
    input.enrollments?.[0]?.pathId ??
    (typeof projection?.activeEnrollments?.[0]?.['pathId'] === 'string'
      ? (projection.activeEnrollments[0]['pathId'] as string)
      : null);
  const matchedTrack = firstEnrollmentPathId
    ? TARGET_ROLE_TRACKS.find((track) => track.pathId === firstEnrollmentPathId)
    : undefined;

  return {
    accountId: projection?.accountId ?? input.profile?.accountId,
    onboardingCompletedAt: input.profile?.onboardingCompletedAt ?? null,
    targetRole: input.profile?.targetRole || null,
    weeklyGoalDays: input.preferences?.weeklyGoalDays ?? 5,
    activeDaysThisWeek: input.heatmap.days.slice(-7).filter((day) => day.totalActions > 0).length,
    currentStreakDays: projection?.currentStreakDays ?? input.heatmap.currentStreakDays,
    longestStreakDays: projection?.longestStreakDays ?? input.heatmap.longestStreakDays,
    totalEvidenceCount: projection?.totalEvidenceCount ?? evidence.length,
    masteredDomainsCount: projection?.masteredDomainsCount ?? 0,
    articlesRead,
    checkpointsPassed,
    exercisesSolved: projection?.passedExercisesCount ?? practicedCount,
    labsVerified,
    dueReviewsCount: projection?.dueReviewsCount ?? input.dueReviews.length,
    pendingInvitationsCount: input.invitations.filter((inv) => inv.status === 'PENDING').length,
    bookmarksCount: projection?.bookmarksCount ?? input.bookmarks.length,
    notesCount: projection?.notesCount ?? input.notes.length,
    certificatesCount: input.certificates.length || (projection?.unlockedCertificates?.length ?? 0),
    continuePath: firstEnrollmentPathId
      ? {
          pathId: firstEnrollmentPathId,
          title: matchedTrack?.label ?? firstEnrollmentPathId,
          completedCount: articlesRead + checkpointsPassed,
          totalCount: Math.max(12, articlesRead + checkpointsPassed + 4),
          nextArticleSlug: null,
          nextArticleTitle: null,
        }
      : null,
  };
}

export function buildLinkedInCertificateShareUrl(
  cert: Pick<
    SkillCertificateSummary,
    'id' | 'title' | 'credentialType' | 'subjectSlug' | 'issuedAt'
  >,
  verifyUrl: string,
): string {
  const issued = new Date(cert.issuedAt);
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: cert.title || `Stack Atlas ${cert.credentialType}: ${cert.subjectSlug}`,
    organizationName: 'Stack Atlas',
    certId: cert.id,
    certUrl: verifyUrl,
  });
  if (Number.isFinite(issued.valueOf())) {
    params.set('issueYear', String(issued.getUTCFullYear()));
    params.set('issueMonth', String(issued.getUTCMonth() + 1));
  }
  return `https://www.linkedin.com/profile/add?${params.toString()}`;
}

export function createDashboardService(client: DashboardApiTransport = api) {
  async function loadSnapshot(signal?: AbortSignal): Promise<DashboardSnapshot> {
    const context = await client.getAccountContext({ signal });
    const [
      projection,
      profile,
      preferences,
      heatmapRes,
      progress,
      dueReviews,
      invitations,
      bookmarks,
      notes,
      submissionsPage,
      certificates,
      eligibilityRes,
      enrollments,
    ] = await Promise.all([
      client.getLearnerDashboard({ signal }).catch(() => null),
      client.getAccountProfile({ signal }).catch(() => null),
      client.getAccountPreferences({ signal }).catch(() => null),
      client.getLearnerActivityHeatmap({ signal, days: 365 }).catch((): LearnerActivityHeatmap => ({
        days: [],
        currentStreakDays: 0,
        longestStreakDays: 0,
        totalActions: 0,
      })),
      client.getLearningProgress({ signal }).catch(() => null),
      client.listDueReviews({ signal }).catch(() => []),
      client.listAccountInvitations({ signal }).catch(() => []),
      client.listBookmarks({ signal }).catch(() => []),
      client.listStudyNotes({ signal }).catch(() => []),
      client.listSubmissions({ limit: 20 }).catch(() => ({ items: [], nextCursor: null })),
      client.listCertificates({ signal }).catch(() => []),
      client.getCredentialsEligibility({ signal }).catch(() => ({ items: [] })),
      client.listEnrollments({ signal }).catch(() => []),
    ]);

    const summary = buildFallbackDashboardSummary({
      projection,
      profile,
      preferences,
      progress,
      dueReviews,
      invitations,
      bookmarks,
      notes,
      certificates,
      enrollments,
      heatmap: heatmapRes,
    });

    return {
      context,
      summary,
      heatmap: heatmapRes,
      progress,
      dueReviews,
      invitations,
      bookmarks,
      notes,
      submissions: submissionsPage.items,
      certificates,
      eligibility: eligibilityRes.items,
      enrollments,
    };
  }

  return Object.freeze({
    loadSnapshot,
    completeReview: (reviewId: string, rating: ReviewRating, answers?: Record<string, number>) =>
      client.completeReview(reviewId, rating, answers),
    acceptInvitation: (id: string) => client.acceptAccountInvitation(id),
    declineInvitation: (id: string) => client.declineAccountInvitation(id),
    upsertBookmark: (input: {
      targetType: BookmarkTargetType;
      targetSlug: string;
      titleSnapshot: string;
      folderTag?: string;
    }) => client.upsertBookmark(input),
    deleteBookmark: (targetType: BookmarkTargetType, targetSlug: string) =>
      client.deleteBookmark(targetType, targetSlug),
    upsertStudyNote: (input: {
      targetType: BookmarkTargetType;
      targetSlug: string;
      markdownBody: string;
      pinned?: boolean;
      expectedVersion?: number;
    }) => client.upsertStudyNote(input),
    deleteStudyNote: (targetType: BookmarkTargetType, targetSlug: string) =>
      client.deleteStudyNote(targetType, targetSlug),
    claimCertificate: (credentialType: CredentialType, subjectSlug: string) =>
      client.claimCertificate({ credentialType, subjectSlug }),
    completeOnboarding: async (input: {
      targetRole: string;
      pathId: string;
      weeklyGoalDays: number;
      preferredRuntime: SubmissionRuntime;
    }) => {
      const completedAt = new Date().toISOString();
      await Promise.all([
        client
          .updateAccountProfile({
            targetRole: input.targetRole,
            onboardingCompleted: true,
          })
          .catch(() => null),
        client
          .updateAccountPreferences({
            weeklyGoalDays: input.weeklyGoalDays,
            preferredRuntime: input.preferredRuntime,
          })
          .catch(() => null),
        client.enrollInPath(input.pathId).catch(() => null),
      ]);
      return completedAt;
    },
  });
}
