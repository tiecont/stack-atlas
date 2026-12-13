import { expect, test } from '@playwright/test';

const apiBaseURL = `http://127.0.0.1:${process.env.E2E_API_PORT ?? '3917'}`;

test('old API article route issues HTTP 308 permanent redirect to canonical article URL', async ({
  page,
  request,
}) => {
  const response = await request.get('/articles/golang/old-types-zero-values/', {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(308);
  expect(response.headers()['location']).toMatch(/\/articles\/golang\/types-zero-values\/$/);

  await page.goto('/articles/golang/old-types-zero-values/');
  await expect(page).toHaveURL(/\/articles\/golang\/types-zero-values\/$/);
  await expect(page.getByRole('heading', { name: 'Types, Variables và Zero Value' })).toBeVisible();
});

test('visiting an article before a route move does not leave stale 200 responses masking the 308 redirect', async ({
  page,
  request,
}) => {
  const uniqueId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const beforeSlug = `articles/golang/route-move-before-${uniqueId}`;
  const afterSlug = `articles/golang/route-move-after-${uniqueId}`;
  const articleTitle = `Moved Article ${uniqueId}`;

  const seedResponse = await request.post(`${apiBaseURL}/__test/articles`, {
    data: {
      slug: beforeSlug,
      title: articleTitle,
      description: 'Verifies live route move redirect freshness without stale fetch-cache.',
    },
  });
  expect(seedResponse.status()).toBe(201);

  const initialVisit = await page.goto(`/${beforeSlug}/`);
  expect(initialVisit?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: articleTitle })).toBeVisible();

  const moveResponse = await request.post(`${apiBaseURL}/__test/articles/move`, {
    data: { fromSlug: beforeSlug, toSlug: afterSlug },
  });
  expect(moveResponse.status()).toBe(200);

  const redirectResponse = await request.get(`/${beforeSlug}/`, {
    maxRedirects: 0,
  });
  expect(redirectResponse.status()).toBe(308);
  expect(redirectResponse.headers()['location']).toMatch(new RegExp(`/${afterSlug}/$`));

  const redirectedVisit = await page.goto(`/${beforeSlug}/`);
  expect(redirectedVisit?.status()).toBe(200);
  await expect(page).toHaveURL(new RegExp(`/${afterSlug}/$`));
  await expect(page.getByRole('heading', { name: articleTitle })).toBeVisible();
});

test('unsafe catalog redirect targets fail safely to 404 instead of redirecting externally', async ({
  page,
}) => {
  const response = await page.goto('/articles/golang/unsafe-external-redirect/');
  expect(response?.status()).toBe(404);
});
