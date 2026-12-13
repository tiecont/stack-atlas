# Production Runbook — Stack Atlas Web

This runbook covers deploying, configuring, health-checking, and rolling back the `stack-atlas-web` standalone Next.js container in production.

## 1. Runtime Modes (`STACK_ATLAS_WEB_PLATFORM`)

A single immutable Docker image (`runner` stage in `Dockerfile`) serves both Web surfaces, selected at startup and per request by `STACK_ATLAS_WEB_PLATFORM`:

| Mode      | Allowed routes                                                                                                                                                                                                                             | Blocked routes (`404`)                            | Root (`/`) behavior    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- | ---------------------- |
| `learner` | Public catalog (`/articles/*`, `/topics/*`, `/paths/*`, `/search/`, `/labs/*`, `/examples/*`, `/about/`), `/practice/`, shared auth (`/login/`, `/register/`, `/account/`), `/api/search/`, `/api/healthz/`, `/robots.txt`, `/sitemap.xml` | `/admin/*`                                        | Serves public homepage |
| `admin`   | `/admin/*`, shared auth (`/login/`, `/register/`, `/account/`), `/api/healthz/`                                                                                                                                                            | All learner routes, `/robots.txt`, `/sitemap.xml` | Redirects to `/admin/` |

Startup validation (`instrumentation.ts` -> `lib/platform/register.node.ts` -> `lib/platform/config.ts`) **fails closed**: if `NODE_ENV` is not `development` and `STACK_ATLAS_WEB_PLATFORM` is missing or not `learner` or `admin`, the server logs an error and exits immediately with a non-zero exit code.

- Deploy separate learner and admin services/pods from the same image tag, setting `STACK_ATLAS_WEB_PLATFORM=learner` on the public ingress target and `STACK_ATLAS_WEB_PLATFORM=admin` on the internal/admin ingress target.
- Platform selection isolates route availability at the Next.js boundary (`proxy.ts`); authorization for admin authoring actions is enforced by the Nest API.

## 2. Environment Variables: Build-Time vs Runtime

### Build-time variables (baked into `next build` / client bundle)

These must be passed as Docker `--build-arg` values when building the `builder` stage (`NEXT_PUBLIC_*` values are compiled into client JavaScript and `next.config.ts` metadata/CSP):

| Variable                   | Default                         | Purpose                                                                                                                                                                           |
| -------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:3000/api/v1/` | Browser-reachable API `/api/v1/` base URL (`lib/api/client.ts`) and CSP `connect-src` origin (`next.config.ts`). Must end with `/` or be a valid HTTP(S) URL without credentials. |
| `NEXT_PUBLIC_BASE_PATH`    | `""` (empty)                    | Optional sub-path prefix if hosted below origin root.                                                                                                                             |
| `SITE_URL`                 | `http://localhost:3001`         | Public canonical origin used for `metadataBase`, `canonical` links, `sitemap.xml`, and `robots.txt`.                                                                              |

### Runtime variables (evaluated when the `runner` container starts)

| Variable                   | Required in prod   | Default                                      | Purpose                                                                                                                                                                                                                                                                                                |
| -------------------------- | ------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `STACK_ATLAS_WEB_PLATFORM` | Yes                | None (`development` falls back to `learner`) | Selects `learner` or `admin` surface.                                                                                                                                                                                                                                                                  |
| `API_BASE_URL`             | Recommended        | Falls back to `NEXT_PUBLIC_API_BASE_URL`     | Server-side API `/api/v1/` base URL used by SSR and Route Handlers (`features/content/public-content.service.ts`). In container networks or Kubernetes, set this to the internal service URL (e.g., `http://api:3000/api/v1/`) while `NEXT_PUBLIC_API_BASE_URL` points to the public HTTPS API origin. |
| `PORT`                     | No                 | `3001`                                       | Listening TCP port (`Dockerfile` `ENV PORT=3001`).                                                                                                                                                                                                                                                     |
| `HOSTNAME`                 | No                 | `0.0.0.0`                                    | Bind interface inside the container (`Dockerfile` `ENV HOSTNAME=0.0.0.0`).                                                                                                                                                                                                                             |
| `NODE_ENV`                 | Yes (`production`) | `production`                                 | Controls production optimizations, strict `STACK_ATLAS_WEB_PLATFORM` check, and HSTS emission.                                                                                                                                                                                                         |
| `NEXT_TELEMETRY_DISABLED`  | No                 | `1`                                          | Disables Next.js telemetry.                                                                                                                                                                                                                                                                            |

