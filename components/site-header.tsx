'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api, type AccountInvitation, type NotificationItem } from '@/lib/api/client';
import { Avatar } from '@/components/ui/avatar';
import { Popover } from '@/components/ui/popover';
import { useOrgContext } from '@/components/org-context';
import { SearchDialog } from '@/features/search/components/search-dialog';
import { LocaleSwitcher, useLocale } from '@/features/i18n/locale-provider';
import { ThemeToggle } from './theme-toggle';

function parseNotificationEventPayload(raw: unknown): NotificationItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (typeof record['id'] !== 'string' || typeof record['title'] !== 'string') return null;
  const category = typeof record['category'] === 'string' ? record['category'] : undefined;
  const eventType = typeof record['eventType'] === 'string' ? record['eventType'] : undefined;
  const type =
    typeof record['type'] === 'string' ? record['type'] : (category ?? eventType ?? 'SYSTEM');
  return {
    id: record['id'],
    type,
    category,
    eventType,
    title: record['title'],
    body: typeof record['body'] === 'string' ? record['body'] : '',
    actionUrl: typeof record['actionUrl'] === 'string' ? record['actionUrl'] : null,
    readAt: typeof record['readAt'] === 'string' ? record['readAt'] : null,
    createdAt:
      typeof record['createdAt'] === 'string' ? record['createdAt'] : new Date().toISOString(),
  };
}

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [invitations, setInvitations] = useState<AccountInvitation[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoaded, setNotifLoaded] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const { accountContext, organizations, activeOrgId, setActiveOrgId } = useOrgContext();
  const { t } = useLocale();

  const isSignedIn = Boolean(accountContext?.account?.email);
  const hasAdminRole = Boolean(
    accountContext?.platformRoles?.some((role) =>
      ['platform-admin', 'content-editor', 'content-publisher'].includes(role),
    ),
  );

  async function loadNotifications() {
    if (!isSignedIn || notifLoading) return;
    setNotifLoading(true);
    try {
      const [result, invites] = await Promise.all([
        api.listNotifications({ limit: 15 }),
        api.listAccountInvitations().catch(() => []),
      ]);
      setNotifications(result.items);
      setUnreadCount(result.unreadCount);
      setInvitations(invites.filter((inv) => inv.status === 'PENDING'));
    } catch {
      // Gracefully keep empty inbox when notifications service is offline or unavailable.
    } finally {
      setNotifLoaded(true);
      setNotifLoading(false);
    }
  }

  useEffect(() => {
    if (!notifOpen || !isSignedIn || typeof EventSource === 'undefined') {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
      return;
    }

    let source: EventSource | null = null;
    const handleNotificationFrame = (event: Event) => {
      const data = (event as MessageEvent<string>).data;
      if (typeof data !== 'string' || !data.trim()) return;
      try {
        const parsed = parseNotificationEventPayload(JSON.parse(data));
        if (!parsed) return;
        setNotifications((prev) => {
          if (prev.some((item) => item.id === parsed.id)) return prev;
          return [parsed, ...prev].slice(0, 20);
        });
        if (!parsed.readAt) setUnreadCount((count) => count + 1);
      } catch {
        // Ignore heartbeat/non-JSON SSE frames.
      }
    };

    const handleSnapshotFrame = (event: Event) => {
      const data = (event as MessageEvent<string>).data;
      if (typeof data !== 'string' || !data.trim()) return;
      try {
        const parsed = JSON.parse(data) as { unreadCount?: number; items?: unknown[] };
        if (Array.isArray(parsed.items)) {
          const normalized = parsed.items
            .map(parseNotificationEventPayload)
            .filter((item): item is NotificationItem => item !== null);
          setNotifications(normalized);
          setUnreadCount(
            typeof parsed.unreadCount === 'number'
              ? parsed.unreadCount
              : normalized.filter((item) => !item.readAt).length,
          );
          setNotifLoaded(true);
        }
      } catch {
        // Ignore malformed snapshot frame.
      }
    };

    try {
      source = new EventSource(api.getNotificationsStreamUrl(), { withCredentials: true });
      eventSourceRef.current = source;
      source.onopen = () => setSseConnected(true);
      source.addEventListener('snapshot', handleSnapshotFrame);
      source.addEventListener('notification', handleNotificationFrame);
      source.onmessage = handleNotificationFrame;
      source.onerror = () => {
        setSseConnected(false);
        source?.close();
      };
    } catch {
      // Ignore EventSource initialization failures in restricted environments.
    }

    return () => {
      source?.removeEventListener('snapshot', handleSnapshotFrame);
      source?.removeEventListener('notification', handleNotificationFrame);
      source?.close();
      eventSourceRef.current = null;
      setSseConnected(false);
    };
  }, [notifOpen, isSignedIn]);

  async function handleMarkRead(notificationId: string) {
    try {
      await api.markNotificationRead(notificationId);
      setNotifications((items) =>
        items.map((item) =>
          item.id === notificationId
            ? { ...item, readAt: item.readAt ?? new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch {
      // Ignore transient errors.
    }
  }

  async function handleMarkAllRead() {
    try {
      await api.markAllNotificationsRead();
      setNotifications((items) =>
        items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })),
      );
      setUnreadCount(0);
    } catch {
      // Ignore transient errors.
    }
  }

  async function handleInviteDecision(invitationId: string, decision: 'accept' | 'decline') {
    try {
      if (decision === 'accept') {
        await api.acceptAccountInvitation(invitationId);
      } else {
        await api.declineAccountInvitation(invitationId);
      }
      setInvitations((prev) => prev.filter((item) => item.id !== invitationId));
    } catch {
      // Ignore transient errors.
    }
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/" aria-label={t('nav.homeAria')}>
          <span className="brand-icon">S</span>
          <span>{t('nav.brand')}</span>
        </Link>
        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-nav"
          onClick={() => setMenuOpen((value) => !value)}
        >
          {t('nav.menu')}
        </button>
        <nav
          className={`primary-nav${menuOpen ? ' is-open' : ''}`}
          id="primary-nav"
          aria-label={t('nav.mainAria')}
        >
          <Link href="/#topics" prefetch={false}>
            {t('nav.explore')}
          </Link>
          <Link href="/paths/" prefetch={false}>
            {t('nav.paths')}
          </Link>
          <Link href="/topics/" prefetch={false}>
            {t('nav.topics')}
          </Link>
          <Link href="/articles/" prefetch={false}>
            {t('nav.articles')}
          </Link>
          <Link href="/labs/" prefetch={false}>
            Labs
          </Link>
          <Link href="/examples/" prefetch={false}>
            Examples
          </Link>
          <Link href="/practice/" prefetch={false}>
            {t('nav.practice')}
          </Link>
          <Link href="/enterprise/" prefetch={false}>
            {t('nav.enterprise')}
          </Link>
          <SearchDialog />

          {organizations.length > 0 && (
            <label className="header-org-switcher">
              <span className="sr-only">{t('nav.activeOrgLabel')}</span>
              <select
                aria-label={t('nav.switchOrgAria')}
                value={activeOrgId}
                onChange={(event) => setActiveOrgId(event.target.value)}
              >
                {organizations.map((org) => (
                  <option key={org.organizationId} value={org.organizationId}>
                    {org.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <Popover
            label={t('nav.notifications')}
            open={notifOpen}
            onOpenChange={(open) => {
              setNotifOpen(open);
              if (!open) setSseConnected(false);
              if (open && isSignedIn && !notifLoaded) {
                void loadNotifications();
              }
            }}
            trigger={({ isOpen, toggle, controlsId, triggerRef }) => (
              <button
                ref={triggerRef}
                type="button"
                className="header-bell-button"
                aria-label={
                  unreadCount + invitations.length > 0
                    ? t('nav.notificationsUnread', { count: unreadCount + invitations.length })
                    : t('nav.notifications')
                }
                aria-expanded={isOpen}
                aria-controls={controlsId}
                onClick={toggle}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadCount + invitations.length > 0 && (
                  <span className="header-bell-dot" aria-hidden="true" />
                )}
              </button>
            )}
          >
            {({ close }) => (
              <div className="notification-popover">
                <div className="notification-popover-head">
                  <strong>
                    {t('nav.notifications')}
                    {notifOpen && isSignedIn && sseConnected ? ' · LIVE' : ''}
                  </strong>
                  {isSignedIn && unreadCount > 0 && (
                    <button
                      type="button"
                      className="notification-mark-all"
                      onClick={() => void handleMarkAllRead()}
                    >
                      {t('nav.notificationsMarkAllRead')}
                    </button>
                  )}
                </div>
                {!isSignedIn ? (
                  <p className="notification-popover-empty">
                    {t('nav.notificationsSignInPrompt')}{' '}
                    <Link className="text-link" href="/login/" onClick={close}>
                      {t('nav.signIn')}
                    </Link>
                  </p>
                ) : notifLoading ? (
                  <p className="notification-popover-empty">{t('auth.pleaseWait')}</p>
                ) : notifications.length === 0 && invitations.length === 0 ? (
                  <p className="notification-popover-empty">{t('nav.notificationsEmpty')}</p>
                ) : (
                  <ul className="notification-list">
                    {invitations.map((inv) => (
                      <li key={`inv-${inv.id}`} className="notification-item is-unread">
                        <strong>Org Invite: {inv.orgName}</strong>
                        <p>Role: {inv.role}</p>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                          <button
                            type="button"
                            className="notification-mark-all"
                            onClick={() => void handleInviteDecision(inv.id, 'accept')}
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            className="notification-mark-all"
                            onClick={() => void handleInviteDecision(inv.id, 'decline')}
                          >
                            Decline
                          </button>
                        </div>
                      </li>
                    ))}
                    {notifications.map((item) => (
                      <li
                        key={item.id}
                        className={`notification-item${!item.readAt ? ' is-unread' : ''}`}
                      >
                        <strong>{item.title}</strong>
                        <p>{item.body}</p>
                        {!item.readAt && (
                          <button
                            type="button"
                            className="notification-mark-all"
                            onClick={() => void handleMarkRead(item.id)}
                          >
                            Mark read
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Popover>

          {accountContext?.account ? (
            <>
              {hasAdminRole && (
                <Link className="header-admin-pill" href="/admin/">
                  {t('nav.admin')}
                </Link>
              )}
              <Link className="header-user-badge" href="/dashboard/">
                <Avatar name={accountContext.account.email} size={22} />
                <span>{accountContext.account.email.split('@')[0]}</span>
              </Link>
            </>
          ) : (
            <Link href="/login/">{t('nav.signIn')}</Link>
          )}
          <LocaleSwitcher />
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
