import type { SubmissionFile, SubmissionGraderMode, SubmissionRuntime } from './client';

export type LearningEvidenceType =
  'READ' | 'CHECKPOINT_PASSED' | 'PRACTICED' | 'APPLIED' | 'VERIFIED_LATER';

export const LEARNING_EVIDENCE_TIERS: readonly LearningEvidenceType[] = Object.freeze([
  'READ',
  'CHECKPOINT_PASSED',
  'PRACTICED',
  'APPLIED',
  'VERIFIED_LATER',
]);

export type CatalogExercise = {
  exerciseId: string;
  exerciseVersion: string;
  title: string;
  track: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  estimatedMinutes: number;
  summary: string;
  instructions: string;
  hints: readonly string[];
  runtime: SubmissionRuntime;
  graderMode: SubmissionGraderMode;
  entryPackage: string;
  starterFiles: readonly SubmissionFile[];
  visibleTestFiles: readonly SubmissionFile[];
};

export type AdminContentMetricsSummary = {
  total: number;
  published: number;
  inReview: number;
  draft: number;
  archived: number;
};

export type ContentRevisionDiffChange = {
  blockId: string;
  kind: 'added' | 'removed' | 'modified' | 'unchanged';
  beforeType?: string;
  afterType?: string;
  before?: unknown;
  after?: unknown;
};

export type ContentRevisionDiff = {
  contentId: string;
  fromRevisionId: string;
  toRevisionId: string;
  fromRevisionNumber?: number;
  toRevisionNumber?: number;
  titleChanged?: boolean;
  descriptionChanged?: boolean;
  changes: ContentRevisionDiffChange[];
};

export type ContentRedirectResolution = {
  targetSlug: string | null;
};

export type LearningEvidenceRecord = {
  id?: string;
  articleSlug: string;
  evidenceType: LearningEvidenceType;
  score?: number | null;
  recordedAt: string;
};

export type LearningProgressSummary = {
  evidence: LearningEvidenceRecord[];
  completedSlugs: string[];
  byArticle?: Record<string, LearningEvidenceType[]>;
  masteryCount?: number;
  dueReviewCount?: number;
  tierCounts?: Partial<Record<LearningEvidenceType, number>>;
};

export type CheckpointQuestion = {
  id: string;
  prompt: string;
  options: string[];
  explanation?: string;
  sectionAnchor?: string;
};

export type ArticleCheckpoint = {
  articleSlug: string;
  title: string;
  passThreshold: number;
  questions: CheckpointQuestion[];
};

export type CheckpointQuestionFeedback = {
  questionId: string;
  correct: boolean;
  explanation?: string;
  sectionAnchor?: string;
};

export type CheckpointAttemptResult = {
  passed: boolean;
  score: number;
  totalQuestions: number;
  correctCount: number;
  evidenceRecorded?: LearningEvidenceType | null;
  feedback?: CheckpointQuestionFeedback[];
};

export type NotificationItem = {
  id: string;
  type: string;
  category?: string;
  eventType?: string;
  title: string;
  body: string;
  actionUrl?: string | null;
  metadata?: Record<string, unknown>;
  readAt?: string | null;
  createdAt: string;
};

export type DueReviewItem = {
  id: string;
  articleSlug: string;
  title?: string;
  checkpointTitle?: string;
  dueAt: string;
  stability?: number;
  difficulty?: number;
  reps?: number;
  state?: string;
  recallQuestions?: CheckpointQuestion[];
};

export type ReviewRating = 1 | 2 | 3 | 4;

export type PathEnrollment = {
  id?: string;
  pathId: string;
  enrolledAt: string;
  status?: string;
};

export type AccountOrganizationMembership = {
  organizationId: string;
  name: string;
  slug: string;
  role: string;
};

export type AccountContext = {
  account: {
    id: string;
    email: string;
    status?: string;
    createdAt: string;
  };
  platformRoles: string[];
  permissions: string[];
  mfaEnabled: boolean;
  organizations: AccountOrganizationMembership[];
};

