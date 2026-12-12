import { expect, test } from '@playwright/test';

const REQUIRED_SECURITY_HEADERS = {
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
};

test('HTTP security headers are present on public pages, API routes, and blocked admin paths', async ({
  request,
}) => {
  for (const path of ['/', '/articles/golang/types-zero-values/', '/api/healthz/']) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    for (const [key, expected] of Object.entries(REQUIRED_SECURITY_HEADERS)) {
      expect(headers[key]).toBe(expected);
    }
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).toContain("object-src 'none'");
    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers['strict-transport-security']).toBeUndefined();
  }

  const httpsProxied = await request.get('/', {
    headers: { 'x-forwarded-proto': 'https' },
  });
  expect(httpsProxied.status()).toBe(200);
  expect(httpsProxied.headers()['strict-transport-security']).toBe(
    'max-age=63072000; includeSubDomains; preload',
  );

  const blockedAdmin = await request.get('/admin/');
  expect(blockedAdmin.status()).toBe(404);
  expect(blockedAdmin.headers()['x-robots-tag']).toBe('noindex, nofollow');
  expect(blockedAdmin.headers()['x-frame-options']).toBe('DENY');
  expect(blockedAdmin.headers()['x-content-type-options']).toBe('nosniff');
});

test('Next.js RSC hydration, search, and progress styles run with zero CSP violations', async ({
  page,
}) => {
  const cspViolations: string[] = [];
  const pageErrors: string[] = [];

  await page.addInitScript(() => {
    window.addEventListener('securitypolicyviolation', (event) => {
      const detail = `${event.violatedDirective}:${event.blockedURI}`;
      (window as unknown as { __cspViolations?: string[] }).__cspViolations ??= [];
      (window as unknown as { __cspViolations?: string[] }).__cspViolations?.push(detail);
    });
  });

  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      message.text().toLowerCase().includes('content security policy')
    ) {
      cspViolations.push(message.text());
    }
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Engineering knowledge,/ })).toBeVisible();

  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Search the Atlas' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('searchbox').fill('distributed systems');
  await dialog.getByRole('button', { name: 'Topics' }).click();
  await expect(dialog.getByRole('link', { name: /Distributed Systems/ })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/paths/golang-backend/');
  await expect(page.getByRole('heading', { name: 'Golang Backend Engineering' })).toBeVisible();

  const recordedViolations = await page.evaluate(
    () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? [],
  );

  expect(recordedViolations).toEqual([]);
  expect(cspViolations).toEqual([]);
  expect(pageErrors).toEqual([]);
});
