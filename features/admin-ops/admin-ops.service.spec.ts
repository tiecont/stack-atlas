import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canRevokePlatformAdmin,
  countPlatformAdmins,
  createAdminOpsService,
  defaultExerciseTemplates,
  type AdminOpsTransport,
} from './admin-ops.service';

test('last platform-admin protection prevents revoking the sole active platform-admin', () => {
  const onlyAdmin = {
    id: 'u-1',
    email: 'root@atlas.test',
    status: 'ACTIVE',
    mfaEnabled: true,
    platformRoles: ['platform-admin'],
    orgCount: 1,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  const editor = {
    id: 'u-2',
    email: 'editor@atlas.test',
    status: 'ACTIVE',
    mfaEnabled: false,
    platformRoles: ['content-editor'],
    orgCount: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
  assert.equal(countPlatformAdmins([onlyAdmin, editor]), 1);
  assert.equal(canRevokePlatformAdmin([onlyAdmin, editor], onlyAdmin), false);
  assert.equal(canRevokePlatformAdmin([onlyAdmin, editor], editor), true);

  const secondAdmin = { ...onlyAdmin, id: 'u-3', email: 'root2@atlas.test' };
  assert.equal(countPlatformAdmins([onlyAdmin, secondAdmin]), 2);
  assert.equal(canRevokePlatformAdmin([onlyAdmin, secondAdmin], onlyAdmin), true);
});

test('defaultExerciseTemplates supplies valid starter and test files for all 4 runtimes', () => {
  for (const runtime of ['go', 'python', 'javascript', 'sql'] as const) {
    const tpl = defaultExerciseTemplates(runtime);
    assert.ok(tpl.starterFiles.length >= 1);
    assert.ok(tpl.visibleTestFiles.length >= 1);
  }
});

test('createAdminOpsService forwards live-contract dry-run, DLQ replay, and org planTier overrides', async () => {
  const actions: string[] = [];
  const transport: AdminOpsTransport = {
    listAdminUsers: async () => [],
    updateAdminUserStatus: async (id, input) => {
      actions.push(`status:${id}:${input.status}`);
      return { id, email: 'user@atlas.test', status: input.status };
    },
    grantAdminUserRole: async (id, role) => {
      actions.push(`grant:${id}:${role}`);
    },
    revokeAdminUserRole: async (id, role) => {
      actions.push(`revoke:${id}:${role}`);
    },
    listAdminExercises: async () => [],
    createAdminExercise: async (input) => ({
      exerciseId: input.exerciseId,
      exerciseVersion: input.exerciseVersion ?? 'v1',
      title: input.title,
      track: input.track,
      difficulty: input.difficulty,
      estimatedMinutes: input.estimatedMinutes,
      summary: input.summary,
      instructions: input.instructions,
      runtime: input.runtime,
      starterFiles: input.starterFiles,
      visibleTestFiles: input.visibleTestFiles,
    }),
    updateAdminExercise: async (id, input) => ({
      exerciseId: id,
      exerciseVersion: input.exerciseVersion ?? 'v1',
      title: input.title,
      track: input.track,
      difficulty: input.difficulty,
      estimatedMinutes: input.estimatedMinutes,
      summary: input.summary,
      instructions: input.instructions,
      runtime: input.runtime,
    }),
    deleteAdminExercise: async () => undefined,
    dryRunAdminExercise: async (id) => {
      actions.push(`dryrun:${id}`);
      return { id: 'sub-1', status: 'QUEUED', passed: false, queued: true, stdout: '', stderr: '' };
    },
    listAdminPaths: async () => [],
    createAdminPath: async (input) => ({
      id: input.id,
      title: input.title,
      summary: input.summary,
      description: input.description,
      level: input.level,
      domains: input.domains,
    }),
    updateAdminPath: async (id, input) => ({
      id,
      title: input.title,
      summary: input.summary,
      description: input.description,
      level: input.level,
      domains: input.domains,
    }),
    deleteAdminPath: async () => undefined,
    listAdminCheckpoints: async () => [],
    createAdminCheckpoint: async (input) => ({
      id: 'cp-uuid-1',
      articleSlug: input.articleSlug,
      title: input.title,
      passingScore: input.passingScore ?? 70,
      status: input.status ?? 'PUBLISHED',
      source: 'cms',
      questions: input.questions,
    }),
    updateAdminCheckpoint: async (id, input) => ({
      id,
      articleSlug: input.articleSlug,
      title: input.title,
      passingScore: input.passingScore ?? 70,
      status: input.status ?? 'PUBLISHED',
      source: 'cms',
      questions: input.questions,
    }),
    deleteAdminCheckpoint: async () => undefined,
    listAdminOrganizations: async () => [],
    updateAdminOrganizationPlan: async (orgId, input) => {
      actions.push(`plan:${orgId}:${input.planTier}`);
      return {
        orgId,
        planTier: input.planTier,
        seatLimit: input.seatLimit ?? 100,
        monthlyComputeCredits: input.monthlyComputeCredits ?? 5000,
        grantedCredits: input.grantCredits ?? 0,
      };
    },
    getAdminExecutionQueue: async () => ({
      submissionsByStatus: { QUEUED: 0, RUNNING: 1 },
      executionOutbox: { pending: 0, retrying: 0 },
      domainOutbox: { pending: 0, deadLettered: 1 },
      emailOutbox: { pending: 0, deadLettered: 0 },
      recentSubmissions: [],
    }),
    listAdminExecutionDlq: async () => [],
    replayAdminExecutionDlq: async (id) => {
      actions.push(`replay:${id}`);
    },
    retryAdminExecutionOutbox: async (id) => {
      actions.push(`retry:${id}`);
    },
  };

  const service = createAdminOpsService(transport);
  const dryRun = await service.dryRunExercise('go-worker-pool');
  assert.equal(dryRun.queued, true);
  await service.replayDlq('dlq-1');
  await service.updateOrganizationPlan('org-1', { planTier: 'ENTERPRISE', seatLimit: 250 });

  assert.deepEqual(actions, ['dryrun:go-worker-pool', 'replay:dlq-1', 'plan:org-1:ENTERPRISE']);
});
