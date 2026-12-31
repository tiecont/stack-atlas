import { createHash } from 'node:crypto';
import { cache } from 'react';
import { ApiError, createApiClient } from '@/lib/api/client';
import { isContentBlock, parseContentDocumentV1 } from '@/features/content-renderer';
import type { ContentDocumentV1 } from '@/features/content-renderer';

const PUBLIC_CONTENT_TIMEOUT_MS = 3_500;
const DEFAULT_PUBLIC_CONTENT_REVALIDATE_SECONDS = 30;
const MAX_PUBLIC_SEARCH_RESULTS = 20;

function resolvePublicRevalidateSeconds(): number {
  const raw = process.env['PUBLIC_CONTENT_REVALIDATE_SECONDS'];
  if (raw === undefined || raw.trim() === '') return DEFAULT_PUBLIC_CONTENT_REVALIDATE_SECONDS;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : DEFAULT_PUBLIC_CONTENT_REVALIDATE_SECONDS;
}

function publicFetchCacheOptions(tags?: string[]) {
  const revalidate = resolvePublicRevalidateSeconds();
  if (revalidate === 0) {
    return { cache: 'no-store' as const };
  }
  return {
    next: tags ? { revalidate, tags } : { revalidate },
  };
}
const MAX_CATALOG_REDIRECTS = 10_000;
const CONTENT_SLUG_PATTERN = /^articles\/[a-z0-9-]+\/[a-z0-9-]+$/;
const CANONICAL_ARTICLE_ROUTE_PATTERN = /^\/articles\/[a-z0-9-]+\/[a-z0-9-]+\/?$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CatalogRedirect = {
  source: string;
  destination: string;
  kind: 'article' | 'path-module';
};

export type PublishedContent = {
  contentId: string;
  contentKey: string;
  contentType: 'article';
  slug: string;
  publishedRevisionId: string;
  document: ContentDocumentV1;
  seo: { title: string; description: string };
  publishedAt: string;
};

export type PublishedContentSearchItem = {
  contentId: string;
  contentKey: string;
  contentType: 'article';
  slug: string;
  publishedRevisionId: string;
  title: string;
  description: string;
  publishedAt: string;
};

export class PublicContentUnavailableError extends Error {
  constructor() {
    super('Published content is temporarily unavailable.');
    this.name = 'PublicContentUnavailableError';
  }
}

type ContentApiClient = Pick<ReturnType<typeof createApiClient>, 'get'>;

