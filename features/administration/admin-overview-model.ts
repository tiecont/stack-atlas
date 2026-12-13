import type { ContentItem } from '@/features/admin-content/admin-content.service';

export type AdminContentMetrics = {
  total: number;
  published: number;
  drafts: number;
  inReview: number;
  archived: number;
};

export function summarizeAdminContent(items: readonly ContentItem[]): AdminContentMetrics {
  let published = 0;
  let drafts = 0;
  let inReview = 0;
  let archived = 0;

  for (const item of items) {
    if (item.status === 'PUBLISHED') published += 1;
    else if (item.status === 'DRAFT') drafts += 1;
    else if (item.status === 'IN_REVIEW') inReview += 1;
    else if (item.status === 'ARCHIVED') archived += 1;
  }

  return {
    total: items.length,
    published,
    drafts,
    inReview,
    archived,
  };
}

export function sortRecentAdminContent(items: readonly ContentItem[], limit = 8): ContentItem[] {
  return [...items]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, limit);
}
