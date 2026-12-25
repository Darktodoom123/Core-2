# Infrastructure and CI Checklist

Review checklist for the Docker Compose stack, Nginx, Supervisor, Cloudflare R2/S3 and GitHub Actions. Replaces the old generic cloud checklist. Back to [SKILL.md](../SKILL.md). Background: `Docs/architecture/docker.md`, `Docs/architecture/deployment.md`, `Docs/runbooks/ci.md`.

Files in scope: `Dockerfile`, `apps/tracking/Dockerfile`, `docker-compose.yml`, `docker-compose.split.yml`, `infra/docker/` (`nginx.conf`, `supervisord*.conf`, `tracking-supervisord.conf`, `entrypoint.sh`, `test-entrypoint.sh`), `.github/workflows/`, `.github/actions/`, `.github/dependabot.yml`.

## 1. Images and build

- [ ] Every `FROM` (and compose `image:` for Postgres 16 / Redis 7) stays pinned by tag **and** `@sha256` digest; Dependabot (`docker` ecosystem) updates them.
- [ ] Multi-stage builds keep Composer, Node and dev dependencies out of the runtime stages (`runtime`, `tracking-runtime`).
- [ ] No `.env`, keys or `auth.json` copied into an image; build args carry no secrets.
- [ ] Containers that only run PHP drop to `www-data` (`USER www-data` in the test runner). In the Supervisor configs, every Artisan program (queue workers, Reverb, scheduler, telemetry consumer) sets `user=www-data`; only the `php-fpm` and `nginx` masters start as root to bind port 80 and drop their workers to `www-data`. Flag any new non-master program without `user=www-data`.

## 2. Compose topology and network exposure

- [ ] Only the app publishes a host port (`${PORT:-8000}:80`). `db`, `tracking-db` and `redis` stay on the internal network — no `ports:` added for them.
- [ ] Required secrets use the fail-closed form `${VAR:?Set VAR in .env}` (`APP_KEY`, `DB_PASSWORD`, `TRACKING_DB_PASSWORD`, `REDIS_PASSWORD`); no defaults for secrets.
- [ ] Redis runs with `--requirepass`; Tracking keeps its own database (`core2_ms_tracking`) and credentials, never the Operations DB user.
- [ ] `APP_DEBUG` defaults to `false` for both `app` and `tracking`; `APP_ENV` defaults to `production`.
- [ ] Health checks do not echo credentials; volumes for storage and Postgres are named volumes, not bind mounts of the checkout.

## 3. Nginx

- [ ] `server_tokens off` stays; security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`) are repeated in every `location` that sets its own `add_header` (location-level `add_header` replaces server-level).
- [ ] Dotfiles stay denied (`location ~ /\.(?!well-known).*`, kept before the static-asset block). Any `.php` under `public/` reaches PHP-FPM via `location ~ \.php$`, so nothing may write `.php` files into `public/`, and uploads are never stored under a public path.
- [ ] CSP stays in Laravel (`EnforceSecurityHeaders`, nonce-based), not hardcoded in Nginx.
- [ ] No `client_max_body_size` is set today (Nginx default applies); if one is added, keep it consistent with the PHP upload limits and `AttachmentFilePolicy`.

## 4. Runtime, workers and scheduler

- [ ] `entrypoint.sh` keeps `storage`, `bootstrap/cache` at `0770`/`0660` owned by `www-data`; no world-writable paths.
- [ ] Queue workers (`ai`, `reports`, `emergency`, default) run with timeouts; a queue that handles PII or GPT data does not log job payloads.
- [ ] Scheduled retention jobs stay registered in `apps/operations/bootstrap/app.php` (`location:prune`, attachment/export/GPT pruning, SOS coordinate pruning, idempotency-key pruning).
- [ ] Reverb is reachable only through the configured host; channel authorization lives in `apps/operations/routes/channels.php`.

## 5. Cloudflare R2 / S3

- [ ] Buckets are private; objects are fetched through authorized controllers or short-lived signed URLs, never public bucket URLs.
- [ ] `R2_*` / `AWS_*` keys are scoped to the one bucket with object read/write only, and exist only in the deployment environment (placeholders in `.env.example`).
- [ ] Uploads happen outside DB transactions with compensation on failure (see [laravel-web.md](laravel-web.md#12-file-uploads-cloudflare-r2--s3)).
- [ ] Lifecycle/retention on the bucket does not keep objects longer than the app's retention jobs.

## 6. GitHub Actions

- [ ] Workflow-level `permissions: contents: read`; jobs widen permissions only as needed (e.g. `packages: write` only in `publish-images.yml`).
- [ ] Third-party actions pinned by full commit SHA with a version comment (as in `ci.yml`).
- [ ] No `pull_request_target` running untrusted code with secrets; `secrets.EXPO_TOKEN` is used only in `mobile-update.yml`, `GITHUB_TOKEN` only for registry login.
- [ ] Values like `core2-ci-reverb-secret` / `core2-ci-tracking-service-secret` in `ci.yml` are CI-only fixtures; they must never be valid in a deployed environment (`SigningSecretValidator` rejects known placeholders).
- [ ] CI keeps `composer ... audit --locked` (both apps) and `npm audit --omit=dev --audit-level=high`.
- [ ] Untrusted inputs (`github.event.*` titles, branch names) are passed via `env:`, not interpolated into `run:` scripts (shell injection).

## 7. Secrets lifecycle

- [ ] `.env` files are gitignored in both apps; `git log -p -S <suspect>` shows no committed secret. If one is found: rotate first, then clean history.
- [ ] Signing secrets (`TRACKING_SERVICE_SECRET`, integration and outbox signing secrets) meet `SigningSecretValidator::DEFAULT_MIN_LENGTH` (today the tracking secret only has to pass the lower legacy floor: `LEGACY_TRACKING_MIN_LENGTH` in `HttpTrackingClient`, 16 characters in the tracking `ValidateServiceSignature`; flag new secrets that rely on it) and are distinct per environment.
- [ ] Rotation of `APP_KEY` is planned with encrypted-column and session impact in mind.
