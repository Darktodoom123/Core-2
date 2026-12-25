# Laravel Web and API Checklist

Detailed review checklist for `apps/operations` (Laravel 13 + Inertia 3 + React 19) and `apps/tracking` (API-only). Back to [SKILL.md](../SKILL.md). For how to write the fix, use the `laravel-security` skill.

Paths below are relative to `apps/operations/` unless they start with `apps/`.

## 1. Authentication and sessions

- [ ] Web routes use `auth`, `active`, `verified`; mobile/API routes use `auth:sanctum`, `active`, `api-token` (aliases in `bootstrap/app.php`).
- [ ] `EnsurePersonalAccessToken` still requires `tokenCan('api-token')`; new token types get their own ability, never `*`.
- [ ] `ValidateActiveSession` and `EnsureWebWorkspaceRole` stay in the web group; `EnsureWebWorkspaceRole` stays ahead of `SubstituteBindings` so field accounts are refused before a bound model can leak existence.
- [ ] Login, 2FA, password reset and handover claim keep their named limiters (`login`, `password-reset`, `handover-claims`). See `Docs/architecture/authentication-and-recovery.md`.
- [ ] Signed URLs keep `signed` + throttle; `trustProxies` must not start trusting `X-Forwarded-Host`.

## 2. Authorization (RBAC)

- [ ] Every controller action calls `Gate::authorize()` or relies on a FormRequest `authorize()` that checks a policy — never `return true` without reason.
- [ ] Policies live beside the model (`app/Modules/<Module>/Policies/`, `app/Platform/<Area>/Policies/`) and check Spatie roles/permissions on the actor. Only the three `RoleName` cases exist (system administrator, operations manager, crane operator); there is no dispatcher role.
- [ ] Record-level access: a Crane Operator can only reach their own assignments, DVIRs, fuel logs and SOS incidents. Check the query scope, not only the role.
- [ ] Reverb channels in `routes/channels.php` (`operations.workspace`, `operations.sos`, `operations.safety`) authorize by role.
- [ ] New permissions are added to `tests/Feature/Authorization/RolePermissionMatrixTest.php`.
- [ ] Inertia props expose only what the role may see; hiding a button is not authorization.

## 3. Input validation and mass assignment

- [ ] Validation lives in a FormRequest (`app/Modules/*/Http/Requests/`), with `rules()` that bound type, length, enum (`Rule::enum`) and existence (`Rule::exists` scoped where needed).
- [ ] Controllers pass `$request->validated()` (or a Data object), never `$request->all()` / `input()` into `create()`/`update()`/`fill()`.
- [ ] Models use an explicit `$fillable` list, or the `#[Fillable([...])]` attribute as `User` does; no `role`, `is_active`, `version` or foreign keys an actor should not set.
- [ ] Dispatch mutation requests carry `version` and the action compares it.

## 4. Injection

- [ ] SQL: Eloquent / query builder only. Every `DB::raw`, `whereRaw`, `selectRaw`, `orderByRaw` uses `?` bindings; sort/filter columns come from an allowlist.
- [ ] Command injection: no `exec`, `shell_exec`, `system`, `passthru`, `proc_open`, backticks. If a process is required use `Illuminate\Support\Facades\Process` with the array (argv) form and allowlisted arguments; never build a command string from input.
- [ ] Path traversal: storage paths are generated server-side (UUID filenames); client filenames are metadata only.
- [ ] CSV exports (`app/Platform/Reporting/Exports/`): cells starting with `=`, `+`, `-`, `@` from user data are neutralised.
- [ ] mPDF reports: user text is escaped before it reaches HTML templates.

## 5. XSS, CSP and browser isolation

- [ ] React renders user data as text. Any `dangerouslySetInnerHTML` in `resources/js/` needs a reason and sanitised input; Blade uses `{{ }}`, not `{!! !!}`.
- [ ] `EnforceSecurityHeaders` keeps the nonce CSP (`Vite::useCspNonce()`); no `unsafe-inline` / `unsafe-eval` added to `script-src`.
- [ ] `EnforceFetchMetadata` still runs before cookies/session in the web group.
- [ ] `config/cors.php` origins come from env; credentials are not combined with wildcard origins.
- [ ] Tests: `tests/Feature/Security/SecurityHeadersTest.php`, `FetchMetadataAndReportingTest.php`, `CorsSecurityTest.php`.

## 6. CSRF

- [ ] All state-changing web routes are POST/PUT/PATCH/DELETE under the web group (Inertia sends the XSRF token).
- [ ] `validateCsrfTokens(except: [...])` in `bootstrap/app.php` lists only `security/csp-report`.

## 7. Rate limiting

- [ ] New endpoints use a named limiter from `app/Providers/AppServiceProvider.php` or an explicit `throttle:N,1`. Expensive ones (exports, GPT, uploads, geocoding, weather, SOS) use their dedicated limiter.
- [ ] Limiters key on user ID, then IP. Integration ingress uses `throttle:integrations-ingress` plus `integration.throttle` after the signature check.
- [ ] Covered by `tests/Feature/Security/RateLimitingTest.php`.

