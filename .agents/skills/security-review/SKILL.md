---
name: security-review
description: Security review and audit pass for a Core-2 diff or area — Operations (Laravel 13 + Inertia/React), the HMAC-signed Tracking service, the Expo field app, Docker/CI infra. Finds and ranks vulnerabilities. For how to implement Laravel security fixes, load the companion skill laravel-security.
origin: ECC
version: 2.0.0
rollback: true
observation_hooks: true
feedback_hooks: true
---

# Security Review

The review/audit pass. It finds, verifies and ranks problems; `laravel-security` is the implementation companion for writing the fix. Root `AGENTS.md` → "Engineering Constraints" is the policy this review enforces.

## When to Use

- Asked for a security review or audit of a diff, branch, module or service.
- Before reporting done on a change that touches auth/2FA, roles and policies, Sanctum tokens, FormRequests or other input, file uploads, outbound HTTP, HMAC-signed service calls, money-like or allocation state, logging, the GPT integration, GPS/SOS data, mobile token storage, Dockerfiles, compose, nginx or CI.
- After another review (code-review, react-native-review) raises a security finding.

## Review Workflow

1. **Scope.** `git status` and `git diff` (or `git diff main...HEAD`), or the named area. List the entry points touched: routes in `apps/operations/routes/` and `apps/operations/app/Modules/*/Routes/`, `apps/tracking/routes/api.php`, mobile screens/services, infra files. Read the relevant `Docs/srs/` module for intended behaviour.
2. **Run real checks** (from the repo root; these are the same commands CI uses):
   - `composer --working-dir=apps/operations audit --locked` and `composer --working-dir=apps/tracking audit --locked`
   - `npm audit --omit=dev --audit-level=high`
   - `composer run types:check` (PHPStan level 7, both apps) and `npm run lint:check`
   - Security suites touched by the diff, run from inside the app folder: in `apps/operations`, `php artisan test tests/Feature/Security` and `php artisan test tests/Feature/Authorization`; in `apps/tracking`, `vendor/bin/pest tests/Tracking/ServiceAuthenticationTest.php`; for mobile `npm run test:mobile`.
   - Grep the diff for secrets/PII: `git diff | grep -nEi "secret|token|password|api[_-]?key|Bearer |BEGIN .*PRIVATE"`.
3. **High-risk areas first** (next section), then walk the pattern table for every touched file.
4. **Verify each finding** against the code: read the middleware stack in `apps/operations/bootstrap/app.php`, the policy, the FormRequest and the test that should cover it. Drop anything you cannot show is reachable.
5. **Report** in the format below. CRITICAL: stop, tell the user, give the fix, and say which secret must be rotated.

Detailed checklists: [Laravel web and API](references/laravel-web.md) · [Field mobile](references/mobile.md) · [Infrastructure and CI](references/infrastructure.md).

## Core-2 High-Risk Areas

Paths starting with `app/` or `config/` are under `apps/operations/`.

| Area | Where to look |
| :--- | :--- |
| Auth, 2FA, sessions | `app/Platform/Identity/` — `EnsureUserIsActive`, `ValidateActiveSession`, `EnsureWebWorkspaceRole`, `EnsurePersonalAccessToken` (Sanctum `tokenCan('api-token')`) |
| RBAC | Spatie `HasRoles` on `App\Platform\Identity\Models\User`; policies in `app/Modules/*/Policies/` and `app/Platform/*/Policies/`. Roles are only `RoleName::SystemAdministrator`, `OperationsManager`, `CraneOperator` (`app/Platform/Identity/Enums/RoleName.php`) |
| Rate limits | Named limiters in `app/Providers/AppServiceProvider.php` (`login`, `uploads`, `exports`, `gpt`, `sos`, `integrations`, ...) applied as `throttle:<name>` |
| Operations → Tracking | `App\Platform\Tracking\Services\HttpTrackingClient` signs; `apps/tracking/app/Http/Middleware/ValidateServiceSignature.php` verifies (`X-Service-Name`, `X-Timestamp`, `X-Payload-Digest`, `X-Signature`, 5-minute window) |
| External peers | `VerifyExternalServiceSignature`, `ThrottleVerifiedIntegrationPeer`, `HmacRequestSigner`, `IntegrationUrlGuard` in `app/Platform/Integrations/` |
| Uploads (R2/S3) | `App\Platform\Attachments\Actions\UploadAttachmentAction`, `AttachmentFilePolicy`; private disks only (`private`, `r2-private` in `config/filesystems.php`, resolved by `StorageFallbackService::resolveProtectedDisk()`) |
| Outbound HTTP | Geocoding providers, `LocationWeatherService`, `PushNotificationService`, `WebhookSosEscalationDelivery`, `OpenAiClientWrapper` |
| Dispatch/assignment state | `app/Modules/Assignment/Actions/`, `app/Modules/Dispatch/Actions/` — row locks, `version`, `VersionConflictException` |
| GPT | `app/Platform/Gpt/` — `BoundedContextBuilder`, `SensitiveTextRedactor`, `ai` queue |
| Location and SOS data | 30-day pruning (`location:prune`, `PruneSosIncidentCoordinatesJob`); SOS escalation webhook |
| Field app | `packages/field-mobile/src/auth/tokenStorage.ts` (expo-secure-store), `src/storage/outboxRepository.ts` (expo-sqlite), `src/services/apiClient.ts` and `src/services/api/` |

