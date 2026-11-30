# Docker operations

Last reviewed: 2026-10-14.

## Scope

This repository uses two production-style application images. The Operations
image runs Nginx, PHP-FPM, its queue workers, scheduler, and Reverb. The
Tracking image runs Nginx, PHP-FPM, its retention scheduler, and two Redis
telemetry consumers. Compose
supplies separate PostgreSQL 16 services for Operations and Tracking plus the
existing Redis 7 service. This topology supports local verification and is a
starting point for a proposed first deployment on
**HostForge Platform** ([https://hostforgeplatform.cloud/platform](https://hostforgeplatform.cloud/platform))
under domain **`alibaton-ph.com`** and subdomain **`core-2.alibaton-ph.com`**
(`https://core-2.alibaton-ph.com`). For production deployment details, see the
[Deployment & Hosting Guide](./deployment.md). The user confirmed the project is
undeployed. The [services architecture](services.md)
defines the broader service contract; this Compose topology implements its
Operations and Tracking runtime boundary for local verification.

## Prerequisites and setup

Use Docker Desktop with the Linux engine, Docker Compose v2, and BuildKit.
From the repository root:

```bash
cp .env.example .env
```

On Windows PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Set these values in the untracked `.env` before running Compose:

```dotenv
APP_ENV=production
APP_KEY=base64:<generated-application-key>
APP_DEBUG=false
APP_URL=http://localhost:8000
DB_CONNECTION=pgsql
DB_HOST=db
DB_PORT=5432
DB_DATABASE=core2
DB_USERNAME=core2
DB_PASSWORD=<local-only-password>
DB_SSLMODE=disable
REDIS_PASSWORD=<local-only-redis-password>
SESSION_SECURE_COOKIE=false
REVERB_APP_ID=core2-local
REVERB_APP_KEY=<public-browser-key>
REVERB_APP_SECRET=<server-only-secret>
REVERB_CLIENT_HOST=localhost
REVERB_CLIENT_PORT=8000
REVERB_CLIENT_SCHEME=http
# Public browser map configuration; rendered into <meta> tags at container
# runtime (VITE_MAP_* / VITE_STADIA_MAPS_API_KEY are still accepted as fallbacks).
MAP_PROVIDER=stadia
MAP_PLAN=starter
MAP_USE_CASE=commercial
MAP_STYLE_URL=
MAP_ATTRIBUTION=
MAP_STADIA_API_KEY=<public-browser-key>
RUN_MIGRATIONS=true
CACHE_CONFIG=true
TRACKING_SERVICE_DRIVER=http
TRACKING_SERVICE_URL=http://tracking
TRACKING_SERVICE_SECRET=<local-only-shared-secret>
TRACKING_APP_KEY=base64:<second-generated-application-key>
TRACKING_DB_DATABASE=core2_ms_tracking
TRACKING_DB_USERNAME=tracking
TRACKING_DB_PASSWORD=<tracking-local-only-password>
  ```

Generate `APP_KEY` with `php artisan key:generate --show` after the PHP
dependencies are installed, or with an approved local key-generation process.
Do not commit `.env`, place server-only credentials in build arguments, or add
generated secrets to the Dockerfile. The Operations OCI image compiles
environment-agnostic Vite assets with zero baked credentials or hostnames;
`APP_NAME`, `REVERB_CLIENT_*`, and `MAP_*` (with `VITE_*` fallbacks) are
rendered into HTML `<meta>` tags at runtime. Keep browser-facing Stadia keys
(`MAP_STADIA_API_KEY` / `VITE_STADIA_MAPS_API_KEY`) domain/referrer-restricted
in the provider dashboard and separate from server-side `STADIA_MAPS_API_KEY`.
`REVERB_APP_SECRET`, database credentials, and `APP_KEY` remain runtime-only.

For the bundled Operations service, keep `DB_HOST=db` and `REDIS_HOST=redis`.
Tracking uses `DB_HOST=tracking-db` and Redis for telemetry ingestion; its file
cache lives in its own storage volume. Operations publishes signed telemetry to
Redis with the default `TRACKING_SERVICE_DRIVER=stream`, or calls Tracking at
`http://tracking` with `TRACKING_SERVICE_DRIVER=http`. Both paths use the shared
`TRACKING_SERVICE_SECRET`. The server-side Reverb process runs inside `app` bound to `127.0.0.1:8080` so it
is reachable only through the container's Nginx `/app/` proxy on port `80` (not
published directly on host port `8080`). `APP_URL` and `REVERB_CLIENT_PORT`
must use the published HTTP host port (`PORT`, default `8000`). If `PORT`
changes, update `APP_URL` (Compose defaults `REVERB_CLIENT_PORT` to `PORT`).

Validate before starting the stack:

```bash
docker compose config --quiet
docker buildx build --check .
```

`config --quiet` is intentionally run with required values supplied but does
not print the resolved environment. The Dockerfile uses locked Composer and
npm dependencies, BuildKit cache mounts, and pinned official-image digests.
Dependabot updates Docker references weekly; review PHP, Alpine, PostgreSQL,
and Redis major-line changes separately. The runtime base also runs
`apk upgrade --no-cache`; release builds must refresh that stage rather than
reuse an older cached security update layer.

## Services, ports, and persistence

| Service | Purpose | Host endpoint | Compose endpoint |
| --- | --- | --- | --- |
| `app` | Nginx, PHP-FPM, queue, scheduler, Reverb (`/app/` proxied on `:80`) | `http://localhost:8000` | `app:80` |
| `tracking` | Nginx, PHP-FPM, retention scheduler, telemetry consumers | not published | `tracking:80` |
| `db` | Local PostgreSQL 16 | not published | `db:5432` |
| `tracking-db` | Isolated Tracking PostgreSQL 16 | not published | `tracking-db:5432` |
| `redis` | Redis 7 (`--requirepass` enabled) | not published | `redis:6379` |

Set `PORT` to change the published host port. The named
volumes are:

- `storage-data` for Laravel storage and logs;
- `postgres-data` for PostgreSQL data;
- `redis-data` for Redis data;
- `tracking-storage-data` for Tracking storage and its file-cache locks;
- `tracking-postgres-data` for Tracking PostgreSQL data.

With the default Compose project name, these are named
`core2_storage-data`, `core2_postgres-data`, and `core2_redis-data`; a custom
`-p` project name changes the prefix. `docker compose down` preserves these
volumes. Do not use `docker compose down --volumes` for this workflow: it
deletes the database, Redis, and Laravel storage data and is outside this
change.

For an external Operations PostgreSQL service, set `DB_HOST`, `DB_PORT`,
`DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, and `DB_SSLMODE` in `.env`. For an
external Tracking database, set the corresponding `TRACKING_DB_*` values. The
services use those values; they do not assume the database host is `localhost`.
The bundled database services remain available for local development and the
test profile. The concurrency profile is intended for a local Operations user
that can create the `core2_concurrency_test` database, or for an already
provisioned equivalent.

## Startup, permissions, and shutdown

The entrypoint requires `APP_KEY` and a supported `DB_CONNECTION`. Networked
database connections require the database host, database name, username, and
password. Reverb credentials are required when
`BROADCAST_CONNECTION=reverb`. Redis host/port are required when a Redis
cache, queue, or session driver is selected. Tracking requires
`TRACKING_SERVICE_SECRET` and `CACHE_STORE=file`; Operations requires the
Tracking URL and shared secret when `TRACKING_SERVICE_DRIVER=http`.

`RUN_MIGRATIONS` and `CACHE_CONFIG` accept only `true` or `false`. Migrations
default to enabled for the existing Compose behavior. Startup waits for the
configured database with `DB_WAIT_TIMEOUT_SECONDS`, then bounds the migration
command with `MIGRATION_TIMEOUT_SECONDS`. In production mode, configuration and
route caching defaults to enabled. Operations also caches compiled views;
Tracking intentionally skips view caching. Set either flag to `false` deliberately
when an external deployment process owns that step.

The named storage volume is initialized by the root entrypoint because Docker
creates an empty named volume with root ownership. It is then owned by
`www-data` with `0770` directories and `0660` files. No `chmod 777` is used.
Supervisor remains root only to prepare that volume and bind Nginx to port 80.
Nginx workers use `www-data`; the official PHP-FPM pool uses `www-data` for
workers; scheduler, Reverb, and the dedicated queue worker pools are
explicitly configured as `www-data`. Supervisor (`infra/docker/supervisord.conf`) isolates Operations background workloads into
four dedicated worker pools to prevent starvation:

- `queue-worker-emergency`: Dedicated Emergency SOS responder notifications, push alerts, and escalation sweeps
  (`php artisan queue:work --queue=emergency --sleep=1 --tries=3 --timeout=60 --max-time=3600`, `stopwaitsecs=30`).
- `queue-worker-operational`: Core operational dispatch transitions, resource
  assignments, dispatch outbox delivery, and notifications (`php artisan queue:work --queue=high,default --sleep=3 --tries=3 --max-time=3600`, `stopwaitsecs=30`).
- `queue-worker-ai`: Internal GPT recommendations and proactive advisory sweeps
  (`php artisan queue:work --queue=ai --timeout=120 --tries=3 --sleep=3 --max-time=3600`, `stopwaitsecs=120`).
- `queue-worker-reports`: Long-running CSV and mPDF compliance exports
  (`php artisan queue:work --queue=reports --timeout=360 --tries=2 --sleep=3 --max-time=3600`, `stopwaitsecs=360`).

### Single-image multi-container runtime split (`docker-compose.split.yml`)

The Operations `runtime` image supports `CORE2_RUNTIME_ROLE` (`all` default, `web`,
`worker-ops`, `worker-heavy`, `worker-emergency`, `worker-ai`, `worker-reports`,
`scheduler`) so production hosts can isolate HTTP/Reverb, workers, and the scheduler
across separate containers from the exact same image without duplicating codebases:

```bash
docker compose -f docker-compose.yml -f docker-compose.split.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.split.yml up -d
```

Worker and scheduler containers run with `RUN_MIGRATIONS=false` and connect to the
web container's Reverb endpoint via `WORKER_REVERB_HOST` (default `app`). Optional
read-replica routing is enabled by setting comma-separated hosts in `DB_READ_HOST`.
For CI-built multi-service container images (bypassing single-target git builders
such as HostForge), `.github/workflows/publish-images.yml` builds and tags both
`operations` (`target: runtime`) and `tracking` (`target: tracking-runtime`) images
to GHCR (`ghcr.io/<owner>/<repo>-operations` and `ghcr.io/<owner>/<repo>-tracking`).

Supervisor program groups receive termination signals so `docker compose down`
can stop the long-running workers cleanly. Operations has a 390-second Compose
shutdown grace period to accommodate the report worker's 360-second timeout.
Both runtime images include their own `/up` health check, so health reporting
also works when they run outside Compose. `/ready` additionally checks database
connectivity and migration readiness.

After startup, check liveness, migrated readiness, and recent application
output with:

```bash
docker compose ps
docker compose logs --tail=100 app
curl --fail http://127.0.0.1:8000/up
curl --fail http://127.0.0.1:8000/ready
docker compose exec tracking curl --fail http://127.0.0.1/up
docker compose exec tracking curl --fail http://127.0.0.1/ready
```

In PowerShell, the health request is:

```powershell
Invoke-WebRequest http://localhost:8000/up
Invoke-WebRequest http://localhost:8000/ready
```

For local-only seed data, run the command as the application user and review
the seeders before using it against shared data:

```bash
docker compose exec --user www-data app php artisan db:seed
```

Changes to `VITE_*` values require an image rebuild because Compose forwards the
configured values to the frontend build stage and Vite compiles them into the
browser bundle. This includes the map provider, plan, use case, style URL,
attribution, and Stadia browser key. Runtime-only environment changes require
recreating the app container:

```bash
docker compose up -d --build
docker compose up -d --force-recreate app
docker compose up -d --force-recreate tracking
```

## Concurrency test profile

The test target installs the locked development Composer dependencies without
application scripts before source is copied, then packages the source and
test-entrypoint into a self-contained image. It does not mount the host
working tree or use a host `vendor/` directory.

```bash
docker compose up -d --build
docker compose --profile test run --build --rm test
```

The test entrypoint waits for PostgreSQL, creates
`core2_concurrency_test` when needed, recreates that dedicated disposable
schema with `migrate:fresh`, and then executes the R6 file before the R3 file
from `phpunit.concurrency.xml`. R3 uses Laravel's migration-managed cleanup,
so this explicit order keeps R6's pre-migrated schema available. The R6 test
fixture uses pickup for its direct checkout race; delivery rentals still
require the normal dispatch handoff in application behavior. The test profile
uses a disposable test key and the Compose database credentials; no production
credentials are required in the image. Do not point this profile at a shared
or production database.

## CI and verification

The Docker lane in `.github/workflows/ci.yml` checks the Dockerfile, runs quiet Compose
validation with dummy non-secret values, builds both the production and test
targets with official Docker Buildx actions, extracts the final production
bundle, verifies all six public map values are present, rejects the private
Reverb secret if it appears, and runs a bounded health/`/up` smoke check plus
the concurrency profile. Its cleanup removes the CI stack's disposable volumes.
Local stacks with data to retain should use `docker compose down` without
`--volumes`.

For local image review after a successful build, confirm that the final image
does not contain a project `.env` or world-writable paths. The final stage
copies only application runtime paths, `vendor/`, and built assets; build-only
Composer/npm layers are not copied into it. Also run:

```bash
git diff --check
docker compose config --quiet
docker compose ps
curl --fail http://127.0.0.1:8000/up
```

If Docker Desktop's Linux engine is unavailable, static Dockerfile checks,
Compose validation, documentation, and repository checks can still run. Image
builds, container health, `/up`, the profile test, and image filesystem
inspection remain daemon-dependent and must be reported as blocked rather than
claimed as passed.

The isolated service boundary check is `npm run test:integration:services`. It
creates a unique project and generated env file with explicit Operations and
Tracking database hosts, exercises the mobile-to-Operations-to-Tracking HTTP
path, and removes only that unique project's disposable test volumes on
completion. Its runtime result is daemon-dependent. Set `CORE2_APP_IMAGE` and
`CORE2_TRACKING_IMAGE` together with `CORE2_INTEGRATION_NO_BUILD=true` to verify
already-built release images without replacing them with a new build.

## Publishing private images to Docker Hub

Keep Operations and Tracking as separate images. A single private repository
can contain both images under `operations-<release>` and `tracking-<release>`
tags, which also fits Docker Personal's one-private-repository limit. Create
the repository with private visibility before pushing; verify that visibility
explicitly rather than relying on a namespace's default.

Authenticate with `docker login`. Docker's browser device flow avoids placing
an access token in shell history. Build, audit, and exercise both images before
uploading them. For a fresh OS security update layer, pass
`--no-cache-filter php-runtime-base` to `docker buildx build`. Public frontend
settings must be supplied as build arguments and match the eventual runtime
Reverb key, host, ports, and map configuration.

After validation, tag and push the tested local images. In PowerShell:

```powershell
$hubRepository = '<namespace>/core2'
$release = '<release>'
docker tag "core2/operations:$release" "${hubRepository}:operations-$release"
docker tag "core2/tracking:$release" "${hubRepository}:tracking-$release"
docker push "${hubRepository}:operations-$release"
docker push "${hubRepository}:tracking-$release"
docker buildx imagetools inspect "${hubRepository}:operations-$release"
docker buildx imagetools inspect "${hubRepository}:tracking-$release"
```

Record the published digests alongside test and vulnerability scan results.
Use version tags or digests for deployment. In the target machine's untracked
`.env`, set `CORE2_APP_IMAGE` and `CORE2_TRACKING_IMAGE` to those published
references, supply runtime secrets, and then run:

```bash
docker compose config --quiet
docker compose pull app tracking
docker compose up -d --no-build
docker compose ps
```

Only the application images are uploaded. PostgreSQL and Redis use their
upstream images; databases, uploaded files, `.env`, and named-volume data are
not part of a release. A successful private image upload is not a production
deployment or a clean security audit: retain unresolved scanner findings and
check external email, object storage, maps, and AI integrations separately.

## Troubleshooting

- If Compose stops before creating containers, run `docker compose config
  --quiet` and check all required `.env` values.
- If `app` exits during startup, inspect `docker compose logs app`; migration
  failures and missing Reverb/database variables are intentional fail-fast
  conditions.
- If a host port is already in use, set `PORT` and
  update the matching public URL variables in `.env`.
- If the browser cannot connect to Reverb, rebuild after changing the public
  `REVERB_APP_KEY`/`VITE_REVERB_*` values and verify the host `PORT`.
- If the browser uses stale frontend settings, rebuild the `app` image after
  changing any `VITE_*` value. The CI-equivalent bundle check is:

  ```bash
  node scripts/verify-frontend-build.cjs apps/operations/public/build
  # Or via npm script:
  npm run verify:frontend-build
  ```

  when the six `VITE_*` values are set in the current shell.
- If ports are busy, set `PORT`; fixed
  `container_name` values are intentionally not used, so Compose project
  names and scaling remain available.
- If local data must be retained, stop with `docker compose down` and do not
  remove the named volumes.
