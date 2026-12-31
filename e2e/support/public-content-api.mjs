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

const diagramArticle = {
  ...article,
  contentId: '00000000-0000-4000-8000-000000000007',
  contentKey: 'article:control-plane-diagram',
  slug: 'articles/architecture/control-plane-diagram',
  publishedRevisionId: '00000000-0000-4000-8000-000000000008',
  document: {
    schema_version: 1,
    title: 'Control Plane Architecture Diagram',
    description: 'Structured Content Document V1 inline SVG diagram block example.',
    blocks: [
      {
        id: 'intro',
        type: 'rich_text',
        version: 1,
        props: {
          nodes: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'text',
                  text: 'Inline SVG diagrams render through pure React SVG elements without dangerouslySetInnerHTML.',
                },
              ],
            },
          ],
        },
      },
      {
        id: 'inline-architecture-svg',
        type: 'diagram',
        version: 1,
        props: {
          format: 'svg',
          svg: '<svg viewBox="0 0 240 80"><rect x="8" y="12" width="96" height="56" rx="8" fill="#e2e8f0"/><text x="56" y="45" text-anchor="middle">Control Plane</text></svg>',
          alt: 'Control plane topology diagram',
          caption: 'Inline architecture SVG',
        },
      },
    ],
  },
  seo: {
    title: 'Control Plane Architecture Diagram',
    description: 'Structured Content Document V1 inline SVG diagram block example.',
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

const verificationFixtures = new Map([
  [
    'cert-ed25519-valid-001',
    {
      certificateId: 'cert-ed25519-valid-001',
      valid: true,
      signatureValid: true,
      revoked: false,
      status: 'VALID',
      credentialType: 'PATH_MASTERY',
      subjectSlug: 'golang-backend',
      title: 'Golang Backend Engineering Mastery',
      recipientLabel: 'Verified Stack Atlas Engineer',
      issuerDid: 'did:web:stack-atlas.local',
      keyId: 'ed25519-2026-primary',
      issuedAt: '2026-12-30T08:00:00.000Z',
      expiresAt: null,
      revokedAt: null,
      revocationReason: null,
      evidenceSummary: {
        tiers: {
          READ: 14,
          CHECKPOINT_PASSED: 12,
          PRACTICED: 8,
          APPLIED: 2,
          VERIFIED_LATER: 3,
        },
      },
    },
  ],
  [
    'cert-ed25519-revoked-002',
    {
      certificateId: 'cert-ed25519-revoked-002',
      valid: false,
      signatureValid: true,
      revoked: true,
      status: 'REVOKED',
      credentialType: 'DOMAIN_COMPETENCY',
      subjectSlug: 'kubernetes',
      title: 'Kubernetes Systems Competency',
      recipientLabel: null,
      issuerDid: 'did:web:stack-atlas.local',
      keyId: 'ed25519-2026-primary',
      issuedAt: '2026-11-15T08:00:00.000Z',
      expiresAt: null,
      revokedAt: '2026-12-20T12:00:00.000Z',
      revocationReason: 'Superseded by 2027 curriculum',
      evidenceSummary: {
        tiers: {
          READ: 10,
          CHECKPOINT_PASSED: 8,
          PRACTICED: 4,
          APPLIED: 1,
          VERIFIED_LATER: 1,
        },
      },
    },
  ],
]);

const mutableArticles = new Map();
const mutableRedirects = [];

function corsHeaders(request) {
  const origin = request.headers.origin;
  if (!origin) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-headers':
      'content-type, accept, x-request-id, traceparent, idempotency-key',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  };
}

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
  const cors = corsHeaders(request);

  if (request.method === 'OPTIONS') {
    response.writeHead(204, cors);
    response.end();
    return;
  }

  if (url.pathname === '/healthz') {
    response.writeHead(200, { ...cors, 'content-type': 'application/json' });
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
    response.writeHead(201, { ...cors, 'content-type': 'application/json' });
    response.end(JSON.stringify(created));
    return;
  }

  if (request.method === 'POST' && url.pathname === '/__test/articles/move') {
    const body = await readJsonBody(request);
    const existing = mutableArticles.get(body.fromSlug);
    if (!existing) {
      response.writeHead(404, { ...cors, 'content-type': 'application/problem+json' });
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
    response.writeHead(200, { ...cors, 'content-type': 'application/json' });
    response.end(JSON.stringify({ source, destination }));
    return;
  }

  if (url.pathname === '/api/v1/credentials/jwks.json') {
    response.writeHead(200, { ...cors, 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        keys: [
          {
            kty: 'OKP',
            crv: 'Ed25519',
            kid: 'ed25519-2026-primary',
            use: 'sig',
            alg: 'EdDSA',
            x: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          },
        ],
      }),
    );
    return;
  }

  const verifyMatch = url.pathname.match(/^\/api\/v1\/credentials\/([^/]+)\/verify$/);
  if (verifyMatch) {
    const certId = decodeURIComponent(verifyMatch[1]);
    const fixture = verificationFixtures.get(certId);
    if (fixture) {
      response.writeHead(200, {
        ...cors,
        'cache-control': 'no-store',
        'content-type': 'application/json',
      });
      response.end(JSON.stringify(fixture));
      return;
    }
    response.writeHead(404, { ...cors, 'content-type': 'application/problem+json' });
    response.end('{"type":"about:blank","title":"Not found","status":404}');
    return;
  }

  if (url.pathname === '/api/v1/content/redirects/resolve') {
    const slug = (url.searchParams.get('slug') ?? '').trim().replace(/^\/+|\/+$/g, '');
    const sourceWithSlash = `/${slug}/`;
    const allRedirects = [...staticRedirects, ...mutableRedirects];
    const match = allRedirects.find(
      (entry) => entry.kind === 'article' && entry.source === sourceWithSlash,
    );
    const targetSlug = match ? match.destination : null;
    response.writeHead(200, {
      ...cors,
      'cache-control': 'no-store',
      'content-type': 'application/json',
    });
    response.end(JSON.stringify({ targetSlug }));
    return;
  }

  if (url.pathname === '/api/v1/content/search') {
    const query = (url.searchParams.get('q') ?? '').toLocaleLowerCase();
    const items = searchItems.filter((item) =>
      `${item.title} ${item.description}`.toLocaleLowerCase().includes(query),
    );
    response.writeHead(200, {
      ...cors,
      'cache-control': 'public, max-age=60, stale-while-revalidate=300',
      'content-type': 'application/json',
    });
    response.end(JSON.stringify({ items }));
    return;
  }

  if (url.pathname === '/api/v1/content/catalog') {
    response.writeHead(200, {
      ...cors,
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
      response.writeHead(400, { ...cors, 'content-type': 'application/problem+json' });
      response.end('{"type":"about:blank","title":"Bad request","status":400}');
      return;
    }

    if (slug === 'articles/golang/upstream-failure') {
      response.writeHead(503, { ...cors, 'content-type': 'application/problem+json' });
      response.end('{"type":"about:blank","title":"Unavailable","status":503}');
      return;
    }
    const publishedArticle =
      mutableArticles.get(slug) ??
      (slug === article.slug
        ? article
        : slug === kubernetesArticle.slug
          ? kubernetesArticle
          : slug === diagramArticle.slug
            ? diagramArticle
            : null);
    if (publishedArticle) {
      response.writeHead(200, {
        ...cors,
        'cache-control': 'no-store',
        'content-type': 'application/json',
      });
      response.end(JSON.stringify(publishedArticle));
      return;
    }
  }

  response.writeHead(404, { ...cors, 'content-type': 'application/problem+json' });
  response.end('{"type":"about:blank","title":"Not found","status":404}');
});

server.listen(port, '127.0.0.1');
