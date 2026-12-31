import { NextResponse, type NextRequest } from 'next/server';
import { getPlatformConfig } from '@/lib/platform/config';
import { platformRouteDecision } from '@/lib/platform/routes';

export const STRICT_TRANSPORT_SECURITY = 'max-age=63072000; includeSubDomains; preload';

const FALLBACK_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Frame-Options', 'DENY'],
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), browsing-topics=()'],
];

const NOINDEX_PREFIXES = [
  '/admin',
  '/login',
  '/register',
  '/account',
  '/reset-password',
  '/dashboard',
  '/settings',
  '/enterprise',
] as const;

function resolveApiConnectOrigin(): string | null {
  const configured = process.env['NEXT_PUBLIC_API_BASE_URL'] || 'http://localhost:3000/api/v1/';
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore malformed URL; API client validates explicitly.
  }
  return null;
}

/**
 * Runtime CSP aligned with statically prerendered Next.js App Router pages.
 * Does NOT emit `'strict-dynamic'` + per-request nonces on static HTML responses
 * whose prerendered `<script>` chunks cannot carry a per-request nonce attribute.
 */
export function buildRuntimeContentSecurityPolicy(
  isDev = process.env['NODE_ENV'] === 'development',
): string {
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

function shouldNoIndexPath(pathname: string, isAdminHost: boolean): boolean {
  if (isAdminHost) return true;
  return NOINDEX_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isHttpsRequest(request: Pick<NextRequest, 'headers' | 'nextUrl'>): boolean {
  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) return forwardedProto === 'https';
  return request.nextUrl.protocol === 'https:';
}

export function applyRuntimeSecurityHeaders(
  response: NextResponse,
  request: Pick<NextRequest, 'headers' | 'nextUrl'>,
  nodeEnv = process.env['NODE_ENV'],
  options?: { isAdminHost?: boolean; includeFallbackCsp?: boolean },
): NextResponse {
  for (const [key, value] of FALLBACK_SECURITY_HEADERS) {
    if (!response.headers.has(key)) {
      response.headers.set(key, value);
    }
  }

  // Only emit fallback CSP on middleware early returns (404 / 307) where next.config.ts headers()
  // does not run. On NextResponse.next(), next.config.ts supplies the build-time CSP whose
  // connect-src origin is guaranteed to match the inlined client NEXT_PUBLIC_API_BASE_URL.
  if (options?.includeFallbackCsp && !response.headers.has('Content-Security-Policy')) {
    response.headers.set(
      'Content-Security-Policy',
      buildRuntimeContentSecurityPolicy(nodeEnv === 'development'),
    );
  }

  const isNoIndex = shouldNoIndexPath(request.nextUrl.pathname, options?.isAdminHost ?? false);
  if (isNoIndex) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (!response.headers.has('Cache-Control')) {
      response.headers.set('Cache-Control', 'private, no-store');
    }
  } else if (!request.nextUrl.pathname.startsWith('/api/')) {
    const existingVary = response.headers.get('Vary');
    const varyTokens = new Set(
      (existingVary ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    );
    varyTokens.add('Cookie');
    varyTokens.add('Accept-Language');
    response.headers.set('Vary', [...varyTokens].join(', '));
  }

  if (nodeEnv === 'production' && isHttpsRequest(request)) {
    response.headers.set('Strict-Transport-Security', STRICT_TRANSPORT_SECURITY);
  }

  return response;
}

export function proxy(request: NextRequest) {
  const platform = getPlatformConfig().platform;
  const isAdminHost = platform === 'admin';
  const decision = platformRouteDecision(platform, request.nextUrl.pathname);

  if (decision.kind === 'not-found') {
    return applyRuntimeSecurityHeaders(
      new NextResponse('Not Found', { status: 404 }),
      request,
      process.env['NODE_ENV'],
      { isAdminHost, includeFallbackCsp: true },
    );
  }
  if (decision.kind === 'redirect') {
    const destination = request.nextUrl.clone();
    destination.pathname = decision.destination;
    return applyRuntimeSecurityHeaders(
      NextResponse.redirect(destination),
      request,
      process.env['NODE_ENV'],
      { isAdminHost, includeFallbackCsp: true },
    );
  }

  return applyRuntimeSecurityHeaders(NextResponse.next(), request, process.env['NODE_ENV'], {
    isAdminHost,
  });
}

export const config = {
  matcher: ['/((?!_next/).*)'],
};
