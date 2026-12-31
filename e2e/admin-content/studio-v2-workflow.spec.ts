import { expect, test } from '@playwright/test';

function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers':
      'content-type, accept, x-request-id, traceparent, idempotency-key',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  };
}

test('admin Studio V2 displays metrics sum (drafts + inReview), runs full editorial lifecycle, and renders block diffs', async ({
  page,
}) => {
  let status: 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'ARCHIVED' = 'DRAFT';
  let publishedRevisionId: string | null = null;
  const contentId = 'content-studio-v2';

  const makeItem = () => ({
    contentId,
    contentKey: 'article:studio-v2-guide',
    slug: 'articles/golang/studio-v2-guide',
    status,
    title: 'Studio V2 Editorial Guide',
    latestRevisionId: 'rev-2',
    latestRevisionNumber: 2,
    publishedRevisionId,
    createdBy: 'account-editor',
    archivedAt: status === 'ARCHIVED' ? '2026-12-30T10:00:00.000Z' : null,
    archivedBy: status === 'ARCHIVED' ? 'account-editor' : null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-30T10:00:00.000Z',
  });

  const makeRev = (revisionId: string, revisionNumber: number) => ({
    ...makeItem(),
    contentType: 'article',
    revisionId,
    revisionNumber,
    checksumSha256: 'b'.repeat(64),
    revisionCreatedBy: 'account-editor',
    publishedAt: publishedRevisionId === revisionId ? '2026-12-30T09:00:00.000Z' : null,
    publishedBy: publishedRevisionId === revisionId ? 'account-publisher' : null,
    document: {
      schema_version: 1,
      title: `Studio V2 Editorial Guide (R${revisionNumber})`,
      description: 'Verifying Studio V2 lifecycle transitions and block diffs.',
      blocks: [
        {
          id: 'intro',
          type: 'rich_text',
          version: 1,
          props: {
            nodes: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: `Revision ${revisionNumber} copy.` }],
              },
            ],
          },
        },
      ],
    },
  });

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const cors = corsHeaders(request.headers()['origin'] ?? 'http://127.0.0.1:3102');
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v1\//, '');
    const method = request.method();
    const json = (body: unknown, code = 200) =>
      route.fulfill({
        status: code,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });

    if (method === 'GET' && path === 'account/context') {
      await json({
        account: {
          id: 'account-editor',
          email: 'editor@acme.test',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
        platformRoles: ['platform-admin'],
        permissions: ['content:create', 'content:update', 'content:publish', 'content:archive'],
        mfaEnabled: true,
        organizations: [],
      });
      return;
    }
    if (method === 'GET' && path === 'admin/content/metrics') {
      await json({ total: 20, published: 10, inReview: 3, draft: 5, archived: 2 });
      return;
    }
    if (method === 'GET' && path === 'admin/content') {
      await json({ items: [makeItem()], nextCursor: null });
      return;
    }
    if (method === 'GET' && path === `admin/content/${contentId}`) {
      await json(makeItem());
      return;
    }
    if (method === 'GET' && path === `admin/content/${contentId}/revisions`) {
      await json({
        items: [
          {
            contentId,
            revisionId: 'rev-2',
            revisionNumber: 2,
            checksumSha256: 'b'.repeat(64),
            revisionCreatedBy: 'account-editor',
            createdAt: '2026-12-30T09:00:00.000Z',
            publishedAt: publishedRevisionId === 'rev-2' ? '2026-12-30T09:00:00.000Z' : null,
            publishedBy: publishedRevisionId === 'rev-2' ? 'account-publisher' : null,
          },
          {
            contentId,
            revisionId: 'rev-1',
            revisionNumber: 1,
            checksumSha256: 'a'.repeat(64),
            revisionCreatedBy: 'account-editor',
            createdAt: '2026-12-28T09:00:00.000Z',
            publishedAt: publishedRevisionId === 'rev-1' ? '2026-12-28T09:00:00.000Z' : null,
            publishedBy: publishedRevisionId === 'rev-1' ? 'account-publisher' : null,
          },
        ],
        nextCursor: null,
      });
      return;
    }
    if (method === 'GET' && path === `admin/content/${contentId}/revisions/rev-2`) {
      await json(makeRev('rev-2', 2));
      return;
    }
    if (method === 'GET' && path === `admin/content/${contentId}/revisions/rev-1`) {
      await json(makeRev('rev-1', 1));
      return;
    }
    if (method === 'GET' && path === `admin/content/${contentId}/diff`) {
      await json({
        contentId,
        fromRevisionId: 'rev-1',
        toRevisionId: 'rev-2',
        fromRevisionNumber: 1,
        toRevisionNumber: 2,
        titleChanged: true,
        changes: [
          { blockId: 'intro', kind: 'modified', beforeType: 'rich_text', afterType: 'rich_text' },
          { blockId: 'arch-svg', kind: 'added', afterType: 'diagram' },
        ],
      });
      return;
    }
    if (method === 'POST' && path === `admin/content/${contentId}/submit-for-review`) {
      status = 'IN_REVIEW';
      await json(makeItem());
      return;
    }
    if (method === 'POST' && path === `admin/content/${contentId}/return-to-draft`) {
      status = 'DRAFT';
      await json(makeItem());
      return;
    }
    if (method === 'POST' && path === `admin/content/${contentId}/publish`) {
      const body = request.postDataJSON() as { revisionId: string };
      publishedRevisionId = body.revisionId;
      status = 'PUBLISHED';
      await json(makeRev(body.revisionId, body.revisionId === 'rev-2' ? 2 : 1));
      return;
    }
    if (method === 'POST' && path === `admin/content/${contentId}/reopen-draft`) {
      status = 'DRAFT';
      await json(makeItem());
      return;
    }
    if (method === 'POST' && path === `admin/content/${contentId}/archive`) {
      status = 'ARCHIVED';
      await json(makeItem());
      return;
    }
    if (method === 'POST' && path === `admin/content/${contentId}/restore`) {
      status = 'DRAFT';
      await json(makeItem());
      return;
    }
    if (method === 'GET' && path.startsWith('content/')) {
      const rev = makeRev(publishedRevisionId ?? 'rev-2', publishedRevisionId === 'rev-1' ? 1 : 2);
      await json({
        contentId,
        contentKey: rev.contentKey,
        contentType: 'article',
        slug: rev.slug,
        publishedRevisionId: publishedRevisionId ?? 'rev-2',
        document: rev.document,
        seo: { title: rev.document.title, description: rev.document.description },
        publishedAt: '2026-12-30T09:00:00.000Z',
      });
      return;
    }
    await route.fulfill({ status: 404, headers: cors, body: '{}' });
  });

  // 1. Overview KPI sums draft (5) + inReview (3) = 8
  await page.goto('/admin/');
  const draftsCard = page.locator('article').filter({ hasText: 'Drafts & Review' });
  await expect(draftsCard.locator('strong')).toHaveText('8');
  await expect(draftsCard.getByText('5 drafts · 3 awaiting review')).toBeVisible();

  // 2. Detail page: block diff + full lifecycle transitions
  await page.goto(`/admin/content/${contentId}/`);
  await page.getByLabel('Compare against revision').selectOption('rev-1');
  await page.getByRole('button', { name: 'Compare block diff' }).click();
  await expect(page.getByText('Block diff (1 added, 1 modified, 0 removed)')).toBeVisible();
  await expect(page.getByText('arch-svg')).toBeVisible();

  // DRAFT -> IN_REVIEW
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByText('Submitted for editorial review')).toBeVisible();

  // IN_REVIEW -> DRAFT (Return)
  await page.getByRole('button', { name: 'Return to draft' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Return to draft' }).click();
  await expect(page.getByText('Returned to draft')).toBeVisible();

  // DRAFT -> IN_REVIEW -> PUBLISHED (rev-2)
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit for review' }).click();
  await page.getByRole('button', { name: 'Publish selected revision' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish revision' }).click();
  await expect(page.getByText('Public content now serves this revision.')).toBeVisible();

  // PUBLISHED rollback: select rev-1 -> Republish selected revision
  await page.getByLabel('Revision to preview').selectOption('rev-1');
  await page.getByRole('button', { name: 'Republish selected revision' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish revision' }).click();
  await expect(page.getByText('Revision 1 published')).toBeVisible();

  // PUBLISHED -> DRAFT (Reopen) -> ARCHIVED -> DRAFT (Restore)
  await page.getByRole('button', { name: 'Reopen draft' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reopen draft' }).click();
  await expect(page.getByText('Draft reopened')).toBeVisible();

  await page.getByRole('button', { name: 'Archive content' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive content' }).click();
  await expect(page.getByText(/^Content archived on /)).toBeVisible();

  await page.getByRole('button', { name: 'Restore to draft' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore to draft' }).click();
  await expect(page.getByText('Content restored to draft')).toBeVisible();
});
