import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../../lib/api/client.ts';
import {
  createPublicContentService,
  safeRedirectTarget,
} from '../../features/content/public-content.service.ts';

test('redirect lookup uses O(1) redirects/resolve endpoint and falls back to catalog only on 404', async () => {
  const resolveService = createPublicContentService({
    get: async (path) => {
      assert.equal(path, 'content/redirects/resolve?slug=articles%2Fgolang%2Ftypes-zero-values');
      return { targetSlug: 'articles/golang/types-and-zero-values' };
    },
  });
  assert.equal(
    await resolveService.getPublishedArticleRedirect('articles/golang/types-zero-values'),
    '/articles/golang/types-and-zero-values/',
  );

  const fallbackService = createPublicContentService({
    get: async (path) => {
      if (path.startsWith('content/redirects/resolve')) {
        throw new ApiError(404, { type: 'about:blank', title: 'Not Found', status: 404 });
      }
      assert.equal(path, 'content/catalog');
      return {
        schema_version: 1,
        redirects: [
          {
            source: '/season-01-fundamentals/02-types-zero-values.html',
            destination: '/articles/golang/types-zero-values/',
            kind: 'article',
          },
          {
            source: '/articles/golang/types-zero-values',
            destination: '/articles/golang/types-and-zero-values',
            kind: 'article',
          },
          {
            source: '/articles/golang/legacy-module-collision/',
            destination: '/paths/golang-backend/',
            kind: 'path-module',
          },
        ],
      };
    },
  });

  assert.equal(
    await fallbackService.getPublishedArticleRedirect('articles/golang/types-zero-values'),
    '/articles/golang/types-and-zero-values/',
  );
  assert.equal(
    await fallbackService.getPublishedArticleRedirect('articles/golang/legacy-module-collision'),
    null,
  );
});

test('safeRedirectTarget blocks open redirects, credentials, queries, and control characters', () => {
  assert.equal(
    safeRedirectTarget('/articles/distributed-systems/consensus-raft/'),
    '/articles/distributed-systems/consensus-raft/',
  );
  assert.equal(safeRedirectTarget('https://attacker.example/articles/golang/a/'), null);
  assert.equal(safeRedirectTarget('//attacker.example/articles/golang/a/'), null);
  assert.equal(safeRedirectTarget('/articles/golang/a/\r\nSet-Cookie: a=b'), null);
  assert.equal(safeRedirectTarget('/articles/golang/a/#frag'), null);
  assert.equal(safeRedirectTarget('/articles/golang/a/?redirect=https://evil.test'), null);
  assert.equal(safeRedirectTarget('/articles/golang/..\\admin/'), null);
});

test('redirect lookup fails safely to null on API 503 errors', async () => {
  const service = createPublicContentService({
    get: async () => {
      throw new ApiError(503, {
        type: 'about:blank',
        title: 'Service Unavailable',
        status: 503,
        detail: 'content_catalog_not_ready',
      });
    },
  });

  assert.equal(await service.getPublishedArticleRedirect('articles/golang/old-route'), null);
});
