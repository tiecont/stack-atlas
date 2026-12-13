import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../../lib/api/client.ts';
import {
  createPublicContentService,
  safeRedirectTarget,
} from '../../features/content/public-content.service.ts';

test('catalog redirect lookup resolves canonical article targets and skips path-module redirects', async () => {
  const service = createPublicContentService({
    get: async (path) => {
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
    await service.getPublishedArticleRedirect('articles/golang/types-zero-values'),
    '/articles/golang/types-and-zero-values/',
  );
  assert.equal(
    await service.getPublishedArticleRedirect('articles/golang/legacy-module-collision'),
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

test('catalog redirect lookup fails safely to null on API errors', async () => {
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
