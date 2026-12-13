import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  sortRecentAdminContent,
  summarizeAdminContent,
} from '../../features/administration/admin-overview-model.ts';
import { resolvePreferredTheme } from '../../components/theme-toggle.tsx';

const sampleItems = [
  {
    contentId: 'c1',
    contentKey: 'article:a',
    slug: 'articles/golang/a',
    status: 'PUBLISHED',
    latestRevisionId: 'r1',
    latestRevisionNumber: 1,
    publishedRevisionId: 'r1',
    createdBy: 'u1',
    archivedAt: null,
    archivedBy: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    title: 'Article A',
  },
  {
    contentId: 'c2',
    contentKey: 'article:b',
    slug: 'articles/golang/b',
    status: 'DRAFT',
    latestRevisionId: 'r2',
    latestRevisionNumber: 2,
    publishedRevisionId: null,
    createdBy: 'u1',
    archivedAt: null,
    archivedBy: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    title: 'Article B',
  },
  {
    contentId: 'c3',
    contentKey: 'article:c',
    slug: 'articles/golang/c',
    status: 'ARCHIVED',
    latestRevisionId: 'r3',
    latestRevisionNumber: 1,
    publishedRevisionId: null,
    createdBy: 'u1',
    archivedAt: '2026-12-04T10:00:00.000Z',
    archivedBy: 'u1',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
    title: 'Article C',
  },
  {
    contentId: 'c4',
    contentKey: 'article:d',
    slug: 'articles/golang/d',
    status: 'IN_REVIEW',
    latestRevisionId: 'r4',
    latestRevisionNumber: 1,
    publishedRevisionId: null,
    createdBy: 'u1',
    archivedAt: null,
    archivedBy: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
    title: 'Article D',
  },
];

test('summarizeAdminContent and sortRecentAdminContent compute accurate counts and order', () => {
  assert.deepEqual(summarizeAdminContent(sampleItems), {
    total: 4,
    published: 1,
    drafts: 1,
    inReview: 1,
    archived: 1,
  });

  const sorted = sortRecentAdminContent(sampleItems, 2);
  assert.deepEqual(
    sorted.map((item) => item.contentId),
    ['c2', 'c3'],
  );
});

test('resolvePreferredTheme honors stored user preference and falls back to system preference', () => {
  assert.equal(resolvePreferredTheme('dark', false), 'dark');
  assert.equal(resolvePreferredTheme('light', true), 'light');
  assert.equal(resolvePreferredTheme(null, true), 'dark');
  assert.equal(resolvePreferredTheme(null, false), 'light');
  assert.equal(resolvePreferredTheme('unexpected', true), 'dark');
});
