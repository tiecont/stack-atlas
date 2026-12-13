import { NextResponse, type NextRequest } from 'next/server';
import { getPlatformRouteDecision } from '@/lib/platform/gate';

export const STRICT_TRANSPORT_SECURITY = 'max-age=63072000; includeSubDomains; preload';

const FALLBACK_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Frame-Options', 'DENY'],
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), microphone=(), geolocation=(), browsing-topics=()'],
];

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
): NextResponse {
  for (const [key, value] of FALLBACK_SECURITY_HEADERS) {
    if (!response.headers.has(key)) {
      response.headers.set(key, value);
    }
  }

  if (request.nextUrl.pathname === '/admin' || request.nextUrl.pathname.startsWith('/admin/')) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  if (nodeEnv === 'production' && isHttpsRequest(request)) {
    response.headers.set('Strict-Transport-Security', STRICT_TRANSPORT_SECURITY);
  }

  return response;
}

export function proxy(request: NextRequest) {
  const decision = getPlatformRouteDecision(request.nextUrl.pathname);

  if (decision.kind === 'not-found') {
    return applyRuntimeSecurityHeaders(new NextResponse('Not Found', { status: 404 }), request);
  }
  if (decision.kind === 'redirect') {
    const destination = request.nextUrl.clone();
    destination.pathname = decision.destination;
    return applyRuntimeSecurityHeaders(NextResponse.redirect(destination), request);
  }
  return applyRuntimeSecurityHeaders(NextResponse.next(), request);
}

export const config = {
  matcher: ['/((?!_next/).*)'],
};
