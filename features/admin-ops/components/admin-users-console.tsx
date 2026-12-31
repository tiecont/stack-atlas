'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AdminUserSummary } from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { AdminContentError } from '@/features/admin-content/components/admin-content-error';
import {
  canRevokePlatformAdmin,
  createAdminOpsService,
  PLATFORM_ROLES,
} from '../admin-ops.service';
import styles from '../admin-ops.module.css';

export function AdminUsersConsole() {
  const service = useMemo(() => createAdminOpsService(), []);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown | null>(null);
  const [notice, setNotice] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    void service
      .listUsers({
        search: query.trim() || undefined,
        status: statusFilter || undefined,
      })
      .then((list) => {
        if (!active) return;
        setUsers(list);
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
  }, [service, query, statusFilter, refreshTick]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRefreshTick((n) => n + 1);
  }

  async function handleToggleStatus(user: AdminUserSummary) {
    const nextStatus = user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setError(null);
    setNotice('');
    try {
      const updated = await service.updateUserStatus(user.id, nextStatus);
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id ? { ...item, status: updated.status || nextStatus } : item,
        ),
      );
      setNotice(`Updated ${user.email} to ${nextStatus}.`);
    } catch (cause) {
      setError(cause);
    }
  }

  async function handleToggleRole(user: AdminUserSummary, roleKey: string) {
    const hasRole = user.platformRoles.includes(roleKey);
    if (hasRole && roleKey === 'platform-admin' && !canRevokePlatformAdmin(users, user)) {
      setNotice('Invariant guard: cannot revoke the last active platform-admin.');
      return;
    }
    setError(null);
    setNotice('');
    try {
      if (hasRole) {
        await service.revokeRole(user.id, roleKey);
      } else {
        await service.grantRole(user.id, roleKey);
      }
      setUsers((current) =>
        current.map((item) =>
          item.id === user.id
            ? {
                ...item,
                platformRoles: hasRole
                  ? item.platformRoles.filter((r) => r !== roleKey)
                  : [...item.platformRoles, roleKey],
              }
            : item,
        ),
      );
      setNotice(`${hasRole ? 'Revoked' : 'Granted'} ${roleKey} on ${user.email}.`);
    } catch (cause) {
      setError(cause);
    }
  }

  const columns: readonly DataTableColumn<AdminUserSummary>[] = [
    {
      id: 'email',
      header: 'Account',
      render: (user) => (
        <div>
          <strong>{user.email}</strong>
          <p className={styles.hint}>
            Orgs: {user.orgCount ?? 0} · Joined {user.createdAt.slice(0, 10)}
          </p>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status & MFA',
      render: (user) => (
        <div className={styles.inlineBar}>
          <Badge tone={user.status === 'ACTIVE' ? 'success' : 'danger'}>{user.status}</Badge>
          <Badge tone={user.mfaEnabled ? 'info' : 'neutral'}>
            {user.mfaEnabled ? 'MFA On' : 'No MFA'}
          </Badge>
        </div>
      ),
    },
    {
      id: 'roles',
      header: 'Platform Roles',
      render: (user) => (
        <div className={styles.roleList}>
          {PLATFORM_ROLES.map((role) => {
            const active = user.platformRoles.includes(role);
            const blocked =
              active && role === 'platform-admin' && !canRevokePlatformAdmin(users, user);
            return (
              <button
                key={role}
                type="button"
                aria-pressed={active}
                disabled={blocked}
                className={active ? styles.primaryBtn : styles.secondaryBtn}
                onClick={() => void handleToggleRole(user, role)}
                title={blocked ? 'At least one active platform-admin must remain' : undefined}
              >
                {role}
              </button>
            );
          })}
        </div>
      ),
    },
    {
      id: 'action',
      header: 'Account Lock',
      align: 'right',
      render: (user) => (
        <button
          type="button"
          className={user.status === 'ACTIVE' ? styles.dangerBtn : styles.secondaryBtn}
          onClick={() => void handleToggleStatus(user)}
        >
          {user.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
        </button>
      ),
    },
  ];

  return (
    <div className={styles.stack}>
      <header className={styles.header}>
        <div>
          <span className="eyebrow">Platform Governance</span>
          <h1>Users &amp; Roles</h1>
          <p className={styles.intro}>
            Search platform accounts, inspect MFA and organization memberships, manage RBAC roles
            with last-admin protection, and suspend or reactivate accounts.
          </p>
        </div>
      </header>

      {notice && (
        <p className="auth-notice" role="status">
          {notice}
        </p>
      )}
      {error ? (
        <AdminContentError
          action="manage platform users"
          error={error}
          onRetry={() => setRefreshTick((n) => n + 1)}
        />
      ) : null}

      <section className={styles.card}>
        <form className={styles.inlineBar} onSubmit={handleSearch}>
          <input
            type="search"
            aria-label="Search platform users"
            className={styles.input}
            placeholder="Filter by email…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="Filter users by status"
            className={styles.select}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
          <button type="submit" className={styles.secondaryBtn}>
            Refresh
          </button>
        </form>

        {loading ? (
          <p className={styles.hint} role="status">
            Loading platform users…
          </p>
        ) : (
          <DataTable
            caption="Platform user accounts and RBAC roles"
            columns={columns}
            rows={users}
            getRowKey={(row) => row.id}
            emptyMessage="No matching platform accounts."
          />
        )}
      </section>
    </div>
  );
}
