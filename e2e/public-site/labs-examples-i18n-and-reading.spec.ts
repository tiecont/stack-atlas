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

test('/labs and /examples hubs render AST guides, lab proof uses exact VerifyLabDto, article reading tools use live bookmark/note DTOs, scratchpad omits exerciseVersion, and EN/VI persist', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const capturedLabVerifies: Array<Record<string, unknown>> = [];
  let capturedPlaygroundBody: Record<string, unknown> | null = null;
  let capturedBookmarkBody: Record<string, unknown> | null = null;

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const cors = corsHeaders(request.headers()['origin'] ?? 'http://127.0.0.1:3001');
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1\//, '');
    const method = request.method();
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: cors,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });

    if (method === 'GET' && path === 'learning/labs/k8s-crashloop-oom-probes/challenge') {
      await json({
        labId: 'k8s-crashloop-oom-probes',
        domain: 'kubernetes',
        title: 'CrashLoopBackOff, OOMKilled & Probe Tuning',
        nonce: 'nonce-1234567890abcdef',
        expiresAt: '2026-12-30T10:15:00.000Z',
        challengeToken: 'signed.challenge.token.1234567890abcdef',
        commandHint: 'ATLAS_LAB_NONCE=nonce-1234567890abcdef bash scripts/verify.sh',
      });
      return;
    }
    if (method === 'POST' && path === 'learning/labs/k8s-crashloop-oom-probes/verify') {
      const body = request.postDataJSON() as Record<string, unknown>;
      const allowed = [
        'proofLine',
        'challengeToken',
        'passedChecks',
        'proofSignature',
        'outputSummary',
      ];
      const unexpected = Object.keys(body).filter((k) => !allowed.includes(k));
      expect(unexpected).toEqual([]);
      expect('nonce' in body).toBe(false);
      expect('proofSignature' in body).toBe(false);
      capturedLabVerifies.push(body);
      await json({
        labId: 'k8s-crashloop-oom-probes',
        domain: 'kubernetes',
        verified: true,
        verificationMode: body['challengeToken'] ? 'challenge' : 'offline_digest',
        evidence: {
          id: 'ev-lab-1',
          topicKey: 'labs/k8s-crashloop-oom-probes',
          tier: 'APPLIED',
          recordedAt: '2026-12-30T10:00:00.000Z',
        },
      });
      return;
    }
    if (method === 'PUT' && path === 'learner/bookmarks') {
      const body = request.postDataJSON() as Record<string, unknown>;
      const unexpected = Object.keys(body).filter(
        (k) => !['targetType', 'targetSlug', 'titleSnapshot', 'folderTag'].includes(k),
      );
      expect(unexpected).toEqual([]);
      capturedBookmarkBody = body;
      await json({
        id: 'bm-art-1',
        targetType: body['targetType'],
        targetSlug: body['targetSlug'],
        titleSnapshot: body['titleSnapshot'],
        folderTag: 'saved',
        createdAt: '2026-12-30T10:00:00.000Z',
      });
      return;
    }
    if (method === 'POST' && path === 'playground/run') {
      capturedPlaygroundBody = request.postDataJSON() as Record<string, unknown>;
      await json(
        {
          id: 'play-1',
          exerciseId: capturedPlaygroundBody['exerciseId'] ?? 'go-basics-sum',
          exerciseVersion: '1.0.0',
          runtime: capturedPlaygroundBody['runtime'] ?? 'go',
          executionMode: 'scratchpad',
          status: 'PASSED',
          exitCode: 0,
          stdout: 'Scratchpad OK\n',
          stderr: '',
          stdoutTruncated: false,
          stderrTruncated: false,
          durationMs: 32,
          testSummary: null,
          createdAt: '2026-12-30T10:00:00.000Z',
          updatedAt: '2026-12-30T10:00:00.000Z',
          completedAt: '2026-12-30T10:00:00.000Z',
        },
        201,
      );
      return;
    }
    if (method === 'GET' && path === 'account/context') {
      await json({ message: 'Unauthenticated' }, 401);
      return;
    }
    await route.continue();
  });

  // 1. /labs hub lists 10 labs & /labs/[lab] renders AST Markdown + exact offline & challenge proof DTOs
  await page.goto('/labs/');
  await expect(page.getByRole('heading', { name: 'Hands-on Troubleshooting Labs' })).toBeVisible();
  await expect(page.getByText('10 Labs')).toBeVisible();
  await page.getByRole('link', { name: /CrashLoopBackOff, OOMKilled & Probe Tuning/ }).click();
  await expect(page).toHaveURL(/\/labs\/k8s-crashloop-oom-probes\/$/);
  await expect(page.locator('article.guide-source h2').first()).toBeVisible();

  await page
    .getByLabel('Lab verification proof line')
    .fill('ATLAS_LAB_VERIFIED:k8s-crashloop-oom-probes:f5c619862dfb3780');
  await page.getByRole('button', { name: 'Verify Lab Proof' }).click();
  await expect(page.getByText('APPLIED VERIFIED')).toBeVisible();
  expect(capturedLabVerifies[0]).toEqual({
    proofLine: 'ATLAS_LAB_VERIFIED:k8s-crashloop-oom-probes:f5c619862dfb3780',
  });

  await page.getByRole('button', { name: 'Request Challenge Nonce' }).click();
  await expect(
    page.locator('code', { hasText: 'ATLAS_LAB_NONCE=nonce-1234567890abcdef' }),
  ).toBeVisible();
  const challengeProof = `ATLAS_LAB_CHALLENGE:k8s-crashloop-oom-probes:${'a'.repeat(64)}`;
  await page.getByLabel('Lab verification proof line').fill(challengeProof);
  await page.getByRole('button', { name: 'Verify Lab Proof' }).click();
  expect(capturedLabVerifies[1]).toEqual({
    proofLine: challengeProof,
    challengeToken: 'signed.challenge.token.1234567890abcdef',
  });

  // 2. /examples hub lists 6 reference architectures
  await page.goto('/examples/');
  await expect(
    page.getByRole('heading', { name: 'Reference Architecture Examples' }),
  ).toBeVisible();
  await expect(page.getByText('6 Projects')).toBeVisible();
  await page.getByRole('link', { name: /Go Transactional Outbox & Kafka Relay/ }).click();
  await expect(page).toHaveURL(/\/examples\/go-outbox-kafka-relay\/$/);
  await expect(page.locator('article.guide-source h2').first()).toBeVisible();

  // 3. Article reading bar + Bookmark DTO + Zen Reader toggle
  await page.goto('/articles/golang/types-zero-values/');
  await expect(page.getByRole('progressbar', { name: 'Article reading progress' })).toBeVisible();
  await page.getByRole('button', { name: /Bookmark/ }).click();
  await expect(page.getByText('Saved to your bookmarks.')).toBeVisible();
  expect(capturedBookmarkBody?.['targetSlug']).toBe('articles/golang/types-zero-values');
  expect(typeof capturedBookmarkBody?.['titleSnapshot']).toBe('string');

  await page.getByRole('button', { name: 'Zen Reader' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-zen-reader', 'true');
  await page.getByRole('button', { name: 'Exit Zen Reader' }).click();

  // 4. Practice IDE Scratchpad omits exerciseVersion (P0-3 regression guard)
  await page.goto('/practice/?exercise=go-basics-sum');
  await page.getByRole('button', { name: /Run Scratchpad/ }).click();
  await expect(page.getByText('Scratchpad OK')).toBeVisible();
  expect(capturedPlaygroundBody).not.toBeNull();
  expect('exerciseVersion' in (capturedPlaygroundBody ?? {})).toBe(false);

  // 5. EN <-> VI locale toggle + SSR cookie persistence
  await page.goto('/');
  const localeBtn = page
    .locator(
      '[data-locale-toggle], button[aria-label*="language" i], button[aria-label*="ngôn ngữ" i]',
    )
    .first();
  if (await localeBtn.isVisible()) {
    await localeBtn.click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    await page
      .locator(
        '[data-locale-toggle], button[aria-label*="language" i], button[aria-label*="ngôn ngữ" i]',
      )
      .first()
      .click();
  }

  expect(pageErrors).toEqual([]);
});