## Pattern Table

| Pattern to flag | Severity | Core-2 fix |
| :--- | :--- | :--- |
| Hardcoded secret, key or token; real value in `.env.example` | CRITICAL | `config()` backed by env; rotate it; `SigningSecretValidator` for signing secrets |
| Route or action with no authorization (missing `auth`/`auth:sanctum` + `active`, no policy/`Gate::authorize`) | CRITICAL | Policy method + `Gate::authorize()` (repo convention) or FormRequest `authorize()`; role from Spatie, never from the request |
| IDOR: model loaded by ID without ownership/role scope | HIGH | Policy check on the bound model; scope queries to the actor |
| `DB::raw` / `whereRaw` / `orderByRaw` with interpolated input | CRITICAL | Bindings (`whereRaw('x = ?', [$v])`); allowlist sort columns |
| `exec`, `shell_exec`, `proc_open`, `passthru`, `system`, `Process::run("... $input")` | CRITICAL | No shell. If unavoidable, `Process::run([...argv])` array form with allowlisted args |
| SSRF: `Http::get($userOrDbUrl)` without host/scheme allowlist, redirects followed, private/metadata IPs reachable | HIGH | Route through `IntegrationUrlGuard` (DNS pinning, blocks link-local/metadata/CGNAT); `->withoutRedirecting()`; timeouts; URLs only from config |
| Read-check-write on allocation, HoS or lockout state without lock | CRITICAL | `DB::transaction` + `lockForUpdate()` in ascending `id` order (`->orderBy('id')->lockForUpdate()`) |
| Dispatch mutation without optimistic `version` check | HIGH | Compare `$job->version` on the locked row; API controllers throw `VersionConflictException` (409 `stale_version`), web and planning actions a `version` validation error |
| Mutating API endpoint without idempotency | HIGH | `IdempotentCommandService::resolveCommandId()` + `process()`; UUID v4 via `Idempotency-Key` / `X-Command-Id` / `command_id` |
| HMAC compared with `==`, no timestamp window, or digest not bound to body/path | CRITICAL | `hash_equals`, bounded window, sign method + canonical target + timestamp + payload digest (as `ValidateServiceSignature` does) |
| R2/S3 upload or other network I/O inside `DB::transaction` | HIGH | Upload first, persist in the transaction, delete on failure (`UploadAttachmentAction` pattern) |
| Upload accepting client MIME/extension or public disk | HIGH | Server-side MIME sniff via `AttachmentFilePolicy`; private disk; signed/authorized download; `throttle:uploads` |
| Validation in the controller or `$request->all()` into `create()`/`update()` | HIGH | FormRequest with `authorize()` + `rules()`; `$request->validated()`; `#[Fillable]` allowlist |
| `dangerouslySetInnerHTML` or `{!! !!}` with user data | HIGH | Render as text; keep the CSP nonce from `EnforceSecurityHeaders` |
| CSRF exemption added to `validateCsrfTokens(except: ...)` | HIGH | Only `security/csp-report` is exempt; justify any new one |
| Endpoint without throttling, or brute-forceable flow (login, 2FA, handover claim, SOS) | HIGH | Named limiter in `AppServiceProvider`, keyed by user then IP |
| Token, password, OTP, coordinates, phone/email in `Log::*`, exceptions, GPT prompts or responses | MEDIUM (HIGH for tokens/OTP) | Log IDs and request ID only; redact via `SensitiveTextRedactor` before GPT |
| `APP_DEBUG=true`, stack traces or SQL in responses | HIGH | Generic JSON error with request ID (handlers in `bootstrap/app.php`) |
| Vulnerable dependency (audit HIGH/CRITICAL) | per advisory | Upgrade; record if no fix exists |
| Mobile token in AsyncStorage/SQLite or logs | HIGH | `expo-secure-store` with `WHEN_UNLOCKED_THIS_DEVICE_ONLY` |

## Severity

| Level | Meaning | Action |
| :--- | :--- | :--- |
| CRITICAL | Exploitable now: auth bypass, injection, secret exposure, signature bypass, race that corrupts allocations or safety lockouts | Block; fix before merge; rotate exposed secrets |
| HIGH | Exploitable with some precondition, or a missing required control (authz, throttle, idempotency, upload validation) | Fix before merge |
| MEDIUM | Defence-in-depth gap, PII in logs, weak config with no direct exploit | Fix or file a follow-up |
| LOW | Hardening or hygiene | Optional |

False positives to rule out before flagging: placeholders in `.env.example` (`<local-only-shared-secret>`), fixed CI values in `.github/workflows/ci.yml` (`core2-ci-*`), test fixtures, keys public by design, SHA-256 used for digests rather than passwords.

## Output Format

```
## Security Review — <scope> (<git ref or "working tree">)

Checks run: <command> → <result>, ... (say which were not run and why)

### CRITICAL
1. <title> — `path/to/File.php:123`
   Impact: <who can do what>
   Evidence: <code path / request that proves it>
   Fix: <specific change; laravel-security section if relevant>

### HIGH / MEDIUM / LOW
...

No findings in: <areas reviewed and clean>
Not verified: <what was out of reach>
```

Never report a check as run unless it ran; quote the failing output.
