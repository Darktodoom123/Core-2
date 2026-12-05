# External Sibling System Integration Readiness Specification

**Status:** Integration-Ready Transport & Security Foundation (Domain Payloads Pending C2)  
**Last updated:** 2026-12-05  
**Applies to:** Core-2 Operations (`apps/operations/app/Platform/Integrations/`) and external Alibaton sibling teams (**Core 1**, **Core 3**, **Core 4**, **Core HR**, **Workforce Management [WFM]**)

---

## 1. Scope & SRS Boundary

This document defines the **provider-agnostic transport, cryptographic authentication, rate-limiting, idempotency, outbound client, and staging handshake** layer implemented in Core-2 (`apps/operations`).

Per [Docs/srs/interfaces.md](../srs/interfaces.md) (Section I.4) and [Docs/srs/open-issues.md](../srs/open-issues.md) (items **C2** and **C3**), **no external sibling business endpoints or domain payload schemas are connected or invented yet**:

| Peer Slug (`X-Service-Name`) | System | SRS Reference | Current Status | Default `ALLOWED_SCOPES` |
| :--- | :--- | :--- | :--- | :--- |
| `core1` | Core 1 | **IF-C1-001** | Planned (disabled) | `ping` |
| `core3` | Core 3 | **IF-C3-001** | Planned (disabled) | `ping` |
| `core4` | Core 4 | **IF-C4-001** | Planned (disabled) | `ping` |
| `core_hr` | Core HR | **IF-HR-001** | Planned (disabled) | `ping` |
| `wfm` | Workforce Management | **IF-WFM-001**, **IF-WFM-002** | Planned (disabled) | `ping` |

> **Deployment Topology Note:** On HostForge ([deployment.md](deployment.md)), app-to-app traffic traverses public TLS (`https://core-2.alibaton-ph.com`) rather than private container DNS. All `/api/integrations/v1/*` endpoints are therefore hardened for internet exposure from day one.

---

## 2. Environment Configuration & Secret Governance

Configuration lives in `apps/operations/config/integrations.php` and defaults to **all peers disabled**.

### Global Settings

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `INTEGRATIONS_CALLER_SERVICE_NAME` | `core2` | `X-Service-Name` sent by Core-2 on outbound signed HTTP requests. |
| `INTEGRATIONS_FAKE` | `false` | Binds `FakeExternalIntegrationClient` instead of live HTTP transport (test/dev only). |
| `INTEGRATIONS_SIGNATURE_TOLERANCE_SECONDS` | `300` | Allowed clock skew window (`±300s`, clamped `30..900`). |
| `INTEGRATIONS_MAX_PAYLOAD_BYTES` | `262144` | Max inbound payload size (`256 KiB`, clamped `4 KiB..1 MiB`) enforced before SHA-256 hashing (`413`). |
| `INTEGRATIONS_RATE_LIMIT_PER_MINUTE` | `120` | Default post-HMAC per-peer RPM quota. |
| `INTEGRATIONS_INGRESS_IP_RATE_LIMIT_PER_MINUTE` | `300` | Pre-auth IP-only flood ceiling (never keyed by unverified `X-Service-Name`). |
| `INTEGRATIONS_FAILED_AUTH_RATE_LIMIT_PER_MINUTE` | `30` | Per-IP failed-authentication (`401`) flood cutoff (`429`). |
| `INTEGRATIONS_UNAUTHENTICATED_RATE_LIMIT_PER_MINUTE` | `30` | Defense-in-depth fallback limit for `RateLimiter::for('integrations')` if ever invoked without a verified peer context. |
| `INTEGRATIONS_DEFAULT_TIMEOUT` | `5.0` | Default outbound HTTP request timeout in seconds (clamped `1.0..30.0`). |
| `INTEGRATIONS_DEFAULT_CONNECT_TIMEOUT` | `3.0` | Default outbound TCP/TLS connect timeout in seconds (clamped `1.0..10.0`). |
| `INTEGRATIONS_IDEMPOTENCY_TTL_DAYS` | `14` | Retention days for `integration_idempotency_keys` (`1..90`; pruned daily at `03:30` via `integrations:prune-idempotency-keys`). |

