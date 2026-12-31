import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { NextRequest, NextResponse } from 'next/server';
import nextConfig, {
  buildContentSecurityPolicy,
  buildStaticSecurityHeaders,
} from '../../next.config.ts';
import {
  STRICT_TRANSPORT_SECURITY,
  applyRuntimeSecurityHeaders,
  isHttpsRequest,
  proxy,
} from '../../proxy.ts';

function headerMap(headers) {
  return Object.fromEntries(headers.map((entry) => [entry.key.toLowerCase(), entry.value]));
}

function unwrapDefault(value) {
  let current = value;
  while (current && typeof current === 'object' && 'default' in current) {
    current = current.default;
  }
  return current;
}

test('next.config.ts defines production security headers and disables X-Powered-By', async () => {
  const resolvedConfig = unwrapDefault(nextConfig);
  assert.equal(resolvedConfig.poweredByHeader, false);
  const rules = await resolvedConfig.headers();
  const globalRule = rules.find((rule) => rule.source === '/:path*');
  assert.ok(globalRule, 'Expected global /:path* security header rule');
  const headers = headerMap(globalRule.headers);

  assert.equal(headers['x-frame-options'], 'DENY');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.equal(
    headers['permissions-policy'],
    'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  );
  assert.match(headers['content-security-policy'], /default-src 'self'/);
  assert.match(headers['content-security-policy'], /object-src 'none'/);
  assert.match(headers['content-security-policy'], /frame-ancestors 'none'/);

  for (const noIndexSource of [
    '/admin/:path*',
    '/dashboard/:path*',
    '/settings/:path*',
    '/enterprise/:path*',
  ]) {
    const rule = rules.find((entry) => entry.source === noIndexSource);
    assert.ok(rule, `Expected ${noIndexSource} X-Robots-Tag rule`);
    assert.equal(headerMap(rule.headers)['x-robots-tag'], 'noindex, nofollow');
  }
});

test('CSP policy separates production and development directives and scopes connect-src to configured API origin', () => {
  const prevApi = process.env.NEXT_PUBLIC_API_BASE_URL;
  try {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.stackatlas.example/api/v1/';
    const prodCsp = buildContentSecurityPolicy(false);
    assert.doesNotMatch(prodCsp, /'unsafe-eval'/);
    assert.doesNotMatch(prodCsp, /http:\/\/localhost:3000/);
    assert.match(prodCsp, /connect-src 'self' https:\/\/api\.stackatlas\.example/);
    assert.match(prodCsp, /script-src 'self' 'unsafe-inline'/);
    assert.match(prodCsp, /style-src 'self' 'unsafe-inline'/);
    assert.match(prodCsp, /base-uri 'self'/);
    assert.match(prodCsp, /form-action 'self'/);

    const devCsp = buildContentSecurityPolicy(true);
    assert.match(devCsp, /script-src 'self' 'unsafe-inline' 'unsafe-eval'/);

    const staticHeaders = headerMap(buildStaticSecurityHeaders(false));
    assert.equal(staticHeaders['content-security-policy'], prodCsp);
  } finally {
    if (prevApi === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = prevApi;
  }
});

test('proxy emits Strict-Transport-Security only for HTTPS requests in production and sets X-Robots-Tag on admin routes', () => {
  const prevPlatform = process.env.STACK_ATLAS_WEB_PLATFORM;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    process.env.STACK_ATLAS_WEB_PLATFORM = 'learner';
    process.env.NODE_ENV = 'production';

    const httpRequest = new NextRequest('http://127.0.0.1:3001/');
    const httpResponse = proxy(httpRequest);
    assert.equal(httpResponse.status, 200);
    assert.equal(httpResponse.headers.get('strict-transport-security'), null);
    assert.equal(httpResponse.headers.get('x-frame-options'), 'DENY');
    assert.equal(httpResponse.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(httpResponse.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(httpResponse.headers.get('vary') ?? '', /Cookie/);
    assert.match(httpResponse.headers.get('vary') ?? '', /Accept-Language/);

    const forwardedHttpsRequest = new NextRequest('http://127.0.0.1:3001/', {
      headers: { 'x-forwarded-proto': 'https, http' },
    });
    assert.equal(isHttpsRequest(forwardedHttpsRequest), true);
    const httpsResponse = proxy(forwardedHttpsRequest);
    assert.equal(httpsResponse.headers.get('strict-transport-security'), STRICT_TRANSPORT_SECURITY);

    const directHttpsRequest = new NextRequest('https://stackatlas.example/');
    const directHttpsResponse = applyRuntimeSecurityHeaders(
      NextResponse.next(),
      directHttpsRequest,
      'production',
    );
    assert.equal(
      directHttpsResponse.headers.get('strict-transport-security'),
      STRICT_TRANSPORT_SECURITY,
    );

    const devHttpsResponse = applyRuntimeSecurityHeaders(
      NextResponse.next(),
      directHttpsRequest,
      'development',
    );
    assert.equal(devHttpsResponse.headers.get('strict-transport-security'), null);

    const learnerAdminResponse = proxy(new NextRequest('http://127.0.0.1:3001/admin/'));
    assert.equal(learnerAdminResponse.status, 404);
    assert.equal(learnerAdminResponse.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(learnerAdminResponse.headers.get('x-frame-options'), 'DENY');
    const learnerCsp = learnerAdminResponse.headers.get('content-security-policy') ?? '';
    assert.match(learnerCsp, /default-src 'self'/);
    assert.match(learnerCsp, /script-src 'self' 'unsafe-inline'/);
    assert.doesNotMatch(learnerCsp, /'strict-dynamic'|'nonce-/);

    for (const privateRoute of [
      '/login/',
      '/register/',
      '/account/',
      '/reset-password/',
      '/dashboard/',
      '/settings/',
      '/settings/security/',
      '/enterprise/',
    ]) {
      const authResponse = proxy(new NextRequest(`http://127.0.0.1:3001${privateRoute}`));
      assert.equal(authResponse.headers.get('x-robots-tag'), 'noindex, nofollow');
      assert.equal(authResponse.headers.get('cache-control'), 'private, no-store');
      assert.doesNotMatch(
        authResponse.headers.get('content-security-policy') ?? '',
        /'strict-dynamic'|'nonce-/,
      );
    }

    process.env.STACK_ATLAS_WEB_PLATFORM = 'admin';
    const adminRedirect = proxy(new NextRequest('http://127.0.0.1:3001/'));
    assert.equal(adminRedirect.status, 307);
    assert.equal(adminRedirect.headers.get('x-frame-options'), 'DENY');
    assert.equal(adminRedirect.headers.get('x-robots-tag'), 'noindex, nofollow');

    const adminPageResponse = proxy(
      new NextRequest('https://admin.stackatlas.example/admin/content/'),
    );
    assert.equal(adminPageResponse.status, 200);
    assert.equal(adminPageResponse.headers.get('x-robots-tag'), 'noindex, nofollow');
    // NextResponse.next() defers Content-Security-Policy to next.config.ts build-time headers
    assert.equal(adminPageResponse.headers.get('content-security-policy'), null);
    assert.equal(
      adminPageResponse.headers.get('strict-transport-security'),
      STRICT_TRANSPORT_SECURITY,
    );
  } finally {
    if (prevPlatform === undefined) delete process.env.STACK_ATLAS_WEB_PLATFORM;
    else process.env.STACK_ATLAS_WEB_PLATFORM = prevPlatform;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});

test('repository hygiene script exits 0 on clean working tree', () => {
  const output = execFileSync('bash', ['scripts/verify-repo-hygiene.sh'], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
  assert.match(output, /Repository hygiene check passed\./);
});
