'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  createAdminContentService,
  type ContentItem,
} from '@/features/admin-content/admin-content.service';
import { AdminContentError } from '@/features/admin-content/components/admin-content-error';
import { ContentStatusLabel } from '@/features/admin-content/components/content-status';
import { sortRecentAdminContent, summarizeAdminContent } from '../admin-overview-model';
import styles from '../administration.module.css';

const service = createAdminContentService();

export function AdminOverview() {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let active = true;
    void service
      .listContent({ limit: 50 })
      .then((page) => {
        if (!active) return;
        setItems(page.items);
        setHasMore(Boolean(page.nextCursor));
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshTick]);

  const metrics = useMemo(() => summarizeAdminContent(items), [items]);
  const recentItems = useMemo(() => sortRecentAdminContent(items, 8), [items]);

  function retry() {
    setLoading(true);
    setError(null);
    setRefreshTick((n) => n + 1);
  }

  return (
    <div className={styles.overviewStack}>
      <header className={styles.headerRow}>
        <div>
          <span className="eyebrow">Stack Atlas platform</span>
          <h1>Content Operations</h1>
          <p className="admin-intro">
            Monitor editorial inventory, jump into draft revisions, and publish structured content.
          </p>
        </div>
        <Link className={styles.primaryAction} href="/admin/content/new/">
          New article
        </Link>
      </header>

      {error ? (
        <AdminContentError action="load workspace overview" error={error} onRetry={retry} />
      ) : loading ? (
        <section className={styles.kpiGrid} aria-busy="true" aria-label="Loading workspace metrics">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className={styles.kpiSkeleton}>
              <span className={styles.skeletonBar} />
              <span className={styles.skeletonNumber} />
            </div>
          ))}
        </section>
      ) : (
        <section className={styles.kpiGrid} aria-label="Content metrics">
          <article className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Total Items</span>
            <strong className={styles.kpiValue}>
              {metrics.total}
              {hasMore ? '+' : ''}
            </strong>
            <span className={styles.kpiHint}>Structured content items</span>
          </article>
          <article className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Published</span>
            <strong className={styles.kpiValue}>{metrics.published}</strong>
            <span className={styles.kpiHint}>Live on learner platform</span>
          </article>
          <article className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Drafts</span>
            <strong className={styles.kpiValue}>{metrics.drafts}</strong>
            <span className={styles.kpiHint}>
              {metrics.inReview > 0 ? `${metrics.inReview} in review` : 'Active authoring drafts'}
            </span>
          </article>
          <article className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Archived</span>
            <strong className={styles.kpiValue}>{metrics.archived}</strong>
            <span className={styles.kpiHint}>Retired from public catalog</span>
          </article>
        </section>
      )}

      <section aria-labelledby="quick-actions-heading">
        <h2 id="quick-actions-heading" className={styles.sectionHeading}>
          Quick actions
        </h2>
        <div className={styles.actionsGrid}>
          <Link className={styles.actionCard} href="/admin/content/new/">
            <strong>New article</strong>
            <p>Create a structured V1 article draft with unique content key and canonical slug.</p>
            <span className={styles.actionCardLink}>Create draft →</span>
          </Link>
          <Link className={styles.actionCard} href="/admin/content/">
            <strong>Manage content</strong>
            <p>
              Search records, filter by lifecycle status, review revisions, and publish updates.
            </p>
            <span className={styles.actionCardLink}>Open content list →</span>
          </Link>
          <Link className={styles.actionCard} href="/">
            <strong>Public catalog</strong>
            <p>Preview learner-facing engineering topics, learning paths, and Go Practice IDE.</p>
            <span className={styles.actionCardLink}>Visit learner site →</span>
          </Link>
        </div>
      </section>

      {!error && !loading && (
        <section className={styles.activityCard} aria-labelledby="recent-activity-heading">
          <div className={styles.activityHeader}>
            <h2 id="recent-activity-heading">Recent content activity</h2>
            <Link className={styles.viewAllLink} href="/admin/content/">
              View all content →
            </Link>
          </div>

          {recentItems.length === 0 ? (
            <div className={styles.emptyActivity}>
              No content records have been created yet.{' '}
              <Link className={styles.viewAllLink} href="/admin/content/new/">
                Create the first article
              </Link>
              .
            </div>
          ) : (
            <ul className={styles.activityList}>
              {recentItems.map((item) => (
                <li key={item.contentId} className={styles.activityRow}>
                  <div className={styles.activityMain}>
                    <Link
                      className={styles.activityTitle}
                      href={`/admin/content/${encodeURIComponent(item.contentId)}/`}
                    >
                      {item.title}
                    </Link>
                    <div className={styles.activityMeta}>
                      <code>{item.contentKey}</code>
                      <span>·</span>
                      <span>{item.slug}</span>
                      <span>·</span>
                      <time dateTime={item.updatedAt}>{formatTimestamp(item.updatedAt)}</time>
                    </div>
                  </div>
                  <div className={styles.activityControls}>
                    <ContentStatusLabel status={item.status} />
                    <Link
                      className={styles.rowLink}
                      href={`/admin/content/${encodeURIComponent(item.contentId)}/edit/`}
                    >
                      Edit
                    </Link>
                    <Link
                      className={styles.rowLink}
                      href={`/admin/content/${encodeURIComponent(item.contentId)}/revisions/`}
                    >
                      Revisions
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function formatTimestamp(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}