export type MfaSetupResult = {
  secret: string;
  otpauthUrl: string;
  recoveryCodes?: string[];
};

export type SsoDiscoveryResult = {
  ssoEnabled: boolean;
  organizationId?: string;
  organizationName?: string;
  providerType?: 'oidc' | 'saml';
  authorizeUrl?: string;
};

export type OrganizationSummary = {
  id: string;
  name: string;
  slug: string;
  primaryDomain?: string | null;
  aiEnabled?: boolean;
  zeroDataRetention?: boolean;
  byoLlmEndpoint?: string | null;
  createdAt: string;
};

export type WorkspaceSummary = {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  createdAt: string;
};

export type TeamSummary = {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  memberCount?: number;
  createdAt: string;
};

export type OrgMember = {
  id: string;
  accountId: string;
  email: string;
  role: string;
  status?: string;
  teamId?: string | null;
  joinedAt: string;
};

export type SsoProviderConfig = {
  id?: string;
  organizationId: string;
  providerType: 'oidc' | 'saml';
  issuerUrl: string;
  clientId?: string;
  domain?: string;
  domains: string[];
  enforced: boolean;
  enabled: boolean;
  jitProvisioning?: boolean;
  idpEntityId?: string;
  idpSsoUrl?: string;
  idpX509CertPem?: string;
  spEntityId?: string;
  samlNameIdFormat?: string;
  updatedAt?: string;
};

export type ScimTokenSummary = {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
};

export type ScimTokenCreated = ScimTokenSummary & {
  token: string;
};

export type ApiKeySummary = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
};

export type ApiKeyCreated = ApiKeySummary & {
  key: string;
};

export type SubscriptionPlan = 'FREE' | 'PRO' | 'TEAM' | 'ENTERPRISE';

export type OrgBillingSummary = {
  organizationId: string;
  plan: SubscriptionPlan;
  status: string;
  seatLimit: number;
  seatsUsed: number;
  computeCreditsTotal: number;
  computeCreditsUsed: number;
  computeCreditsRemaining: number;
  aiEnabled: boolean;
  ssoEnabled: boolean;
  scimEnabled: boolean;
  renewalAt?: string | null;
};

export type AuditEventRecord = {
  id: string;
  action: string;
  actorId: string | null;
  actorEmail?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  outcome: string;
  rowHash?: string;
  prevHash?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  format?: 'json' | 'ocsf';
  rawOcsf?: Record<string, unknown>;
};

export type CredentialType = 'PATH_MASTERY' | 'DOMAIN_COMPETENCY' | 'EXERCISE_TRACK';

export type SkillCertificateEvidenceSummary = {
  readCount?: number;
  checkpointCount?: number;
  practicedCount?: number;
  appliedCount?: number;
  verifiedLaterCount?: number;
  tiers?: Partial<Record<LearningEvidenceType, number>>;
};

export type SkillCertificateSummary = {
  id: string;
  credentialType: CredentialType;
  subjectSlug: string;
  title?: string;
  keyId: string;
  issuerDid?: string;
  issuedAt: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
  revocationReason?: string | null;
  verificationUrl?: string;
  evidenceSummary?: SkillCertificateEvidenceSummary;
  credentialJsonLd?: Record<string, unknown>;
};

export type ClaimCertificateInput = {
  credentialType: CredentialType;
  subjectSlug: string;
  organizationId?: string;
  displayName?: string;
};

export type CertificateVerificationResult = {
  certificateId: string;
  valid: boolean;
  signatureValid: boolean;
  revoked: boolean;
  status: 'VALID' | 'REVOKED' | 'EXPIRED' | 'INVALID';
  credentialType: CredentialType;
  subjectSlug: string;
  title?: string;
  recipientLabel?: string | null;
  issuerDid: string;
  keyId: string;
  issuedAt: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
  revocationReason?: string | null;
  evidenceSummary?: SkillCertificateEvidenceSummary;
  credentialJsonLd?: Record<string, unknown>;
};

export type CredentialsJwks = {
  keys: Array<{
    kty: string;
    crv?: string;
    kid: string;
    use?: string;
    alg?: string;
    x?: string;
  }>;
};