### Per-Peer Settings (`<PEER>` ∈ `CORE1`, `CORE3`, `CORE4`, `CORE_HR`, `WFM`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `INTEGRATION_<PEER>_ENABLED` | `false` | Master kill switch for both inbound and outbound traffic. |
| `INTEGRATION_<PEER>_INBOUND_ENABLED` | `true` | Allows inbound requests when `ENABLED=true`. |
| `INTEGRATION_<PEER>_OUTBOUND_ENABLED` | `true` | Allows outbound calls when `ENABLED=true`. |
| `INTEGRATION_<PEER>_BASE_URL` | `""` | Peer origin (e.g., `https://core-1.alibaton-ph.com`). HTTPS required outside `local`/`testing`. |
| `INTEGRATION_<PEER>_ALLOW_PRIVATE_NETWORK` | `false` | Explicit env opt-in for Docker/VPC staging. Cloud metadata (`169.254.0.0/16`, `fe80::/10`, `fd00:ec2::254`) remains blocked unconditionally. |
| `INTEGRATION_<PEER>_SIGNING_SECRET` | `""` | Primary HMAC-SHA256 shared secret for this peer only. |
| `INTEGRATION_<PEER>_PREVIOUS_SIGNING_SECRET` | `""` | Optional secondary secret for zero-downtime key rotation (inbound verification only). |
| `INTEGRATION_<PEER>_PREVIOUS_SIGNING_SECRET_EXPIRES_AT` | `""` | Optional ISO-8601 UTC cutoff (e.g., `2026-12-31T23:59:59Z`) after which the previous secret stops authenticating. |
| `INTEGRATION_<PEER>_TIMEOUT` | `5.0` | Per-peer outbound request timeout. |
| `INTEGRATION_<PEER>_CONNECT_TIMEOUT` | `3.0` | Per-peer outbound connect timeout. |
| `INTEGRATION_<PEER>_RATE_LIMIT` | `120` | Post-HMAC verified-peer RPM quota. |
| `INTEGRATION_<PEER>_ALLOWED_SCOPES` | `ping` | Comma-separated route scopes granted to this peer. Wildcards (`*`) are stripped. |

### Secret Hygiene & Isolation Rules (Enforced Outside `local`/`testing`)

Generate each peer secret independently with at least 256 bits of entropy (e.g., `openssl rand -hex 32`):

1. **Minimum length & entropy:** At least **32 ASCII characters**, at least **10 distinct characters**, zero control characters, and **no leading/trailing whitespace** (secrets are never silently trimmed).
2. **Placeholder rejection:** Development/template strings (`changeme`, `placeholder`, `replace-with-...`, `<...>`, `test-tracking-service-secret`, etc.) are rejected.
3. **Zero cross-peer or internal reuse:** No two enabled peers may share a `SIGNING_SECRET` or usable `PREVIOUS_SIGNING_SECRET`, and no peer secret may match `APP_KEY` (raw or base64-decoded), `TRACKING_SERVICE_SECRET`, `DISPATCH_OUTBOX_SIGNING_SECRET`, `SOS_ESCALATION_WEBHOOK_SECRET`, or `REVERB_APP_SECRET`.
4. **Zero-downtime rotation:**
   - Provision the new secret in `INTEGRATION_<PEER>_SIGNING_SECRET` and move the retiring secret into `INTEGRATION_<PEER>_PREVIOUS_SIGNING_SECRET` with an explicit `INTEGRATION_<PEER>_PREVIOUS_SIGNING_SECRET_EXPIRES_AT` UTC deadline.
   - Core-2 signs outbound requests strictly with the primary `SIGNING_SECRET`.
   - Core-2 accepts inbound requests signed by either secret during the window, returning `"key_slot": "previous"` on `/ping` and logging `integration.inbound.previous_secret_used` (with `peer` and `request_id` only) until cutover is complete.
   - Remove `PREVIOUS_SIGNING_SECRET` once zero `previous_secret_used` logs appear.

