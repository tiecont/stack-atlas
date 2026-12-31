import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildFallbackDashboardSummary,
  buildLinkedInCertificateShareUrl,
  buildReplayHref,
  computeWeeklyGoalPercent,
  createDashboardService,
  type DashboardApiTransport,
} from './dashboard.service';

test('computeWeeklyGoalPercent clamps values safely between 0 and 100', () => {
  assert.equal(computeWeeklyGoalPercent(3, 5), 60);
  assert.equal(computeWeeklyGoalPercent(7, 5), 100);
  assert.equal(computeWeeklyGoalPercent(0, 5), 0);
  assert.equal(computeWeeklyGoalPercent(2, 0), 0);
});

test('buildReplayHref and buildLinkedInCertificateShareUrl produce encoded links', () => {
  assert.equal(
    buildReplayHref('go-worker-pool', 'sub-123'),
    '/practice/?exercise=go-worker-pool&replay=sub-123',
  );
  const shareUrl = buildLinkedInCertificateShareUrl(
    {
      id: 'cert-1',
      credentialType: 'PATH_MASTERY',
      subjectSlug: 'golang-backend',
      title: 'Go Mastery',
      issuedAt: '2026-12-30T00:00:00.000Z',
    },
    'https://atlas.example/verify/cert-1/',
  );
  assert.match(shareUrl, /^https:\/\/www\.linkedin\.com\/profile\/add\?/);
  assert.match(shareUrl, /certId=cert-1/);
  assert.match(shareUrl, /issueYear=2026/);
});

test('buildFallbackDashboardSummary counts evidence tiers, projection metrics, and pending items', () => {
  const summary = buildFallbackDashboardSummary({
    projection: {
      accountId: 'acc-1',
      currentStreakDays: 4,
      longestStreakDays: 10,
      lastActivityDate: '2026-12-30',
      totalEvidenceCount: 4,
      masteredDomainsCount: 2,
      passedExercisesCount: 3,
      dueReviewsCount: 1,
      unreadNotificationsCount: 0,
      bookmarksCount: 2,
      notesCount: 1,
      unlockedCertificates: [],
      activeEnrollments: [{ pathId: 'golang-backend' }],
    },
    profile: {
      accountId: 'acc-1',
      displayName: 'Dev',
      username: 'dev',
      jobTitle: '',
      targetRole: 'backend-go',
      headline: '',
      bio: '',
      avatarUrl: null,
      timezone: 'UTC',
      publicProfileEnabled: false,
      onboardingCompletedAt: '2026-12-20T00:00:00.000Z',
    },
    preferences: {
      theme: 'dark',
      locale: 'en',
      weeklyGoalDays: 4,
      preferredRuntime: 'go',
      editorFontSize: 14,
      editorTabSize: 2,
      emailDigestFrequency: 'weekly',
      reducedMotionOverride: 'system',
    },
    progress: {
      completedSlugs: ['articles/golang/types-zero-values'],
      evidence: [
        { articleSlug: 'a', evidenceType: 'READ', recordedAt: '2026-12-01T00:00:00.000Z' },
        {
          articleSlug: 'a',
          evidenceType: 'CHECKPOINT_PASSED',
          recordedAt: '2026-12-01T00:00:00.000Z',
        },
        { articleSlug: 'b', evidenceType: 'PRACTICED', recordedAt: '2026-12-02T00:00:00.000Z' },
        { articleSlug: 'c', evidenceType: 'APPLIED', recordedAt: '2026-12-03T00:00:00.000Z' },
      ],
    },
    dueReviews: [{ id: 'r1', articleSlug: 'a', dueAt: '2026-12-30T00:00:00.000Z' }],
    invitations: [
      {
        id: 'inv-1',
        orgId: 'org-1',
        orgName: 'Acme',
        inviteeEmail: 'dev@acme.test',
        role: 'MEMBER',
        status: 'PENDING',
        createdAt: '2026-12-30T00:00:00.000Z',
      },
    ],
    bookmarks: [],
    notes: [],
    certificates: [],
    heatmap: {
      days: [{ date: '2026-12-30', totalActions: 3 }],
      currentStreakDays: 4,
      longestStreakDays: 10,
      totalActions: 3,
    },
  });

  assert.equal(summary.articlesRead, 1);
  assert.equal(summary.checkpointsPassed, 1);
  assert.equal(summary.exercisesSolved, 3);
  assert.equal(summary.labsVerified, 1);
  assert.equal(summary.dueReviewsCount, 1);
  assert.equal(summary.pendingInvitationsCount, 1);
  assert.equal(summary.currentStreakDays, 4);
  assert.equal(summary.activeDaysThisWeek, 1);
  assert.equal(summary.weeklyGoalDays, 4);
  assert.equal(summary.targetRole, 'backend-go');
  assert.equal(summary.continuePath?.pathId, 'golang-backend');
});

