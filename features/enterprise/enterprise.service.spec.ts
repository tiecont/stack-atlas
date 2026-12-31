import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  calculateCreditUsagePercent,
  calculateSeatUsagePercent,
  createEnterpriseService,
  formatAuditTimestamp,
  formatMasteryRatePercent,
  normalizeAuditEventRecord,
  type EnterpriseApiTransport,
} from './enterprise.service';

function makeMockTransport(
  overrides: Partial<EnterpriseApiTransport> = {},
): EnterpriseApiTransport {
  return {
    listOrganizations: async () => [
      {
        id: 'org-1',
        name: 'Acme Cloud',
        slug: 'acme-cloud',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    createOrganization: async (input) => ({
      id: 'org-new',
      name: input.name,
      slug: input.slug,
      primaryDomain: input.primaryDomain ?? null,
      createdAt: '2026-12-01T00:00:00.000Z',
    }),
    listWorkspaces: async () => [
      {
        id: 'ws-1',
        organizationId: 'org-1',
        name: 'Platform Core',
        slug: 'platform-core',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    createWorkspace: async (orgId, input) => ({
      id: 'ws-2',
      organizationId: orgId,
      name: input.name,
      slug: input.slug,
      createdAt: '2026-12-01T00:00:00.000Z',
    }),
    listTeams: async () => [
      {
        id: 'team-1',
        organizationId: 'org-1',
        name: 'SRE',
        slug: 'sre',
        memberCount: 8,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    createTeam: async (orgId, input) => ({
      id: 'team-2',
      organizationId: orgId,
      name: input.name,
      slug: input.slug,
      createdAt: '2026-12-01T00:00:00.000Z',
    }),
    listOrgMembers: async () => [
      {
        id: 'm-1',
        accountId: 'acc-1',
        email: 'lead@acme.example',
        role: 'ORG_OWNER',
        joinedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    inviteOrgMember: async (_orgId, input) => ({
      id: 'm-2',
      accountId: 'acc-2',
      email: input.email,
      role: input.role,
      joinedAt: '2026-12-02T00:00:00.000Z',
    }),
    updateOrgMemberRole: async (_orgId, memberId, role) => ({
      id: memberId,
      accountId: 'acc-2',
      email: 'eng@acme.example',
      role,
      joinedAt: '2026-12-02T00:00:00.000Z',
    }),
    getSsoConfig: async () => ({
      organizationId: 'org-1',
      providerType: 'oidc',
      issuerUrl: 'https://idp.acme.example',
      clientId: 'stack-atlas-client',
      domains: ['acme.example'],
      enforced: true,
      enabled: true,
    }),
    upsertSsoConfig: async (orgId, input) => ({
      organizationId: orgId,
      providerType: input.providerType,
      issuerUrl: input.issuerUrl,
      clientId: input.clientId,
      domains: input.domains,
      enforced: input.enforced,
      enabled: input.enabled,
    }),
    listScimTokens: async () => [],
    createScimToken: async (_orgId, name) => ({
      id: 'scim-1',
      name,
      prefix: 'scim_live',
      token: 'scim_live_secret_value',
      createdAt: '2026-12-02T00:00:00.000Z',
    }),
    revokeScimToken: async () => null,
    listApiKeys: async () => [],
    createApiKey: async (_orgId, input) => ({
      id: 'key-1',
      name: input.name,
      prefix: 'sa_live_',
      scopes: input.scopes,
      key: 'sa_live_generated_key',
      createdAt: '2026-12-02T00:00:00.000Z',
    }),
    revokeApiKey: async () => null,
    getOrgBilling: async () => ({
      organizationId: 'org-1',
      plan: 'ENTERPRISE',
      status: 'ACTIVE',
      seatLimit: 50,
      seatsUsed: 20,
      computeCreditsTotal: 1000,
      computeCreditsUsed: 250,
      computeCreditsRemaining: 750,
      aiEnabled: true,
      ssoEnabled: true,
      scimEnabled: true,
    }),
    updateOrgBilling: async (orgId, input) => ({
      organizationId: orgId,
      plan: input.plan ?? 'ENTERPRISE',
      status: 'ACTIVE',
      seatLimit: input.seatLimit ?? 50,
      seatsUsed: 20,
      computeCreditsTotal: 1000,
      computeCreditsUsed: 250,
      computeCreditsRemaining: 750,
      aiEnabled: input.aiEnabled ?? true,
      ssoEnabled: true,
      scimEnabled: true,
    }),
    listAuditEvents: async () => [
      {
        id: 'evt-1',
        action: 'sso.updated',
        actorId: 'acc-1',
        outcome: 'succeeded',
        rowHash: 'abcdef1234567890',
        createdAt: '2026-12-02T00:00:00.000Z',
      },
    ],
    getOrgAnalytics: async () => ({
      organizationId: 'org-1',
      activeLearners: 18,
      totalMembers: 20,
      avgMasteryRate: 74,
      submissionsPassed: 112,
      submissionsTotal: 140,
      dueReviewsCount: 15,
      skillMatrix: [
        {
          domain: 'golang',
          learnersStarted: 18,
          learnersPracticed: 15,
          learnersVerified: 11,
          avgScore: 88,
        },
      ],
    }),
    ...overrides,
  };
}

test('loadOrganizationSnapshot aggregates org resources and degrades gracefully on partial failures', async () => {
  const service = createEnterpriseService(
    makeMockTransport({
      getSsoConfig: async () => {
        throw new Error('forbidden for member');
      },
    }),
  );

  const snapshot = await service.loadOrganizationSnapshot('org-1');
  assert.equal(snapshot.workspaces.length, 1);
  assert.equal(snapshot.teams.length, 1);
  assert.equal(snapshot.members.length, 1);
  assert.equal(snapshot.sso, null);
  assert.equal(snapshot.billing?.plan, 'ENTERPRISE');
  assert.equal(snapshot.analytics?.activeLearners, 18);
  assert.equal(snapshot.auditEvents[0]?.action, 'sso.updated');
});

test('billing usage percentage helpers clamp bounds safely', () => {
  assert.equal(
    calculateCreditUsagePercent({ computeCreditsTotal: 1000, computeCreditsUsed: 250 }),
    25,
  );
  assert.equal(calculateCreditUsagePercent({ computeCreditsTotal: 0, computeCreditsUsed: 10 }), 0);
  assert.equal(
    calculateCreditUsagePercent({ computeCreditsTotal: 100, computeCreditsUsed: 250 }),
    100,
  );
  assert.equal(calculateSeatUsagePercent({ seatLimit: 50, seatsUsed: 20 }), 40);
  assert.equal(calculateSeatUsagePercent({ seatLimit: 0, seatsUsed: 5 }), 0);
  assert.equal(formatMasteryRatePercent(74), 74);
  assert.equal(formatMasteryRatePercent(undefined), 0);
  assert.equal(formatAuditTimestamp(undefined), '—');
  assert.equal(formatAuditTimestamp('2026-12-30T10:15:30.000Z'), '2026-12-30 10:15:30');

  const normalized = normalizeAuditEventRecord({
    class_uid: 3001,
    activity_name: 'member.invited',
    time: Date.parse('2026-12-30T08:00:00.000Z'),
    status: 'Success',
    actor: { user: { uid: 'acc-9' } },
    metadata: { uid: 'ocsf-9', integrity: { row_hash: '0123456789abcdef' } },
  });
  assert.equal(normalized.id, 'ocsf-9');
  assert.equal(normalized.action, 'member.invited');
  assert.equal(normalized.format, 'ocsf');
  assert.equal(normalized.rowHash, '0123456789abcdef');
});

test('enterprise service supports v3 member team assignment, removal, governance, SAML metadata, and cert revocation', async () => {
  const calls: string[] = [];
  const service = createEnterpriseService(
    makeMockTransport({
      updateOrgMember: async (orgId, userId, input) => {
        calls.push(`patch:${orgId}:${userId}:${input.teamId ?? 'none'}`);
        return {
          id: 'm-2',
          accountId: userId,
          email: 'eng@acme.example',
          role: 'MEMBER',
          teamId: input.teamId ?? null,
          joinedAt: '2026-12-02T00:00:00.000Z',
        };
      },
      removeOrgMember: async (orgId, userId) => {
        calls.push(`delete:${orgId}:${userId}`);
      },
      updateOrgGovernance: async (orgId, input) => {
        calls.push(`gov:${orgId}:${String(input.zeroDataRetention)}`);
        return {
          id: orgId,
          name: 'Acme Cloud',
          slug: 'acme-cloud',
          zeroDataRetention: input.zeroDataRetention,
          byoLlmEndpoint: input.byoLlmEndpoint ?? null,
          createdAt: '2026-12-01T00:00:00.000Z',
        };
      },
      revokeCertificate: async (orgId, certId, reason) => {
        calls.push(`revoke:${orgId}:${certId}:${reason ?? ''}`);
        return { revoked: true };
      },
      getSamlMetadataUrl: (orgId) => `https://api.example/api/v1/auth/sso/${orgId}/saml/metadata`,
    }),
  );

  await service.assignMemberTeam('org-1', 'acc-2', 'team-1');
  await service.removeMember('org-1', 'acc-2');
  await service.updateGovernance('org-1', {
    zeroDataRetention: true,
    byoLlmEndpoint: 'https://llm.acme.internal/v1',
  });
  await service.revokeCertificate('org-1', 'cert-1', 'superseded');
  assert.equal(
    service.getSamlMetadataUrl('org-1'),
    'https://api.example/api/v1/auth/sso/org-1/saml/metadata',
  );
  assert.deepEqual(calls, [
    'patch:org-1:acc-2:team-1',
    'delete:org-1:acc-2',
    'gov:org-1:true',
    'revoke:org-1:cert-1:superseded',
  ]);
});