> **Important:** Changing `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_BASE_PATH`, or `SITE_URL` requires rebuilding the image. Changing `STACK_ATLAS_WEB_PLATFORM` or `API_BASE_URL` only requires restarting the container.

## 3. Health Probe (`/api/healthz/`)

- Endpoint: `GET /api/healthz/` -> HTTP `200`, `{"status":"ok"}` (`app/api/healthz/route.ts`).
- Exempt from platform route blocking in both `learner` and `admin` modes (`lib/platform/routes.ts`).
- Built into `Dockerfile` (`runner` stage `HEALTHCHECK`) and `docker-compose.yml` targeting `http://127.0.0.1:3001/api/healthz/` (`interval: 30s`, `timeout: 5s`, `retries: 3`, `start_period: 20s`).
- If you override `PORT` (for example `PORT=3000` in `../api/compose.platform.yaml`), configure your orchestrator readiness/liveness probes to target the overridden port.

## 4. Security Headers, CSP, and Reverse-Proxy Expectations

### Application-emitted headers

- **`next.config.ts` (`buildStaticSecurityHeaders`):**
  - `poweredByHeader: false`
  - `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; font-src 'self' data:; connect-src 'self' <NEXT_PUBLIC_API_BASE_URL origin>; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()`
  - `X-Robots-Tag: noindex, nofollow` on `/admin/:path*`
- **`proxy.ts` (`applyRuntimeSecurityHeaders`):**
  - Ensures fallback security headers and admin `X-Robots-Tag` on proxy-handled responses (such as 404s and redirects).
  - Emits `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` **only** when `NODE_ENV === 'production'` and the request is HTTPS (`isHttpsRequest`).

### Reverse-proxy / ingress requirements

1. **TLS termination & `X-Forwarded-Proto`:** Terminate TLS at the reverse proxy/load balancer and overwrite/set `X-Forwarded-Proto: https` (strip any client-supplied `X-Forwarded-Proto` at the edge) so `proxy.ts` emits HSTS accurately only on HTTPS traffic.
2. **Host & origin alignment:** Preserve the public `Host` header and ensure the Nest API `CORS_ORIGINS` includes the exact public Web origin (`SITE_URL`) so credentialed requests (`credentials: 'include'`) and HttpOnly session cookies work across `/login/`, `/practice/`, and `/admin/`.
3. **Cache behavior:** Article SSR (`getPublishedContent`) and catalog redirect checks (`getPublishedArticleRedirect`) fetch from the API with `cache: 'no-store'` (deduplicated per request with `React.cache`), so route moves take effect immediately with HTTP `308` permanent redirects without stale `200` caching inside Next.js.

## 5. Rollback Procedure

`stack-atlas-web` is stateless; all persistent user, submission, and published article state lives in the Nest API and PostgreSQL.

1. **Identify the previous known-good immutable image tag** from GHCR (`ghcr.io/tiecont/stack-atlas-web:<sha>` or `<semver>` — avoid rolling back using mutable `latest`).
2. **Verify environment compatibility:** Confirm whether the rollback target used the same build-time `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_BASE_PATH`, and `SITE_URL` values, and keep runtime `STACK_ATLAS_WEB_PLATFORM` and `API_BASE_URL` intact.
3. **Update the deployment image tag** on both `learner` and `admin` services/deployments (or the affected surface) and trigger a rolling restart.
4. **Verify post-rollback health:**
   - Check `/api/healthz/` returns `200 {"status":"ok"}`.
   - On `learner`: verify `/` returns `200`, `/practice/` loads, and `/admin/` returns `404`.
   - On `admin`: verify `/admin/` returns `200` with `X-Robots-Tag: noindex, nofollow`, and `/articles/` returns `404`.
   - Verify `Strict-Transport-Security` and `Content-Security-Policy` headers on an HTTPS response through the edge proxy.
