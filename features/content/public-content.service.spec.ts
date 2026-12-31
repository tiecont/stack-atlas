import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '@/lib/api/client';
import {
  contentSlugCacheTag,
  createPublicContentService,
  PublicContentUnavailableError,
  safeRedirectTarget,
} from './public-content.service';

const contentId = '00000000-0000-4000-8000-000000000001';
const revisionId = '00000000-0000-4000-8000-000000000002';
const slug = 'articles/golang/types-zero-values';
const publishedAt = '2026-09-30T00:00:00.000Z';

const document = {
  schema_version: 1,
  title: 'Types, Variables và Zero Value',
  description: 'A guide to Go zero values.',
  blocks: [
    {
      id: 'heading-intro',
      type: 'heading',
      version: 1,
      props: { level: 2, text: 'Zero values', anchor: 'uu-điem' },
    },
    {
      id: 'intro',
      type: 'rich_text',
      version: 1,
      props: {
        nodes: [
          {
            type: 'paragraph',
            children: [{ type: 'text', text: 'Every type has a useful default.' }],
          },
        ],
      },
    },
  ],
};

const publishedContent = {
  contentId,
  contentKey: 'article:season-01-fundamentals-02-types-zero-values',
  contentType: 'article',
  slug,
  publishedRevisionId: revisionId,
  document,
  seo: {
    title: document.title,
    description: document.description,
  },
  publishedAt,
};

function clientReturning(value: unknown) {
  const calls: Array<{ path: string; options: unknown }> = [];
  return {
    calls,
    client: {
      get: async (path: string, options?: unknown) => {
        calls.push({ path, options });
        return value;
      },
    },
  };
}

test('loads an encoded published slug with 30s revalidate cache tag and request timeout', async () => {
  const mock = clientReturning(publishedContent);
  const service = createPublicContentService(mock.client);

  assert.deepEqual(await service.getPublishedContent(slug), publishedContent);
  assert.equal(mock.calls[0]?.path, 'content/articles%2Fgolang%2Ftypes-zero-values');
  const opts = mock.calls[0]?.options as {
    next?: { revalidate?: number; tags?: string[] };
    signal?: AbortSignal;
  };
  assert.deepEqual(opts.next, {
    revalidate: 30,
    tags: [contentSlugCacheTag(slug)],
  });
  assert.ok(opts.signal instanceof AbortSignal);
  assert.ok(contentSlugCacheTag(slug).length < 80);

  const prev = process.env['PUBLIC_CONTENT_REVALIDATE_SECONDS'];
  try {
    process.env['PUBLIC_CONTENT_REVALIDATE_SECONDS'] = '0';
    const noStoreMock = clientReturning(publishedContent);
    await createPublicContentService(noStoreMock.client).getPublishedContent(slug);
    assert.equal((noStoreMock.calls[0]?.options as { cache?: string }).cache, 'no-store');
  } finally {
    if (prev === undefined) delete process.env['PUBLIC_CONTENT_REVALIDATE_SECONDS'];
    else process.env['PUBLIC_CONTENT_REVALIDATE_SECONDS'] = prev;
  }
});

test('resolves moved routes via O(1) redirects/resolve endpoint without fetching full catalog', async () => {
  const movedSlug = 'articles/golang/moved-zero-values';
  const calls: Array<{ path: string; options: unknown }> = [];
  let moved = false;

  const service = createPublicContentService({
    get: async (path: string, options?: unknown) => {
      calls.push({ path, options });
      if (path === `content/${encodeURIComponent(slug)}`) {
        if (moved) {
          throw new ApiError(404, { type: 'about:blank', title: 'Not found', status: 404 });
        }
        return publishedContent;
      }
      if (path === `content/redirects/resolve?slug=${encodeURIComponent(slug)}`) {
        return { targetSlug: moved ? movedSlug : null };
      }
      throw new Error(`Unexpected call to ${path}`);
    },
  });

  assert.deepEqual(await service.getPublishedContent(slug), publishedContent);
  moved = true;

  assert.equal(await service.getPublishedContent(slug), null);
  assert.equal(await service.getPublishedArticleRedirect(slug), `/${movedSlug}/`);
  assert.equal(
    calls.some((call) => call.path === 'content/catalog'),
    false,
  );
});

test('maps API 404 to missing content and never falls back to filesystem data', async () => {
  let calls = 0;
  const service = createPublicContentService({
    get: async () => {
      calls += 1;
      throw new ApiError(404, { type: 'about:blank', title: 'Not found', status: 404 });
    },
  });

  assert.equal(await service.getPublishedContent(slug), null);
  assert.equal(await service.getPublishedContent('../private'), null);
  assert.equal(calls, 1);
});

