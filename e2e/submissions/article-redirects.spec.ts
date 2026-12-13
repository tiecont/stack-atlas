import { expect, test } from '@playwright/test';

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

test('unsafe catalog redirect targets fail safely to 404 instead of redirecting externally', async ({
  page,
}) => {
  const response = await page.goto('/articles/golang/unsafe-external-redirect/');
  expect(response?.status()).toBe(404);
});
