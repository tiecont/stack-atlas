import {
  api,
  ApiError,
  type AccountContext,
  type AdminContentMetricsSummary,
  type ContentRevisionDiff,
  type createApiClient,
} from '@/lib/api/client';
import { isContentDocumentV1, type ContentDocumentV1 } from '@/features/content-renderer/types';

export const CONTENT_STATUSES = ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export type ApiTransport = Pick<ReturnType<typeof createApiClient>, 'get' | 'post'>;

export interface ContentItem {
  contentId: string;
  contentKey: string;
  slug: string;
  status: ContentStatus;
  latestRevisionId: string | null;
  latestRevisionNumber: number | null;
  publishedRevisionId: string | null;
  createdBy: string | null;
  archivedAt: string | null;
  archivedBy: string | null;
  createdAt: string;
  updatedAt: string;
  title: string;
}

export interface ContentRevisionSummary {
  contentId: string;
  revisionId: string;
  revisionNumber: number;
  checksumSha256: string;
  revisionCreatedBy: string | null;
  createdAt: string;
  publishedAt: string | null;
  publishedBy: string | null;
}

export interface ContentRevision {
  contentId: string;
  contentKey: string;
  slug: string;
  status: ContentStatus;
  contentType: 'article';
  revisionId: string;
  revisionNumber: number;
  checksumSha256: string;
  revisionCreatedBy: string | null;
  createdBy: string | null;
  createdAt: string;
  publishedAt: string | null;
  publishedBy: string | null;
  document: ContentDocumentV1;
}

export interface PublicContent {
  contentId: string;
  contentKey: string;
  contentType: 'article';
  slug: string;
  publishedRevisionId: string;
  document: ContentDocumentV1;
  seo: { title: string; description: string };
  publishedAt: string;
}

export interface ContentPage {
  items: ContentItem[];
  nextCursor: string | null;
}

export interface RevisionPage {
  items: ContentRevisionSummary[];
  nextCursor: string | null;
}

export interface CreateContentInput {
  contentKey: string;
  slug: string;
  document: ContentDocumentV1;
}

export interface AdminContentService {
  listContent(input?: {
    status?: ContentStatus;
    q?: string;
    cursor?: string;
    limit?: number;
  }): Promise<ContentPage>;
  getMetrics(): Promise<AdminContentMetricsSummary>;
  getContent(contentId: string, options?: { skipTitleLookup?: boolean }): Promise<ContentItem>;
  listRevisions(contentId: string, cursor?: string): Promise<RevisionPage>;
  getRevision(contentId: string, revisionId: string): Promise<ContentRevision>;
  diffRevisions(
    contentId: string,
    fromRevisionId: string,
    toRevisionId: string,
  ): Promise<ContentRevisionDiff>;
  createContent(input: CreateContentInput): Promise<ContentRevision>;
  appendRevision(
    contentId: string,
    baseRevisionId: string,
    document: ContentDocumentV1,
  ): Promise<ContentRevision>;
  submitForReview(contentId: string): Promise<ContentItem>;
  returnToDraft(contentId: string): Promise<ContentItem>;
  reopenDraft(contentId: string): Promise<ContentItem>;
  publishRevision(contentId: string, revisionId: string): Promise<ContentRevision>;
  archiveContent(contentId: string): Promise<ContentItem>;
  restoreContent(contentId: string): Promise<ContentItem>;
  changeRoute(contentId: string, baseSlug: string, slug: string): Promise<ContentItem>;
  getPublicContent(slug: string): Promise<PublicContent>;
  getAccountPermissions(): Promise<string[] | null>;
}

const DEFAULT_PAGE_SIZE = 25;
const TITLE_LOOKUP_CONCURRENCY = 4;

