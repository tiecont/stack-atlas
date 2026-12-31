import {
  api,
  normalizeAuditEventRecord,
  type AccountContext,
  type ApiKeyCreated,
  type ApiKeySummary,
  type AuditEventRecord,
  type OrgAnalyticsOverview,
  type OrgBillingSummary,
  type OrganizationSummary,
  type OrgMember,
  type ScimTokenCreated,
  type ScimTokenSummary,
  type SsoProviderConfig,
  type SubscriptionPlan,
  type TeamSummary,
  type UpdateOrgGovernanceInput,
  type WorkspaceSummary,
  type createApiClient,
} from '@/lib/api/client';

export type EnterpriseApiTransport = Pick<
  ReturnType<typeof createApiClient>,
  | 'listOrganizations'
  | 'createOrganization'
  | 'listWorkspaces'
  | 'createWorkspace'
  | 'listTeams'
  | 'createTeam'
  | 'listOrgMembers'
  | 'inviteOrgMember'
  | 'updateOrgMemberRole'
  | 'getSsoConfig'
  | 'upsertSsoConfig'
  | 'listScimTokens'
  | 'createScimToken'
  | 'revokeScimToken'
  | 'listApiKeys'
  | 'createApiKey'
  | 'revokeApiKey'
  | 'getOrgBilling'
  | 'updateOrgBilling'
  | 'listAuditEvents'
  | 'getOrgAnalytics'
> &
  Partial<
    Pick<
      ReturnType<typeof createApiClient>,
      | 'getAccountContext'
      | 'revokeCertificate'
      | 'removeOrgMember'
      | 'updateOrgMember'
      | 'updateOrgGovernance'
      | 'getSamlMetadataUrl'
    >
  >;

export { normalizeAuditEventRecord };

export function formatAuditTimestamp(value: string | undefined): string {
  if (!value || typeof value !== 'string') return '—';
  return value.length >= 19 ? value.slice(0, 19).replace('T', ' ') : value;
}

export function formatMasteryRatePercent(avgMasteryRate: number | undefined): number {
  if (typeof avgMasteryRate !== 'number' || !Number.isFinite(avgMasteryRate)) return 0;
  return Math.min(100, Math.max(0, Math.round(avgMasteryRate)));
}

export type EnterpriseOrgSnapshot = {
  workspaces: WorkspaceSummary[];
  teams: TeamSummary[];
  members: OrgMember[];
  sso: SsoProviderConfig | null;
  scimTokens: ScimTokenSummary[];
  apiKeys: ApiKeySummary[];
  billing: OrgBillingSummary | null;
  auditEvents: AuditEventRecord[];
  analytics: OrgAnalyticsOverview | null;
};

export function calculateCreditUsagePercent(
  billing: Pick<OrgBillingSummary, 'computeCreditsTotal' | 'computeCreditsUsed'>,
): number {
  if (billing.computeCreditsTotal <= 0) return 0;
  return Math.min(
    100,
    Math.max(0, Math.round((billing.computeCreditsUsed / billing.computeCreditsTotal) * 100)),
  );
}

export function calculateSeatUsagePercent(
  billing: Pick<OrgBillingSummary, 'seatLimit' | 'seatsUsed'>,
): number {
  if (billing.seatLimit <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((billing.seatsUsed / billing.seatLimit) * 100)));
}