export function createPublicContentService(client: ContentApiClient) {
  async function getPublishedContent(slug: string): Promise<PublishedContent | null> {
    if (!isPublicArticleSlug(slug)) return null;

    let payload: unknown;
    try {
      payload = await client.get(`content/${encodeURIComponent(slug)}`, {
        ...publicFetchCacheOptions([contentSlugCacheTag(slug)]),
        signal: AbortSignal.timeout(PUBLIC_CONTENT_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw new PublicContentUnavailableError();
    }

    const content = parsePublishedContent(payload);
    if (!content || content.slug !== slug) throw new PublicContentUnavailableError();
    return content;
  }

  async function searchPublishedContent(query: string): Promise<PublishedContentSearchItem[]> {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) return [];
    if (normalizedQuery.length > 160) throw new TypeError('Search query is too long.');

    const params = new URLSearchParams({ q: normalizedQuery });
    let payload: unknown;
    try {
      payload = await client.get(`content/search?${params}`, {
        ...publicFetchCacheOptions(),
        signal: AbortSignal.timeout(PUBLIC_CONTENT_TIMEOUT_MS),
      });
    } catch {
      throw new PublicContentUnavailableError();
    }

    const items = parsePublishedContentSearch(payload);
    if (!items) throw new PublicContentUnavailableError();
    return items;
  }

  async function getPublishedArticleRedirect(slug: string): Promise<string | null> {
    if (!isPublicArticleSlug(slug)) return null;

    const sourceWithSlash = `/${slug}/`;
    const params = new URLSearchParams({ slug });
    let fallbackToCatalog = false;

    try {
      const resolvedPayload = await client.get(`content/redirects/resolve?${params}`, {
        ...publicFetchCacheOptions([contentSlugCacheTag(slug)]),
        signal: AbortSignal.timeout(PUBLIC_CONTENT_TIMEOUT_MS),
      });

      const resolvedTarget = parseRedirectResolution(resolvedPayload);
      if (resolvedTarget !== undefined) {
        if (!resolvedTarget) return null;
        const normalizedCandidate = resolvedTarget.startsWith('/')
          ? resolvedTarget
          : `/${resolvedTarget}`;
        const safeTarget = safeRedirectTarget(normalizedCandidate);
        if (!safeTarget || safeTarget === sourceWithSlash) return null;
        return safeTarget;
      }
      fallbackToCatalog = true;
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.status === 405 || error.status === 501)
      ) {
        fallbackToCatalog = true;
      } else {
        return null;
      }
    }

    if (!fallbackToCatalog) return null;

    let payload: unknown;
    try {
      payload = await client.get('content/catalog', {
        ...publicFetchCacheOptions(),
        signal: AbortSignal.timeout(PUBLIC_CONTENT_TIMEOUT_MS),
      });
    } catch {
      return null;
    }

    const redirects = parseCatalogRedirects(payload);
    if (!redirects) return null;

    const sourceWithoutSlash = `/${slug}`;
    const match = redirects.find(
      (entry) =>
        entry.kind === 'article' &&
        (entry.source === sourceWithSlash || entry.source === sourceWithoutSlash),
    );
    if (!match) return null;

    const target = safeRedirectTarget(match.destination);
    if (!target || target === sourceWithSlash) return null;
    return target;
  }

  return Object.freeze({
    getPublishedContent,
    getPublishedArticleRedirect,
    searchPublishedContent,
  });
}

function parseRedirectResolution(value: unknown): string | null | undefined {
  if (!isRecord(value) || !Object.hasOwn(value, 'targetSlug')) return undefined;
  const targetSlug = value['targetSlug'];
  if (targetSlug === null) return null;
  if (typeof targetSlug === 'string' && targetSlug.trim().length > 0 && targetSlug.length <= 512) {
    return targetSlug.trim();
  }
  return undefined;
}

export function safeRedirectTarget(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return null;
  if (
    /[\u0000-\u0020\u007f]/.test(value) ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\')
  ) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(value, 'https://stack-atlas.invalid');
  } catch {
    return null;
  }
  if (
    parsed.origin !== 'https://stack-atlas.invalid' ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    parsed.search.length > 0 ||
    parsed.hash.length > 0
  ) {
    return null;
  }
  if (!CANONICAL_ARTICLE_ROUTE_PATTERN.test(parsed.pathname)) return null;
  const segments = parsed.pathname.split('/');
  if (segments.some((segment) => segment === '.' || segment === '..')) return null;
  return parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
}

export function contentSlugCacheTag(slug: string): string {
  return `content-slug:${createHash('sha256').update(slug).digest('hex')}`;
}

function isPublicArticleSlug(value: string): boolean {
  return value.length <= 255 && CONTENT_SLUG_PATTERN.test(value);
}

