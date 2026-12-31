import type { NextConfig } from 'next';
import { loadCatalog } from './lib/content/loader';
import { buildLegacyRedirects } from './lib/content/redirects';
import { buildPublicContentRedirects } from './lib/public-content-redirects';
import { exampleRuntimeFiles, examples } from './lib/examples/registry';
import { labRuntimeFiles, labs } from './lib/labs/registry';
import { unregisteredRuntimeFiles } from './lib/public-content-files';

const labFiles = labRuntimeFiles();
const exampleFiles = exampleRuntimeFiles();
const privateLabFiles = unregisteredRuntimeFiles('labs', labs);
const privateExampleFiles = unregisteredRuntimeFiles('examples', examples);

function resolveApiConnectOrigin(): string | null {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1/';
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed build-time URL; runtime/API client validates it explicitly.
  }
  return null;
}

export function buildContentSecurityPolicy(isDev = process.env.NODE_ENV === 'development'): string {
  const connectSources = ["'self'"];
  const apiOrigin = resolveApiConnectOrigin();
  if (apiOrigin) connectSources.push(apiOrigin);

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function buildStaticSecurityHeaders(
  isDev = process.env.NODE_ENV === 'development',
): Array<{ key: string; value: string }> {
  return [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(isDev) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
    },
  ];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  trailingSlash: true,
  output: 'standalone',
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || process.env.BASE_PATH || '',
  async headers() {
    return [
      {
        source: '/:path*',
        headers: buildStaticSecurityHeaders(),
      },
      {
        source: '/admin/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/login/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/register/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/account/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/reset-password/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/dashboard/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/settings/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
      {
        source: '/enterprise/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
  outputFileTracingIncludes: {
    '/': ['./content/**/*.yaml', './content/**/*.html'],
    '/topics': ['./content/**/*.yaml', './content/**/*.html'],
    '/topics/*': ['./content/**/*.yaml', './content/**/*.html'],
    '/paths': ['./content/**/*.yaml', './content/**/*.html'],
    '/paths/*': ['./content/**/*.yaml', './content/**/*.html'],
    '/articles': ['./content/**/*.yaml', './content/**/*.html'],
    '/articles/*': ['./content/**/*.yaml', './content/**/*.html'],
    '/api/search': ['./content/**/*.yaml', './content/**/*.html'],
    '/sitemap.xml': ['./content/**/*.yaml', './content/**/*.html'],
    '/robots.txt': ['./content/site.yaml'],
    '/labs': labFiles,
    '/labs/*': labFiles,
    '/labs/*/files/*': labFiles,
    '/examples': exampleFiles,
    '/examples/*': exampleFiles,
    '/examples/*/files/*': exampleFiles,
  },
  outputFileTracingExcludes: {
    '/labs': privateLabFiles,
    '/labs/*': privateLabFiles,
    '/labs/*/files/*': privateLabFiles,
    '/examples': privateExampleFiles,
    '/examples/*': privateExampleFiles,
    '/examples/*/files/*': privateExampleFiles,
  },
  async redirects() {
    const articleRedirects = buildLegacyRedirects(loadCatalog());
    const assetRedirects = buildPublicContentRedirects();
    return [...articleRedirects, ...assetRedirects].map((redirect) => ({
      source: redirect.source,
      destination: redirect.destination,
      permanent: true,
    }));
  },
};

export default nextConfig;
