import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApiClient } from '../../lib/api/client.ts';

function createCapturingClient(responder) {
  const calls = [];
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : String(input);
    const method = (init.method ?? 'GET').toUpperCase();
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    const result = responder({ method, url, body });
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  return {
    calls,
    client: createApiClient('https://api.atlas.test/api/v1', fetchImpl),
  };
}

test('R2-P0-1: Bookmarks & study notes send exact targetSlug/titleSnapshot/markdownBody DTO fields', async () => {
  const { calls, client } = createCapturingClient(({ method, url, body }) => {
    if (method === 'PUT' && url.endsWith('/learner/bookmarks')) {
      return { id: 'bm-1', ...body, folderTag: 'saved', createdAt: '2026-12-30T00:00:00.000Z' };
    }
    if (method === 'PUT' && url.endsWith('/learner/notes')) {
      return { id: 'note-1', ...body, version: 1, updatedAt: '2026-12-30T00:00:00.000Z' };
    }
    return { items: [] };
  });

  await client.upsertBookmark({
    targetType: 'ARTICLE',
    targetSlug: 'articles/golang/types-zero-values',
    titleSnapshot: 'Types & Zero Values',
  });
  await client.deleteBookmark('ARTICLE', 'articles/golang/types-zero-values');
  await client.listStudyNotes({
    targetType: 'ARTICLE',
    targetSlug: 'articles/golang/types-zero-values',
  });
  await client.upsertStudyNote({
    targetType: 'ARTICLE',
    targetSlug: 'articles/golang/types-zero-values',
    markdownBody: '# Invariants',
    expectedVersion: 1,
  });
  await client.deleteStudyNote('ARTICLE', 'articles/golang/types-zero-values');

  assert.deepEqual(calls[0].body, {
    targetType: 'ARTICLE',
    targetSlug: 'articles/golang/types-zero-values',
    titleSnapshot: 'Types & Zero Values',
  });
  assert.match(
    calls[1].url,
    /\/learner\/bookmarks\?targetType=ARTICLE&targetSlug=articles%2Fgolang%2Ftypes-zero-values$/,
  );
  assert.match(
    calls[2].url,
    /\/learner\/notes\?targetType=ARTICLE&targetSlug=articles%2Fgolang%2Ftypes-zero-values$/,
  );
  assert.deepEqual(calls[3].body, {
    targetType: 'ARTICLE',
    targetSlug: 'articles/golang/types-zero-values',
    markdownBody: '# Invariants',
    expectedVersion: 1,
  });
  assert.match(
    calls[4].url,
    /\/learner\/notes\?targetType=ARTICLE&targetSlug=articles%2Fgolang%2Ftypes-zero-values$/,
  );
});