---

## 3. HMAC-SHA256 Wire Protocol (`CORE2-INT-V1`)

External sibling integrations use a domain-separated **7-line** canonical signing format (`CORE2-INT-V1`), intentionally separate from Core-2's internal 4-line Tracking protocol (`apps/tracking`).

### Required Request Headers

| Header | Format | Rules |
| :--- | :--- | :--- |
| `X-Service-Name` | Lowercase peer slug (e.g., `core1`) | Single-valued; must match `/^[a-z0-9][a-z0-9_-]{1,31}$/`. |
| `X-Timestamp` | Unix epoch seconds (e.g., `1796452500`) | Single-valued ASCII digits `/^[1-9][0-9]{9,11}$/` within `±300s` of server UTC time. |
| `X-Payload-Digest` | Lowercase 64-char hex SHA-256 of exact raw request body | Required on **every** verb (`sha256("")` = `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` for `GET`). `GET`/`HEAD` requests with non-empty bodies are rejected. |
| `X-Signature` | Lowercase 64-char hex HMAC-SHA256 | Computed over the 7-line canonical string using the peer's secret. |
| `Idempotency-Key` | Optional on `GET`/`POST /ping`; required UUID on future mutating endpoints | Single-valued. Bound verbatim into line 7 of the canonical string (`""` when absent) to prevent header-swap replay within the 300s window. |
| `Accept` | `application/json` | Recommended (`api/*` always renders JSON errors regardless). |
| `X-Request-Id` | Optional correlation ID (`/^[A-Za-z0-9._:-]{1,64}$/`) | Echoed in responses and logs; invalid values are replaced with a server UUID v4. |

> Duplicate auth headers (sending two `X-Signature` or two `X-Service-Name` headers) are rejected immediately with `401`.

### 7-Line Canonical String-to-Sign

Join the following 7 fields with Unix line feeds (`\n`, no trailing newline):

```text
CORE2-INT-V1
{service_name_lowercase}
{HTTP_METHOD_UPPERCASE}
{canonical_path_and_sorted_rfc3986_query}
{unix_timestamp_digits}
{lowercase_sha256_hex_raw_body}
{idempotency_key_or_empty_string}
```

#### Canonical Target Rules
1. **Path:** Exact single path beginning with `/` (e.g., `/api/integrations/v1/ping`). Do **not** strip `/api/`. Paths containing `//`, `..`, `%2f`, `%5c`, backslashes, whitespace, control characters, or trailing `/` (except `/`) are rejected.
2. **Query String (RFC 3986, language-agnostic — do NOT use PHP `parse_str`):**
   - Split raw query on `&` (ignoring empty segments).
   - Split each segment on the first `=` (a bare key `foo` becomes value `""`).
   - Percent-decode key and value with RFC-3986 decoding (`rawurldecode`, where `+` stays `+` and `%20` is space), then re-encode with RFC-3986 percent-encoding (`rawurlencode`, uppercase `%XX`, `A-Za-z0-9-_.~` unescaped).
   - Sort `(encodedKey, encodedValue)` tuples lexicographically by byte order (`key`, then `value`).
   - Join each pair as `key=value` and join pairs with `&`. Append `?{canonicalQuery}` only when non-empty.
3. **Signature:** `hash_hmac('sha256', $canonicalString, $secret)` (lowercase hex).

---

## 4. Middleware Order, Anti-Oracle Errors & Rate Limits

Every `/api/integrations/v1/*` route enforces this exact Laravel middleware priority order (`apps/operations/bootstrap/app.php`):