export type OrgAnalyticsOverview = {
  organizationId: string;
  activeLearners: number;
  totalMembers: number;
  avgMasteryRate: number;
  submissionsPassed: number;
  submissionsTotal: number;
  dueReviewsCount: number;
  skillMatrix: Array<{
    domain: string;
    learnersStarted: number;
    learnersPracticed: number;
    learnersVerified: number;
    avgScore: number;
  }>;
  cohorts?: Array<{
    teamName: string;
    members: number;
    completionRate: number;
    passRate: number;
  }>;
};

export type AiHintTier = 1 | 2 | 3;

export type AiHintRequest = {
  exerciseId: string;
  runtime: SubmissionRuntime;
  sourceCode: string;
  tier: AiHintTier;
  lastStderr?: string;
  lastStdout?: string;
  organizationId?: string;
};

export type AiHintResponse = {
  tier: AiHintTier;
  hint: string;
  guidingQuestions: string[];
  concepts?: string[];
  policyNotice?: string;
};

export type AiReviewRequest = {
  exerciseId: string;
  runtime: SubmissionRuntime;
  sourceCode: string;
  submissionId?: string;
  organizationId?: string;
};

export type AiReviewResponse = {
  summary: string;
  overallScore: number;
  rubric: Array<{
    criterion: string;
    score: number;
    maxScore: number;
    feedback: string;
  }>;
  improvements: string[];
  policyNotice?: string;
};

// Wave C1 / D1 Self-Service Account, Learner Workspace, Lab Verification & Platform Admin Types

export type AccountProfile = {
  accountId: string;
  email?: string;
  displayName: string;
  username: string | null;
  jobTitle: string;
  targetRole: string;
  headline: string;
  bio: string;
  avatarUrl: string | null;
  location?: string;
  githubHandle?: string | null;
  linkedinUrl?: string | null;
  timezone: string;
  publicProfileEnabled: boolean;
  onboardingCompletedAt: string | null;
  updatedAt?: string;
};

export type UpdateAccountProfileInput = {
  displayName?: string;
  username?: string | null;
  jobTitle?: string;
  targetRole?: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string | null;
  location?: string;
  githubHandle?: string | null;
  linkedinUrl?: string | null;
  timezone?: string;
  publicProfileEnabled?: boolean;
  onboardingCompleted?: boolean;
};

export type AccountPreferences = {
  accountId?: string;
  theme: 'light' | 'dark' | 'system';
  locale: 'en' | 'vi';
  weeklyGoalDays: number;
  dailyGoalMinutes?: number;
  preferredRuntime: SubmissionRuntime;
  editorFontSize: number;
  editorTabSize: 2 | 4;
  editorKeybindings?: 'default' | 'vim' | 'emacs';
  emailNotificationsEnabled?: boolean;
  emailDigestFrequency: 'never' | 'daily' | 'weekly';
  inAppNotificationsEnabled?: boolean;
  reducedMotionOverride: 'system' | 'reduce' | 'no-preference';
  updatedAt?: string;
};

export type UpdateAccountPreferencesInput = Partial<
  Omit<AccountPreferences, 'accountId' | 'updatedAt'>
>;

export type AccountSessionSummary = {
  sessionId: string;
  isCurrent: boolean;
  deviceLabel: string;
  browser?: string | null;
  os?: string | null;
  browserFamily?: string | null;
  osFamily?: string | null;
  ipHash?: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt?: string | null;
};