export function createAdminContentService(client: ApiTransport = api): AdminContentService {
  async function getRevision(contentId: string, revisionId: string): Promise<ContentRevision> {
    const response = await client.get(
      `admin/content/${encodeURIComponent(contentId)}/revisions/${encodeURIComponent(revisionId)}`,
    );
    return parseContentRevision(response);
  }

  return {
    async listContent(input = {}): Promise<ContentPage> {
      const query = new URLSearchParams({ limit: String(input.limit ?? DEFAULT_PAGE_SIZE) });
      if (input.status) query.set('status', input.status);
      if (input.q && input.q.trim()) query.set('q', input.q.trim());
      if (input.cursor) query.set('cursor', input.cursor);

      const response = parsePage(await client.get(`admin/content?${query.toString()}`));
      // Use inline title & latestRevisionNumber returned by API v1 to avoid N+1 revision lookups;
      // fall back to getRevision only for legacy/mock payloads missing inline title metadata.
      const items = await mapConcurrent(response.items, TITLE_LOOKUP_CONCURRENCY, async (item) => {
        if (item.hasInlineTitle || !item.latestRevisionId) {
          return item.value;
        }
        const latest = await getRevision(item.value.contentId, item.latestRevisionId);
        return {
          ...item.value,
          title: latest.document.title,
          latestRevisionNumber: latest.revisionNumber,
        };
      });

      return { items, nextCursor: response.nextCursor };
    },

    async getMetrics(): Promise<AdminContentMetricsSummary> {
      const response = await client.get('admin/content/metrics');
      return parseMetrics(response);
    },

    async getContent(contentId, options = {}): Promise<ContentItem> {
      const response = await client.get(`admin/content/${encodeURIComponent(contentId)}`);
      const parsed = parseContentItemWithMeta(response);
      if (options.skipTitleLookup || parsed.hasInlineTitle || !parsed.value.latestRevisionId) {
        return parsed.value;
      }
      const latest = await getRevision(parsed.value.contentId, parsed.value.latestRevisionId);
      return {
        ...parsed.value,
        title: latest.document.title,
        latestRevisionNumber: latest.revisionNumber,
      };
    },

    async listRevisions(contentId, cursor): Promise<RevisionPage> {
      const query = new URLSearchParams({ limit: String(DEFAULT_PAGE_SIZE) });
      if (cursor) query.set('cursor', cursor);
      const response = parseRevisionPage(
        await client.get(
          `admin/content/${encodeURIComponent(contentId)}/revisions?${query.toString()}`,
        ),
      );
      return response;
    },

    getRevision,

    async diffRevisions(
      contentId: string,
      fromRevisionId: string,
      toRevisionId: string,
    ): Promise<ContentRevisionDiff> {
      const params = new URLSearchParams({ fromRevisionId, toRevisionId });
      try {
        const response = await client.get(
          `admin/content/${encodeURIComponent(contentId)}/diff?${params.toString()}`,
        );
        return parseRevisionDiff(response, contentId, fromRevisionId, toRevisionId);
      } catch (error) {
        if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
          const [fromRev, toRev] = await Promise.all([
            getRevision(contentId, fromRevisionId),
            getRevision(contentId, toRevisionId),
          ]);
          return computeLocalBlockDiff(fromRev, toRev);
        }
        throw error;
      }
    },

    async createContent(input): Promise<ContentRevision> {
      return parseContentRevision(await client.post('admin/content', input));
    },

    async appendRevision(contentId, baseRevisionId, document): Promise<ContentRevision> {
      return parseContentRevision(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/revisions`, {
          baseRevisionId,
          document,
        }),
      );
    },

    async submitForReview(contentId): Promise<ContentItem> {
      return parseContentItem(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/submit-for-review`),
      );
    },

    async returnToDraft(contentId): Promise<ContentItem> {
      return parseContentItem(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/return-to-draft`),
      );
    },

    async reopenDraft(contentId): Promise<ContentItem> {
      return parseContentItem(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/reopen-draft`),
      );
    },

    async publishRevision(contentId, revisionId): Promise<ContentRevision> {
      const published = parseContentRevision(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/publish`, {
          revisionId,
        }),
      );
      if (published.contentId !== contentId || published.revisionId !== revisionId) {
        throw new TypeError('The API published a different content revision than requested.');
      }
      if (!published.publishedAt || !published.publishedBy) {
        throw new TypeError('Published content must include publication time and actor.');
      }
      return published;
    },

    async archiveContent(contentId): Promise<ContentItem> {
      return parseContentItem(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/archive`),
      );
    },

    async restoreContent(contentId): Promise<ContentItem> {
      return parseContentItem(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/restore`),
      );
    },

    async changeRoute(contentId, baseSlug, slug): Promise<ContentItem> {
      return parseContentItem(
        await client.post(`admin/content/${encodeURIComponent(contentId)}/change-route`, {
          baseSlug,
          slug,
        }),
      );
    },

    async getPublicContent(slug): Promise<PublicContent> {
      return parsePublicContent(
        await client.get(`content/${encodeURIComponent(slug)}`, { cache: 'no-store' }),
      );
    },

    async getAccountPermissions(): Promise<string[] | null> {
      try {
        const context = (await client.get('account/context')) as Partial<AccountContext>;
        if (context && Array.isArray(context.permissions)) {
          return context.permissions.filter((p): p is string => typeof p === 'string');
        }
        return null;
      } catch {
        return null;
      }
    },
  };
}

export function computeLocalBlockDiff(
  fromRev: ContentRevision,
  toRev: ContentRevision,
): ContentRevisionDiff {
  const fromBlocks = new Map<string, { type: string; raw: unknown }>();
  const toBlocks = new Map<string, { type: string; raw: unknown }>();

  for (const block of fromRev.document.blocks) {
    if (isRecord(block) && typeof block['id'] === 'string') {
      fromBlocks.set(block['id'], {
        type: typeof block['type'] === 'string' ? block['type'] : 'unknown',
        raw: block,
      });
    }
  }
  for (const block of toRev.document.blocks) {
    if (isRecord(block) && typeof block['id'] === 'string') {
      toBlocks.set(block['id'], {
        type: typeof block['type'] === 'string' ? block['type'] : 'unknown',
        raw: block,
      });
    }
  }

  const orderedIds = [...new Set([...fromBlocks.keys(), ...toBlocks.keys()])];
  const changes: ContentRevisionDiff['changes'] = [];

  for (const blockId of orderedIds) {
    const before = fromBlocks.get(blockId);
    const after = toBlocks.get(blockId);
    if (!before && after) {
      changes.push({ blockId, kind: 'added', afterType: after.type, after: after.raw });
    } else if (before && !after) {
      changes.push({ blockId, kind: 'removed', beforeType: before.type, before: before.raw });
    } else if (before && after) {
      const same = JSON.stringify(before.raw) === JSON.stringify(after.raw);
      changes.push({
        blockId,
        kind: same ? 'unchanged' : 'modified',
        beforeType: before.type,
        afterType: after.type,
        before: before.raw,
        after: after.raw,
      });
    }
  }

  return {
    contentId: toRev.contentId,
    fromRevisionId: fromRev.revisionId,
    toRevisionId: toRev.revisionId,
    fromRevisionNumber: fromRev.revisionNumber,
    toRevisionNumber: toRev.revisionNumber,
    titleChanged: fromRev.document.title !== toRev.document.title,
    descriptionChanged: fromRev.document.description !== toRev.document.description,
    changes,
  };
}

function parseRevisionDiff(
  value: unknown,
  contentId: string,
  fromRevisionId: string,
  toRevisionId: string,
): ContentRevisionDiff {
  const record = asRecord(value, 'revision diff');
  const rawChanges = Array.isArray(record['changes'])
    ? record['changes']
    : Array.isArray(record['blocks'])
      ? record['blocks']
      : [];
  const changes: ContentRevisionDiff['changes'] = rawChanges.filter(isRecord).map((entry) => ({
    blockId: typeof entry['blockId'] === 'string' ? entry['blockId'] : String(entry['id'] ?? ''),
    kind:
      entry['kind'] === 'added' ||
      entry['kind'] === 'removed' ||
      entry['kind'] === 'modified' ||
      entry['kind'] === 'unchanged'
        ? entry['kind']
        : entry['status'] === 'added' ||
            entry['status'] === 'removed' ||
            entry['status'] === 'modified'
          ? entry['status']
          : 'modified',
    beforeType: typeof entry['beforeType'] === 'string' ? entry['beforeType'] : undefined,
    afterType: typeof entry['afterType'] === 'string' ? entry['afterType'] : undefined,
    before: entry['before'],
    after: entry['after'],
  }));

  return {
    contentId: typeof record['contentId'] === 'string' ? record['contentId'] : contentId,
    fromRevisionId:
      typeof record['fromRevisionId'] === 'string' ? record['fromRevisionId'] : fromRevisionId,
    toRevisionId:
      typeof record['toRevisionId'] === 'string' ? record['toRevisionId'] : toRevisionId,
    fromRevisionNumber:
      typeof record['fromRevisionNumber'] === 'number' ? record['fromRevisionNumber'] : undefined,
    toRevisionNumber:
      typeof record['toRevisionNumber'] === 'number' ? record['toRevisionNumber'] : undefined,
    titleChanged: Boolean(record['titleChanged']),
    descriptionChanged: Boolean(record['descriptionChanged']),
    changes,
  };
}

function parseMetrics(value: unknown): AdminContentMetricsSummary {
  const record = asRecord(value, 'content metrics');
  return {
    total: nonNegativeInteger(record['total'], 'metrics.total'),
    published: nonNegativeInteger(record['published'], 'metrics.published'),
    inReview: nonNegativeInteger(record['inReview'], 'metrics.inReview'),
    draft: nonNegativeInteger(record['draft'] ?? record['drafts'] ?? 0, 'metrics.draft'),
    archived: nonNegativeInteger(record['archived'], 'metrics.archived'),
  };
}

type ParsedItemWithMeta = {
  value: ContentItem;
  hasInlineTitle: boolean;
  latestRevisionId: string | null;
};

function parsePage(value: unknown): { items: ParsedItemWithMeta[]; nextCursor: string | null } {
  const record = asRecord(value, 'content list');
  if (!Array.isArray(record['items'])) throw new TypeError('Content list items must be an array.');
  return {
    items: record['items'].map(parseContentItemWithMeta),
    nextCursor: nullableString(record['nextCursor'], 'content list nextCursor'),
  };
}

function parseRevisionPage(value: unknown): RevisionPage {
  const record = asRecord(value, 'revision list');
  if (!Array.isArray(record['items'])) throw new TypeError('Revision list items must be an array.');
  return {
    items: record['items'].map(parseRevisionSummary),
    nextCursor: nullableString(record['nextCursor'], 'revision list nextCursor'),
  };
}

function parseContentItemWithMeta(value: unknown): ParsedItemWithMeta {
  const record = asRecord(value, 'content item');
  const rawTitle = record['title'];
  const hasInlineTitle = typeof rawTitle === 'string' && rawTitle.trim().length > 0;
  const rawRevNum = record['latestRevisionNumber'];
  const latestRevisionNumber =
    typeof rawRevNum === 'number' && Number.isInteger(rawRevNum) && rawRevNum >= 1
      ? rawRevNum
      : null;
  const latestRevisionId = nullableString(record['latestRevisionId'], 'latestRevisionId');
  return {
    hasInlineTitle,
    latestRevisionId,
    value: {
      contentId: requiredString(record['contentId'], 'contentId'),
      contentKey: requiredString(record['contentKey'], 'contentKey'),
      slug: requiredString(record['slug'], 'slug'),
      status: contentStatus(record['status']),
      latestRevisionId,
      latestRevisionNumber,
      publishedRevisionId: nullableString(record['publishedRevisionId'], 'publishedRevisionId'),
      createdBy: nullableString(record['createdBy'], 'createdBy'),
      archivedAt: nullableDate(record['archivedAt'], 'archivedAt'),
      archivedBy: nullableString(record['archivedBy'], 'archivedBy'),
      createdAt: dateString(record['createdAt'], 'createdAt'),
      updatedAt: dateString(record['updatedAt'], 'updatedAt'),
      title: hasInlineTitle ? rawTitle : 'Untitled content',
    },
  };
}

function parseContentItem(value: unknown): ContentItem {
  return parseContentItemWithMeta(value).value;
}

function parseRevisionSummary(value: unknown): ContentRevisionSummary {
  const record = asRecord(value, 'revision summary');
  return {
    contentId: requiredString(record['contentId'], 'contentId'),
    revisionId: requiredString(record['revisionId'], 'revisionId'),
    revisionNumber: positiveInteger(record['revisionNumber'], 'revisionNumber'),
    checksumSha256: requiredString(record['checksumSha256'], 'checksumSha256'),
    revisionCreatedBy: nullableString(record['revisionCreatedBy'], 'revisionCreatedBy'),
    createdAt: dateString(record['createdAt'], 'createdAt'),
    publishedAt: nullableDate(record['publishedAt'], 'publishedAt'),
    publishedBy: nullableString(record['publishedBy'], 'publishedBy'),
  };
}

function parseContentRevision(value: unknown): ContentRevision {
  const record = asRecord(value, 'content revision');
  const document = record['document'];
  if (!isContentDocumentV1(document))
    throw new TypeError('Revision document is not Content Document V1.');
  if (record['contentType'] !== 'article') throw new TypeError('Content type is not supported.');
  return {
    contentId: requiredString(record['contentId'], 'contentId'),
    contentKey: requiredString(record['contentKey'], 'contentKey'),
    slug: requiredString(record['slug'], 'slug'),
    status: contentStatus(record['status']),
    contentType: 'article',
    revisionId: requiredString(record['revisionId'], 'revisionId'),
    revisionNumber: positiveInteger(record['revisionNumber'], 'revisionNumber'),
    checksumSha256: requiredString(record['checksumSha256'], 'checksumSha256'),
    revisionCreatedBy: nullableString(record['revisionCreatedBy'], 'revisionCreatedBy'),
    createdBy: nullableString(record['createdBy'], 'createdBy'),
    createdAt: dateString(record['createdAt'], 'createdAt'),
    publishedAt: nullableDate(record['publishedAt'], 'publishedAt'),
    publishedBy: nullableString(record['publishedBy'], 'publishedBy'),
    document,
  };
}

function parsePublicContent(value: unknown): PublicContent {
  const record = asRecord(value, 'published content');
  const document = record['document'];
  const seo = asRecord(record['seo'], 'published content SEO');
  if (!isContentDocumentV1(document))
    throw new TypeError('Published document is not Content Document V1.');
  if (record['contentType'] !== 'article') throw new TypeError('Content type is not supported.');
  return {
    contentId: requiredString(record['contentId'], 'contentId'),
    contentKey: requiredString(record['contentKey'], 'contentKey'),
    contentType: 'article',
    slug: requiredString(record['slug'], 'slug'),
    publishedRevisionId: requiredString(record['publishedRevisionId'], 'publishedRevisionId'),
    document,
    seo: {
      title: requiredString(seo['title'], 'seo.title'),
      description: requiredString(seo['description'], 'seo.description'),
    },
    publishedAt: dateString(record['publishedAt'], 'publishedAt'),
  };
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError(`${label} must be an object.`);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string.`);
  }
  return value;
}

function nullableString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  return requiredString(value, field);
}

function dateString(value: unknown, field: string): string {
  const date = requiredString(value, field);
  if (!Number.isFinite(Date.parse(date))) throw new TypeError(`${field} must be a date string.`);
  return date;
}

function nullableDate(value: unknown, field: string): string | null {
  return value === null || value === undefined ? null : dateString(value, field);
}

function contentStatus(value: unknown): ContentStatus {
  if (typeof value !== 'string') throw new TypeError('Content status is not supported.');
  const status = CONTENT_STATUSES.find((allowed) => allowed === value);
  if (!status) throw new TypeError('Content status is not supported.');
  return status;
}

function positiveInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new TypeError(`${field} must be a positive integer.`);
  }
  return value;
}

function nonNegativeInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new TypeError(`${field} must be a non-negative integer.`);
  }
  return value;
}

async function mapConcurrent<T, R>(
  items: readonly T[],
  concurrency: number,
  map: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      const item = items[index];
      if (item !== undefined) results[index] = await map(item);
    }
  });
  await Promise.all(workers);
  return results;
}

export function isPermissionDenied(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 403;
}
