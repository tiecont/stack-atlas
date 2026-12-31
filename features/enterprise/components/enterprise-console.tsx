'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError, type OrganizationSummary, type SubscriptionPlan } from '@/lib/api/client';
import {
  ACTIVE_ORG_CHANGE_EVENT,
  ACTIVE_ORG_STORAGE_KEY,
  persistActiveOrgId,
} from '@/components/org-context';
import {
  calculateCreditUsagePercent,
  calculateSeatUsagePercent,
  createEnterpriseService,
  formatAuditTimestamp,
  formatMasteryRatePercent,
  type EnterpriseOrgSnapshot,
} from '../enterprise.service';
import styles from '../enterprise-console.module.css';

type ConsoleTab = 'overview' | 'members' | 'sso' | 'api_keys' | 'billing' | 'audit';

const TABS: ReadonlyArray<{ id: ConsoleTab; label: string }> = [
  { id: 'overview', label: 'Manager ROI & Workspaces' },
  { id: 'members', label: 'Teams & Members RBAC' },
  { id: 'sso', label: 'SSO & SCIM 2.0' },
  { id: 'api_keys', label: 'Scoped API Keys' },
  { id: 'billing', label: 'Plan & Compute Credits' },
  { id: 'audit', label: 'Immutable Audit Log' },
];

const ORG_ROLES = ['MEMBER', 'TEAM_MANAGER', 'ORG_ADMIN', 'ORG_OWNER'] as const;
const AVAILABLE_SCOPES = [
  'content:read',
  'exercises:read',
  'submissions:write',
  'analytics:read',
  'audit:read',
] as const;
const PLANS: readonly SubscriptionPlan[] = ['FREE', 'PRO', 'TEAM', 'ENTERPRISE'];

const PRICING_TIERS: ReadonlyArray<{
  plan: SubscriptionPlan;
  price: string;
  seats: string;
  credits: string;
  highlights: readonly string[];
}> = [
  {
    plan: 'FREE',
    price: '$0 / mo',
    seats: 'Up to 5 seats',
    credits: '200 sandbox credits',
    highlights: ['Public catalog & Practice IDE', 'Basic cohort progress'],
  },
  {
    plan: 'PRO',
    price: '$29 / seat',
    seats: 'Up to 25 seats',
    credits: '2,500 sandbox credits',
    highlights: ['AI Socratic Tutor', 'Ed25519 skill certificates', 'FSRS team tracking'],
  },
  {
    plan: 'TEAM',
    price: '$49 / seat',
    seats: 'Up to 100 seats',
    credits: '10,000 sandbox credits',
    highlights: ['OIDC & SAML 2.0 SSO', 'Scoped API keys', 'Team cohort ROI matrix'],
  },
  {
    plan: 'ENTERPRISE',
    price: 'Custom',
    seats: 'Unlimited seats',
    credits: 'Dedicated Kata pool',
    highlights: ['SCIM 2.0 directory sync', 'Zero-Data-Retention BYO-LLM', 'OCSF SIEM audit chain'],
  },
];