function parsePublishedContent(value: unknown): PublishedContent | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'contentId',
      'contentKey',
      'contentType',
      'slug',
      'publishedRevisionId',
      'document',
      'seo',
      'publishedAt',
    ]) ||
    typeof value['contentId'] !== 'string' ||
    !UUID_PATTERN.test(value['contentId']) ||
    !isBoundedString(value['contentKey'], 255) ||
    value['contentType'] !== 'article' ||
    typeof value['slug'] !== 'string' ||
    !isPublicArticleSlug(value['slug']) ||
    typeof value['publishedRevisionId'] !== 'string' ||
    !UUID_PATTERN.test(value['publishedRevisionId']) ||
    typeof value['publishedAt'] !== 'string' ||
    !isIsoDateTime(value['publishedAt']) ||
    !isRecord(value['seo']) ||
    !hasExactKeys(value['seo'], ['title', 'description'])
  ) {
    return null;
  }

  const document = parseContentDocumentV1(value['document']);
  if (!document || !document.blocks.every(isContentBlock)) return null;
  const title = value['seo']['title'];
  const description = value['seo']['description'];
  if (
    !isBoundedString(title, 160) ||
    !isBoundedString(description, 500) ||
    title !== document.title ||
    description !== document.description
  ) {
    return null;
  }

  return {
    contentId: value['contentId'],
    contentKey: value['contentKey'],
    contentType: 'article',
    slug: value['slug'],
    publishedRevisionId: value['publishedRevisionId'],
    document,
    seo: { title, description },
    publishedAt: value['publishedAt'],
  };
}

function parsePublishedContentSearch(value: unknown): PublishedContentSearchItem[] | null {
  if (!isRecord(value) || !hasExactKeys(value, ['items']) || !Array.isArray(value['items'])) {
    return null;
  }
  if (value['items'].length > MAX_PUBLIC_SEARCH_RESULTS) return null;

  const items: PublishedContentSearchItem[] = [];
  for (const item of value['items']) {
    if (
      !isRecord(item) ||
      !hasExactKeys(item, [
        'contentId',
        'contentKey',
        'contentType',
        'slug',
        'publishedRevisionId',
        'title',
        'description',
        'publishedAt',
      ]) ||
      typeof item['contentId'] !== 'string' ||
      !UUID_PATTERN.test(item['contentId']) ||
      !isBoundedString(item['contentKey'], 255) ||
      item['contentType'] !== 'article' ||
      typeof item['slug'] !== 'string' ||
      !isPublicArticleSlug(item['slug']) ||
      typeof item['publishedRevisionId'] !== 'string' ||
      !UUID_PATTERN.test(item['publishedRevisionId']) ||
      !isBoundedString(item['title'], 160) ||
      !isBoundedString(item['description'], 500) ||
      typeof item['publishedAt'] !== 'string' ||
      !isIsoDateTime(item['publishedAt'])
    ) {
      return null;
    }
    items.push({
      contentId: item['contentId'],
      contentKey: item['contentKey'],
      contentType: 'article',
      slug: item['slug'],
      publishedRevisionId: item['publishedRevisionId'],
      title: item['title'],
      description: item['description'],
      publishedAt: item['publishedAt'],
    });
  }
  return items;
}

function parseCatalogRedirects(value: unknown): CatalogRedirect[] | null {
  if (!isRecord(value)) return null;
  if ('schema_version' in value && value['schema_version'] !== 1) return null;
  const rawRedirects = value['redirects'];
  if (!Array.isArray(rawRedirects) || rawRedirects.length > MAX_CATALOG_REDIRECTS) return null;

  const redirects: CatalogRedirect[] = [];
  for (const entry of rawRedirects) {
    if (!isRecord(entry)) return null;
    const source = entry['source'];
    const destination = entry['destination'];
    const kind = entry['kind'];
    if (
      !isBoundedString(source, 512) ||
      !isBoundedString(destination, 512) ||
      (kind !== 'article' && kind !== 'path-module')
    ) {
      return null;
    }
    redirects.push({ source, destination, kind });
  }
  return redirects;
}

function isBoundedString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function isIsoDateTime(value: string): boolean {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString() === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

const defaultApiBaseUrl =
  process.env['API_BASE_URL'] ||
  process.env['NEXT_PUBLIC_API_BASE_URL'] ||
  'http://localhost:3000/api/v1/';

const publicContentService = createPublicContentService(createApiClient(defaultApiBaseUrl));

export const getPublishedContent = cache(publicContentService.getPublishedContent);
export const getPublishedArticleRedirect = publicContentService.getPublishedArticleRedirect;
export const searchPublishedContent = publicContentService.searchPublishedContent;