```text
1. AssignRequestId                 (global correlation ID)
2. IntegrationResponseHeaders      (sanitizes X-Request-Id; sets Cache-Control: no-store, private + Pragma: no-cache on ALL responses incl. 429/errors)
3. throttle:integrations-ingress   (pre-auth IP-only flood ceiling: 300/min)
4. VerifyExternalServiceSignature  (route-wiring guard -> payload cap 413 -> failed-auth IP flood guard 429 -> enabled-peer config guard 503 -> HMAC auth 401 -> post-HMAC scope/peer guard 403)
5. ThrottleVerifiedIntegrationPeer (post-HMAC per-peer quota via RateLimiter::for('integrations'): 120/min default)
6. SubstituteBindings              (strictly post-auth so unauthenticated callers cannot probe 404 model existence)
```

### HTTP Status Code Contract

All error responses return JSON `{ "message": "...", "error": "...", "request_id": "<uuid>" }` with `X-Request-Id` and `Cache-Control: no-store, private`:

| HTTP | `error` | Meaning & Anti-Oracle Policy |
| :---: | :--- | :--- |
| `200` | — | Handshake or request succeeded. |
| `401` | `integration_unauthorized` | **Uniform pre-auth failure**: missing/duplicate headers, unknown peer, disabled peer (`ENABLED=false` or `INBOUND_ENABLED=false`), expired/malformed timestamp, non-canonical path, `GET`/`HEAD` body, digest mismatch, or invalid HMAC signature. Exact internal reason is logged under `integration.inbound.rejected` with `request_id`. |
| `403` | `integration_scope_forbidden` | **Post-HMAC only**: signature succeeded, but the peer lacks the route's required scope or route peer allowlist. |
| `413` | `integration_payload_too_large` | Payload exceeds `INTEGRATIONS_MAX_PAYLOAD_BYTES` (checked before hashing). |
| `422` | `validation_failed` | Authenticated request failed payload or UUID `Idempotency-Key` validation. |
| `429` | `rate_limited` | Exceeded pre-auth IP ingress limit, per-IP failed-auth flood limit, or post-HMAC per-peer limit. Includes `Retry-After` header. |
| `503` | `integration_unavailable` | Enabled peer secret configuration failed validation (e.g., weak/reused secret outside `local`/`testing`). Detailed `Log::critical` recorded server-side without exposing secret diagnostics. |

---

## 5. Staging Handshake Runbook (`GET` & `POST /api/integrations/v1/ping`)

Sibling teams can validate clock synchronization, query canonicalization, body SHA-256 hashing, UUID `Idempotency-Key` signing, and key rotation against staging immediately once their peer is enabled with `ALLOWED_SCOPES=ping`.

### Bash + OpenSSL Verification Example (`POST /api/integrations/v1/ping`)

```bash
BASE_URL="https://core-2.alibaton-ph.com"
PEER="core1"
SECRET="<your-32-plus-char-peer-secret>"
METHOD="POST"
TARGET="/api/integrations/v1/ping"
BODY='{"probe":"staging"}'
TS="$(date -u +%s)"
IDEMPOTENCY_KEY="$(uuidgen | tr '[:upper:]' '[:lower:]')"
DIGEST="$(printf '%s' "$BODY" | openssl dgst -sha256 -r | awk '{print $1}')"

CANONICAL="$(printf 'CORE2-INT-V1\n%s\n%s\n%s\n%s\n%s\n%s' \
  "$PEER" "$METHOD" "$TARGET" "$TS" "$DIGEST" "$IDEMPOTENCY_KEY")"
SIG="$(printf '%s' "$CANONICAL" | openssl dgst -sha256 -hmac "$SECRET" -r | awk '{print $1}')"

curl -i -X POST "${BASE_URL}${TARGET}" \
  -H "Accept: application/json" \
  -H "Content-Type: application/json" \
  -H "X-Service-Name: ${PEER}" \
  -H "X-Timestamp: ${TS}" \
  -H "X-Payload-Digest: ${DIGEST}" \
  -H "X-Signature: ${SIG}" \
  -H "Idempotency-Key: ${IDEMPOTENCY_KEY}" \
  --data-raw "$BODY"
```

Expected `200 OK` response:

