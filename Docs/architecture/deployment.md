# Deployment & Hosting Architecture

**Last updated:** 2026-12-17
**Target Environment:** HostForge Platform  
**Platform URL:** [https://hostforgeplatform.cloud/platform](https://hostforgeplatform.cloud/platform)  
**Apex Domain:** `alibaton-ph.com`  
**Core-2 Subdomain:** `core-2.alibaton-ph.com`  
**Tracking Subdomain:** `core-2-tracking.alibaton-ph.com`  

**Deployment status (2026-12-01):** Core-2 is live on HostForge as a verified **two-service microservice deployment**:
- **Operations (`Core-2`)** serves `https://core-2.alibaton-ph.com`, backed by `core2-postgres`, `core2-redis`, and isolated public/private Cloudflare R2 buckets. It runs with `TRACKING_SERVICE_DRIVER=http` (`TRACKING_SERVICE_URL=https://core-2-tracking.alibaton-ph.com`, `TRACKING_ALLOW_INGEST_FALLBACK=false`, `TRACKING_ALLOW_READ_FALLBACK=false`), `SOS_ENABLED=true` (`SOS_ESCALATION_DRIVER=log`), and Stadia Maps Free (`MAP_PROVIDER=stadia`, `MAP_PLAN=free`, `MAP_USE_CASE=academic` via Domain Auth with no browser API key, and `GEOCODING_PROVIDERS=photon,bigdatacloud`).
- **Tracking (`Core-2-Tracking`)** runs as a separate HostForge application at `https://core-2-tracking.alibaton-ph.com`, built from `apps/tracking/Dockerfile` (`Root directory: apps/tracking`, `Dockerfile path: Dockerfile`) backed by its own isolated PostgreSQL 16 database (`core2-tracking-postgres`). Operations communicates with Tracking over TLS HTTPS signed with HMAC-SHA256 (`ValidateServiceSignature`, `TRACKING_ALLOWED_SERVICES=operations`). See [HostForge application settings](#hostforge-application-settings) for the verified Build Configuration values.

---

## 1. Overview & Domain Topology

Core Transaction 2 (Core-2) is the operational dispatch, fleet, crane/equipment, and workforce assignment engine for Alibaton, deployed on **HostForge Platform** under the `alibaton-ph.com` corporate hierarchy.

```
alibaton-ph.com (Apex Domain)
├── core-2.alibaton-ph.com (Core-2 Web Workspace & BFF API - HostForge Platform)
├── core-2-tracking.alibaton-ph.com (Core-2 Tracking Microservice - HMAC-only internal API)
└── [Future Core-1 / Corporate Services]
```

### Host & Endpoint Directory

| Service / Interface | Public URL | Description |
| :--- | :--- | :--- |
| **HostForge Management** | [https://hostforgeplatform.cloud/platform](https://hostforgeplatform.cloud/platform) | Cloud hosting control panel, container orchestration, and runtime management. |
| **Core-2 Web Workspace** | `https://core-2.alibaton-ph.com` | Authenticated Inertia 3 / React 19 operational workspace. |
| **Core-2 Mobile API** | `https://core-2.alibaton-ph.com/api/v1` | Sanctum bearer-token REST API for React Native / Expo field workers. |
| **Laravel Reverb (WebSockets)** | `wss://core-2.alibaton-ph.com/app` | Real-time workspace telemetry, GPS vehicle tracking, and notifications (reverse-proxied over TLS port 443). |
| **Operations Health Routes** | `https://core-2.alibaton-ph.com/up`<br>`https://core-2.alibaton-ph.com/ready` | Configured Laravel health routes: `/up` (process liveness) and `/ready` (migrated database and cache readiness). |
| **Tracking Health Routes** | `https://core-2-tracking.alibaton-ph.com/up`<br>`https://core-2-tracking.alibaton-ph.com/ready` | Tracking microservice health endpoints (`/internal/v1/*` requires HMAC-SHA256 service signatures; `/` returns `404`). |

---

## 2. Platform & Hosting Architecture (HostForge)

The application is deployed as a two-service containerized architecture orchestrated via Docker Compose:

### Compute & Service Topology
- **Operations Container (`Core-2`)**: Production container running Alpine Linux, Nginx, PHP 8.4 FPM, Laravel Reverb WebSocket server on port 8080, scheduler daemon, and dedicated queue worker pools (`operational`, `emergency`, `ai`, `reports`) supervised via `supervisord`.
- **Tracking Container (`Core-2-Tracking`)**: Production container running Alpine Linux, Nginx, PHP 8.4 FPM, `tracking:consume-telemetry` workers, and coordinate retention scheduler daemon (`location:prune`). Serves `/internal/v1/` ingestion and query endpoints protected by HMAC-SHA256 signature validation (`ValidateServiceSignature`).
- **Operations Database (`core2-postgres`)**: Managed PostgreSQL 16 database on internal port 5432.
- **Tracking Database (`core2-tracking-postgres`)**: Isolated PostgreSQL 16 database (`core2_ms_tracking` / `core2_tracking_production`) with monthly partitioning for append-only location samples.
- **In-Memory Cache / Key-Value Store (`core2-redis`)**: Redis 7 instance for distributed sessions, atomic rate limiting, queues, and real-time pub/sub brokering for Operations.
- **Edge Reverse Proxy & SSL/TLS**: HostForge ingress edge terminates TLS with automated Let's Encrypt certificates for `core-2.alibaton-ph.com` and `core-2-tracking.alibaton-ph.com`, proxying HTTPS traffic to each container's port 80. Operations Nginx proxies Reverb's WebSocket path (`/app/`) to Reverb on `127.0.0.1:8080`. On HostForge (which has no app-to-app private DNS), Operations calls `https://core-2-tracking.alibaton-ph.com` over TLS HTTPS (`TRACKING_SERVICE_DRIVER=http`) with strict HMAC-SHA256 signing; unsigned requests to Tracking are rejected with `401`/`403` and `/` returns `404`. In local/self-hosted Docker Compose, Operations can instead use private container DNS (`http://tracking`) or Redis Streams (`TRACKING_SERVICE_DRIVER=stream`).

```mermaid
flowchart TD
    Client[Web Browser / Field Mobile App] -->|HTTPS / WSS| Edge[HostForge Ingress Edge\ncore-2.alibaton-ph.com]
    
    subgraph HostForge Platform Environment
        Edge -->|HTTP :80| NginxOps[Nginx - Operations]
        NginxOps -->|/app/ WS 127.0.0.1:8080| Reverb[Laravel Reverb Server]

        NginxOps -->|FastCGI| FPMOps[PHP-FPM Workers]
        FPMOps --> AppOps[Laravel 13 Operations BFF]

        AppOps --> QueueOps[Dedicated Queue Workers\noperational | emergency | ai | reports]
        AppOps --> SchedOps[Operations Scheduler]

        AppOps --> DBOps[(PostgreSQL 16 - Operations\ncore2-postgres)]
        AppOps --> Redis[(Redis 7 Cache / Queues)]

        AppOps -->|HMAC-SHA256 HTTPS\nhttps://core-2-tracking.alibaton-ph.com| EdgeTrack[HostForge Ingress Edge\ncore-2-tracking.alibaton-ph.com]
        EdgeTrack -->|HTTP :80| NginxTrack[Nginx - Tracking]
        NginxTrack -->|FastCGI| FPMTrack[PHP-FPM Tracking]
        FPMTrack --> AppTrack[Laravel 13 Tracking Microservice]
        AppTrack --> SchedTrack[Retention Scheduler\nlocation:prune]
        AppTrack --> DBTrack[(PostgreSQL 16 - Tracking\ncore2-tracking-postgres)]
    end
```

---

## 3. Production Environment Configuration

Configure the following environment variables within the HostForge platform management dashboard:

### Operations Environment Variables
```dotenv
# Application Configuration
APP_NAME="Alibaton Core-2"
APP_ENV=production
APP_DEBUG=false
APP_KEY=base64:<32-byte-base64-generated-key>
APP_URL=https://core-2.alibaton-ph.com

# Session & Security
SESSION_DRIVER=redis
SESSION_LIFETIME=30
SESSION_ENCRYPT=true
# Production HTTPS session cookies automatically use the `__Host-` prefix when
# SESSION_DOMAIN is unset (host-only), or the `__Secure-` prefix when a shared
# SESSION_DOMAIN (such as `.alibaton-ph.com`) is configured.
SESSION_DOMAIN=.alibaton-ph.com
SESSION_SECURE_COOKIE=true
SANCTUM_STATEFUL_DOMAINS=core-2.alibaton-ph.com
CORS_ALLOWED_ORIGINS=https://core-2.alibaton-ph.com
# Set explicitly to your ingress/load-balancer CIDR(s), plus Cloudflare IP ranges
# if Cloudflare fronts HostForge (defaults to [] — never use "*").
# X-Forwarded-Host is explicitly excluded in bootstrap/app.php to prevent host poisoning.
TRUSTED_PROXIES=<ingress-proxy-cidr>,<cloudflare-ips-v4-and-v6>

# Operations Database Connection (PostgreSQL)
DB_CONNECTION=pgsql
DB_HOST=<production-db-host>
DB_PORT=5432
DB_DATABASE=core2_production
DB_USERNAME=<production-db-user>
DB_PASSWORD=<strong-db-password>
# HostForge's managed PostgreSQL does not offer SSL on its internal network;
# "require" fails with "server does not support SSL". Use "require" on hosts that support it.
DB_SSLMODE=prefer

# Redis Cache & Queue (HostForge Redis authenticates with a password only;
# do not set REDIS_USERNAME or a REDIS_URL)
REDIS_CLIENT=phpredis
REDIS_HOST=<production-redis-host>
REDIS_PORT=6379
REDIS_PASSWORD=<strong-redis-password>
CACHE_STORE=redis
QUEUE_CONNECTION=redis

# Laravel Reverb. The server publishes to the Reverb process in the same
# container; browsers connect through the public HTTPS port, and Nginx proxies
# /app/ to Reverb. The page renders these browser settings at runtime, so they
# do not need to be compiled into the Vite assets.
# REVERB_ALLOWED_ORIGINS restricts WebSocket upgrade origins (comma-separated
# origins or hostnames); defaults to CORS_ALLOWED_ORIGINS, then APP_URL, and
# rejects wildcards (*).
BROADCAST_CONNECTION=reverb
REVERB_APP_ID=core2-prod
REVERB_APP_KEY=<public-reverb-key>
REVERB_APP_SECRET=<server-only-secret>
REVERB_HOST=127.0.0.1
REVERB_PORT=8080
REVERB_SCHEME=http
REVERB_CLIENT_PORT=443
REVERB_CLIENT_SCHEME=https
REVERB_ALLOWED_ORIGINS=https://core-2.alibaton-ph.com

# MapLibre GIS Browser Credentials (rendered into <meta> tags at runtime, like
# Reverb; no image rebuild needed. MAP_* takes precedence, with backwards-
# compatible fallback to VITE_MAP_* / VITE_STADIA_MAPS_API_KEY. Never falls
# back to server-side STADIA_MAPS_API_KEY.)
# With Stadia Domain Authentication (*.alibaton-ph.com) and academic/capstone
# usage, omit MAP_STADIA_API_KEY and set MAP_PLAN=free + MAP_USE_CASE=academic
# plus GEOCODING_PROVIDERS=photon,bigdatacloud.
MAP_PROVIDER=stadia
MAP_PLAN=free
MAP_USE_CASE=academic
GEOCODING_PROVIDERS=photon,bigdatacloud
GEOCODING_SEARCH_COUNTRY=PH
# Server-only Stadia property key (never rendered to browser HTML)
STADIA_MAPS_API_KEY=<server-only-stadia-geocoding-key>

# Field Emergency SOS (log escalation driver for capstone; switch to webhook when configured)
SOS_ENABLED=true
SOS_ESCALATION_DRIVER=log
SOS_ACK_DEADLINE_SECONDS=180
SOS_MOBILE_FRESHNESS_SECONDS=900
SOS_QUEUE=emergency
SOS_COORDINATE_RETENTION_DAYS=30
SOS_SWEEP_BATCH_SIZE=100

# Cloudflare R2: use separate physical buckets
R2_ACCESS_KEY_ID=<server-only-r2-access-key>
R2_SECRET_ACCESS_KEY=<server-only-r2-secret>
R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
R2_PUBLIC_BUCKET=<public-media-bucket>
R2_PUBLIC_URL=https://<public-media-domain>
R2_PRIVATE_BUCKET=<different-private-documents-bucket>
DVIR_PHOTO_DISK=r2
ATTACHMENTS_DISK=r2-private
PROTECTED_DOCUMENTS_DISK=r2-private

# Telemetry Ingestion & Tracking Microservice Integration
# HostForge production uses 'http' over HMAC-signed TLS HTTPS (no app-to-app private DNS).
# Self-hosted Docker Compose may optionally use 'stream' (Redis Streams) or 'http://tracking'.
TRACKING_SERVICE_DRIVER=http
TRACKING_SERVICE_URL=https://core-2-tracking.alibaton-ph.com
TRACKING_SERVICE_SECRET=<strong-random-at-least-16-char-shared-secret>
TRACKING_SERVICE_TIMEOUT=5.0
TRACKING_SERVICE_CONNECT_TIMEOUT=3.0
# Strictly set false in production to eliminate split-brain dual authoritative writes
TRACKING_ALLOW_INGEST_FALLBACK=false
# Strictly set false in production (enforced) so outages hide positions instead of serving stale operations rows;
# location history exports fail rather than produce an incomplete audit trail
TRACKING_ALLOW_READ_FALLBACK=false

# Redis Stream Telemetry Settings (used only when TRACKING_SERVICE_DRIVER=stream in Compose/private VPC)
TRACKING_STREAM_KEY=telemetry.gps.v1
TRACKING_STREAM_GROUP=tracking-ingest-workers
TRACKING_DLQ_STREAM_KEY=telemetry.gps.dlq
TRACKING_STREAM_MAXLEN=100000

# Tracking Microservice Read Replica Configuration (apps/tracking/.env)
# DB_HOST routes all ingestion writes and command receipts to primary
# DB_READ_HOST routes high-frequency fleet dispatch map queries to read replicas
TRACKING_DB_HOST=<tracking-primary-db-host>
TRACKING_DB_READ_HOST=<tracking-replica-db-host-1>,<tracking-replica-db-host-2>
TRACKING_DB_PORT=5432
TRACKING_DB_DATABASE=core2_ms_tracking

# Push Notifications Configuration (Milestone 4)
PUSH_NOTIFICATIONS_ENABLED=true
PUSH_PROVIDER=expo
EXPO_PUSH_URL=https://exp.host/--/api/v2/push/send
EXPO_PUSH_RECEIPTS_URL=https://exp.host/--/api/v2/push/getReceipts
# Required only if "Enhanced Push Security" is enabled on the EAS Dashboard
EXPO_PUSH_ACCESS_TOKEN=<eas-personal-access-token-or-empty>
PUSH_TIMEOUT_SECONDS=5.0
PUSH_QUEUE=default

# Deployment Lifecycle Flags (HostForge runs migrations via the Release Command, not entrypoint)
RUN_MIGRATIONS=false
CACHE_CONFIG=true
```

### HostForge Application Settings

These Build Configuration values are verified live on HostForge for both applications:

| Setting | Value | Why |
| :--- | :--- | :--- |
| Operations Dockerfile (`Core-2`) | `Dockerfile` at the repository root (`Root directory` empty) | Builds the Operations `runtime` stage (Nginx, PHP-FPM, Reverb, scheduler, and queue workers). |
| Tracking Dockerfile (`Core-2-Tracking`) | `Root directory: apps/tracking`, `Build context` empty (defaults to root directory), `Dockerfile path: Dockerfile` | Builds the self-contained `apps/tracking/Dockerfile` (`tracking-runtime` stage: Nginx, PHP-FPM, 2× `tracking:consume-telemetry` workers, and daily `location:prune` scheduler) without pulling Node/Vite or Operations code. Prebuilt GHCR images (`ghcr.io/darktodoom123/core-2-operations` and `ghcr.io/darktodoom123/core-2-tracking`) remain available via `.github/workflows/publish-images.yml` for multi-target Compose hosts. |
| Tracking URL (`TRACKING_SERVICE_URL`) | `https://core-2-tracking.alibaton-ph.com` | HostForge publishes `*.internal` DNS names for managed databases (`core2-postgres`, `core2-tracking-postgres`, `core2-redis`) but not for app-to-app container hostnames. Operations calls Tracking over TLS HTTPS with strict HMAC-SHA256 request signing (`ValidateServiceSignature`) and `TRACKING_SERVICE_DRIVER=http` (`TRACKING_ALLOW_INGEST_FALLBACK=false`, `TRACKING_ALLOW_READ_FALLBACK=false`). |
| Runtime split (optional) | `CORE2_RUNTIME_ROLE` | Defaults to `all` (single container). Set `web`, `worker-ops`, `worker-heavy`, `worker-emergency`, `worker-ai`, `worker-reports`, or `scheduler` (with `RUN_MIGRATIONS=false` on non-web containers) to split Operations roles from one image without extracting extra microservices. Set optional `DB_READ_HOST` for read-replica offload. |
| Runtime / Framework | `docker` / `custom` | Stops framework auto-detection from replacing the start command. |
| Start command | empty (or `/usr/bin/supervisord -c /etc/supervisor/conf.d/supervisord.conf`) | The image's own `ENTRYPOINT` (`/usr/local/bin/docker-entrypoint.sh`) and `CMD` are used once. If HostForge ignores clearing an existing value to empty, set CMD-only `/usr/bin/supervisord -c /etc/supervisor/conf.d/supervisord.conf` (never prefix with `docker-entrypoint.sh`, which runs it twice). |
| Port / Health check path | `80` / `/up` | `/up` does not touch the database. |
| Release command | `su-exec www-data php artisan migrate --force --no-interaction` | Runs after the health check and before traffic switches; a failure keeps the previous release live. |
| `RUN_MIGRATIONS` (env) | `false` | Migrations in the entrypoint delay Nginx past HostForge's ~30 s health check window. |
| `CACHE_STORE` on Tracking | `file` | Enforced by `apps/tracking/docker/entrypoint.sh` so scheduler overlap locks stay independent of Redis. |
| Auto deploy / Build cache | on / on | Pushes to `main` deploy through the GitHub push webhook registered under Source Control → Webhooks; without that webhook, auto deploy never fires. |

Managed databases are reached on their standard internal ports (`5432`, `6379`) with `DB_SSLMODE=prefer`; the ports shown on the Databases page are external mappings. Note that `apps/tracking/config/database.php` defaults `DB_SSLMODE` to `require` in production, so `DB_SSLMODE=prefer` must be set explicitly on `Core-2-Tracking` for HostForge internal PostgreSQL connections.

### Restarting Queue Workers After a Change

Queue workers (`emergency`, `operational`, `ai`, `reports`) are long-running processes. They keep the code and configuration they started with, so a change to AI advice does not take effect until the `ai` worker restarts.

| Change | What to do |
| :--- | :--- |
| New release | Nothing extra when the release replaces every container: the new containers start new workers. With split roles, redeploy the worker containers (`worker-ai` or `worker-heavy` for AI advice) as well as `web`. |
| Environment variable, such as `OPENAI_MODEL` or `OPENAI_BLOCKER_RESOLUTION_ENABLED` | Recreate the containers that use it. `queue:restart` is not enough: a running container keeps its old environment, and in production the entrypoint caches configuration at startup. |
| Code changed in place on a host without containers | `php artisan queue:restart` after the deploy. Workers finish their current job and exit, and a process manager must start them again. |

`queue:restart` signals workers through the cache, so the command and the workers must share the same `CACHE_STORE`. Supervisor restarts exited workers (`autorestart=true`), and `--max-time=3600` also recycles each worker about once an hour. Do not rely on that hourly recycle for a release, because old and new code would run side by side until then.

### Production Accounts

`php artisan db:seed --force` creates roles, permissions, and the `admin` login (password `ADMIN_PASSWORD`, at least 12 characters). Outside `APP_ENV=local` it also creates the `manager` and `operator` logins, mirroring the local quick-login accounts, from these variables:

| Variable | Used for |
| :--- | :--- |
| `ADMIN_EMAIL`, `ADMIN_NAME` | Moves the `admin` login off `admin@example.com`. Its password stays `ADMIN_PASSWORD`. |
| `MANAGER_EMAIL`, `MANAGER_NAME`, `MANAGER_PASSWORD` | Operations Manager login `manager`. |
| `OPERATOR_EMAIL`, `OPERATOR_NAME`, `OPERATOR_PASSWORD` | Operator login `operator`. |

An account is skipped when its email is empty. Passwords must be at least 12 characters, and the seeder validates every value before writing. Re-running the seeder updates names, emails, and roles but never changes an existing password. Mark the password variables Secret, and remove them after the accounts exist.

### R2 Bucket Isolation and Existing Files

The public media and protected document disk names must point to **different R2 buckets**. Keep both public access methods (`r2.dev` and custom domains) disabled on the private bucket. Cloudflare exposes a public bucket's objects through its public URL, regardless of the `url` value on Laravel's private disk configuration. See [Cloudflare's public bucket documentation](https://developers.cloudflare.com/r2/buckets/public-buckets/).

Attachments (including uploaded PDFs and fuel receipts) use `ATTACHMENTS_DISK`; report PDF and CSV exports use `PROTECTED_DOCUMENTS_DISK`. The storage resolver falls back to local `private` storage when the configured private R2 bucket is missing, unconfigured, or shared with the public R2 disk. Check this before deployment because container-local storage is not the intended durable production destination. Rental handover evidence currently uses the local `public` disk and needs its own storage migration before claiming that all photos are in R2.

If protected files already exist in a shared public bucket, create a private bucket first. Copy the `attachments/` and `exports/` objects into it, verify every destination object, and then change `R2_PRIVATE_BUCKET` and refresh the application configuration. Verify an authorized web attachment download, mobile document download, and report export download before removing the old public-bucket copies. Removing those copies is necessary to close the old public access path; do not remove them until the copy and application reads are confirmed.

### Tracking Environment Variables
```dotenv
APP_NAME=TrackingService
APP_ENV=production
APP_KEY=base64:<second-32-byte-base64-key>
APP_DEBUG=false
# HostForge production URL (use http://tracking in local/private Docker Compose)
APP_URL=https://core-2-tracking.alibaton-ph.com

# Tracking Database Connection
DB_CONNECTION=pgsql
DB_HOST=<tracking-db-host>
DB_READ_HOST=<tracking-replica-db-host-1>,<tracking-replica-db-host-2>
DB_PORT=5432
DB_DATABASE=core2_tracking_production
DB_USERNAME=<tracking-db-user>
DB_PASSWORD=<strong-tracking-db-password>
# HostForge managed PostgreSQL uses internal non-SSL networking; use "require" on hosts with TLS enabled.
DB_SSLMODE=prefer

# Redis Streams Telemetry Consumers (required by tracking:consume-telemetry workers)
REDIS_CLIENT=phpredis
REDIS_HOST=<production-redis-host>
REDIS_PORT=6379
REDIS_PASSWORD=<strong-redis-password>
TRACKING_STREAM_KEY=telemetry.gps.v1
TRACKING_STREAM_GROUP=tracking-ingest-workers
TRACKING_DLQ_STREAM_KEY=telemetry.gps.dlq

# Service-to-Service Security
TRACKING_SERVICE_SECRET=<strong-shared-service-secret>
TRACKING_ALLOWED_SERVICES=operations

CACHE_STORE=file
CACHE_PREFIX=core2_tracking_cache_
QUEUE_CONNECTION=sync
SESSION_DRIVER=array
# HostForge runs migrations via the Release Command, not entrypoint
RUN_MIGRATIONS=false
CACHE_CONFIG=true
```

### Tracking Consumer Group Monitoring & Operability

Monitor consumer group lag, active consumers, and Pending Entries List (PEL):

```bash
# Inspect consumer group progress, lag, and last delivered message ID
redis-cli XINFO GROUPS telemetry.gps.v1

# Inspect active consumer worker daemons
redis-cli XINFO CONSUMERS telemetry.gps.v1 tracking-ingest-workers

# Check unacknowledged pending messages (PEL)
redis-cli XPENDING telemetry.gps.v1 tracking-ingest-workers

# Monitor poison-pill messages routed to Dead Letter Queue (DLQ)
redis-cli XLEN telemetry.gps.dlq
redis-cli XREVRANGE telemetry.gps.dlq + - COUNT 10
```

---

## 4. Mobile Field App Configuration & OTA Updates (`packages/field-mobile`)

Field technicians, drivers, and operators running the React Native / Expo application connect to the HostForge-hosted Core-2 backend over HTTPS (`https://core-2.alibaton-ph.com/api/v1`) with Sanctum personal access tokens and persistent offline outbox queuing:
- **Operations-Mediated Telemetry**: Field mobile sends GPS updates to Operations at `POST /api/v1/locations`. Operations validates authorization, driver assignments, and active shifts, then forwards the telemetry to the Tracking microservice via signed HMAC requests.
- **Outage Retries & Offline Preservation**: If Tracking is unavailable, Operations returns `HTTP 503 Service Unavailable` with `Retry-After: 5`. The mobile client retains unacknowledged samples in its SQLite outbox and retries with backoff, ensuring zero data loss without requiring direct mobile access to the Tracking microservice.

### 4.1. EAS Environment Variables

Production and preview API origins are stored as **EAS Environment Variables** rather than committed `.env.production` files. Configure `EXPO_PUBLIC_API_BASE_URL` for both environments from `packages/field-mobile/` using `eas env:set` (the current replacement for deprecated `eas env:create`):

```bash
cd packages/field-mobile
eas env:set --environment preview --name EXPO_PUBLIC_API_BASE_URL --value https://core-2.alibaton-ph.com --visibility plaintext --type string
eas env:set --environment production --name EXPO_PUBLIC_API_BASE_URL --value https://core-2.alibaton-ph.com --visibility plaintext --type string
```

**Always pass `--environment <preview|production>` when running `eas update`:**
- On Expo SDK 55+ (Core-2 targets Expo 57), `--environment` pulls the server-side EAS environment variables for the target channel and clears the Metro cache automatically.
- Omitting `--environment` can bake a developer's local `.env.local` LAN HTTP URL (for example, `http://192.168.x.x:8000`) into the OTA bundle. `resolveApiBaseUrl()` in `packages/field-mobile/src/auth/config.ts` rejects non-HTTPS origins when `NODE_ENV === 'production'`, which crashes the app on startup if a plain HTTP URL leaks into a release bundle.

### 4.2. Native Builds vs. Over-the-Air (OTA) Updates

- **Fingerprint Runtime Versioning**: `packages/field-mobile/app.json` configures `runtimeVersion: { "policy": "fingerprint" }` so `expo-updates` hashes the native project footprint (SDK version, native modules, config plugins, and Android permissions) instead of requiring manual `appVersion` bumps.
  - Pure JavaScript, TypeScript, and static asset changes keep the same Android fingerprint and ship immediately via EAS Update.
  - Any native change (upgrading Expo or React Native, adding/removing native packages or config plugins, changing Android permissions or `google-services.json`) produces a new fingerprint and requires a new native `eas build`.
  - **One-Time Baseline Build After Migrating from `appVersion`**: Devices running binaries built under the legacy `appVersion` policy will not match fingerprint-keyed OTA manifests. Ship and install one baseline `eas build` binary after adopting the `fingerprint` policy so devices move onto fingerprint runtime matching.
- **Preview APK vs. Production Build**:
  - Internal QA / field preview APK: `eas build --platform android --profile preview` (`distribution: "internal"`, `buildType: "apk"`, `channel: "preview"`, `environment: "preview"`).
  - Production release binary: `eas build --platform android --profile production` (`channel: "production"`, `environment: "production"`).
- **Why Local Release APKs Cannot Receive EAS Updates**: Locally compiled Gradle APKs (`android/app/build/outputs/apk/release/app-release.apk`) are built outside EAS Build without EAS channel headers (`expo-channel-name`) and signed with the local `debug.keystore` instead of the EAS-managed signing keystore. Devices installed from local Gradle release APKs cannot subscribe to EAS Update channels or upgrade in place alongside EAS builds.

### 4.3. Automated & Manual OTA Release Workflow

- **Automated `preview` Publish on `main`**: [`.github/workflows/mobile-update.yml`](../../.github/workflows/mobile-update.yml) triggers after the `ci` workflow succeeds on a push to `main` whenever mobile-relevant paths (`packages/field-mobile/`, `package.json`, `package-lock.json`, `third_party/image-size/`, `.easignore`) change. It computes and logs the Android runtime fingerprint and publishes to `--channel preview --environment preview --platform android`.
  - Requires the `EXPO_TOKEN` repository secret in GitHub Actions. If `EXPO_TOKEN` is not configured, automatic `workflow_run` executions write setup instructions to the job summary and skip without marking `main` red.
- **Staged Rollout, Promotion, and Emergency Rollback**:
  - Use **Actions → Mobile OTA Update → Run workflow** (`workflow_dispatch`) to publish staged rollouts (`action: update` with `rollout_percentage` `1`–`100`), promote a verified `preview` group (`action: republish-to-production` with `group_id`), or revert a faulty release (`action: rollback`). Targeting `production` runs under the `mobile-production` GitHub Environment, where repository maintainers can optionally configure required reviewers.
  - Equivalent manual CLI commands (from `packages/field-mobile/`):

```bash
# Publish a staged Android OTA rollout (e.g. 25%) to preview or production
eas update --channel production --environment production --platform android --rollout-percentage 25 --message "Fix shift sync retry" --non-interactive

# Promote a verified preview update group to production (supports optional --rollout-percentage)
eas update:republish --group <group-id> --destination-channel production --platform android --message "Promote <group-id> to production" --non-interactive

# Roll back the latest update group (republishes previous group, or falls back to embedded if none exists)
eas update:rollback <group-id> --platform android --message "Rollback faulty OTA" --non-interactive

# Direct rollback to the binary's embedded bundle for a specific runtime fingerprint
eas update:roll-back-to-embedded --channel production --runtime-version <fingerprint> --platform android --message "Emergency rollback to embedded" --non-interactive
```

### 4.4. In-App Update Safety Behavior

- **Background Check Cadence**: The field app checks for compatible updates in the background on launch and on throttled foreground resumes (15-minute cooldown).
- **Non-Disruptive Restart Banner**: Downloaded updates present an opt-in restart banner rather than force-reloading the JavaScript runtime automatically.
- **Workflow Suppression Guards**: The restart banner is suppressed during active SOS incidents, unsaved DVIR or Rental Handover forms, and active offline outbox sync so operators cannot lose unsaved inspection data or interrupt an emergency workflow.
- **Manual Check & Diagnostics**: Operators and technicians can manually tap **Check for updates** and view update diagnostics (active channel, runtime version / fingerprint, update ID, and launch source) under **Profile → Settings**.

---

## 5. Push Notifications Infrastructure & Credentials (Milestone 4)

Native field mobile push notifications (`expo-notifications` via Expo Push Service and Firebase Cloud Messaging HTTP v1) are implemented with runtime verification pending live FCM credentials.

### 5.1. Android Client App Configuration vs. FCM V1 Server Credentials

It is critical to distinguish client-side app configuration from server-side sending credentials:

1. **Client-Side Android Configuration (`google-services.json`)**:
   - **What it is**: An identity configuration file downloaded from the Firebase Console (**Project Settings > General > Your apps > Android app**) registering package `com.core2.fieldmobile`.
   - **Where it lives**: Placed in `packages/field-mobile/` and referenced in `packages/field-mobile/app.json` under `expo.android.googleServicesFile`.
   - **Role**: Instructs the Android client runtime and Google Play Services library on how to communicate with Firebase for registration and device token allocation.
   - **Important**: `google-services.json` contains public identifiers (client API keys, app IDs, project numbers). It does **NOT** grant push sending permissions from a backend server.

2. **Server-Side Sending Credentials (Google Service Account Key for FCM V1)**:
   - **What it is**: A private Google Service Account key in JSON format generated from the Firebase Console (**Project Settings > Service accounts > Generate New Private Key**) with the Firebase Cloud Messaging API enabled.
   - **Where it lives**: Uploaded to Expo Application Services (EAS) via the EAS CLI (`eas credentials` -> **Android > Google Service Account > Manage FCM V1 Key**) or EAS web dashboard. It is **never** committed to version control or included in the mobile client bundle.
   - **Role**: Allows the Expo Push Service backend to authenticate directly to Google's FCM HTTP v1 API (`https://fcm.googleapis.com/v1/projects/{project_id}/messages:send`) to relay push notifications on behalf of the application.
   - **Bypassing Expo (Direct FCM)**: If bypassing Expo's relay service, this service account key would reside on the Operations server to mint Google OAuth 2.0 access tokens.

### 5.2. Expo Access Token & Rate Limits (Official Documentation Clarification)

- **Rate Limits**: Expo Push Service rate limits are strictly **project-scoped** (default: 600 notifications per second per project). Providing an access token does **not** grant enhanced rate limits or higher throughput tiers.
- **Enhanced Push Security**: The `EXPO_PUSH_ACCESS_TOKEN` setting in `apps/operations` is used exclusively for **Enhanced Push Security**. When enabled in the EAS Dashboard, Expo requires that all HTTP requests to `/--/api/v2/push/send` and `/getReceipts` contain `Authorization: Bearer <access_token>`. Any unauthenticated request is rejected with `HTTP 401 UNAUTHORIZED`. This protects against unauthorized push injection in the event that device push tokens are inadvertently exposed.

### 5.3. Provider Delivery Receipts vs. Physical Device Display

- **Provider Receipt (`PushDelivery::STATUS_DELIVERED`)**:
  - Queried via `/--/api/v2/push/getReceipts` using ticket IDs.
  - An `ok` receipt confirms that Expo successfully handed the message off to the upstream push service (Google FCM or Apple APNs).
  - **Critical Invariant**: Provider receipts do **NOT** prove that the notification was physically displayed on the device lock screen. Device-level display can be suppressed or delayed by Android battery optimizations, Doze mode, manufacturer-specific background restrictions, user-disabled notification channels, or Do Not Disturb (DND) modes.
- **Device Opened Acknowledgment (`PushDelivery::STATUS_OPENED`)**:
  - The client application records an explicit tap response via `POST /api/v1/push-deliveries/opened` upon authorized user engagement.
  - Physical lock-screen display verification requires runtime observation on an isolated test device or Android emulator with Google Play Services.

### 5.4. Authoritative Documentation Citations

- [Expo Push Notifications Overview & Sending](https://docs.expo.dev/push-notifications/sending-notifications/)
- [Expo Enhanced Push Security Specification](https://docs.expo.dev/push-notifications/sending-notifications/#enhanced-push-security)
- [Expo Push API Rate Limits FAQ](https://docs.expo.dev/push-notifications/faq/#what-are-the-rate-limits-for-expo-push-notifications)
- [Expo Firebase Cloud Messaging (FCM) Credentials](https://docs.expo.dev/push-notifications/fcm-credentials/)
- [Firebase Cloud Messaging HTTP v1 Migration Guide](https://firebase.google.com/docs/cloud-messaging/migrate-v1)

---

## 6. Security & TLS Checklist

1. **Domain Verification**: Ensure DNS `A` or `CNAME` records for `core-2.alibaton-ph.com` point to the HostForge ingress IP/host.
2. **TLS 1.3 Encryption**: Enforce HTTPS on all routes; plain HTTP requests must redirect with HTTP `301 Moved Permanently`.
3. **CORS & Origin Isolation**:
   - Web workspace and Reverb WebSocket origins (`CORS_ALLOWED_ORIGINS` and `REVERB_ALLOWED_ORIGINS`) restricted to `https://core-2.alibaton-ph.com` (wildcards `*` are rejected; `REVERB_ALLOWED_ORIGINS` defaults to `CORS_ALLOWED_ORIGINS`, then `APP_URL`).
   - API endpoints accept authorization from authenticated mobile clients (`Bearer` token) and stateful web requests with CSRF.
4. **WebSocket Reverse Proxying**: Ensure HostForge / Nginx passes the `Upgrade` and `Connection` headers for `wss://core-2.alibaton-ph.com` connections to port 8080.
5. **Asset Optimization**:
   - Operations: Run `php artisan config:cache`, `php artisan route:cache`, and `php artisan view:cache`.
   - Tracking: Run `php artisan config:cache` and `php artisan route:cache` (`view:cache` is intentionally omitted).

