import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ContentDocumentV1 } from '@/features/content-renderer/types';
import { createAdminContentService, type ApiTransport } from './admin-content.service';

const item = {
  contentId: 'content-1',
  contentKey: 'article:systems-basics',
  slug: 'engineering/systems-basics',
  status: 'DRAFT',
  latestRevisionId: 'revision-1',
  publishedRevisionId: null,
  createdBy: 'account-1',
  archivedAt: null,
  archivedBy: null,
  createdAt: '2026-09-01T10:00:00.000Z',
  updatedAt: '2026-09-02T10:00:00.000Z',
};

const document: ContentDocumentV1 = {
  schema_version: 1,
  title: 'Systems Basics',
  description: 'A systems guide.',
  blocks: [
    {
      id: 'body',
      type: 'rich_text',
      version: 1,
      props: { nodes: [{ type: 'paragraph', children: [{ type: 'text', text: '' }] }] },
    },
  ],
};

const revision = {
  contentId: 'content-1',
  contentKey: 'article:systems-basics',
  slug: 'engineering/systems-basics',
  status: 'DRAFT',
  contentType: 'article',
  revisionId: 'revision-1',
  revisionNumber: 2,
  checksumSha256: 'a'.repeat(64),
  revisionCreatedBy: 'account-1',
  createdBy: 'account-1',
  createdAt: '2026-09-02T10:00:00.000Z',
  publishedAt: null,
  publishedBy: null,
  document,
};

test('admin content service encodes filters, cursors, and revision identity through the API client', async () => {
  const calls: string[] = [];
  const client: ApiTransport = {
    async get(path) {
      calls.push(path);
      if (path.startsWith('admin/content?')) {
        return { items: [item], nextCursor: 'cursor+/=' };
      }
      return revision;
    },
    async post(path) {
      calls.push(path);
      return revision;
    },
  };

  const service = createAdminContentService(client);
  const page = await service.listContent({ status: 'DRAFT', cursor: 'next + page' });

  assert.equal(calls[0], 'admin/content?limit=25&status=DRAFT&cursor=next+%2B+page');
  assert.equal(calls[1], 'admin/content/content-1/revisions/revision-1');
  assert.equal(page.items[0]?.title, 'Systems Basics');
  assert.equal(page.items[0]?.latestRevisionNumber, 2);
  assert.equal(page.nextCursor, 'cursor+/=');
});

test('admin content service posts the API-owned create request shape and validates revision responses', async () => {
  let requestPath = '';
  let requestBody: unknown;
  const client: ApiTransport = {
    async get() {
      return revision;
    },
    async post(path, body) {
      requestPath = path;
      requestBody = body;
      return revision;
    },
  };
  const service = createAdminContentService(client);
  const document = revision.document;
  const created = await service.createContent({
    contentKey: 'article:systems-basics',
    slug: 'engineering/systems-basics',
    document,
  });

  assert.equal(requestPath, 'admin/content');
  assert.deepEqual(requestBody, {
    contentKey: 'article:systems-basics',
    slug: 'engineering/systems-basics',
    document,
  });
  assert.equal(created.document.title, 'Systems Basics');
});

test('admin content service appends a revision with its required optimistic concurrency base', async () => {
  let requestPath = '';
  let requestBody: unknown;
  const client: ApiTransport = {
    async get() {
      return revision;
    },
    async post(path, body) {
      requestPath = path;
      requestBody = body;
      return { ...revision, revisionId: 'revision-2', revisionNumber: 3 };
    },
  };
  const service = createAdminContentService(client);
  const updated = await service.appendRevision('content/1', 'revision-1', document);

  assert.equal(requestPath, 'admin/content/content%2F1/revisions');
  assert.deepEqual(requestBody, { baseRevisionId: 'revision-1', document });
  assert.equal(updated.revisionId, 'revision-2');
  assert.equal(updated.revisionNumber, 3);
});

test('admin content service publishes the selected immutable revision', async () => {
  let requestPath = '';
  let requestBody: unknown;
  const client: ApiTransport = {
    async get() {
      return revision;
    },
    async post(path, body) {
      requestPath = path;
      requestBody = body;
      return {
        ...revision,
        contentId: 'content/1',
        status: 'PUBLISHED',
        publishedAt: '2026-09-03T10:00:00.000Z',
        publishedBy: 'account-publisher',
      };
    },
  };

  const published = await createAdminContentService(client).publishRevision(
    'content/1',
    'revision-1',
  );

  assert.equal(requestPath, 'admin/content/content%2F1/publish');
  assert.deepEqual(requestBody, { revisionId: 'revision-1' });
  assert.equal(published.status, 'PUBLISHED');
  assert.equal(published.publishedBy, 'account-publisher');
});