```json
{
  "data": {
    "status": "ok",
    "service": "core2-operations",
    "protocol_version": "CORE2-INT-V1",
    "peer": "core1",
    "scope": "ping",
    "method": "POST",
    "key_slot": "primary",
    "server_time": "2026-12-05T06:52:00+00:00",
    "server_unix": 1796453520,
    "tolerance_window_seconds": 300,
    "idempotency_key": "550e8400-e29b-41d4-a716-446655440000"
  },
  "request_id": "9d8e7f6a-1234-4b5c-89ab-0123456789ab"
}
```

For `GET /api/integrations/v1/ping?z=2&a=1`, compute `DIGEST` over the empty string `""`, sort the query string in `TARGET` to `/api/integrations/v1/ping?a=1&z=2`, leave line 7 empty (`""`), and omit the body.

---

## 6. Outbound Client, Outbox Isolation, Actor Attribution & Idempotency

1. **Outbound Signed Client (`ExternalIntegrationClientInterface` / `HttpExternalIntegrationClient`):**
   - Refuses execution inside open database transactions (`LogicException`, matching Core-2's non-negotiable remote I/O boundary).
   - Enforces SSRF guard (`IntegrationUrlGuard`): caller supplies `IntegrationPeer` enum + relative path only; requires `https://` outside `local`/`testing`; blocks redirects (`withoutRedirecting()`); blocks private/loopback/CGNAT (`100.64.0.0/10`)/ULA/IPv6-mapped IPv4 by default; unconditionally blocks cloud metadata (`169.254.0.0/16`, `fe80::/10`, `fd00:ec2::254`); pins DNS-resolved IP via `CURLOPT_RESOLVE` and restricts `CURLOPT_PROTOCOLS`.
   - Retries only `GET`/`HEAD` or mutating calls carrying an explicit UUID `idempotencyKey`, and only on connection errors or HTTP `408`/`429`/`502`/`503`/`504`, re-signing headers on every attempt.
   - Logs zero secrets, signatures, or raw request/response bodies.
2. **Transactional Outbox Secret Isolation (`apps/operations/config/dispatch.php`):**
   - `DISPATCH_OUTBOX_SIGNING_SECRET` no longer falls back to `TRACKING_SERVICE_SECRET`.
   - `RedisStreamDispatchOutboxDeliveryHandler` enforces a `>= 32`-character secret outside `local`/`testing` and rejects secrets matching `TRACKING_SERVICE_SECRET` or `APP_KEY`.
   - Future outbound peer listeners (e.g., **IF-WFM-002**) should listen on `DispatchOutboxEventPublished`, map only contract-approved DTO fields, derive deterministic UUID v5 keys via `IntegrationIdempotencyKey::fromDedupeKey($peer, $dedupeKey)`, and transmit through `ExternalIntegrationClientInterface`.
3. **Non-Login Actor Attribution (`IntegrationActorResolverInterface`):**
   - **Never** create synthetic integration rows in `users`. Human identity, login, password reset, last-admin protection, notifications, and workspace pickers remain strictly human-only.
   - `ConfigIntegrationActorResolver::recordAudit(...)` records immutable `audit_events` rows with `actor_id = null` (rendered as `System` across `AuditEventQuery`, `AuditWorkspaceViewModel`, and `SystemAuditExportDataset`, and excluded from human `handledToday`) plus structured `_integration` metadata (`peer`, `scope`, `key_slot`, `request_id`, `idempotency_key`).
   - Legacy tables with non-null `created_by` FKs (`service_requests`, `dispatch_jobs`, `rental_reservations`) must be migrated to nullable `created_by` + explicit `source_service` attribution when **IF-C1-001** / **IF-C4-001** write handlers are designed.
4. **Peer-Scoped Idempotency (`integration_idempotency_keys` & `IntegrationIdempotencyService`):**
   - Dedicated PostgreSQL server-only table (RLS enabled, `anon`/`authenticated` privileges revoked) keyed by `UNIQUE(peer, idempotency_key)`.
   - Replays stored `2xx`/`4xx` JSON responses when `(peer, idempotency_key, action_name, payload_hash)` match, returns `409 idempotency_conflict` on payload/action mismatch, never caches `5xx` temporary refusals, and prunes expired receipts daily via `integrations:prune-idempotency-keys`.

---

## 7. Infrastructure & Ops Pre-Flight Checklist

- **CORS (`apps/operations/config/cors.php`):** Intentionally kept **locked down** to Core-2's browser origin (`CORS_ALLOWED_ORIGINS`). Do **not** add sibling domains or `X-Service-Name`/`X-Signature`/`X-Timestamp`/`X-Payload-Digest` to CORS headers; server-to-server traffic does not use browser CORS.
- **Nginx (`infra/docker/nginx.conf` & `apps/tracking/docker/nginx.conf`):** Kept unchanged and byte-identical (enforced by `InfraSecurityConfigurationTest`). Nginx's default `client_max_body_size` is `1m` (1 MiB), which naturally caps proxy buffering while `VerifyExternalServiceSignature` enforces `INTEGRATIONS_MAX_PAYLOAD_BYTES` (default `256 KiB`, max `1 MiB`) before SHA-256 hashing. If future bulk feeds exceed `1 MiB`, paginate the contract rather than widening unauthenticated body buffers.
- **Trusted Proxies:** Ensure `TRUSTED_PROXIES` is set to the HostForge ingress CIDR(s) so `throttle:integrations-ingress` and failed-auth IP limiting evaluate real peer egress IPs rather than collapsing onto the load balancer IP.
- **Clock Sync:** Verify NTP synchronization across all sibling hosts so clock drift stays well inside `±300s`.

---

## 8. Unresolved Cross-Team Decisions & SRS Contradictions (Blocking Domain Handlers)

Before enabling any write scope beyond `ping` or building domain ingestion endpoints, product and sibling owners must resolve:

1. **Personnel Credential Ownership Contradiction (`Core 4` vs `Core HR`):**
   - Authoritative SRS [Docs/srs/interfaces.md](../srs/interfaces.md) (**IF-C4-001**) assigns **Core 4** ownership of *asset permits/documents and personnel credentials*.
   - [Docs/architecture/hr-workforce-integration.md](hr-workforce-integration.md) (§4.4, written 2026-09-16) assigns **Core HR** ingestion of LTO driver's licenses and TESDA NC II `PersonnelCredential` records.
   - **Action required:** Designate one single authoritative owner before granting write scopes on `personnel_credentials`.
2. **Open Issue C2 ([Docs/srs/open-issues.md](../srs/open-issues.md)):** Agree on push vs. pull direction, canonical foreign/external keys (e.g., Core 3 asset key vs `operational_assets.code`), pagination, and exact JSON payload schemas for `IF-C1-001`, `IF-C3-001`, `IF-C4-001`, `IF-HR-001`, `IF-WFM-001`, and `IF-WFM-002`.
3. **Open Issue C3 ([Docs/srs/open-issues.md](../srs/open-issues.md)):** Decide whether Core-2 retains local create/edit on permits and credentials once Core 4 is connected or transitions to a read-only mirror.
4. **Documentation Cleanup Notes (Existing Docs):**
   - [API.md](API.md) contains an earlier 2026-10-07 unimplemented draft section for Core 4 (`CORE4_SIGNING_SECRET`, `/api/v1/integrations/core4/documents`) modeled on Tracking's 4-line signature; future Core 4 endpoints must follow `CORE2-INT-V1`, `INTEGRATION_CORE4_*`, and `/api/integrations/v1/*` defined in this document.
   - [hr-workforce-integration.md](hr-workforce-integration.md) §2.A still mentions Rigger ingestion despite §3.1 noting Riggers were removed on 2026-09-29, and §3.2/§3.3 reference non-existent `accepted` dispatch status and `PersonnelProfile.leave_until` column.
   - [deployment.md](deployment.md) §2/§3 still contain legacy `http://tracking` + `TRACKING_SERVICE_DRIVER=stream` examples alongside the verified HostForge `https://core-2-tracking.alibaton-ph.com` + `http` deployment note at the top of the file.