test('createDashboardService sends onboardingCompleted: true and forwards active-recall answers', async () => {
  const reviewCalls: Array<{ reviewId: string; rating: number; answers?: Record<string, number> }> =
    [];
  const profilePatches: Array<Record<string, unknown>> = [];
  const transport: DashboardApiTransport = {
    getAccountContext: async () => ({
      account: { id: 'acc-1', email: 'dev@acme.test', createdAt: '2026-12-01T00:00:00.000Z' },
      platformRoles: ['learner'],
      permissions: [],
      mfaEnabled: false,
      organizations: [],
    }),
    getAccountProfile: async () => ({
      accountId: 'acc-1',
      displayName: 'Dev',
      username: 'dev',
      jobTitle: '',
      targetRole: '',
      headline: '',
      bio: '',
      avatarUrl: null,
      timezone: 'UTC',
      publicProfileEnabled: false,
      onboardingCompletedAt: null,
    }),
    getAccountPreferences: async () => ({
      theme: 'light',
      locale: 'en',
      weeklyGoalDays: 5,
      preferredRuntime: 'go',
      editorFontSize: 14,
      editorTabSize: 2,
      emailDigestFrequency: 'weekly',
      reducedMotionOverride: 'system',
    }),
    getLearnerDashboard: async () => {
      throw new Error('offline');
    },
    getLearnerActivityHeatmap: async () => ({
      days: [{ date: '2026-12-30', totalActions: 2 }],
      currentStreakDays: 2,
      longestStreakDays: 5,
      totalActions: 2,
    }),
    getLearningProgress: async () => ({ completedSlugs: [], evidence: [] }),
    listDueReviews: async () => [],
    completeReview: async (reviewId, rating, answers) => {
      reviewCalls.push({ reviewId, rating, answers });
      return { ok: true };
    },
    listAccountInvitations: async () => [],
    acceptAccountInvitation: async () => ({ ok: true }),
    declineAccountInvitation: async () => ({ ok: true }),
    listBookmarks: async () => [],
    upsertBookmark: async (input) => ({
      id: 'bm-1',
      ...input,
      createdAt: '2026-12-30T00:00:00.000Z',
    }),
    deleteBookmark: async () => undefined,
    listStudyNotes: async () => [],
    upsertStudyNote: async (input) => ({
      id: 'note-1',
      targetType: input.targetType,
      targetSlug: input.targetSlug,
      markdownBody: input.markdownBody,
      version: 1,
      updatedAt: '2026-12-30T00:00:00.000Z',
    }),
    deleteStudyNote: async () => undefined,
    listSubmissions: async () => ({ items: [], nextCursor: null }),
    listCertificates: async () => [],
    claimCertificate: async (input) => ({
      id: 'cert-1',
      credentialType: input.credentialType,
      subjectSlug: input.subjectSlug,
      keyId: 'k1',
      issuedAt: '2026-12-30T00:00:00.000Z',
    }),
    getCredentialsEligibility: async () => ({ items: [] }),
    listEnrollments: async () => [],
    enrollInPath: async (pathId) => ({ pathId, enrolledAt: '2026-12-30T00:00:00.000Z' }),
    updateAccountProfile: async (input) => {
      profilePatches.push(input as Record<string, unknown>);
      return {
        accountId: 'acc-1',
        displayName: 'Dev',
        username: 'dev',
        jobTitle: '',
        targetRole: input.targetRole ?? 'backend-go',
        headline: '',
        bio: '',
        avatarUrl: null,
        timezone: 'UTC',
        publicProfileEnabled: false,
        onboardingCompletedAt: '2026-12-30T00:00:00.000Z',
      };
    },
    updateAccountPreferences: async () => ({
      theme: 'light',
      locale: 'en',
      weeklyGoalDays: 5,
      preferredRuntime: 'go',
      editorFontSize: 14,
      editorTabSize: 2,
      emailDigestFrequency: 'weekly',
      reducedMotionOverride: 'system',
    }),
  };

  const service = createDashboardService(transport);
  const snapshot = await service.loadSnapshot();
  assert.equal(snapshot.summary.currentStreakDays, 2);

  await service.completeOnboarding({
    targetRole: 'backend-go',
    pathId: 'golang-backend',
    weeklyGoalDays: 5,
    preferredRuntime: 'go',
  });
  assert.deepEqual(profilePatches, [{ targetRole: 'backend-go', onboardingCompleted: true }]);

  await service.completeReview('rev-1', 3, { q1: 1, q2: 0 });
  assert.deepEqual(reviewCalls, [{ reviewId: 'rev-1', rating: 3, answers: { q1: 1, q2: 0 } }]);
});