export function EnterpriseConsole() {
  const service = useMemo(() => createEnterpriseService(), []);
  const [activeTab, setActiveTab] = useState<ConsoleTab>('overview');
  const [orgs, setOrgs] = useState<OrganizationSummary[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [snapshotState, setSnapshotState] = useState<{
    orgId: string;
    data: EnterpriseOrgSnapshot;
  } | null>(null);
  const snapshot = snapshotState?.orgId === selectedOrgId ? snapshotState.data : null;
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<{ label: string; value: string } | null>(
    null,
  );
  const [refreshTick, setRefreshTick] = useState(0);

  // Create org form
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgSlug, setNewOrgSlug] = useState('');
  const [newOrgDomain, setNewOrgDomain] = useState('');

  // Workspace / Team / Member forms
  const [workspaceName, setWorkspaceName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<string>('MEMBER');
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  // SSO & SCIM forms
  const [ssoProviderType, setSsoProviderType] = useState<'oidc' | 'saml'>('oidc');
  const [ssoIssuerUrl, setSsoIssuerUrl] = useState('');
  const [ssoClientId, setSsoClientId] = useState('');
  const [ssoClientSecret, setSsoClientSecret] = useState('');
  const [ssoDomains, setSsoDomains] = useState('');
  const [ssoEnforced, setSsoEnforced] = useState(false);
  const [samlIdpEntityId, setSamlIdpEntityId] = useState('');
  const [samlIdpSsoUrl, setSamlIdpSsoUrl] = useState('');
  const [samlIdpCertPem, setSamlIdpCertPem] = useState('');
  const [scimTokenName, setScimTokenName] = useState('');

  // AI Governance & Certificate Revocation forms
  const [govZeroDataRetention, setGovZeroDataRetention] = useState(false);
  const [govByoLlmEndpoint, setGovByoLlmEndpoint] = useState('');
  const [revokeCertId, setRevokeCertId] = useState('');
  const [revokeCertReason, setRevokeCertReason] = useState('');

  // API key form
  const [apiKeyName, setApiKeyName] = useState('');
  const [apiKeyScopes, setApiKeyScopes] = useState<string[]>(['content:read', 'analytics:read']);

  // Audit filter
  const [auditFormat, setAuditFormat] = useState<'json' | 'ocsf'>('json');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void service.getAccountContext(controller.signal).then((ctx) => {
      if (controller.signal.aborted || !ctx) return;
      const hasAdmin =
        ctx.platformRoles.includes('platform-admin') ||
        ctx.permissions.includes('billing:manage_plans') ||
        ctx.permissions.includes('*');
      setIsPlatformAdmin(hasAdmin);
    });
    service
      .listOrganizations(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        setOrgs(list);
        setUnauthenticated(false);
        const storedOrg =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY)
            : null;
        const preferredOrg =
          list.find((item) => item.id === storedOrg) ??
          list.find((item) => item.id === selectedOrgId) ??
          list[0];
        const preferred = preferredOrg?.id ?? '';
        setSelectedOrgId(preferred);
        if (preferredOrg) {
          setGovZeroDataRetention(Boolean(preferredOrg.zeroDataRetention));
          setGovByoLlmEndpoint(preferredOrg.byoLlmEndpoint ?? '');
        }
        if (preferred && preferred !== storedOrg) {
          persistActiveOrgId(preferred);
        }
        setError('');
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 401) {
          setUnauthenticated(true);
          return;
        }
        setError(cause instanceof Error ? cause.message : 'Unable to load organizations.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service]);

  // Keep /enterprise organization switcher synced with SiteHeader OrgContextProvider
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOrgChange = () => {
      try {
        const nextOrg = window.localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
        if (nextOrg && orgs.some((item) => item.id === nextOrg) && nextOrg !== selectedOrgId) {
          setSelectedOrgId(nextOrg);
        }
      } catch {
        // Ignore storage read failures.
      }
    };
    window.addEventListener(ACTIVE_ORG_CHANGE_EVENT, onOrgChange);
    return () => window.removeEventListener(ACTIVE_ORG_CHANGE_EVENT, onOrgChange);
  }, [orgs, selectedOrgId]);

  useEffect(() => {
    if (!selectedOrgId) return;
    let active = true;
    void service.loadOrganizationSnapshot(selectedOrgId).then((loaded) => {
      if (!active) return;
      setSnapshotState({ orgId: selectedOrgId, data: loaded });
      if (loaded.sso) {
        setSsoProviderType(loaded.sso.providerType);
        setSsoIssuerUrl(loaded.sso.issuerUrl);
        setSsoClientId(loaded.sso.clientId ?? '');
        const resolvedDomains =
          Array.isArray(loaded.sso.domains) && loaded.sso.domains.length > 0
            ? loaded.sso.domains
            : loaded.sso.domain
              ? [loaded.sso.domain]
              : [];
        setSsoDomains(resolvedDomains.join(', '));
        setSsoEnforced(Boolean(loaded.sso.enforced));
        setSamlIdpEntityId(loaded.sso.idpEntityId ?? '');
        setSamlIdpSsoUrl(loaded.sso.idpSsoUrl ?? '');
      }
    });
    return () => {
      active = false;
    };
  }, [selectedOrgId, refreshTick, service]);

  async function handleCreateOrg(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const slug =
        newOrgSlug.trim() ||
        newOrgName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      const created = await service.createOrganization({
        name: newOrgName.trim(),
        slug,
        primaryDomain: newOrgDomain.trim() || undefined,
      });
      setOrgs((current) => [created, ...current]);
      setSelectedOrgId(created.id);
      persistActiveOrgId(created.id);
      setNewOrgName('');
      setNewOrgSlug('');
      setNewOrgDomain('');
      setNotice(`Organization "${created.name}" created.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create organization.');
    }
  }

  async function handleCreateWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId || !workspaceName.trim()) return;
    setError('');
    try {
      const slug = workspaceName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      await service.createWorkspace(selectedOrgId, { name: workspaceName.trim(), slug });
      setWorkspaceName('');
      setNotice('Workspace created.');
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create workspace.');
    }
  }

  async function handleCreateTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId || !teamName.trim()) return;
    setError('');
    try {
      const slug = teamName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      await service.createTeam(selectedOrgId, { name: teamName.trim(), slug });
      setTeamName('');
      setNotice('Team created.');
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create team.');
    }
  }

  async function handleInviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId || !inviteEmail.trim()) return;
    setError('');
    try {
      await service.inviteMember(selectedOrgId, { email: inviteEmail.trim(), role: inviteRole });
      setInviteEmail('');
      setNotice(`Invited ${inviteEmail.trim()} as ${inviteRole}.`);
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not invite member.');
    }
  }

  async function handleRoleChange(memberId: string, role: string) {
    if (!selectedOrgId) return;
    setError('');
    try {
      await service.updateMemberRole(selectedOrgId, memberId, role);
      setNotice('Member role updated.');
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update member role.');
    }
  }

  async function handleTeamAssign(userId: string, teamId: string) {
    if (!selectedOrgId) return;
    setError('');
    try {
      await service.assignMemberTeam(selectedOrgId, userId, teamId || null);
      setNotice('Member team assignment updated.');
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not assign member team.');
    }
  }

  async function handleRemoveMember(userId: string, email: string) {
    if (!selectedOrgId) return;
    setError('');
    try {
      await service.removeMember(selectedOrgId, userId);
      setNotice(`Removed ${email} from organization.`);
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove organization member.');
    }
  }

  async function handleSaveGovernance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId) return;
    setError('');
    try {
      const updated = await service.updateGovernance(selectedOrgId, {
        zeroDataRetention: govZeroDataRetention,
        byoLlmEndpoint: govByoLlmEndpoint.trim() || null,
      });
      setOrgs((current) => current.map((org) => (org.id === updated.id ? updated : org)));
      setNotice('AI Governance & Zero-Data-Retention policy saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save AI governance settings.');
    }
  }

  async function handleRevokeCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId || !revokeCertId.trim()) return;
    setError('');
    try {
      await service.revokeCertificate(
        selectedOrgId,
        revokeCertId.trim(),
        revokeCertReason.trim() || undefined,
      );
      setRevokeCertId('');
      setRevokeCertReason('');
      setNotice('Organization skill certificate revoked and recorded in audit chain.');
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not revoke skill certificate.');
    }
  }

  async function handleSaveSso(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId) return;
    setError('');
    try {
      const domains = ssoDomains
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
      await service.upsertSsoConfig(selectedOrgId, {
        providerType: ssoProviderType,
        issuerUrl: ssoIssuerUrl.trim(),
        clientId: ssoClientId.trim() || undefined,
        clientSecret: ssoClientSecret.trim() || undefined,
        domains,
        enforced: ssoEnforced,
        enabled: true,
        ...(ssoProviderType === 'saml'
          ? {
              idpEntityId: samlIdpEntityId.trim() || undefined,
              idpSsoUrl: samlIdpSsoUrl.trim() || undefined,
              idpX509CertPem: samlIdpCertPem.trim() || undefined,
            }
          : {}),
      });
      setSsoClientSecret('');
      setSamlIdpCertPem('');
      setNotice('SSO provider configuration saved.');
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save SSO configuration.');
    }
  }

  async function handleCreateScimToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId || !scimTokenName.trim()) return;
    setError('');
    try {
      const created = await service.createScimToken(selectedOrgId, scimTokenName.trim());
      setScimTokenName('');
      setRevealedSecret({ label: `SCIM 2.0 Bearer Token (${created.name})`, value: created.token });
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create SCIM token.');
    }
  }

  async function handleCreateApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedOrgId || !apiKeyName.trim()) return;
    setError('');
    try {
      const created = await service.createApiKey(selectedOrgId, {
        name: apiKeyName.trim(),
        scopes: apiKeyScopes,
      });
      setApiKeyName('');
      setRevealedSecret({ label: `Scoped API Key (${created.name})`, value: created.key });
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create API key.');
    }
  }

  async function handlePlanChange(plan: SubscriptionPlan) {
    if (!selectedOrgId) return;
    setError('');
    try {
      await service.updateBilling(selectedOrgId, { plan });
      setNotice(`Subscription plan updated to ${plan}.`);
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update billing plan.');
    }
  }

  async function handleToggleAiEnabled() {
    if (!selectedOrgId || !snapshot?.billing) return;
    setError('');
    try {
      const next = !snapshot.billing.aiEnabled;
      await service.updateBilling(selectedOrgId, { aiEnabled: next });
      setNotice(`AI Socratic Tutor ${next ? 'enabled' : 'disabled'} for this organization.`);
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update AI Copilot policy.');
    }
  }

  async function handleAuditRefresh() {
    if (!selectedOrgId) return;
    setError('');
    try {
      const events = await service.listAuditEvents(selectedOrgId, {
        format: auditFormat,
        action: auditActionFilter.trim() || undefined,
        limit: 50,
      });
      setSnapshotState((current) =>
        current && current.orgId === selectedOrgId
          ? { orgId: current.orgId, data: { ...current.data, auditEvents: events } }
          : current,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not refresh audit log.');
    }
  }

  if (loading) {
    return (
      <section className={styles.panel} aria-busy="true" role="status">
        <p>Loading Enterprise B2B Console…</p>
      </section>
    );
  }

  if (unauthenticated) {
    return (
      <section className={styles.panel} aria-labelledby="enterprise-auth-heading">
        <h2 id="enterprise-auth-heading">Sign in to access Enterprise Console</h2>
        <p>
          Manage multi-tenant organizations, workspaces, teams, OIDC/SAML SSO, SCIM 2.0 directory
          sync, scoped API keys, compute billing, immutable audit trails, and engineering cohort
          mastery analytics.
        </p>
        <div>
          <Link className="button button-primary" href="/login/">
            Sign in with Account or SSO
          </Link>
        </div>
      </section>
    );
  }

  const activeOrg = orgs.find((o) => o.id === selectedOrgId) ?? null;

  return (
    <div className={styles.console}>
      <div className={styles.topbar}>
        <div className={styles.orgPicker}>
          <label className={styles.field}>
            Organization
            <select
              className={styles.select}
              value={selectedOrgId}
              onChange={(event) => {
                const next = event.target.value;
                setSelectedOrgId(next);
                persistActiveOrgId(next);
                const nextOrg = orgs.find((item) => item.id === next);
                setGovZeroDataRetention(Boolean(nextOrg?.zeroDataRetention));
                setGovByoLlmEndpoint(nextOrg?.byoLlmEndpoint ?? '');
              }}
            >
              {orgs.length === 0 && <option value="">No organization yet</option>}
              {orgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.slug})
                </option>
              ))}
            </select>
          </label>
          {activeOrg?.primaryDomain && (
            <span className={styles.pill}>{activeOrg.primaryDomain}</span>
          )}
          {snapshot?.billing && <span className={styles.pill}>Plan: {snapshot.billing.plan}</span>}
        </div>

        <form className={styles.orgPicker} onSubmit={handleCreateOrg}>
          <input
            aria-label="New organization name"
            className={styles.input}
            placeholder="New org name…"
            required
            value={newOrgName}
            onChange={(event) => setNewOrgName(event.target.value)}
          />
          <input
            aria-label="New organization slug"
            className={styles.input}
            placeholder="slug (optional)"
            value={newOrgSlug}
            onChange={(event) => setNewOrgSlug(event.target.value)}
          />
          <input
            aria-label="Verified domain"
            className={styles.input}
            placeholder="acme.com"
            value={newOrgDomain}
            onChange={(event) => setNewOrgDomain(event.target.value)}
          />
          <button className={styles.primaryButton} type="submit">
            Create organization
          </button>
        </form>
      </div>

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
      {revealedSecret && (
        <section className={styles.secretBanner} role="status">
          <strong>{revealedSecret.label} — copy now (shown once)</strong>
          <code>{revealedSecret.value}</code>
          <div>
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={() => setRevealedSecret(null)}
            >
              Dismiss secret
            </button>
          </div>
        </section>
      )}

      {selectedOrgId && snapshot && (
        <>
          <div className={styles.tabBar} role="tablist" aria-label="Enterprise Console Sections">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`ent-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls="ent-tabpanel"
                className={`${styles.tabButton}${activeTab === tab.id ? ` ${styles.tabButtonActive}` : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div id="ent-tabpanel" role="tabpanel" aria-labelledby={`ent-tab-${activeTab}`}>
            {activeTab === 'overview' && (
              <div className={styles.console}>
                <section className={styles.kpiGrid} aria-label="Cohort ROI metrics">
                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Active Learners</span>
                    <strong className={styles.kpiValue}>
                      {snapshot.analytics?.activeLearners ?? 0} /{' '}
                      {snapshot.analytics?.totalMembers ?? snapshot.members.length}
                    </strong>
                  </article>
                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Avg Mastery Rate</span>
                    <strong className={styles.kpiValue}>
                      {formatMasteryRatePercent(snapshot.analytics?.avgMasteryRate)}%
                    </strong>
                  </article>
                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Sandbox Pass Rate</span>
                    <strong className={styles.kpiValue}>
                      {snapshot.analytics && snapshot.analytics.submissionsTotal > 0
                        ? `${Math.round((snapshot.analytics.submissionsPassed / snapshot.analytics.submissionsTotal) * 100)}%`
                        : '—'}
                    </strong>
                  </article>
                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>FSRS Reviews Due</span>
                    <strong className={styles.kpiValue}>
                      {snapshot.analytics?.dueReviewsCount ?? 0}
                    </strong>
                  </article>
                </section>

                <section className={styles.panel}>
                  <h2>Engineering Manager Skill Matrix &amp; Cohort ROI</h2>
                  {snapshot.analytics && snapshot.analytics.skillMatrix.length > 0 ? (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th scope="col">Domain</th>
                            <th scope="col">Started</th>
                            <th scope="col">Practiced</th>
                            <th scope="col">Verified Later</th>
                            <th scope="col">Avg Score</th>
                          </tr>
                        </thead>
                        <tbody>
                          {snapshot.analytics.skillMatrix.map((row) => (
                            <tr key={row.domain}>
                              <td>
                                <strong>{row.domain}</strong>
                              </td>
                              <td>{row.learnersStarted}</td>
                              <td>{row.learnersPracticed}</td>
                              <td>{row.learnersVerified}</td>
                              <td>{row.avgScore}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p>No cohort skill telemetry recorded yet for this organization.</p>
                  )}
                </section>

                <section className={styles.panel} aria-labelledby="ent-cohorts-heading">
                  <h2 id="ent-cohorts-heading">Team Cohort Completion &amp; Pass Rates</h2>
                  {snapshot.analytics?.cohorts && snapshot.analytics.cohorts.length > 0 ? (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th scope="col">Cohort / Team</th>
                            <th scope="col">Members</th>
                            <th scope="col">Completion Rate</th>
                            <th scope="col">Sandbox Pass Rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          {snapshot.analytics.cohorts.map((cohort) => (
                            <tr key={cohort.teamName}>
                              <td>
                                <strong>{cohort.teamName}</strong>
                              </td>
                              <td>{cohort.members}</td>
                              <td>{formatMasteryRatePercent(cohort.completionRate)}%</td>
                              <td>{formatMasteryRatePercent(cohort.passRate)}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p>
                      No team cohort rollups available yet. Assign members to teams to track cohort
                      ROI.
                    </p>
                  )}
                </section>

                <section className={styles.panel}>
                  <div className={styles.panelHeader}>
                    <h2>Workspaces ({snapshot.workspaces.length})</h2>
                    <form className={styles.orgPicker} onSubmit={handleCreateWorkspace}>
                      <input
                        aria-label="New workspace name"
                        className={styles.input}
                        placeholder="Workspace name…"
                        required
                        value={workspaceName}
                        onChange={(event) => setWorkspaceName(event.target.value)}
                      />
                      <button className={styles.primaryButton} type="submit">
                        Create workspace
                      </button>
                    </form>
                  </div>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">Name</th>
                          <th scope="col">Slug</th>
                          <th scope="col">Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshot.workspaces.map((ws) => (
                          <tr key={ws.id}>
                            <td>
                              <strong>{ws.name}</strong>
                            </td>
                            <td>
                              <code>{ws.slug}</code>
                            </td>
                            <td>{ws.createdAt.slice(0, 10)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'members' && (
              <div className={styles.gridTwo}>
                <section className={styles.panel}>
                  <h2>Teams ({snapshot.teams.length})</h2>
                  <form className={styles.orgPicker} onSubmit={handleCreateTeam}>
                    <input
                      aria-label="Team name"
                      className={styles.input}
                      placeholder="e.g. Platform SRE"
                      required
                      value={teamName}
                      onChange={(event) => setTeamName(event.target.value)}
                    />
                    <button className={styles.primaryButton} type="submit">
                      Add team
                    </button>
                  </form>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">Team</th>
                          <th scope="col">Slug</th>
                          <th scope="col">Members</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshot.teams.map((team) => (
                          <tr key={team.id}>
                            <td>
                              <strong>{team.name}</strong>
                            </td>
                            <td>
                              <code>{team.slug}</code>
                            </td>
                            <td>{team.memberCount ?? 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className={styles.panel}>
                  <h2>Members &amp; RBAC ({snapshot.members.length})</h2>
                  <form className={styles.orgPicker} onSubmit={handleInviteMember}>
                    <input
                      aria-label="Member email"
                      className={styles.input}
                      placeholder="engineer@acme.com"
                      required
                      type="email"
                      value={inviteEmail}
                      onChange={(event) => setInviteEmail(event.target.value)}
                    />
                    <select
                      aria-label="Role"
                      className={styles.select}
                      value={inviteRole}
                      onChange={(event) => setInviteRole(event.target.value)}
                    >
                      {ORG_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                    <button className={styles.primaryButton} type="submit">
                      Invite
                    </button>
                  </form>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">Email</th>
                          <th scope="col">Role</th>
                          <th scope="col">Team</th>
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshot.members.map((member) => {
                          const targetUserId = member.accountId || member.id;
                          return (
                            <tr key={member.id}>
                              <td>{member.email}</td>
                              <td>
                                <select
                                  aria-label={`Role for ${member.email}`}
                                  className={styles.select}
                                  value={member.role}
                                  onChange={(event) =>
                                    void handleRoleChange(targetUserId, event.target.value)
                                  }
                                >
                                  {ORG_ROLES.map((role) => (
                                    <option key={role} value={role}>
                                      {role}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  aria-label={`Team for ${member.email}`}
                                  className={styles.select}
                                  value={member.teamId ?? ''}
                                  onChange={(event) =>
                                    void handleTeamAssign(targetUserId, event.target.value)
                                  }
                                >
                                  <option value="">Unassigned</option>
                                  {snapshot.teams.map((team) => (
                                    <option key={team.id} value={team.id}>
                                      {team.name}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={styles.dangerButton}
                                  aria-label={`Remove ${member.email}`}
                                  onClick={() =>
                                    void handleRemoveMember(targetUserId, member.email)
                                  }
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'sso' && (
              <div className={styles.gridTwo}>
                <section className={styles.panel}>
                  <h2>SSO Identity Provider (OIDC / SAML 2.0)</h2>
                  <form className={styles.form} onSubmit={handleSaveSso}>
                    <div className={styles.formRow}>
                      <label className={styles.field}>
                        Protocol
                        <select
                          className={styles.select}
                          value={ssoProviderType}
                          onChange={(event) =>
                            setSsoProviderType(event.target.value === 'saml' ? 'saml' : 'oidc')
                          }
                        >
                          <option value="oidc">OpenID Connect (OIDC)</option>
                          <option value="saml">SAML 2.0</option>
                        </select>
                      </label>
                      <label className={styles.field}>
                        Issuer / Metadata URL
                        <input
                          className={styles.input}
                          placeholder="https://idp.acme.com"
                          required
                          type="url"
                          value={ssoIssuerUrl}
                          onChange={(event) => setSsoIssuerUrl(event.target.value)}
                        />
                      </label>
                    </div>
                    <div className={styles.formRow}>
                      <label className={styles.field}>
                        Client ID / Entity ID
                        <input
                          className={styles.input}
                          value={ssoClientId}
                          onChange={(event) => setSsoClientId(event.target.value)}
                        />
                      </label>
                      <label className={styles.field}>
                        Client Secret (write-only)
                        <input
                          className={styles.input}
                          placeholder="Leave blank to keep existing"
                          type="password"
                          value={ssoClientSecret}
                          onChange={(event) => setSsoClientSecret(event.target.value)}
                        />
                      </label>
                    </div>
                    {ssoProviderType === 'saml' && (
                      <>
                        <div className={styles.formRow}>
                          <label className={styles.field}>
                            SAML IdP Entity ID
                            <input
                              className={styles.input}
                              placeholder="https://idp.acme.com/saml/metadata"
                              value={samlIdpEntityId}
                              onChange={(event) => setSamlIdpEntityId(event.target.value)}
                            />
                          </label>
                          <label className={styles.field}>
                            SAML IdP Single Sign-On URL
                            <input
                              className={styles.input}
                              type="url"
                              placeholder="https://idp.acme.com/saml/sso"
                              value={samlIdpSsoUrl}
                              onChange={(event) => setSamlIdpSsoUrl(event.target.value)}
                            />
                          </label>
                        </div>
                        <label className={styles.field}>
                          IdP Signing X.509 Certificate (PEM)
                          <textarea
                            className={styles.textarea}
                            placeholder="-----BEGIN CERTIFICATE-----"
                            value={samlIdpCertPem}
                            onChange={(event) => setSamlIdpCertPem(event.target.value)}
                          />
                        </label>
                        <div>
                          <a
                            className={styles.metadataLink}
                            href={service.getSamlMetadataUrl(selectedOrgId)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Download Service Provider (SP) SAML 2.0 Metadata XML ↗
                          </a>
                        </div>
                      </>
                    )}
                    <label className={styles.field}>
                      Verified Email Domains (comma-separated)
                      <input
                        className={styles.input}
                        placeholder="acme.com, acme.io"
                        value={ssoDomains}
                        onChange={(event) => setSsoDomains(event.target.value)}
                      />
                    </label>
                    <label className={styles.checkboxRow}>
                      <input
                        checked={ssoEnforced}
                        onChange={(event) => setSsoEnforced(event.target.checked)}
                        type="checkbox"
                      />
                      Enforce SSO for all members on verified domains
                    </label>
                    <div>
                      <button className={styles.primaryButton} type="submit">
                        Save SSO configuration
                      </button>
                    </div>
                  </form>
                </section>

                <section className={styles.panel}>
                  <h2>SCIM 2.0 Directory Provisioning Tokens</h2>
                  <p>
                    Connect Okta, Entra ID, or Google Workspace to <code>/api/v1/scim/v2</code>.
                    Deactivating a user atomically revokes all active sessions.
                  </p>
                  <form className={styles.orgPicker} onSubmit={handleCreateScimToken}>
                    <input
                      aria-label="SCIM token name"
                      className={styles.input}
                      placeholder="e.g. Okta Production"
                      required
                      value={scimTokenName}
                      onChange={(event) => setScimTokenName(event.target.value)}
                    />
                    <button className={styles.primaryButton} type="submit">
                      Generate SCIM token
                    </button>
                  </form>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">Name</th>
                          <th scope="col">Prefix</th>
                          <th scope="col">Status</th>
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshot.scimTokens.map((tok) => (
                          <tr key={tok.id}>
                            <td>{tok.name}</td>
                            <td>
                              <code>{tok.prefix}…</code>
                            </td>
                            <td>{tok.revokedAt ? 'Revoked' : 'Active'}</td>
                            <td>
                              {!tok.revokedAt && (
                                <button
                                  className={styles.dangerButton}
                                  type="button"
                                  onClick={() =>
                                    void service
                                      .revokeScimToken(selectedOrgId, tok.id)
                                      .then(() => setRefreshTick((n) => n + 1))
                                  }
                                >
                                  Revoke
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'api_keys' && (
              <section className={styles.panel}>
                <h2>
                  Scoped API Keys (<code>sa_live_...</code>)
                </h2>
                <form className={styles.form} onSubmit={handleCreateApiKey}>
                  <div className={styles.formRow}>
                    <label className={styles.field}>
                      Key Name
                      <input
                        className={styles.input}
                        placeholder="e.g. CI Analytics Pipeline"
                        required
                        value={apiKeyName}
                        onChange={(event) => setApiKeyName(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className={styles.orgPicker} role="group" aria-label="API Key Scopes">
                    {AVAILABLE_SCOPES.map((scope) => {
                      const active = apiKeyScopes.includes(scope);
                      return (
                        <button
                          key={scope}
                          type="button"
                          aria-pressed={active}
                          className={`${styles.tabButton}${active ? ` ${styles.tabButtonActive}` : ''}`}
                          onClick={() =>
                            setApiKeyScopes((current) =>
                              active ? current.filter((s) => s !== scope) : [...current, scope],
                            )
                          }
                        >
                          {scope}
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <button
                      className={styles.primaryButton}
                      disabled={apiKeyScopes.length === 0}
                      type="submit"
                    >
                      Create scoped API key
                    </button>
                  </div>
                </form>

                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Name</th>
                        <th scope="col">Prefix</th>
                        <th scope="col">Scopes</th>
                        <th scope="col">Status</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.apiKeys.map((key) => (
                        <tr key={key.id}>
                          <td>{key.name}</td>
                          <td>
                            <code>{key.prefix}…</code>
                          </td>
                          <td>{key.scopes.join(', ')}</td>
                          <td>{key.revokedAt ? 'Revoked' : 'Active'}</td>
                          <td>
                            {!key.revokedAt && (
                              <button
                                className={styles.dangerButton}
                                type="button"
                                onClick={() =>
                                  void service
                                    .revokeApiKey(selectedOrgId, key.id)
                                    .then(() => setRefreshTick((n) => n + 1))
                                }
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <section className={styles.panel} aria-labelledby="cert-revoke-heading">
                  <h3 id="cert-revoke-heading">Revoke Organization Skill Certificate (Ed25519)</h3>
                  <form className={styles.formRow} onSubmit={handleRevokeCertificate}>
                    <input
                      aria-label="Certificate UUID to revoke"
                      className={styles.input}
                      placeholder="Certificate UUID…"
                      value={revokeCertId}
                      onChange={(event) => setRevokeCertId(event.target.value)}
                      required
                    />
                    <input
                      aria-label="Revocation reason"
                      className={styles.input}
                      placeholder="Reason (e.g. Superseded curriculum)"
                      value={revokeCertReason}
                      onChange={(event) => setRevokeCertReason(event.target.value)}
                    />
                    <button type="submit" className={styles.dangerButton}>
                      Revoke certificate
                    </button>
                  </form>
                </section>
              </section>
            )}

            {activeTab === 'billing' && (
              <section className={styles.panel}>
                <h2>Subscription Plan &amp; Sandbox Compute Credits</h2>
                {snapshot.billing ? (
                  <>
                    <div className={styles.kpiGrid}>
                      <article className={styles.kpiCard}>
                        <span className={styles.kpiLabel}>Current Tier</span>
                        <strong className={styles.kpiValue}>{snapshot.billing.plan}</strong>
                      </article>
                      <article className={styles.kpiCard}>
                        <span className={styles.kpiLabel}>Seats Used</span>
                        <strong className={styles.kpiValue}>
                          {snapshot.billing.seatsUsed} / {snapshot.billing.seatLimit}
                        </strong>
                        <div
                          className={styles.progressMeter}
                          role="progressbar"
                          aria-label="Seat usage"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={calculateSeatUsagePercent(snapshot.billing)}
                        >
                          <span
                            className={styles.progressFill}
                            style={{ width: `${calculateSeatUsagePercent(snapshot.billing)}%` }}
                          />
                        </div>
                      </article>
                      <article className={styles.kpiCard}>
                        <span className={styles.kpiLabel}>Compute Credits</span>
                        <strong className={styles.kpiValue}>
                          {snapshot.billing.computeCreditsUsed} /{' '}
                          {snapshot.billing.computeCreditsTotal}
                        </strong>
                        <div
                          className={styles.progressMeter}
                          role="progressbar"
                          aria-label="Compute credit quota"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={calculateCreditUsagePercent(snapshot.billing)}
                        >
                          <span
                            className={styles.progressFill}
                            style={{ width: `${calculateCreditUsagePercent(snapshot.billing)}%` }}
                          />
                        </div>
                      </article>
                    </div>

                    <div className={styles.orgPicker}>
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        aria-pressed={snapshot.billing.aiEnabled}
                        onClick={() => void handleToggleAiEnabled()}
                      >
                        AI Copilot: {snapshot.billing.aiEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                      {isPlatformAdmin ? (
                        PLANS.map((plan) => (
                          <button
                            key={plan}
                            type="button"
                            className={
                              snapshot.billing?.plan === plan
                                ? styles.primaryButton
                                : styles.secondaryButton
                            }
                            onClick={() => void handlePlanChange(plan)}
                          >
                            {snapshot.billing?.plan === plan
                              ? `Active: ${plan}`
                              : `Switch to ${plan}`}
                          </button>
                        ))
                      ) : (
                        <span className={styles.pill}>
                          Plan tier changes are provisioned via Stripe Billing / Platform Admin
                        </span>
                      )}
                    </div>

                    <div className={styles.pricingGrid} aria-label="Subscription plan comparison">
                      {PRICING_TIERS.map((tier) => {
                        const isCurrent = snapshot.billing?.plan === tier.plan;
                        return (
                          <article
                            key={tier.plan}
                            className={`${styles.pricingCard}${
                              tier.plan === 'ENTERPRISE' || isCurrent
                                ? ` ${styles.pricingCardFeatured}`
                                : ''
                            }`}
                          >
                            <div className={styles.panelHeader}>
                              <strong>{tier.plan}</strong>
                              {isCurrent && <span className={styles.pill}>Current</span>}
                            </div>
                            <strong className={styles.kpiValue}>{tier.price}</strong>
                            <span className={styles.kpiLabel}>
                              {tier.seats} · {tier.credits}
                            </span>
                            <ul className={styles.pricingFeatures}>
                              {tier.highlights.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </article>
                        );
                      })}
                    </div>

                    <section className={styles.panel} aria-labelledby="ai-gov-heading">
                      <h3 id="ai-gov-heading">
                        AI Governance, Zero-Data-Retention (ZDR) &amp; BYO-LLM
                      </h3>
                      <form className={styles.form} onSubmit={handleSaveGovernance}>
                        <label className={styles.checkboxRow}>
                          <input
                            type="checkbox"
                            checked={govZeroDataRetention}
                            onChange={(event) => setGovZeroDataRetention(event.target.checked)}
                          />
                          Enforce Zero-Data-Retention (ZDR) — omit source code snippets from AI
                          audit payloads
                        </label>
                        <label className={styles.field}>
                          BYO-LLM HTTPS Endpoint (optional)
                          <input
                            className={styles.input}
                            type="url"
                            placeholder="https://llm-gateway.acme.internal/v1/chat/completions"
                            value={govByoLlmEndpoint}
                            onChange={(event) => setGovByoLlmEndpoint(event.target.value)}
                          />
                        </label>
                        <div>
                          <button type="submit" className={styles.primaryButton}>
                            Save AI governance policy
                          </button>
                        </div>
                      </form>
                    </section>
                  </>
                ) : (
                  <p>
                    Billing entitlement details are available to organization owners and admins.
                  </p>
                )}
              </section>
            )}

            {activeTab === 'audit' && (
              <section className={styles.panel}>
                <div className={styles.panelHeader}>
                  <h2>Tamper-Evident Audit Log (SHA-256 Hash Chain)</h2>
                  <div className={styles.orgPicker}>
                    <input
                      aria-label="Filter by action"
                      className={styles.input}
                      placeholder="Filter action (e.g. sso.updated)…"
                      value={auditActionFilter}
                      onChange={(event) => setAuditActionFilter(event.target.value)}
                    />
                    <select
                      aria-label="Audit format"
                      className={styles.select}
                      value={auditFormat}
                      onChange={(event) =>
                        setAuditFormat(event.target.value === 'ocsf' ? 'ocsf' : 'json')
                      }
                    >
                      <option value="json">Native JSON</option>
                      <option value="ocsf">OCSF SIEM Schema</option>
                    </select>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void handleAuditRefresh()}
                    >
                      Apply filter
                    </button>
                  </div>
                </div>

                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Time</th>
                        <th scope="col">Action</th>
                        <th scope="col">Actor</th>
                        <th scope="col">Outcome</th>
                        <th scope="col">Chain Hash</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.auditEvents.map((evt, index) => (
                        <tr key={evt.id || `evt-${index}`}>
                          <td>{formatAuditTimestamp(evt.createdAt)}</td>
                          <td>
                            <code>{evt.action}</code>
                            {evt.format === 'ocsf' && (
                              <>
                                {' '}
                                <span className={styles.pill}>OCSF v1.1</span>
                              </>
                            )}
                          </td>
                          <td>{evt.actorEmail ?? evt.actorId ?? 'system'}</td>
                          <td>{evt.outcome}</td>
                          <td>
                            <code>{evt.rowHash ? `${evt.rowHash.slice(0, 12)}…` : '—'}</code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <section className={styles.panel} aria-labelledby="cert-revoke-heading">
                  <h3 id="cert-revoke-heading">Revoke Organization Skill Certificate (Ed25519)</h3>
                  <form className={styles.formRow} onSubmit={handleRevokeCertificate}>
                    <input
                      aria-label="Certificate UUID to revoke"
                      className={styles.input}
                      placeholder="Certificate UUID…"
                      value={revokeCertId}
                      onChange={(event) => setRevokeCertId(event.target.value)}
                      required
                    />
                    <input
                      aria-label="Revocation reason"
                      className={styles.input}
                      placeholder="Reason (e.g. Superseded curriculum)"
                      value={revokeCertReason}
                      onChange={(event) => setRevokeCertReason(event.target.value)}
                    />
                    <button type="submit" className={styles.dangerButton}>
                      Revoke certificate
                    </button>
                  </form>
                </section>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
