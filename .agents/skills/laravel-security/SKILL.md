---
name: laravel-security
description: Implement secure Laravel code in Core-2 (apps/operations, apps/tracking) — auth middleware, policies, input validation, uploads, rate limits, sessions, secrets, outbound HTTP, signed requests. To review or audit existing code for vulnerabilities, use security-review.
origin: ECC, rewritten for Core-2
version: 2.0.0
---

# Laravel Security in Core-2

How to write the secure version. `security-review` is the audit checklist that finds problems. Most protections already exist: extend them, never add a second copy.

Paths are relative to `apps/operations/` unless they start with `apps/`.

## Already in place

| Concern | Owner |
| :--- | :--- |
| CSRF | Web group in `bootstrap/app.php`; only `security/csp-report` is exempt. Inertia sends the token |
| CSP and security headers | `EnforceSecurityHeaders` (per-request nonce). Do not add another header middleware: it would overwrite the nonce policy |
| Cross-site request isolation | `EnforceFetchMetadata` |
| CORS | `config/cors.php`, from `CORS_ALLOWED_ORIGINS`; wildcards are rejected |
| Proxies | `trustProxies` in `bootstrap/app.php`; `X-Forwarded-Host` is deliberately not trusted |
| Sessions | `config/session.php`: secure cookie and encryption on by default in production, HTTP-only, `lax` |
| Password policy | `Password::defaults()` in `app/Providers/AppServiceProvider.php` |
| Error format | Exception handlers in `bootstrap/app.php`: generic message plus `request_id` |

If one of these blocks a feature, explain the conflict to the user instead of loosening it.

## Authentication

- Field API routes: `['auth:sanctum', 'active', 'api-token', 'throttle:...']`. Web routes: `['auth', 'active', 'verified']`. Copy the neighbouring group.
- Tokens expire through `config/sanctum.php`; there is no refresh-token flow. Issue tokens with named abilities, not `*`, and revoke them on logout, password change and suspension.
- Regenerate the session on login and privilege change.
- A password change must also rotate the current session and revoke other sessions and tokens. Extend the existing flow in `AccountSettingsController` (web) or `AccountApiController` (API) instead of writing `$user->update(['password' => ...])` somewhere new.
- Validate new passwords with `Password::defaults()`, not a hand-written rule. It is `null` in `local` and `testing`, so tests do not exercise the production policy.

## Authorization

Every endpoint needs a server-side check. Hiding a control in the UI is not one.

```php
Gate::authorize('update', $fuelRequest);              // controller
Gate::forUser($actor)->authorize('activate', $job);   // action
```

- `$this->authorize()` does not exist here, because the base `Controller` is empty.
- Policies live in the module (`app/Modules/<Module>/Policies/`) and are registered with `Gate::policy()` in its provider. Check Spatie permissions through `PermissionName`, never a role sent by the client.
- Check the record as well as the role: an operator reaches only their own assignments, inspections, fuel requests and SOS incidents. Scope list queries too, for example with `visibleTo($user)`.
- A FormRequest may return `true` from `authorize()` only when the controller or action authorizes the loaded model.
- Add new permissions to `RolePermissionSeeder` and `tests/Feature/Authorization/RolePermissionMatrixTest.php`.

## Input

- Validate in a FormRequest with types, bounds, enums and `exists`. Use `$request->validated()`, never `$request->all()`.
- Keep `$fillable` explicit. Leave out `is_active`, roles and other fields the actor must not set; assign those in the action.
- Bind values in raw SQL (`whereRaw('lower(code) = ?', [$code])`). Pick sort columns and directions from an allowlist, because bindings do not protect identifiers.
- Never build shell commands or storage paths from input.
- Render user text as text. No HTML sanitizer is installed, so do not use `{!! !!}` or `dangerouslySetInnerHTML` with user data.

## File uploads

Use `App\Platform\Attachments\Actions\UploadAttachmentAction`. It checks the file with `AttachmentFilePolicy`, stores it outside the database transaction and removes it if the write fails.

- Protected files belong on a disk from `StorageFallbackService::resolveProtectedDisk()`. The `public`, `r2` and `r2-public` disks are public.
- Serve files through an authorized controller with `throttle:downloads`, or a short-lived signed URL. A signature proves the link was issued, not who is using it, so authorize as well when the file is sensitive.

## Rate limits

Reuse a named limiter from `AppServiceProvider`: `login`, `password-reset`, `uploads`, `downloads`, `exports`, `gpt`, `geocoding`, `weather`, `location`, `sos`, `handover-claims`, `integrations`. Otherwise use `throttle:N,1`, or add a limiter there keyed by user ID, then IP. Test it in `tests/Feature/Security/RateLimitingTest.php`.

## Service calls and outbound HTTP

- Operations signs calls to Tracking in `HttpTrackingClient`, and `ValidateServiceSignature` in `apps/tracking` verifies them. Change both sides and their tests together.
- External peers go through `VerifyExternalServiceSignature`. Compare signatures with `hash_equals()`.
- Outbound URLs come from config. Pass any configurable URL through `IntegrationUrlGuard`, and set `timeout()`, `connectTimeout()` and `withoutRedirecting()`.

## Secrets, encryption and logs

- Read secrets with `config()`, backed by `env()` in `config/*.php`. Put only placeholders in `.env.example`. Validate signing secrets with `SigningSecretValidator`.
- Encrypt sensitive columns with the `encrypted` cast. They cannot be searched, so add a keyed hash column if you need lookups.
- Changing `APP_KEY` makes sessions and encrypted columns unreadable unless the old key is kept in `APP_PREVIOUS_KEYS`. If a secret leaked, rotate it before cleaning up history.
- Log IDs and the request ID only. Leave out tokens, OTPs, emails, phone numbers and coordinates entirely. Redact text with `SensitiveTextRedactor` before it reaches GPT.

## Before reporting done

Add tests for the refused cases (401, 403, 422, 429), run the suites in `tests/Feature/Security/` and `tests/Feature/Authorization/`, and run `composer --working-dir=apps/operations audit --locked` if dependencies changed. For auth, uploads, signing or secrets, finish with `security-review`.
