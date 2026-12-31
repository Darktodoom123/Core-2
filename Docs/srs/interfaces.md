# External interfaces

Part of the [Core-2 SRS](README.md). Endpoint-level detail lives in
[architecture/API.md](../architecture/API.md); this file states the
requirements on each boundary.

## I.1 User interfaces

- **IF-UI-001** · Implemented — **Web** (Inertia + React, `apps/operations`)
  for System Administrators and Operations Managers. Browser mutations use
  session authentication, CSRF protection, Inertia redirects, validation
  errors and typed flash messages. Visual rules: [design/Design.md](../design/Design.md).
- **IF-UI-002** · Implemented — **Field app** (Expo / React Native,
  `packages/field-mobile`) for Operators on Android 11+ phones. It shows only
  the Operator's own assigned work. Visual rules: [design/mobile.md](../design/mobile.md).
  Field lifecycle detail: [prds/mobile-prd/mobile-lifecycle-v1.1.md](../prds/mobile-prd/mobile-lifecycle-v1.1.md).
- **IF-UI-003** · Implemented — The phone's **Directions** action hands
  navigation to the device maps app (site pin, or address if no pin). Core-2
  has no in-app routing and does not apply truck bans or clearances; dispatch
  writes heavy-transit routes into the site notes.
- **IF-UI-004** · Implemented — **Search or jump** on the web: a search field at
  the top of the sidebar, also opened with Ctrl K (`CommandPaletteModal`),
  finds dispatches, assets and people by reference or name via
  `GET /operations/search` (`WorkspaceSearchController`) and opens the chosen
  record. Results are filtered server-side by the signed-in user's permissions.
  It also offers the action New dispatch to a user who may create one, which
  opens the booking form. It only navigates and never changes a record.
- **IF-UI-005** · Implemented — **Handled today** on the web home screen (Today):
  a short list of the items the signed-in user closed today (approved,
  rejected, assigned, acknowledged), newest first, each linking to its
  record. It is read-only and built from the audit trail scoped strictly to
  `actor_id = $user->id` (`OperationsWorkspaceViewModel::handledToday`), so
  Operations Managers see only their own recorded actions without `audit.view`.
  Sign-in and session events (`user.login`, `user.logout`, session and
  trusted-device revocations) are left out, because they are not operations
  work.

## I.2 Field mobile API

- **IF-MOB-001** · Implemented — Versioned JSON API under `/api/v1`,
  authenticated with Sanctum bearer tokens, using the same domain actions and
  authorization as the web.
- **IF-MOB-002** · Implemented — Mutating calls carry a UUID v4 command ID
  (`command_id`, `X-Command-Id` or `Idempotency-Key`) and, where the record
  is versioned, the expected version. A replay returns the first result; a
  version conflict returns 409 with the current state.
- **IF-MOB-003** · Implemented — `GET /api/v1/dispatch-jobs` returns live jobs
  only; `?scope=history` returns the Operator's finished jobs from the last 30
  days (`?days=` up to 90). A job is in an Operator's history only if they
  were still assigned when it finished.

## I.3 Tracking service

- **IF-TRK-001** · Implemented — Operations calls the Tracking service
  (`apps/tracking`) at `/internal/v1/locations` (ingest, latest, history; the
  asset trip-history screen also reads history, see FR-TRK-004)
  through `TrackingClientInterface`. Tracking has its own database
  `core2_ms_tracking`.
- **IF-TRK-002** · Implemented — Every request is signed with HMAC-SHA256 and
  carries `X-Service-Name`, `X-Timestamp` and `X-Payload-Digest`. Requests
  more than 300 seconds from server time, from an unknown service, or with a
  bad signature are refused. `ValidateServiceSignature`
- **IF-TRK-003** · Implemented — `/ready` reports Tracking readiness.

## I.4 Upstream Alibaton systems

None of these is connected today. Until they are, the related data in Core-2
is local or seeded. The contracts (push or pull, authentication, IDs) are
**not yet agreed** — do not invent them; ask the product owner.

| ID | System | Status | Requirement |
| :--- | :--- | :--- | :--- |
| **IF-C1-001** | Core 1 | Planned | Accept only `service` and `rental` handoffs. Keep the Core 1 source reference and source timestamp, and use an idempotency key so retries cannot duplicate records. A handoff passes every Core-2 check (authentication, validation, authorization, availability, readiness, qualification, conflict, concurrency, audit) before it changes anything. |
| **IF-C3-001** | Core 3 | Planned | Provide the asset register and equipment inspections as a future feed. Core-2 does not register assets; it reads the register from Core 3 (FR-AST-001, decided 2026-11-20). Until the feed is connected, assets come from seed data. The contract and how feed records match local assets are not yet agreed. |
| **IF-C4-001** | Core 4 | Planned | Provide asset permits and documents (`asset_documents`). Core-2 keeps soft-deleted history so it can act as a mirror. Until then, local create/edit stays. |
| **IF-HR-001** | Core HR | Planned | Provide employee identity, employment status, and personnel credentials (`personnel_credentials`, e.g. LTO licences and TESDA NC II / operator certifications) keyed by `employee_number`. Core-2 keeps soft-deleted credential history so it can act as a mirror; until Core HR is connected, local create/edit stays. On `Resigned` or `Terminated`, Core-2 deactivates the user, sets availability `unavailable`, revokes all sessions and tokens, and flags active assignments for reassignment. |
| **IF-WFM-001** | Workforce Management | Planned | Provide approved leave and rosters. Leave sets availability `on_leave`, which blocks assignment. |
| **IF-WFM-002** | Workforce Management | Planned | Receive certified field hours and job completion times for timesheets. |

Background on the HR boundary: [architecture/hr-workforce-integration.md](../architecture/hr-workforce-integration.md).

## I.5 Third-party providers

- **IF-EXT-001** · Implemented — **OpenAI** (`gpt-6-luna`) at
  `OPENAI_BASE_URL`, only from the `ai` queue, within the limits in
  [BR-AI-003](shared-services.md). `OPENAI_FAKE=true` uses a local fake.
- **IF-EXT-002** · Implemented — **Open-Meteo** weather for pinned site
  coordinates (60 requests per minute per user).
- **IF-EXT-003** · Implemented — **Reverse geocoding** (coordinates to
  address), providers tried in order, cached server-side (120 requests per
  minute per user).
- **IF-EXT-004** · Implemented — **Map tiles** for MapLibre GL from a
  configurable basemap provider (Stadia Maps).
- **IF-EXT-005** · Implemented — **Object storage** (Cloudflare R2 / S3) for
  private attachments, DVIR photos and exports. Uploads happen outside
  database transactions; a failed transaction deletes the uploaded file.
- **IF-EXT-006** · Implemented — **Push notifications** to the field app
  (`config/push.php`).
