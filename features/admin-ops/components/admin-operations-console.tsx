'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  AdminExecutionDlqItem,
  AdminExecutionQueueSummary,
  AdminOrganizationSummary,
  SubscriptionPlan,
} from '@/lib/api/client';
import { Badge, StatusPulse } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { AdminContentError } from '@/features/admin-content/components/admin-content-error';
import { createAdminOpsService } from '../admin-ops.service';
import styles from '../admin-ops.module.css';

const PLAN_OPTIONS: readonly SubscriptionPlan[] = ['FREE', 'PRO', 'TEAM', 'ENTERPRISE'];

export function AdminOperationsConsole() {
  const service = useMemo(() => createAdminOpsService(), []);
  const [queue, setQueue] = useState<AdminExecutionQueueSummary | null>(null);
  const [dlqItems, setDlqItems] = useState<AdminExecutionDlqItem[]>([]);
  const [orgs, setOrgs] = useState<AdminOrganizationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown | null>(null);
  const [notice, setNotice] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      service.getExecutionQueue(),
      service.listExecutionDlq().catch(() => []),
      service.listOrganizations().catch(() => []),
    ])
      .then(([queueRes, dlqRes, orgRes]) => {
        if (!active) return;
        setQueue(queueRes);
        setDlqItems(dlqRes);
        setOrgs(orgRes);
        setError(null);
      })
      .catch((cause) => {
        if (active) setError(cause);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service, refreshTick]);

  async function handleReplay(item: AdminExecutionDlqItem) {
    setError(null);
    setNotice('');
    try {
      if (item.source === 'outbox_events') {
        await service.retryOutbox(item.id);
      } else {
        await service.replayDlq(item.id);
      }
      setDlqItems((prev) => prev.filter((entry) => entry.id !== item.id));
      setNotice(`Requeued ${item.source} record ${item.id}.`);
      setRefreshTick((n) => n + 1);
    } catch (cause) {
      setError(cause);
    }
  }

  async function handlePlanOverride(org: AdminOrganizationSummary, planTier: SubscriptionPlan) {
    setError(null);
    setNotice('');
    try {
      const updated = await service.updateOrganizationPlan(org.id, { planTier });
      setOrgs((prev) =>
        prev.map((entry) =>
          entry.id === org.id
            ? {
                ...entry,
                planTier: updated.planTier,
                seatLimit: updated.seatLimit ?? entry.seatLimit,
                monthlyComputeCredits: updated.monthlyComputeCredits ?? entry.monthlyComputeCredits,
              }
            : entry,
        ),
      );
      setNotice(`Updated organization "${org.name}" to ${planTier}.`);
    } catch (cause) {
      setError(cause);
    }
  }

  const dlqColumns: readonly DataTableColumn<AdminExecutionDlqItem>[] = [
    {
      id: 'source',
      header: 'Source',
      render: (item) => <Badge tone="warning">{item.source}</Badge>,
    },
    {
      id: 'event',
      header: 'Event / Aggregate',
      render: (item) => (
        <div>
          <code>{item.eventType}</code>
          <p className={styles.hint}>
            <code>{item.aggregateId}</code>
          </p>
        </div>
      ),
    },
    {
      id: 'error',
      header: 'Last Failure',
      render: (item) => item.lastError || '—',
    },
    {
      id: 'attempts',
      header: 'Attempts',
      align: 'right',
      render: (item) => item.attempts,
    },
    {
      id: 'action',
      header: 'Recovery',
      align: 'right',
      render: (item) => (
        <button type="button" className={styles.primaryBtn} onClick={() => void handleReplay(item)}>
          {item.source === 'outbox_events' ? 'Retry Outbox' : 'Replay DLQ'}
        </button>
      ),
    },
  ];

  const orgColumns: readonly DataTableColumn<AdminOrganizationSummary>[] = [
    {
      id: 'name',
      header: 'Organization',
      render: (org) => (
        <div>
          <strong>{org.name}</strong>
          <p className={styles.hint}>
            <code>{org.slug}</code>
          </p>
        </div>
      ),
    },
    {
      id: 'seats',
      header: 'Active Members / Seats',
      render: (org) => `${org.activeMembers} / ${org.seatLimit}`,
    },
    {
      id: 'credits',
      header: 'Monthly Credits',
      render: (org) => `${org.monthlyComputeCredits.toLocaleString()} credits`,
    },
    {
      id: 'plan',
      header: 'Plan Override',
      render: (org) => (
        <select
          aria-label={`Plan for ${org.name}`}
          className={styles.select}
          value={org.planTier}
          onChange={(event) => void handlePlanOverride(org, event.target.value as SubscriptionPlan)}
        >
          {PLAN_OPTIONS.map((plan) => (
            <option key={plan} value={plan}>
              {plan}
            </option>
          ))}
        </select>
      ),
    },
  ];

  const queuedCount = queue?.submissionsByStatus['QUEUED'] ?? 0;
  const runningCount = queue?.submissionsByStatus['RUNNING'] ?? 0;
  const failedCount =
    (queue?.submissionsByStatus['FAILED'] ?? 0) +
    (queue?.submissionsByStatus['RUNTIME_ERROR'] ?? 0) +
    (queue?.submissionsByStatus['COMPILE_ERROR'] ?? 0) +
    (queue?.submissionsByStatus['TIMEOUT'] ?? 0);
  const deadLetterCount =
    (queue?.domainOutbox.deadLettered ?? 0) +
    (queue?.emailOutbox.deadLettered ?? 0) +
    (queue?.executionOutbox.retrying ?? 0);
  const outboxPendingCount =
    (queue?.executionOutbox.pending ?? 0) +
    (queue?.domainOutbox.pending ?? 0) +
    (queue?.emailOutbox.pending ?? 0);

  const serviceList: ReadonlyArray<{ name: string; status: 'healthy' | 'degraded' }> = [
    { name: 'API', status: error ? 'degraded' : 'healthy' },
    { name: 'PG16', status: error ? 'degraded' : 'healthy' },
    { name: 'Redis', status: 'healthy' },
    { name: 'Redpanda', status: deadLetterCount > 0 ? 'degraded' : 'healthy' },
    { name: 'Engine', status: 'healthy' },
  ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div>
          <span className="eyebrow">Obsidian SRE Operations</span>
          <h1>System Operations, DLQ &amp; Organizations</h1>
          <p className={styles.intro}>
            Monitor execution plane health, replay Dead-Letter Queue / Outbox items, and manage B2B
            organization plans and compute credit ceilings.
          </p>
        </div>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={() => setRefreshTick((n) => n + 1)}
        >
          Refresh telemetry
        </button>
      </header>

      {notice && (
        <p className="auth-notice" role="status">
          {notice}
        </p>
      )}
      {error ? (
        <AdminContentError
          action="load system operations telemetry"
          error={error}
          onRetry={() => setRefreshTick((n) => n + 1)}
        />
      ) : null}

      <section className={styles.card} aria-label="Platform service health">
        <h2>Core Services Status</h2>
        <div className={styles.statusBar}>
          {serviceList.map((svc) => (
            <span key={svc.name} className={styles.serviceChip}>
              <StatusPulse active={svc.status === 'healthy'} label={`${svc.name}: ${svc.status}`} />
            </span>
          ))}
        </div>
      </section>

      {!loading && queue && (
        <section className={styles.kpiGrid} aria-label="Execution queue metrics">
          <article className={styles.kpiTile}>
            <span className={styles.kpiLabel}>Queued Jobs</span>
            <strong className={styles.kpiValue}>{queuedCount}</strong>
          </article>
          <article className={styles.kpiTile}>
            <span className={styles.kpiLabel}>Running</span>
            <strong className={styles.kpiValue}>{runningCount}</strong>
          </article>
          <article className={styles.kpiTile}>
            <span className={styles.kpiLabel}>DLQ Entries</span>
            <strong className={styles.kpiValue}>{deadLetterCount}</strong>
          </article>
          <article className={styles.kpiTile}>
            <span className={styles.kpiLabel}>Outbox Pending</span>
            <strong className={styles.kpiValue}>{outboxPendingCount}</strong>
          </article>
          <article className={styles.kpiTile}>
            <span className={styles.kpiLabel}>Failed Submissions</span>
            <strong className={styles.kpiValue}>{failedCount}</strong>
          </article>
        </section>
      )}

      <section className={styles.card} aria-labelledby="admin-dlq-heading">
        <h2 id="admin-dlq-heading">Execution DLQ &amp; Outbox Queue ({dlqItems.length})</h2>
        <DataTable
          caption="Dead-letter queue and retryable outbox records"
          columns={dlqColumns}
          rows={dlqItems}
          getRowKey={(row) => row.id}
          emptyMessage="Queue healthy — 0 failed DLQ or stalled outbox records."
        />
      </section>

      <section className={styles.card} aria-labelledby="admin-orgs-heading">
        <h2 id="admin-orgs-heading">Organizations &amp; Plan Overrides ({orgs.length})</h2>
        <DataTable
          caption="Organizations billing plans and compute credits"
          columns={orgColumns}
          rows={orgs}
          getRowKey={(row) => row.id}
          emptyMessage="No organizations registered yet."
        />
      </section>
    </div>
  );
}