test('admin content service archives by item identity without accepting a client actor', async () => {
  let requestPath = '';
  let requestBody: unknown;
  const client: ApiTransport = {
    async get() {
      return revision;
    },
    async post(path, body) {
      requestPath = path;
      requestBody = body;
      return {
        ...item,
        status: 'ARCHIVED',
        archivedAt: '2026-09-03T10:00:00.000Z',
        archivedBy: 'account-archiver',
      };
    },
  };

  const archived = await createAdminContentService(client).archiveContent('content/1');

  assert.equal(requestPath, 'admin/content/content%2F1/archive');
  assert.equal(requestBody, undefined);
  assert.equal(archived.status, 'ARCHIVED');
  assert.equal(archived.archivedBy, 'account-archiver');
});

test('public content reads bypass fetch caches and validate the published revision response', async () => {
  let requestPath = '';
  let requestOptions: { cache?: RequestCache } | undefined;
  const client: ApiTransport = {
    async get(path, options) {
      requestPath = path;
      requestOptions = options;
      return {
        contentId: 'content-1',
        contentKey: 'article:systems-basics',
        contentType: 'article',
        slug: 'engineering/systems-basics',
        publishedRevisionId: 'revision-2',
        document,
        seo: { title: 'Systems Basics', description: 'A systems guide.' },
        publishedAt: '2026-09-03T10:00:00.000Z',
      };
    },
    async post() {
      return revision;
    },
  };

  const published = await createAdminContentService(client).getPublicContent(
    'engineering/systems basics',
  );

  assert.equal(requestPath, 'content/engineering%2Fsystems%20basics');
  assert.equal(requestOptions?.cache, 'no-store');
  assert.equal(published.publishedRevisionId, 'revision-2');
  assert.equal(published.seo.title, 'Systems Basics');
});

test('malformed API content data fails closed', async () => {
  const client: ApiTransport = {
    async get() {
      return { items: [{ ...item, status: 'SUPERADMIN' }], nextCursor: null };
    },
    async post() {
      return revision;
    },
  };
  await assert.rejects(
    createAdminContentService(client).listContent(),
    /Content status is not supported/,
  );
});

test('admin content service eliminates N+1 lookups when inline title and revision number are present', async () => {
  const calls: string[] = [];
  const client: ApiTransport = {
    async get(path) {
      calls.push(path);
      if (path === 'admin/content/metrics') {
        return { total: 42, published: 30, inReview: 4, draft: 5, archived: 3 };
      }
      return {
        items: [{ ...item, title: 'Inline Title', latestRevisionNumber: 7 }],
        nextCursor: null,
      };
    },
    async post() {
      return item;
    },
  };

  const service = createAdminContentService(client);
  const page = await service.listContent({ q: 'inline' });
  const metrics = await service.getMetrics();

  assert.equal(calls.length, 2);
  assert.equal(calls[0], 'admin/content?limit=25&q=inline');
  assert.equal(page.items[0]?.title, 'Inline Title');
  assert.equal(page.items[0]?.latestRevisionNumber, 7);
  assert.deepEqual(metrics, { total: 42, published: 30, inReview: 4, draft: 5, archived: 3 });
});

test('admin content service supports all lifecycle transitions and revision block diff', async () => {
  const calls: string[] = [];
  const client: ApiTransport = {
    async get(path) {
      calls.push(`GET ${path}`);
      if (path.includes('/diff?')) {
        return {
          contentId: 'content-1',
          fromRevisionId: 'rev-1',
          toRevisionId: 'rev-2',
          titleChanged: true,
          changes: [
            { blockId: 'intro', kind: 'modified', beforeType: 'rich_text', afterType: 'rich_text' },
          ],
        };
      }
      return revision;
    },
    async post(path) {
      calls.push(`POST ${path}`);
      if (path.endsWith('/submit-for-review')) return { ...item, status: 'IN_REVIEW' };
      if (path.endsWith('/return-to-draft')) return { ...item, status: 'DRAFT' };
      if (path.endsWith('/reopen-draft')) return { ...item, status: 'DRAFT' };
      if (path.endsWith('/restore')) return { ...item, status: 'DRAFT' };
      return item;
    },
  };

  const service = createAdminContentService(client);
  assert.equal((await service.submitForReview('content-1')).status, 'IN_REVIEW');
  assert.equal((await service.returnToDraft('content-1')).status, 'DRAFT');
  assert.equal((await service.reopenDraft('content-1')).status, 'DRAFT');
  assert.equal((await service.restoreContent('content-1')).status, 'DRAFT');
  const diff = await service.diffRevisions('content-1', 'rev-1', 'rev-2');
  assert.equal(diff.titleChanged, true);
  assert.equal(diff.changes[0]?.kind, 'modified');
  assert.ok(calls.includes('POST admin/content/content-1/submit-for-review'));
  assert.ok(calls.includes('POST admin/content/content-1/return-to-draft'));
  assert.ok(calls.includes('POST admin/content/content-1/reopen-draft'));
  assert.ok(calls.includes('POST admin/content/content-1/restore'));

  const moved = await service.changeRoute(
    'content-1',
    'engineering/systems-guide',
    'articles/architecture/systems-guide-v2',
  );
  assert.equal(moved.contentId, 'content-1');
  assert.ok(calls.includes('POST admin/content/content-1/change-route'));
});
