import {
  api,
  type AdminCheckpointRecord,
  type AdminExecutionDlqItem,
  type AdminExecutionQueueSummary,
  type AdminExerciseDryRunResult,
  type AdminExerciseRecord,
  type AdminOrganizationPlanUpdateResult,
  type AdminOrganizationSummary,
  type AdminPathRecord,
  type AdminUserSummary,
  type SubmissionFile,
  type SubmissionRuntime,
  type SubscriptionPlan,
  type UpsertAdminCheckpointInput,
  type UpsertAdminExerciseInput,
  type UpsertAdminPathInput,
  type createApiClient,
} from '@/lib/api/client';

export type AdminOpsTransport = Pick<
  ReturnType<typeof createApiClient>,
  | 'listAdminUsers'
  | 'updateAdminUserStatus'
  | 'grantAdminUserRole'
  | 'revokeAdminUserRole'
  | 'listAdminExercises'
  | 'createAdminExercise'
  | 'updateAdminExercise'
  | 'deleteAdminExercise'
  | 'dryRunAdminExercise'
  | 'listAdminPaths'
  | 'createAdminPath'
  | 'updateAdminPath'
  | 'deleteAdminPath'
  | 'listAdminCheckpoints'
  | 'createAdminCheckpoint'
  | 'updateAdminCheckpoint'
  | 'deleteAdminCheckpoint'
  | 'listAdminOrganizations'
  | 'updateAdminOrganizationPlan'
  | 'getAdminExecutionQueue'
  | 'listAdminExecutionDlq'
  | 'replayAdminExecutionDlq'
  | 'retryAdminExecutionOutbox'
>;

export const PLATFORM_ROLES = [
  'platform-admin',
  'content-publisher',
  'content-editor',
  'learner',
] as const;

export function countPlatformAdmins(users: readonly AdminUserSummary[]): number {
  return users.filter(
    (user) => user.status === 'ACTIVE' && user.platformRoles.includes('platform-admin'),
  ).length;
}

export function canRevokePlatformAdmin(
  users: readonly AdminUserSummary[],
  targetUser: AdminUserSummary,
): boolean {
  if (!targetUser.platformRoles.includes('platform-admin')) return true;
  return countPlatformAdmins(users) > 1;
}

export function defaultExerciseTemplates(runtime: SubmissionRuntime): {
  starterFiles: SubmissionFile[];
  visibleTestFiles: SubmissionFile[];
} {
  if (runtime === 'python') {
    return {
      starterFiles: [{ path: 'solution.py', content: 'def solve(x: int) -> int:\n    return x\n' }],
      visibleTestFiles: [
        {
          path: 'test_solution.py',
          content:
            'import unittest\nfrom solution import solve\n\nclass TestSolve(unittest.TestCase):\n    def test_basic(self):\n        self.assertEqual(solve(1), 1)\n',
        },
      ],
    };
  }
  if (runtime === 'javascript') {
    return {
      starterFiles: [
        { path: 'solution.mjs', content: 'export function solve(x) {\n  return x;\n}\n' },
      ],
      visibleTestFiles: [
        {
          path: 'solution.test.mjs',
          content:
            "import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { solve } from './solution.mjs';\n\ntest('basic', () => {\n  assert.equal(solve(1), 1);\n});\n",
        },
      ],
    };
  }
  if (runtime === 'sql') {
    return {
      starterFiles: [{ path: 'solution.sql', content: 'SELECT 1 AS result;\n' }],
      visibleTestFiles: [{ path: 'test.sql', content: 'SELECT 1 AS expected;\n' }],
    };
  }
  return {
    starterFiles: [
      { path: 'solution.go', content: 'package main\n\nfunc Solve(x int) int {\n\treturn x\n}\n' },
    ],
    visibleTestFiles: [
      {
        path: 'solution_test.go',
        content:
          'package main\n\nimport "testing"\n\nfunc TestSolve(t *testing.T) {\n\tif Solve(1) != 1 {\n\t\tt.Fatalf("expected 1")\n\t}\n}\n',
      },
    ],
  };
}

export function createAdminOpsService(client: AdminOpsTransport = api) {
  return Object.freeze({
    listUsers: (query?: { search?: string; status?: string }) => client.listAdminUsers(query),
    updateUserStatus: (userId: string, status: 'ACTIVE' | 'SUSPENDED') =>
      client.updateAdminUserStatus(userId, { status }),
    grantRole: (userId: string, roleKey: string) => client.grantAdminUserRole(userId, roleKey),
    revokeRole: (userId: string, roleKey: string) => client.revokeAdminUserRole(userId, roleKey),

    listExercises: (): Promise<AdminExerciseRecord[]> => client.listAdminExercises(),
    createExercise: (input: UpsertAdminExerciseInput & { exerciseId: string }) =>
      client.createAdminExercise(input),
    updateExercise: (exerciseId: string, input: UpsertAdminExerciseInput) =>
      client.updateAdminExercise(exerciseId, input),
    deleteExercise: (exerciseId: string) => client.deleteAdminExercise(exerciseId),
    dryRunExercise: (exerciseId: string): Promise<AdminExerciseDryRunResult> =>
      client.dryRunAdminExercise(exerciseId),

    listPaths: (): Promise<AdminPathRecord[]> => client.listAdminPaths(),
    createPath: (input: UpsertAdminPathInput & { id: string }) => client.createAdminPath(input),
    updatePath: (pathId: string, input: UpsertAdminPathInput) =>
      client.updateAdminPath(pathId, input),
    deletePath: (pathId: string) => client.deleteAdminPath(pathId),

    listCheckpoints: (): Promise<AdminCheckpointRecord[]> => client.listAdminCheckpoints(),
    createCheckpoint: (input: UpsertAdminCheckpointInput) => client.createAdminCheckpoint(input),
    updateCheckpoint: (checkpointId: string, input: UpsertAdminCheckpointInput) =>
      client.updateAdminCheckpoint(checkpointId, input),
    deleteCheckpoint: (checkpointId: string) => client.deleteAdminCheckpoint(checkpointId),

    listOrganizations: (): Promise<AdminOrganizationSummary[]> => client.listAdminOrganizations(),
    updateOrganizationPlan: (
      orgId: string,
      input: {
        planTier: SubscriptionPlan;
        seatLimit?: number;
        monthlyComputeCredits?: number;
        grantCredits?: number;
      },
    ): Promise<AdminOrganizationPlanUpdateResult> =>
      client.updateAdminOrganizationPlan(orgId, input),

    getExecutionQueue: (): Promise<AdminExecutionQueueSummary> => client.getAdminExecutionQueue(),
    listExecutionDlq: (): Promise<AdminExecutionDlqItem[]> => client.listAdminExecutionDlq(),
    replayDlq: (itemId: string) => client.replayAdminExecutionDlq(itemId),
    retryOutbox: (itemId: string) => client.retryAdminExecutionOutbox(itemId),
  });
}