test('R2-P0-2 & R2-P0-4: Account OTP, sessions, invitations, heatmap, and eligibility normalize live API payloads', async () => {
  const { calls, client } = createCapturingClient(({ url }) => {
    if (url.endsWith('/account/email/confirm')) {
      return { updated: true, email: 'next@atlas.test' };
    }
    if (url.endsWith('/account/sessions')) {
      return {
        items: [
          {
            sessionId: 'sess-live-1',
            isCurrent: true,
            deviceLabel: 'Chrome Linux',
            browserFamily: 'Chrome',
            osFamily: 'Linux',
            ipHash: 'abcdef1234567890',
            createdAt: '2026-12-30T00:00:00.000Z',
            lastSeenAt: '2026-12-30T01:00:00.000Z',
          },
        ],
      };
    }
    if (url.endsWith('/account/invitations')) {
      return {
        items: [
          {
            id: 'inv-live-1',
            orgId: 'org-1',
            orgName: 'Acme Corp',
            orgSlug: 'acme-corp',
            inviteeEmail: 'dev@atlas.test',
            role: 'MEMBER',
            status: 'PENDING',
            createdAt: '2026-12-30T00:00:00.000Z',
          },
        ],
      };
    }
    if (url.includes('/learner/activity-heatmap')) {
      return {
        days: [
          { date: '2026-12-29', totalActions: 3, xpPoints: 30 },
          { date: '2026-12-30', totalActions: 5, xpPoints: 50 },
        ],
        currentStreakDays: 2,
        longestStreakDays: 7,
        totalXp: 80,
      };
    }
    if (url.endsWith('/credentials/eligibility')) {
      return {
        items: [
          {
            credentialType: 'PATH_MASTERY',
            subjectSlug: 'golang-backend',
            subjectTitle: 'Golang Backend',
            eligible: true,
            alreadyIssued: false,
            progressPercent: 100,
            requirements: [
              {
                metric: 'exercises',
                label: 'Passed exercises',
                current: 4,
                required: 4,
                met: true,
              },
            ],
          },
        ],
      };
    }
    return {};
  });

  const confirmed = await client.confirmEmailChange({ otp: '654321' });
  assert.equal(confirmed.email, 'next@atlas.test');
  assert.deepEqual(calls[0].body, { otp: '654321' });

  const sessions = await client.listAccountSessions();
  assert.equal(sessions[0].sessionId, 'sess-live-1');
  assert.equal(sessions[0].ipHash, 'abcdef1234567890');

  const invitations = await client.listAccountInvitations();
  assert.equal(invitations[0].orgName, 'Acme Corp');

  const heatmap = await client.getLearnerActivityHeatmap({ days: 30 });
  assert.equal(heatmap.totalActions, 8);
  assert.equal(heatmap.days[1].totalActions, 5);

  const eligibility = await client.getCredentialsEligibility();
  assert.equal(eligibility.items[0].subjectTitle, 'Golang Backend');
  assert.equal(eligibility.items[0].requirements[0].metric, 'exercises');
});

test('R2-P0-6: Admin Ops endpoints use ?search=, status-only PATCH, POST checkpoints, planTier, and live queue/DLQ schemas', async () => {
  const { calls, client } = createCapturingClient(({ url }) => {
    if (url.includes('/admin/users')) {
      return {
        items: [
          {
            id: 'u-1',
            email: 'admin@atlas.test',
            status: 'ACTIVE',
            mfaEnabled: true,
            platformRoles: ['platform-admin'],
            orgCount: 1,
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        total: 1,
      };
    }
    if (url.endsWith('/admin/execution/queue')) {
      return {
        submissionsByStatus: { QUEUED: 3, RUNNING: 2 },
        executionOutbox: { pending: 1, retrying: 0 },
        domainOutbox: { pending: 2, deadLettered: 1 },
        emailOutbox: { pending: 0, deadLettered: 0 },
        recentSubmissions: [],
      };
    }
    return { ok: true };
  });

  const users = await client.listAdminUsers({ search: 'admin' });
  assert.match(calls[0].url, /\?search=admin$/);
  assert.deepEqual(users[0].platformRoles, ['platform-admin']);

  await client.updateAdminUserStatus('u-1', { status: 'SUSPENDED' });
  assert.deepEqual(calls[1].body, { status: 'SUSPENDED' });

  await client.createAdminCheckpoint({
    articleSlug: 'articles/golang/types-zero-values',
    title: 'Zero Values',
    passingScore: 70,
    status: 'PUBLISHED',
    questions: [{ id: 'q1', prompt: 'Q?', options: ['A', 'B'], correctIndex: 0 }],
  });
  assert.equal(calls[2].method, 'POST');
  assert.match(calls[2].url, /\/admin\/checkpoints$/);
  assert.equal('source' in calls[2].body, false);

  await client.updateAdminOrganizationPlan('org-1', { planTier: 'ENTERPRISE', seatLimit: 100 });
  assert.deepEqual(calls[3].body, { planTier: 'ENTERPRISE', seatLimit: 100 });

  const queue = await client.getAdminExecutionQueue();
  assert.equal(queue.submissionsByStatus['QUEUED'], 3);
  assert.equal(queue.domainOutbox.deadLettered, 1);
});
