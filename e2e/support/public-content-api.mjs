import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const port = Number(process.env.E2E_API_PORT ?? 3011);
const article = JSON.parse(
  readFileSync(
    new URL('../../tests/fixtures/public-content/types-zero-values.json', import.meta.url),
    'utf8',
  ),
);
const kubernetesArticle = {
  ...article,
  contentId: '00000000-0000-4000-8000-000000000005',
  contentKey: 'article:k8s-local-kind-cluster',
  slug: 'articles/kubernetes/local-kind-cluster',
  publishedRevisionId: '00000000-0000-4000-8000-000000000006',
  document: {
    schema_version: 1,
    title: 'Tạo Kubernetes lab cluster local bằng kind',
    description: 'A repeatable local Kubernetes cluster.',
    blocks: [
      {
        id: 'version-matrix-link',
        type: 'rich_text',
        version: 1,
        props: {
          nodes: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'link',
                  href: '/labs/kubernetes-cluster/files/version-matrix.yaml',
                  children: [{ type: 'text', text: 'Version matrix' }],
                },
              ],
            },
          ],
        },
      },
    ],
  },
  seo: {
    title: 'Tạo Kubernetes lab cluster local bằng kind',
    description: 'A repeatable local Kubernetes cluster.',
  },
};
const searchItems = [
  {
    contentId: article.contentId,
    contentKey: article.contentKey,
    contentType: article.contentType,
    slug: article.slug,
    publishedRevisionId: article.publishedRevisionId,
    title: article.document.title,
    description: article.document.description,
    publishedAt: article.publishedAt,
  },
  {
    contentId: '00000000-0000-4000-8000-000000000003',
    contentKey: 'article:data-ownership',
    contentType: 'article',
    slug: 'articles/architecture/data-ownership',
    publishedRevisionId: '00000000-0000-4000-8000-000000000004',
    title: 'Data Ownership',
    description: 'Clear ownership boundaries for distributed systems.',
    publishedAt: '2026-09-30T00:00:00.000Z',
  },
];

const staticRedirects = [
  {
    source: '/articles/golang/old-types-zero-values/',
    destination: '/articles/golang/types-zero-values/',
    kind: 'article',
  },
  {
    source: '/articles/golang/unsafe-external-redirect/',
    destination: 'https://evil.example/phish',
    kind: 'article',
  },
];

const mutableArticles = new Map();
const mutableRedirects = [];

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function buildMutableArticle(slug, title, description) {
  return {
    contentId: '00000000-0000-4000-8000-000000000101',
    contentKey: `article:e2e-${slug.replace(/[^a-z0-9-]/g, '-')}`.slice(0, 255),
    contentType: 'article',
    slug,
    publishedRevisionId: '00000000-0000-4000-8000-000000000102',
    document: {
      schema_version: 1,
      title,
      description,
      blocks: [
        {
          id: 'intro',
          type: 'rich_text',
          version: 1,
          props: {
            nodes: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: description }],
              },
            ],
          },
        },
      ],
    },
    seo: {
      title,
      description,
    },
    publishedAt: '2026-09-30T00:00:00.000Z',
  };
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/healthz') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"status":"ok"}');
    return;
  }

  if (request.method === 'POST' && url.pathname === '/__test/articles') {
    const body = await readJsonBody(request);
    const created = buildMutableArticle(
      body.slug,
      body.title ?? 'Dynamic Route Article',
      body.description ?? 'Article used to test live route move redirect freshness.',
    );
    mutableArticles.set(body.slug, created);
    response.writeHead(201, { 'content-type': 'application/json' });
    response.end(JSON.stringify(created));
    return;
  }

  if (request.method === 'POST' && url.pathname === '/__test/articles/move') {
    const body = await readJsonBody(request);
    const existing = mutableArticles.get(body.fromSlug);
    if (!existing) {
      response.writeHead(404, { 'content-type': 'application/problem+json' });
      response.end('{"type":"about:blank","title":"Not found","status":404}');
      return;
    }
    mutableArticles.delete(body.fromSlug);
    const moved = { ...existing, slug: body.toSlug };
    mutableArticles.set(body.toSlug, moved);
    const source = `/${body.fromSlug}/`;
    const destination = `/${body.toSlug}/`;
    const existingRedirectIndex = mutableRedirects.findIndex((entry) => entry.source === source);
    if (existingRedirectIndex >= 0) mutableRedirects.splice(existingRedirectIndex, 1);
    mutableRedirects.push({ source, destination, kind: 'article' });
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ source, destination }));
    return;
  }

  if (url.pathname === '/api/v1/content/search') {
    const query = (url.searchParams.get('q') ?? '').toLocaleLowerCase();
    const items = searchItems.filter((item) =>
      `${item.title} ${item.description}`.toLocaleLowerCase().includes(query),
    );
    response.writeHead(200, {
      'cache-control': 'public, max-age=60, stale-while-revalidate=300',
      'content-type': 'application/json',
    });
    response.end(JSON.stringify({ items }));
    return;
  }

  if (url.pathname === '/api/v1/content/catalog') {
    response.writeHead(200, {
      'cache-control': 'public, max-age=60, stale-while-revalidate=300',
      'content-type': 'application/json',
    });
    response.end(
      JSON.stringify({
        schema_version: 1,
        redirects: [...staticRedirects, ...mutableRedirects],
      }),
    );
    return;
  }

  const prefix = '/api/v1/content/';
  if (url.pathname.startsWith(prefix)) {
    let slug;
    try {
      slug = decodeURIComponent(url.pathname.slice(prefix.length));
    } catch {
      response.writeHead(400, { 'content-type': 'application/problem+json' });
      response.end('{"type":"about:blank","title":"Bad request","status":400}');
      return;
    }

    if (slug === 'articles/golang/upstream-failure') {
      response.writeHead(503, { 'content-type': 'application/problem+json' });
      response.end('{"type":"about:blank","title":"Unavailable","status":503}');
      return;
    }
    const publishedArticle =
      mutableArticles.get(slug) ??
      (slug === article.slug
        ? article
        : slug === kubernetesArticle.slug
          ? kubernetesArticle
          : null);
    if (publishedArticle) {
      response.writeHead(200, {
        'cache-control': 'no-store',
        'content-type': 'application/json',
      });
      response.end(JSON.stringify(publishedArticle));
      return;
    }
  }

  response.writeHead(404, { 'content-type': 'application/problem+json' });
  response.end('{"type":"about:blank","title":"Not found","status":404}');
});

server.listen(port, '127.0.0.1');
