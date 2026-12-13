# Changelog

All notable changes to `stack-atlas-web` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-13

### Added

- **Native Next.js 16 Application:** Standalone App Router runtime on Node.js 24 and React 19 with typed Git-authored catalog validation (`content/`), topic/path navigation, search (`/api/search/`), sitemap, and robots metadata.
- **Same-Image Dual Runtime Platforms:** Runtime `STACK_ATLAS_WEB_PLATFORM` (`learner` | `admin`) selection validated at startup (`instrumentation.ts`) and enforced at the request boundary (`proxy.ts`).
- **API-Backed Content & Admin Workspace:** Structured Content Document V1 renderer (`features/content-renderer`) and `/admin/content/` authoring workspace supporting list/filter, structured block editing, immutable revision appending, publishing, and archiving.
- **Dynamic Article Delivery & Redirects:** API-backed learner article rendering (`features/content/public-content.service.ts`) with HTTP `308` permanent redirects for moved canonical article routes (`GET /api/v1/content/catalog` + `safeRedirectTarget`), alongside static `legacy_urls` redirects in `next.config.ts`.
- **Go Practice Workspace (`/practice/`):** Interactive Go code submission editor (`features/submissions/`) with `Idempotency-Key` protection, live `QUEUED -> RUNNING -> PASSED/FAILED` polling, and RFC 9457 Problem Details error handling.
- **Account & Progress Flows:** Session-backed `/login/`, `/register/`, `/account/` routes and learning path progress tracking.
- **Production Hardening & Operations:** Static CSP and security headers in `next.config.ts`, runtime `Strict-Transport-Security` and admin `X-Robots-Tag: noindex, nofollow` in `proxy.ts`, repository hygiene verification (`scripts/verify-repo-hygiene.sh`), `Dockerfile` `HEALTHCHECK` on `/api/healthz/`, `API_BASE_URL` documentation in `.env.example`, and [production deployment runbook](docs/deployment/production-runbook.md).

### Fixed

- **Fresh Article Route Redirects:** Replaced cross-request `force-cache` (`revalidate: 60`) in `features/content/public-content.service.ts` with `cache: 'no-store'` and per-request `React.cache(...)` deduplication on `getPublishedContent`, preventing stale `200` responses from masking `308` redirects immediately after an article route move.