export type AccountSecurityEvent = {
  id: string;
  action: string;
  outcome: string;
  ipAddress?: string | null;
  ipHash?: string | null;
  userAgent?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

export type AccountInvitation = {
  id: string;
  orgId: string;
  orgName: string;
  orgSlug?: string;
  inviteeEmail: string;
  role: string;
  teamId?: string | null;
  status: string;
  invitedByEmail?: string | null;
  expiresAt?: string | null;
  createdAt: string;
};

export type BookmarkTargetType = 'ARTICLE' | 'PATH' | 'EXERCISE' | 'LAB' | 'EXAMPLE';

export type BookmarkItem = {
  id: string;
  accountId?: string;
  targetType: BookmarkTargetType;
  targetSlug: string;
  titleSnapshot: string;
  folderTag?: string;
  createdAt: string;
};

export type StudyNoteItem = {
  id: string;
  accountId?: string;
  targetType: BookmarkTargetType;
  targetSlug: string;
  markdownBody: string;
  pinned?: boolean;
  version: number;
  updatedAt: string;
  createdAt?: string;
};

export type LearnerDashboardProjection = {
  accountId: string;
  currentStreakDays: number;
  longestStreakDays: number;
  lastActivityDate: string | null;
  totalEvidenceCount: number;
  masteredDomainsCount: number;
  passedExercisesCount: number;
  dueReviewsCount: number;
  unreadNotificationsCount: number;
  bookmarksCount: number;
  notesCount: number;
  unlockedCertificates: Array<Record<string, unknown>>;
  activeEnrollments: Array<Record<string, unknown>>;
  lastProjectedEventSeq?: number;
  projectedAt?: string;
};

export type LearnerDashboardSummary = {
  accountId?: string;
  onboardingCompletedAt?: string | null;
  targetRole?: string | null;
  weeklyGoalDays: number;
  activeDaysThisWeek: number;
  currentStreakDays: number;
  longestStreakDays: number;
  totalEvidenceCount: number;
  masteredDomainsCount: number;
  articlesRead: number;
  checkpointsPassed: number;
  exercisesSolved: number;
  labsVerified: number;
  dueReviewsCount: number;
  pendingInvitationsCount: number;
  bookmarksCount: number;
  notesCount: number;
  certificatesCount: number;
  continuePath?: {
    pathId: string;
    title: string;
    completedCount: number;
    totalCount: number;
    nextArticleSlug?: string | null;
    nextArticleTitle?: string | null;
  } | null;
};

export type LearnerActivityDay = {
  date: string;
  totalActions: number;
  articlesReadCount?: number;
  checkpointsPassedCount?: number;
  exercisesPassedCount?: number;
  reviewsCompletedCount?: number;
  scratchpadRunsCount?: number;
  activeMinutesEstimate?: number;
  xpPoints?: number;
};

export type LearnerActivityHeatmap = {
  days: LearnerActivityDay[];
  currentStreakDays: number;
  longestStreakDays: number;
  lastActivityDate?: string | null;
  totalXp?: number;
  activeDaysCount?: number;
  totalActions: number;
};

export type CredentialRubricRequirement = {
  metric: string;
  label: string;
  current: number;
  required: number;
  met: boolean;
};

export type CredentialEligibilityItem = {
  credentialType: CredentialType;
  subjectSlug: string;
  subjectTitle: string;
  eligible: boolean;
  alreadyIssued: boolean;
  revoked?: boolean;
  certificateId?: string | null;
  progressPercent: number;
  requirements: CredentialRubricRequirement[];
  summary?: string;
};

export type CredentialEligibilityResponse = {
  items: CredentialEligibilityItem[];
};

export type LabChallengeResponse = {
  labId: string;
  domain?: string;
  title?: string;
  nonce: string;
  challengeToken: string;
  expiresAt?: string;
  commandHint?: string;
};

export type VerifyLabInput = {
  proofLine?: string;
  challengeToken?: string;
  passedChecks?: string[];
  proofSignature?: string;
  outputSummary?: string;
};

export type VerifyLabResult = {
  verified: boolean;
  labId: string;
  domain?: string;
  verificationMode?: 'hmac' | 'challenge' | 'offline_digest';
  evidence?: {
    id?: string;
    topicKey?: string;
    tier?: LearningEvidenceType;
    recordedAt?: string;
  };
  message?: string;
};

export type UpdateOrgGovernanceInput = {
  aiEnabled?: boolean;
  zeroDataRetention?: boolean;
  byoLlmEndpoint?: string | null;
};

export type AdminUserSummary = {
  id: string;
  email: string;
  status: string;
  mfaEnabled: boolean;
  platformRoles: string[];
  orgCount: number;
  createdAt: string;
};

export type AdminExerciseRecord = {
  exerciseId: string;
  exerciseVersion: string;
  title: string;
  track: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  estimatedMinutes: number;
  runtime: SubmissionRuntime;
  graderMode?: SubmissionGraderMode;
  entryPackage?: string;
  summary: string;
  instructions: string;
  hints?: readonly string[];
  starterFiles?: readonly SubmissionFile[];
  visibleTestFiles?: readonly SubmissionFile[];
  hiddenTestFiles?: readonly SubmissionFile[];
  updatedAt?: string;
};

export type UpsertAdminExerciseInput = {
  exerciseId?: string;
  exerciseVersion?: string;
  title: string;
  track: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  estimatedMinutes: number;
  summary: string;
  instructions: string;
  hints?: string[];
  runtime: SubmissionRuntime;
  graderMode?: SubmissionGraderMode;
  entryPackage?: string;
  starterFiles: SubmissionFile[];
  visibleTestFiles: SubmissionFile[];
  hiddenTestFiles?: SubmissionFile[];
};

export type AdminExerciseDryRunResult = {
  id?: string;
  submissionId?: string;
  exerciseId?: string;
  runtime?: SubmissionRuntime;
  status: string;
  passed: boolean;
  queued?: boolean;
  stdout: string;
  stderr: string;
  durationMs?: number | null;
  testSummary?: { total: number; passed: number; failed: number } | null;
};

export type AdminPathModuleInput = {
  id: string;
  title: string;
  articles: string[];
  exercises?: string[];
  labs?: string[];
};

export type AdminPathRecord = {
  id: string;
  title: string;
  summary?: string;
  description?: string;
  level?: string;
  estimatedHours?: number;
  domains?: string[];
  modules?: AdminPathModuleInput[];
  updatedAt?: string;
};

export type UpsertAdminPathInput = {
  id?: string;
  title: string;
  summary?: string;
  description?: string;
  level?: string;
  estimatedHours?: number;
  domains?: string[];
  modules?: AdminPathModuleInput[];
};

export type AdminCheckpointQuestion = {
  id: string;
  prompt: string;
  promptVi?: string;
  options: string[];
  optionsVi?: string[];
  correctIndex: number;
  explanation?: string;
  explanationVi?: string;
  sectionAnchor?: string;
};

export type AdminCheckpointRecord = {
  id: string;
  articleSlug: string;
  title: string;
  passingScore: number;
  orgId?: string | null;
  version?: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  source?: string;
  questions: AdminCheckpointQuestion[];
  createdAt?: string;
  updatedAt?: string;
};

export type UpsertAdminCheckpointInput = {
  articleSlug: string;
  title: string;
  passingScore?: number;
  orgId?: string | null;
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  questions: AdminCheckpointQuestion[];
};

export type AdminOrganizationSummary = {
  id: string;
  slug: string;
  name: string;
  primaryDomain?: string | null;
  planTier: SubscriptionPlan;
  subscriptionStatus?: string;
  seatLimit: number;
  monthlyComputeCredits: number;
  activeMembers: number;
  totalSubmissions?: number;
  createdAt: string;
};

export type AdminOrganizationPlanUpdateResult = {
  orgId: string;
  planTier: SubscriptionPlan;
  seatLimit: number;
  monthlyComputeCredits: number;
  grantedCredits?: number;
};

export type AdminExecutionQueueSummary = {
  submissionsByStatus: Record<string, number>;
  executionOutbox: { pending: number; retrying: number };
  domainOutbox: { pending: number; deadLettered: number };
  emailOutbox: { pending: number; deadLettered: number };
  recentSubmissions: Array<{
    id: string;
    exerciseId: string;
    runtime: string;
    executionMode: string;
    status: string;
    createdAt: string;
  }>;
};

export type AdminExecutionDlqItem = {
  id: string;
  source: 'domain_events_outbox' | 'email_outbox' | 'outbox_events';
  eventType: string;
  aggregateId: string;
  attempts: number;
  lastError: string | null;
  failedAt: string;
};