test('rejects invalid API responses and maps upstream failures to a safe error', async () => {
  const malformed = createPublicContentService(
    clientReturning({ ...publishedContent, html: '<p>x</p>' }).client,
  );
  await assert.rejects(malformed.getPublishedContent(slug), PublicContentUnavailableError);

  const failed = createPublicContentService({
    get: async () => {
      throw new ApiError(503, { type: 'about:blank', title: 'Unavailable', status: 503 });
    },
  });
  await assert.rejects(failed.getPublishedContent(slug), PublicContentUnavailableError);
});

test('searches published summaries through the API client and handles empty queries locally', async () => {
  const item = {
    contentId,
    contentKey: 'article:season-01-fundamentals-02-types-zero-values',
    contentType: 'article',
    slug,
    publishedRevisionId: revisionId,
    title: document.title,
    description: document.description,
    publishedAt,
  };
  const mock = clientReturning({ items: [item] });
  const service = createPublicContentService(mock.client);

  assert.deepEqual(await service.searchPublishedContent('  zero values  '), [item]);
  assert.equal(mock.calls[0]?.path, 'content/search?q=zero+values');
  assert.equal((await service.searchPublishedContent('   ')).length, 0);
  assert.equal(mock.calls.length, 1);
});

test('rejects unsafe search destinations and oversized search inputs', async () => {
  const mock = clientReturning({
    items: [
      {
        contentId,
        contentKey: 'article:unsafe',
        contentType: 'article',
        slug: 'javascript/alert/1',
        publishedRevisionId: revisionId,
        title: 'Unsafe',
        description: 'Unsafe URL',
        publishedAt,
      },
    ],
  });
  const service = createPublicContentService(mock.client);

  await assert.rejects(service.searchPublishedContent('unsafe'), PublicContentUnavailableError);
  await assert.rejects(service.searchPublishedContent('x'.repeat(161)), TypeError);
  assert.equal(mock.calls.length, 1);
});

test('falls back gracefully to catalog redirects only when redirects/resolve endpoint is unavailable (404)', async () => {
  const calls: string[] = [];
  const service = createPublicContentService({
    get: async (path: string) => {
      calls.push(path);
      if (path.startsWith('content/redirects/resolve')) {
        throw new ApiError(404, { type: 'about:blank', title: 'Not found', status: 404 });
      }
      return {
        schema_version: 1,
        redirects: [
          {
            source: '/articles/golang/old-zero-values/',
            destination: '/articles/golang/types-zero-values/',
            kind: 'article',
          },
          {
            source: '/season-01-fundamentals/index.html',
            destination: '/paths/golang-backend/#module-go-fundamentals',
            kind: 'path-module',
          },
          {
            source: '/articles/golang/external-target/',
            destination: 'https://evil.example/articles/golang/types-zero-values/',
            kind: 'article',
          },
          {
            source: '/articles/golang/protocol-relative/',
            destination: '//evil.example/articles/golang/types-zero-values/',
            kind: 'article',
          },
          {
            source: '/articles/golang/self-loop/',
            destination: '/articles/golang/self-loop/',
            kind: 'article',
          },
        ],
      };
    },
  });

  assert.equal(
    await service.getPublishedArticleRedirect('articles/golang/old-zero-values'),
    '/articles/golang/types-zero-values/',
  );
  assert.equal(
    calls[0],
    'content/redirects/resolve?slug=articles%2Fgolang%2Fold-zero-values',
  );
  assert.equal(calls[1], 'content/catalog');
  assert.equal(await service.getPublishedArticleRedirect('articles/golang/external-target'), null);
  assert.equal(await service.getPublishedArticleRedirect('articles/golang/protocol-relative'), null);
  assert.equal(await service.getPublishedArticleRedirect('articles/golang/self-loop'), null);
  assert.equal(await service.getPublishedArticleRedirect('articles/golang/unmapped'), null);
  assert.equal(await service.getPublishedArticleRedirect('../private'), null);

  assert.equal(
    safeRedirectTarget('/articles/golang/types-zero-values'),
    '/articles/golang/types-zero-values/',
  );
  assert.equal(safeRedirectTarget('https://evil.example/articles/golang/types-zero-values/'), null);
  assert.equal(safeRedirectTarget('//evil.example/articles/golang/types-zero-values/'), null);
  assert.equal(safeRedirectTarget('/articles/golang/../admin/'), null);
  assert.equal(safeRedirectTarget('/articles/golang/foo?next=1'), null);
  assert.equal(safeRedirectTarget('/admin/'), null);
});

test('fails safely to null when redirects endpoint returns 503 or malformed payload', async () => {
  const unavailable = createPublicContentService({
    get: async () => {
      throw new ApiError(503, { type: 'about:blank', title: 'Unavailable', status: 503 });
    },
  });
  assert.equal(
    await unavailable.getPublishedArticleRedirect('articles/golang/old-zero-values'),
    null,
  );

  const malformed = createPublicContentService(
    clientReturning({ schema_version: 2, redirects: [] }).client,
  );
  assert.equal(
    await malformed.getPublishedArticleRedirect('articles/golang/old-zero-values'),
    null,
  );
});