export function createEnterpriseService(client: EnterpriseApiTransport = api) {
  async function listOrganizations(signal?: AbortSignal): Promise<OrganizationSummary[]> {
    return client.listOrganizations({ signal });
  }

  async function createOrganization(input: {
    name: string;
    slug: string;
    primaryDomain?: string;
  }): Promise<OrganizationSummary> {
    return client.createOrganization(input);
  }

  async function loadOrganizationSnapshot(orgId: string): Promise<EnterpriseOrgSnapshot> {
    const [workspaces, teams, members, sso, scimTokens, apiKeys, billing, auditEvents, analytics] =
      await Promise.all([
        client.listWorkspaces(orgId).catch(() => []),
        client.listTeams(orgId).catch(() => []),
        client.listOrgMembers(orgId).catch(() => []),
        client.getSsoConfig(orgId).catch(() => null),
        client.listScimTokens(orgId).catch(() => []),
        client.listApiKeys(orgId).catch(() => []),
        client.getOrgBilling(orgId).catch(() => null),
        client.listAuditEvents(orgId, { limit: 50 }).catch(() => []),
        client.getOrgAnalytics(orgId).catch(() => null),
      ]);

    return {
      workspaces,
      teams,
      members,
      sso,
      scimTokens,
      apiKeys,
      billing,
      auditEvents,
      analytics,
    };
  }

  async function getAccountContext(signal?: AbortSignal): Promise<AccountContext | null> {
    if (!client.getAccountContext) return null;
    return client.getAccountContext({ signal }).catch(() => null);
  }

  return Object.freeze({
    listOrganizations,
    createOrganization,
    getAccountContext,
    loadOrganizationSnapshot,
    createWorkspace: (orgId: string, input: { name: string; slug: string }) =>
      client.createWorkspace(orgId, input),
    createTeam: (orgId: string, input: { name: string; slug: string }) =>
      client.createTeam(orgId, input),
    inviteMember: (orgId: string, input: { email: string; role: string }) =>
      client.inviteOrgMember(orgId, input),
    updateMemberRole: (orgId: string, memberId: string, role: string) =>
      client.updateOrgMemberRole(orgId, memberId, role),
    assignMemberTeam: (orgId: string, userId: string, teamId: string | null) => {
      if (!client.updateOrgMember) {
        throw new Error('Member team assignment endpoint is not configured on this transport.');
      }
      return client.updateOrgMember(orgId, userId, { teamId });
    },
    removeMember: (orgId: string, userId: string) => {
      if (!client.removeOrgMember) {
        throw new Error('Member removal endpoint is not configured on this transport.');
      }
      return client.removeOrgMember(orgId, userId);
    },
    updateGovernance: (orgId: string, input: UpdateOrgGovernanceInput) => {
      if (!client.updateOrgGovernance) {
        throw new Error('Governance endpoint is not configured on this transport.');
      }
      return client.updateOrgGovernance(orgId, input);
    },
    getSamlMetadataUrl: (orgId: string) =>
      client.getSamlMetadataUrl
        ? client.getSamlMetadataUrl(orgId)
        : `/api/v1/auth/sso/${encodeURIComponent(orgId)}/saml/metadata`,
    upsertSsoConfig: (
      orgId: string,
      input: Omit<SsoProviderConfig, 'id' | 'organizationId' | 'updatedAt'> & {
        clientSecret?: string;
      },
    ) => client.upsertSsoConfig(orgId, input),
    createScimToken: (orgId: string, name: string): Promise<ScimTokenCreated> =>
      client.createScimToken(orgId, name),
    revokeScimToken: (orgId: string, tokenId: string) => client.revokeScimToken(orgId, tokenId),
    createApiKey: (
      orgId: string,
      input: { name: string; scopes: string[] },
    ): Promise<ApiKeyCreated> => client.createApiKey(orgId, input),
    revokeApiKey: (orgId: string, keyId: string) => client.revokeApiKey(orgId, keyId),
    updateBilling: (
      orgId: string,
      input: { plan?: SubscriptionPlan; seatLimit?: number; aiEnabled?: boolean },
    ) => client.updateOrgBilling(orgId, input),
    listAuditEvents: (
      orgId: string,
      query?: { action?: string; format?: 'json' | 'ocsf'; limit?: number },
    ) =>
      client
        .listAuditEvents(orgId, query)
        .then((events) => events.map((event, index) => normalizeAuditEventRecord(event, index))),
    revokeCertificate: (orgId: string, certificateId: string, reason?: string) => {
      if (!client.revokeCertificate) {
        throw new Error('Certificate revocation endpoint is not configured on this transport.');
      }
      return client.revokeCertificate(orgId, certificateId, reason);
    },
  });
}
