# Stack Atlas

Engineering knowledge, from code to infrastructure.

Stack Atlas Web is a native Next.js application backed by a versioned
engineering knowledge catalog. TypeScript loads and validates Git-authored YAML
and HTML fragments; the App Router renders public content with React Server
Components and serves the authentication UI that integrates with the Nest API.

The current library has 346 canonical articles. Golang Backend Engineering
contains 341 lessons across 24 modules. Kubernetes Engineer has six Foundations
lessons and reuses a shared Kubernetes article.

## Local development

Requirements: Node.js 24 and npm. Docker is optional for local Web containers.
Kubernetes lab checks additionally require Go, Docker, kind, and kubectl; their
manifest validator uses the same Node toolchain.

```sh
npm ci
cp .env.example .env
npm run dev
```

The app starts at `http://localhost:3001`. Next.js reads catalog taxonomy, learning paths,
and lab guides from `content/`, while published learner articles (`app/articles/[domain]/[slug]/page.tsx`),
article search (`/api/search/`), dynamic canonical article redirects, account routes,
and Go code submissions (`/practice/`) integrate with the Nest API (`API_BASE_URL` for
server-side SSR/route handlers; `NEXT_PUBLIC_API_BASE_URL` for browser requests).

`STACK_ATLAS_WEB_PLATFORM` selects the request-time page surface in the same
standalone image: `learner` serves the public catalog, `/practice/`, and account routes,
while `admin` serves `/admin/` (the API-backed structured Content Document V1 authoring,
revision, and publishing workspace) and shared account routes. Development defaults to
`learner` when the setting is omitted; production requires an explicit `learner` or
`admin` value (validated at startup in `instrumentation.ts`). Platform selection controls
route availability at the server boundary (`proxy.ts`), while API permissions own
authoring authorization. For local Docker use, set `STACK_ATLAS_WEB_PLATFORM=admin`
in `.env` to run that surface from the same image.

Web presents learning content and lab guides. Engine executes future remote
labs. Web does not create namespaces, run `kubectl` for learners, own sandbox
lifecycle, or store lab session state; see the [lab runtime ownership
note](docs/architecture/lab-runtime-ownership.md).

## Validate and build

```sh
npm run content:validate
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
npm run start
```

The production app needs a Node-capable host because App Router pages, search,
and native redirects run in Next.js. GitHub Pages cannot host this runtime; its
old deployment workflow was removed. Set `SITE_URL` and
`NEXT_PUBLIC_BASE_PATH` at build time when deploying under a path prefix.

## Practice workspace, redirects, and security headers

- **Go Practice Workspace (`/practice/`):** Learners can edit starter Go files, submit
  solutions with an `Idempotency-Key`, and poll live execution transitions
  (`QUEUED -> RUNNING -> PASSED`/`FAILED`/terminal error states) via `lib/api/client.ts`
  with RFC 9457 Problem Details error handling.
- **Canonical redirects:** Static legacy lesson aliases and historical season indexes
  from `content/` are compiled into `next.config.ts` `redirects()`. Dynamic API-owned
  article route moves are resolved at request time from `GET /api/v1/content/catalog`
  in `features/content/public-content.service.ts` (`cache: 'no-store'` with React
  `cache(...)` per-request deduplication) and validated through `safeRedirectTarget`
  before issuing HTTP `308` permanent redirects.
- **Security headers:** `next.config.ts` disables `X-Powered-By` and sets static
  `Content-Security-Policy` (scoping `connect-src` to `'self'` and the configured
  `NEXT_PUBLIC_API_BASE_URL` origin), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and
  `X-Robots-Tag: noindex, nofollow` on `/admin/:path*`. `proxy.ts` enforces platform
  route boundaries, applies fallback security headers, and emits
  `Strict-Transport-Security` when running in production over HTTPS
  (`X-Forwarded-Proto: https`).

## Running the three repositories together

The standalone local ports are deliberately separate: Next Web uses `3001`, Nest API
uses `3000`, and PostgreSQL uses `5432`. You can run each service from its own
repository or run the full integrated stack (PostgreSQL 16, Redpanda, `stack-atlas-api`,
`stack-atlas-engine`, and `stack-atlas-web`) via the 3-repo compose topology in
`../api/compose.platform.yaml`:

```sh
ENGINE_CONTEXT=../engine WEB_CONTEXT=../web docker compose -f ../api/compose.platform.yaml up -d --build
```

In containerized topologies, set `NEXT_PUBLIC_API_BASE_URL` at build time to the
browser-reachable API origin and `API_BASE_URL` at runtime to the server-side API URL
(for example `http://api:3000/api/v1/` inside the compose network).

See the [production runbook](docs/deployment/production-runbook.md) for deployment
and operations details, and the [parallel development plan](docs/architecture/parallel-development.md)
for repository ownership boundaries.

To check the Web-to-API HTTP contract while both are running:

```sh
API_BASE_URL=http://localhost:3000/api/v1/ make test-api-integration
```

## Tests and audits

```sh
npm test
npm run test:e2e
npm run audit:content
docker compose config
docker compose up --build
make test-kubernetes
make test-databases
```

`docker compose up --build` runs the production-style standalone image on port 3001. Configure build-time API URL, public base path, and site origin, plus the
runtime `STACK_ATLAS_WEB_PLATFORM` and host port, in `.env` before starting
Compose. Changing platforms does not require another image build. The Dockerfile
also has a `development` target for container-based Next.js development.

The Kubernetes lab uses a disposable kind cluster. Its separate workflow runs
the TypeScript manifest validator, Go demo tests, context safety checks, and a
kind smoke test. `make test-databases` is reserved for the Database Engineering
phase after the Repository V2 gate.

## Repository map

```text
content/                 YAML metadata and article folders
app/                     Next.js App Router pages, metadata and route handlers
components/              Shared site chrome
features/                Auth, content, progress and search UI/state
lib/content/             Typed catalog, validation, search and redirects
lib/api/                 API client and Problem Details handling
scripts/                 Content validation, audits and lab CI helpers
e2e/                     Playwright browser regressions
tests/                   Node and Kubernetes regressions
labs/                    Runnable learning labs
examples/                Example applications
docs/                    Architecture, migration and audit records
```

Canonical articles own their public URLs. Historical lesson aliases live in
each article's `legacy_urls` metadata; `next.config.ts` derives permanent
redirects for those aliases and historical season indexes.

See [CONTRIBUTING.md](CONTRIBUTING.md) for content authoring,
[docs/architecture/build-pipeline.md](docs/architecture/build-pipeline.md) for
the content and rendering model, [docs/deployment/production-runbook.md](docs/deployment/production-runbook.md)
for production runtime operations, and [CHANGELOG.md](CHANGELOG.md) for release history.

## Philosophy

Understand systems, not just APIs. Learn the mental model, follow data and
failure paths, and connect code to the infrastructure that runs it.

## License

See [LICENSE](LICENSE).