## 8. Concurrency and state integrity

- [ ] Resource allocation, Hours of Service transitions and safety lockouts: `DB::transaction` + `lockForUpdate()`, acquiring rows in ascending `id` order (`->orderBy('id')->lockForUpdate()`, as in `app/Modules/Assignment/Actions/AssignDispatchResources.php`).
- [ ] The re-read happens inside the lock; no decision made on a value read before `lockForUpdate()`.
- [ ] Dispatch mutations check `$job->version` and reject a stale one: `App\Shared\Http\Exceptions\VersionConflictException` (409 `stale_version`) in API controllers, a `version` validation error in web and planning actions.
- [ ] DOLE-OSHC caps stay server-side: 9.0h warning, 10.0h hard cap (`SweepHosOperatingCapJob`).
- [ ] DVIR critical defect → asset `UnderMaintenance` happens in the same transaction as the inspection.

## 9. Idempotency

- [ ] Mutating API endpoints call `App\Platform\Idempotency\Services\IdempotentCommandService::resolveCommandId()` and `process()`; the key is a UUID v4 from `Idempotency-Key`, `X-Command-Id` or `command_id` and mismatches are rejected.
- [ ] Replays return the stored response; a different payload under the same key is a conflict, not a second write.
- [ ] Integration ingress uses `IntegrationIdempotencyKey`; keys are pruned (`integrations:prune-idempotency-keys`).

## 10. Service-to-service HMAC

- [ ] Operations → Tracking: `HttpTrackingClient` signs `method \n canonical target \n timestamp \n payload digest`; `apps/tracking/app/Http/Middleware/ValidateServiceSignature.php` checks `X-Service-Name`, `X-Timestamp` (300s window), `X-Payload-Digest`, `X-Signature` with `hash_equals`.
- [ ] External peers: `VerifyExternalServiceSignature` runs before `ThrottleVerifiedIntegrationPeer` and before `SubstituteBindings` (priority list in `bootstrap/app.php`).
- [ ] Secrets (`TRACKING_SERVICE_SECRET`, integration signing secrets) pass `App\Platform\Security\Support\SigningSecretValidator`; no placeholders in production.
- [ ] Tests: `apps/tracking/tests/Tracking/ServiceAuthenticationTest.php`, `SecurityHardeningTest.php`, and `tests/Feature/Integrations/`.

## 11. Outbound HTTP and SSRF

- [ ] Target URLs come from config, not from request input or editable DB rows. If a URL is configurable by a user, it goes through `App\Platform\Integrations\Support\IntegrationUrlGuard` (scheme/host allowlist, DNS resolution with IP pinning, blocks loopback, link-local, cloud metadata and CGNAT).
- [ ] Calls set `timeout()` / `connectTimeout()` and `->withoutRedirecting()` (as `HttpExternalIntegrationClient` and `WebhookSosEscalationDelivery` do).
- [ ] TLS verification is only relaxed in `local`/`testing` (see `LocationWeatherService`).
- [ ] Responses from geocoders, weather, push and OpenAI are validated before use and never rendered as HTML.

## 12. File uploads (Cloudflare R2 / S3)

- [ ] `UploadAttachmentAction`: validate via `AttachmentFilePolicy::validate()` (server-side MIME), authorize `uploadTo`, stage the file to storage **outside** the transaction, persist in `DB::transaction`, delete the staged object on failure.
- [ ] Protected files live only on private disks: `config/attachments.php` defaults to `private`, protected documents to `r2-private`, and `StorageFallbackService::resolveProtectedDisk()` rejects any public disk. `r2` and `r2-public` are **public** disks and must never hold attachments or documents. Downloads go through an authorized controller with `throttle:downloads`, or short-lived signed URLs.
- [ ] Image size/decompression limits: `npm run security:image-size`.
- [ ] Retention jobs (`PruneExpiredAttachmentsJob`, `PruneExpiredExportsJob`) still scheduled.

## 13. Secrets, PII and logging

- [ ] No secrets in code, tests, fixtures, docs or `.env.example` (placeholders only). `.env` files are gitignored.
- [ ] `Log::*` context carries IDs and the request ID (`AssignRequestId`), not tokens, OTPs, passwords, phone numbers, emails or coordinates.
- [ ] Error responses are generic with a request ID; `APP_DEBUG` is false outside local.
- [ ] GPT: context built by `BoundedContextBuilder`, redacted by `SensitiveTextRedactor`; cost/token caps from `OPENAI_*` config; recommendations pruned (`PruneGptRecommendationsJob`).
- [ ] Location data: 30-day retention (`location:prune` in Tracking, `PruneSosIncidentCoordinatesJob` in Operations).
- [ ] SOS: escalation webhook is signed (`X-Sos-Signature`) and carries an idempotency key; no public-authority auto-contact.

## 14. Dependencies

- [ ] `composer --working-dir=apps/operations audit --locked`, `composer --working-dir=apps/tracking audit --locked`, `npm audit --omit=dev --audit-level=high` are clean or each advisory is explained.
- [ ] Lockfiles changed only with the manifest; Dependabot config is `.github/dependabot.yml`.
