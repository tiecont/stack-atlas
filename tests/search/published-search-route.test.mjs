import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSearchHandler } from '../../app/api/search/route.ts';

const item = {
  contentId: '00000000-0000-4000-8000-000000000001',
  contentKey: 'article:transactional-outbox',
  contentType: 'article',
  slug: 'articles/architecture/transactional-outbox',
  publishedRevisionId: '00000000-0000-4000-8000-000000000002',
  title: 'Transactional Outbox',
  description: 'Reliable ownership changes.',
  publishedAt: '2026-09-30T00:00:00.000Z',
};

function request(query, kind = 'all') {
  const params = new URLSearchParams({ q: query, kind });
  return new Request(`http://localhost/api/search?${params}`);
}

test('uses API published articles and keeps topic and path results available', async () => {
  const calls = [];
  const handler = createSearchHandler(async (query) => {
    calls.push(query);
    return [item];
  });

  const articleResponse = await handler(request('outbox', 'article'));
  assert.deepEqual(await articleResponse.json(), {
    results: [
      {
        id: 'transactional-outbox',
        title: item.title,
        description: item.description,
        url: '/articles/architecture/transactional-outbox/',
        kind: 'article',
        label: 'Article',
        domain: 'architecture',
      },
    ],
  });
  assert.deepEqual(calls, ['outbox']);

  const topicResponse = await handler(request('distributed systems', 'topic'));
  const topicPayload = await topicResponse.json();
  assert.ok(topicPayload.results.some((result) => result.id === 'distributed-systems'));
  assert.ok(topicPayload.results.every((result) => result.kind === 'topic'));
  assert.deepEqual(calls, ['outbox']);

  const pathResponse = await handler(request('golang', 'path'));
  const pathPayload = await pathResponse.json();
  assert.ok(pathPayload.results.some((result) => result.id === 'golang-backend'));
  assert.ok(pathPayload.results.every((result) => result.kind === 'path'));
  assert.deepEqual(calls, ['outbox']);
});

test('gracefully degrades to local topic/path results when upstream API search fails on all-kind queries', async () => {
  const handler = createSearchHandler(async () => {
    throw new Error('upstream timeout');
  });

  const degradedResponse = await handler(request('golang', 'all'));
  assert.equal(degradedResponse.status, 200);
  assert.equal(degradedResponse.headers.get('cache-control'), 'no-store');
  const degradedPayload = await degradedResponse.json();
  assert.equal(degradedPayload.degraded, true);
  assert.ok(degradedPayload.results.length > 0);
  assert.ok(degradedPayload.results.every((result) => result.kind !== 'article'));
});

test('returns 503 without upstream details when article-only search fails or no local taxonomy matches', async () => {
  const handler = createSearchHandler(async () => {
    throw new Error('private upstream details');
  });

  const articleOnlyResponse = await handler(request('ownership', 'article'));
  assert.equal(articleOnlyResponse.status, 503);
  assert.equal(articleOnlyResponse.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await articleOnlyResponse.json(), {
    error: 'Search is temporarily unavailable.',
  });

  const noLocalMatchResponse = await handler(request('nonexistent-upstream-term', 'all'));
  assert.equal(noLocalMatchResponse.status, 503);
  assert.equal(noLocalMatchResponse.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await noLocalMatchResponse.json(), {
    error: 'Search is temporarily unavailable.',
  });
});

test('validates public search input before calling the API', async () => {
  let calls = 0;
  const handler = createSearchHandler(async () => {
    calls += 1;
    return [item];
  });

  assert.equal((await handler(request('x'.repeat(161)))).status, 400);
  assert.equal((await handler(request('x', 'unknown'))).status, 400);
  assert.deepEqual(await (await handler(request('   '))).json(), { results: [] });
  assert.equal(calls, 0);
});
