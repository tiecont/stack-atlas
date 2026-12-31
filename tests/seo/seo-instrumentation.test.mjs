import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import '../support/css-module-hook.mjs';
import robots from '../../app/robots.ts';
import sitemap from '../../app/sitemap.ts';
import { register } from '../../instrumentation.ts';
import { loadCatalog } from '../../lib/content/loader.ts';
import { canonicalUrl } from '../../lib/content/urls.ts';
import { examples } from '../../lib/examples/registry.ts';
import { labs } from '../../lib/labs/registry.ts';
import { platformRouteDecision } from '../../lib/platform/routes.ts';

const [{ generateMetadata: topicMetadata }, { generateMetadata: pathMetadata }] = await Promise.all(
  [import('../../app/topics/[topic]/page.tsx'), import('../../app/paths/[path]/page.tsx')],
);

const unwrap = (value) => {
  while (value && typeof value === 'object' && 'default' in value) value = value.default;
  return value;
};

function findPageFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findPageFiles(full);
    return entry.name === 'page.tsx' ? [full] : [];
  });
}

test('sitemap covers all catalog articles, topics, paths, labs, and examples without admin routes', () => {
  const catalog = loadCatalog();
  assert.ok(catalog.articles.length >= 346);

  const entries = unwrap(sitemap)();
  const urls = entries.map((entry) => entry.url);
  const expectedCount =
    9 +
    catalog.topics.length +
    catalog.paths.length +
    catalog.articles.length +
    labs.length +
    examples.length;

  assert.equal(entries.length, expectedCount);
  assert.equal(new Set(urls).size, expectedCount);
  assert.ok(urls.every((url) => /^https?:\/\//.test(url)));
  assert.ok(urls.every((url) => !url.includes('/admin')));
  assert.ok(urls.some((url) => url.endsWith('/labs/')));
  assert.ok(urls.some((url) => url.endsWith('/examples/')));
  assert.ok(urls.some((url) => url.endsWith('/practice/')));
  assert.ok(urls.some((url) => url.endsWith('/enterprise/')));
  assert.ok(urls.every((url) => !url.includes('tiecont.github.io')));

  for (const article of catalog.articles) {
    assert.ok(
      urls.some((url) => url.endsWith(article.url)),
      `Sitemap is missing canonical article URL ${article.url}`,
    );
  }
});

test('sitemap, robots, and canonicalUrl respect SITE_URL and BASE_PATH configuration', () => {
  const prevSiteUrl = process.env.SITE_URL;
  const prevBasePath = process.env.BASE_PATH;
  const prevPublicBasePath = process.env.NEXT_PUBLIC_BASE_PATH;
  try {
    process.env.SITE_URL = 'https://atlas.example.org/';
    process.env.BASE_PATH = '/docs';
    delete process.env.NEXT_PUBLIC_BASE_PATH;

    assert.equal(
      canonicalUrl('/articles/golang/types-zero-values/'),
      'https://atlas.example.org/docs/articles/golang/types-zero-values/',
    );

    const robotsConfig = unwrap(robots)();
    assert.deepEqual(robotsConfig.rules, { userAgent: '*', allow: '/' });
    assert.equal(robotsConfig.sitemap, 'https://atlas.example.org/docs/sitemap.xml');

    const entries = unwrap(sitemap)();
    assert.ok(entries.every((entry) => entry.url.startsWith('https://atlas.example.org/docs/')));
    assert.ok(
      entries.some(
        (entry) =>
          entry.url === 'https://atlas.example.org/docs/articles/golang/types-zero-values/',
      ),
    );
  } finally {
    if (prevSiteUrl === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = prevSiteUrl;
    if (prevBasePath === undefined) delete process.env.BASE_PATH;
    else process.env.BASE_PATH = prevBasePath;
    if (prevPublicBasePath === undefined) delete process.env.NEXT_PUBLIC_BASE_PATH;
    else process.env.NEXT_PUBLIC_BASE_PATH = prevPublicBasePath;
  }
});

test('all admin routes enforce noindex/nofollow metadata and admin platform hides public crawl endpoints', () => {
  const adminRoot = path.resolve(process.cwd(), 'app/admin');
  const adminPages = findPageFiles(adminRoot);
  assert.ok(adminPages.length >= 6, 'Expected at least 6 admin page routes');

  for (const pageFile of adminPages) {
    const source = readFileSync(pageFile, 'utf8');
    assert.match(
      source,
      /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/,
      `${path.relative(process.cwd(), pageFile)} must declare robots: { index: false, follow: false }`,
    );
  }

  assert.deepEqual(platformRouteDecision('admin', '/robots.txt'), { kind: 'next' });
  assert.deepEqual(platformRouteDecision('admin', '/sitemap.xml'), { kind: 'not-found' });
  assert.deepEqual(platformRouteDecision('learner', '/robots.txt'), { kind: 'next' });
  assert.deepEqual(platformRouteDecision('learner', '/sitemap.xml'), { kind: 'next' });

  const prevPlatform = process.env.STACK_ATLAS_WEB_PLATFORM;
  try {
    process.env.STACK_ATLAS_WEB_PLATFORM = 'admin';
    assert.deepEqual(unwrap(robots)(), { rules: { userAgent: '*', disallow: '/' } });
  } finally {
    if (prevPlatform === undefined) delete process.env.STACK_ATLAS_WEB_PLATFORM;
    else process.env.STACK_ATLAS_WEB_PLATFORM = prevPlatform;
  }
});

test('public metadata includes metadataBase and canonical URLs with trailing slashes', async () => {
  const layoutSource = readFileSync(path.resolve(process.cwd(), 'app/layout.tsx'), 'utf8');
  assert.match(layoutSource, /metadataBase:\s*new URL\(/);

  const articlePageSource = readFileSync(
    path.resolve(process.cwd(), 'app/articles/[domain]/[slug]/page.tsx'),
    'utf8',
  );
  assert.match(articlePageSource, /alternates:\s*\{\s*canonical:\s*canonicalUrl\(canonical\)\s*\}/);

  const topic = await topicMetadata({ params: Promise.resolve({ topic: 'golang' }) });
  assert.equal(topic.alternates?.canonical, '/topics/golang/');

  const learningPath = await pathMetadata({ params: Promise.resolve({ path: 'golang-backend' }) });
  assert.equal(learningPath.alternates?.canonical, '/paths/golang-backend/');
});

test('instrumentation register skips edge runtime and validates Node runtime platform', () => {
  const prevRuntime = process.env.NEXT_RUNTIME;
  const prevPlatform = process.env.STACK_ATLAS_WEB_PLATFORM;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.NEXT_RUNTIME = 'edge';
    delete process.env.STACK_ATLAS_WEB_PLATFORM;
    process.env.NODE_ENV = 'production';
    assert.equal(register(), undefined);

    process.env.NEXT_RUNTIME = 'nodejs';
    process.env.STACK_ATLAS_WEB_PLATFORM = 'learner';
    assert.doesNotThrow(() => register());
  } finally {
    if (prevRuntime === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = prevRuntime;
    if (prevPlatform === undefined) delete process.env.STACK_ATLAS_WEB_PLATFORM;
    else process.env.STACK_ATLAS_WEB_PLATFORM = prevPlatform;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});
