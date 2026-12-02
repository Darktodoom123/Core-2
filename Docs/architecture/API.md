# Core Transaction 2 — HTTP API

**Last updated:** 2026-10-07  
**Current style:** Inertia page delivery with redirect/error/typed-flash mutations for the live workspace slice; REST API v2 (`/api/v2`) for next-gen dispatch domain commands; REST API v1 (`/api/v1`) for field mobile clients; Rental unrouted `/operations` controllers are transitional session-authenticated JSON-only boundaries.

## Conventions

- Operational routes use Laravel's `web` stack, session authentication, CSRF, active-account middleware (`active`), verified email (`verified`), and `120/minute` throttling.
- Browser mutations use Inertia 3 redirects and typed `flash` data (`flash.banner`, `flash.toast`).
  Resource assignment redirects to its dispatch detail page; most other successful writes redirect to `/`. Validation returns Laravel's normal error bag.
- REST API v1 (`/api/v1`) and v2 (`/api/v2`) require Laravel Sanctum bearer device tokens (`auth:sanctum`), active accounts (`active`), and token scope checks (`api-token`).
- Typical failures are `401` unauthenticated, `403` unauthorized, `404` missing/scoped record, `409` optimistic version conflict, `422` validation or state conflict, and `429` throttled.
- Dedicated throttles protect sensitive surfaces: `throttle:5,1` for login/forgot-password, `throttle:6,1` for email verification, `throttle:uploads` for attachments, `throttle:exports` for CSV/PDF generation, `throttle:gpt` for advisory recommendations, `throttle:location` for GPS telemetry, and `throttle:sos` for emergency operations.
- Realtime WebSocket updates are broadcast via Laravel Reverb on private channels (`operations.workspace`, `operations.sos`).

## Authentication and workspace

Browser login uses the normalized `username` credential; password reset and email verification continue to use `email`. The web login field accepts the same documented 3–50 character lowercase ASCII alphanumeric format as the mobile API.

| Method | Path | Purpose |
| --- | --- | --- |
| GET/POST | `/login` | Render/authenticate internal user; POST throttled 5/minute |
| POST | `/logout` | Invalidate session |
| GET/POST | `/forgot-password` | Render/request password reset |
| GET/POST | `/reset-password...` | Render/complete reset |
| GET/POST | `/verify-email...` | Notice, signed verification, resend |
| GET | `/` | Render capability-scoped Inertia workspace |
| GET | `/operations/dispatch-desk/jobs` | Search and paginate permitted dispatch jobs for the office desk |
| GET | `/api/user` | Return Sanctum bearer-authenticated (`api-token`) user profile |

Local `/dev/*` helpers are development-only and are not production API contracts.

### Office dispatch search (2026-09-06)

`GET /operations/dispatch-desk/jobs` uses the authenticated, active, verified,
120/minute web boundary plus `DispatchJob::viewAny` and row visibility. It returns
`{jobs, total, current_page, last_page, per_page}` with 25 jobs per page, using the
workspace job view model and existing assignment visibility restrictions.

Parameters: `view` (`schedule`, `in-progress`, `history`), optional `q` (at most
200 characters), `source` (`all`, `manual`, `service_request`,
`rental_reservation`), and `page` (1–1,000,000). Schedule requires
timezone-qualified ISO timestamps `ends_after` and `starts_before`, with the
latter strictly later. Jobs must overlap that interval, except fully undated
preparation work. Search and source filtering precede pagination; sorting is
deterministic. Attention checks remain client-side and explicitly page-scoped.

### Login credential contract

Web login uses the normalized `username` field. The browser login field is trimmed and lowercased before validation and lookup; it must use only `a-z`, `0-9`, `.`, `_`, and `-`, be 3-50 characters, and begin and end with an alphanumeric character. The email address remains unique and is used for email verification, password reset, account recovery, and notifications.

Mobile clients use `username` as the canonical credential in `POST /api/v1/auth/login`. During the temporary compatibility window, older installed APKs may submit `email` instead; the server normalizes that legacy identifier and applies the same authentication gates. A request must submit one identifier, not both. The default compatibility date is 2026-11-07 and can be overridden with `AUTH_LEGACY_EMAIL_LOGIN_UNTIL`.

Invalid credentials use a generic response and do not reveal whether a username or email exists. Throttling uses the normalized submitted identifier plus IP.

## Core 1 integration boundary

Core 2 is a downstream operational system. Core 1 owns Sales, CRM, Client, Job Order, Rental, and Project Management and sends Core 2 two transaction types: **service and rental**. Core 1 commercial sales are outside Core 2; Core 2 does not receive or fulfill sale handoffs. The incoming handoff carries the Core 1 transaction type, unique source reference, client reference, job/project reference when applicable, requested equipment, schedule and location, requirements, source status/timestamp, and an idempotency key.

Core 2 validates every handoff against its own authorization, asset readiness, availability, qualification, conflict, approval, concurrency, and audit rules. Direct session-authenticated creation routes in `/operations` are transitional compatibility paths.

## Core 4 integration boundary (DRAFT — not implemented)

> **Status:** Proposal dated 2026-10-07, for review by the Core 2 and Core 4 teams. Nothing in this section exists in code yet. Until it ships, Core 2's own document and credential screens (`/operations/assets/{operationalAsset}/documents…`, `/operations/users/{user}/credentials…`) are a **temporary stand-in** and should not be extended.

Core 4 owns fleet documents and permits (`asset_documents`) and personnel credentials (`personnel_credentials`). Core 2 keeps a **read-only mirror** because dispatch readiness, the fleet and personnel screens, and the field app read these records locally. For example, `DispatchReadinessResourceEvaluator` blocks a dispatch with `personnel_credential_missing` or `personnel_credential_invalid`.

### Direction and transport

- **Push, Core 4 → Core 2.** Core 4 sends one event per request to `POST /api/v1/integrations/core4/documents`.
- **Authentication** uses the same HMAC-SHA256 scheme as the Tracking service (`ValidateServiceSignature`):
  - `X-Service-Name: core4`
  - `X-Timestamp`: Unix seconds, accepted within ±300 s
  - `X-Payload-Digest`: SHA-256 of the raw body
  - `X-Signature`: `HMAC-SHA256(METHOD + "\n" + TARGET + "\n" + TIMESTAMP + "\n" + DIGEST, secret)` where `TARGET` is `PATH` or `PATH?CANONICAL_SORTED_QUERY` when query parameters are present
  - The secret is new and only for Core 4. It is proposed as `CORE4_SIGNING_SECRET`. Production refuses placeholder or short secrets, as Tracking does.
- The endpoint has no session or user. Audit events record the actor as the Core 4 integration.

### Event payload

```json
{
  "event_id": "7f1c2a9e-5b6d-4c1e-9a0f-2d3b4c5d6e7f",
  "event_type": "document.issued",
  "occurred_at": "2026-10-07T08:00:00+08:00",
  "document": {
    "core4_id": "C4-DOC-000123",
    "version": 3,
    "subject": { "type": "asset", "asset_code": "MOB-CRN-401" },
    "category": "road_permits",
    "credential_type": null,
    "number": "DPWH-NCR-2026-SP-8821",
    "title": "DPWH Special Road Transit Permit",
    "issuing_authority": "Department of Public Works and Highways",
    "issued_at": "2026-08-01",
    "expires_at": "2027-02-01",
    "status": "active",
    "supersedes_core4_id": "C4-DOC-000098",
    "file": {
      "url": "https://core4.example/files/…(short-lived signed URL)",
      "sha256": "…",
      "mime_type": "application/pdf",
      "size_bytes": 182044,
      "filename": "permit_8821.pdf"
    }
  }
}
```

| Field | Rule |
| --- | --- |
| `event_id` | UUID v4, unique per event. It is the idempotency key. |
| `event_type` | `document.issued`, `document.updated` (metadata, renewal, status change or new file), or `document.withdrawn` (removed in Core 4). |
| `document.core4_id` | Core 4's stable ID. Core 2 matches on this, never on `number`. |
| `document.version` | Integer that rises with every change in Core 4. Core 2 uses it to reject out-of-order events. |
| `subject.type` | `asset` maps to `asset_documents` and needs `asset_code` (`operational_assets.code`). `person` maps to `personnel_credentials` and needs `employee_number` (`personnel_profiles.employee_number`). |
| `category` | For an asset: one of `road_permits`, `load_test_certs`, `insurance`, `registrations`, `emission_certs`, `other`. For a person: `driver_license`, `operator_certification` or `qualification`, with the detail in `credential_type`. |
| `status` | `active`, `revoked` or `superseded`, the same values Core 2 already uses. |
| `file` | Optional on `document.updated` when the file did not change. Must be PDF, JPEG, PNG or HEIC, at most 10 MB, matching `AttachmentFilePolicy`. |

### How Core 2 applies an event

1. **Before any database write:** verify the signature. Then download `file.url`, check its SHA-256 and MIME type, and store it in private storage. The download is remote I/O, so it stays outside the transaction.
2. **In one transaction:**
   - Lock the mirrored record by `core4_id`.
   - Skip the event if `event_id` was already applied, or if `version` is not higher than the stored version.
   - Apply the change:
     - `issued` / `updated` creates or updates the record. If the record was soft-deleted, it is restored.
     - `withdrawn` soft-deletes the record and keeps its file as evidence. This is the soft-delete lifecycle already in place.
     - `supersedes_core4_id` marks the earlier document `superseded`.
   - Write an audit event.
3. **If step 2 fails,** delete the file stored in step 1. A replaced file is removed from storage only after commit.

### Responses and retries

| Status | Body `outcome` | Core 4 should |
| --- | --- | --- |
| 200 | `created`, `updated`, `withdrawn`, `duplicate` (event already applied) or `stale` (older version ignored) | Treat as delivered |
| 401 | — (bad or expired signature) | Fix the signing setup; do not retry unchanged |
| 422 | `subject_not_found`, `invalid_category`, `file_rejected` or `validation_failed`, with field errors | Fix the data; do not retry unchanged |
| 429 / 5xx / timeout | — | Retry with exponential backoff, using the same `event_id` |

### Cutover and read-only Core 2

- One switch (proposed `CORE4_DOCUMENTS_ENABLED`) turns on the inbound endpoint and makes Core 2 read-only in the same step:
  - The manual create, edit, replace, delete and restore routes for documents and credentials are removed or reject writes.
  - Their buttons are hidden.
  - Downloads, listings and the field app read endpoints are unchanged.
- Each mirrored record stores its origin. Proposed new columns: `source` (`core4` or `core2_manual`), `external_reference` (`core4_id`) and `external_version`. They go on both `asset_documents` and `personnel_credentials`.
- Manually entered records that exist at cutover still need a decision (see the open questions below).

### Open questions for Core 4

1. **File transfer:** is a short-lived signed URL acceptable, or must files be sent inline (multipart)?
2. **Bulk load at cutover:** will Core 4 replay every current document as events, or should Core 2 pull a full snapshot (for example `GET {core4}/documents?updated_since=`) for the first load and a nightly reconciliation?
3. **Identifying people:** is `employee_number` always set for operators? Some Core 2 personnel profiles have none today, and those people could not be matched.
4. **Manual records at cutover:** should Core 2's manually entered records be replaced by the Core 4 copies, or kept as history until Core 4 sends a match?
5. **Who reads document status:** does Core 4 need a callback when Core 2 rejects an event, or is the HTTP response enough?

## Operations endpoints

The operations routes implement the **5 core operational modules** and **2 inbound business flows** (Service and Rental, plus direct dispatch) through a shared session-authenticated Laravel boundary:

### 5 Core Operational Modules
- **Dispatch Job and Scheduling (Real-Time Activation)** (`app/Modules/Dispatch`) — clients, service requests, dispatch jobs, approvals, activation, geospatial coordination, project planning, and status progression.
- **Assign Driver/Operator and Equipment** (`app/Modules/Assignment`) — assignment commands, offers, designated leads, server-side eligibility/conflict validation, and Hours of Service (HoS) compliance.
- **Fleet Management** (`app/Modules/Fleet`) — transport trucks, flatbeds, lowbed trailers, escort vehicles, and Driver Vehicle Inspection Reports (DVIR).
- **Crane and Equipment Management** (`app/Modules/CraneEquipment`) — mobile cranes, crawler cranes, boom extensions, load charts, safety certifications, and pre-lift inspections.
- **Fuel Management** (`app/Modules/Fuel`) — fuel requests, ordered status transitions, verified fuel logs, burn rate baselines, variance calculation, and automated anomaly detection.

### Inbound Business Flow Adapters
- **Rental Operations Flow** (`app/Modules/Rental`) — reservation creation, approval, operator assignment, checkout/return condition diffs, and return check-in.

### Module 1: Dispatch Job and Scheduling — intake

| Method | Path | Access | Request highlights |
| --- | --- | --- | --- |
| GET | `/operations/clients` | `dispatch.view_all` | 50/page, company order |
| POST | `/operations/clients` | `dispatch.create` | `code`, `company_name`, optional contact fields; browser writes redirect with typed flash |
| GET | `/operations/service-requests` | `dispatch.view_all` | 50/page with client |
| POST | `/operations/service-requests` | `dispatch.create` | Active client, reference/project/service/location, priority, optional schedule/requirements/notes; browser writes redirect with typed flash |

### Modules 1–2: Dispatch, approval, and assignment

| Method | Path | Access | Request highlights |
| --- | --- | --- | --- |
| GET | `/operations/dispatch-jobs` | Dispatch view policy | Scoped, 25/page |
| POST | `/operations/dispatch-jobs` | `dispatch.create` | Reference/schedule plus direct details or `service_request_id`; linked fields are derived from the request |
| GET | `/operations/dispatch-jobs/{dispatchJob}` | Visible scope + view policy | Inertia detail workspace; current assignments plus role-scoped eligibility/conflict data |
| PATCH | `/operations/dispatch-jobs/{dispatchJob}/site-coordinates` | `dispatch.update` | `site_latitude`, `site_longitude`; updates job site geocoordinates |
| PATCH | `/operations/dispatch-jobs/{dispatchJob}/crane-slots` | `dispatch.update` | `planned_crane_slots` JSON array for crane pad positioning |
| PATCH | `/operations/dispatch-jobs/{dispatchJob}/assets/{assetAssignment}/site-coordinates` | `dispatch.update` | Asset-specific `site_latitude`, `site_longitude` positioning |
| POST | `/operations/dispatch-jobs/{dispatchJob}/assignments` | `assignments.create` + job policy | `personnel[]`, `assets[]`; redirects to detail with typed flash or validation errors |
| POST | `/operations/dispatch-jobs/{dispatchJob}/reassign` | `assignments.reassign` + visible-job policy | `end_personnel_assignment_ids[]`, `end_asset_assignment_ids[]`, replacement resources, required `version`, optional `reason` |
| POST | `/operations/dispatch-jobs/{dispatchJob}/assignments/{assignment}/response` | Assigned worker + `dispatch.respond_own` | `response` (accepted/rejected), required `reason` on rejection, `version`; redirects to detail with typed flash |
| POST | `/operations/dispatch-jobs/{dispatchJob}/activate` | Activate policy | `version`; rechecks safety, locks resources, and redirects to dispatch detail |
| POST | `/operations/dispatch-jobs/{dispatchJob}/status` | Active assigned worker + status permission | `status`, `version`; redirects to detail with typed flash, validation error, or stale-version recovery |
| POST | `/operations/dispatch-jobs/{dispatchJob}/cancel` | `dispatch.cancel` or `dispatch.approve_cancel` | Required `reason` and `version`; closes active assignments, increments version, and redirects with typed flash |
| POST | `/operations/dispatch-jobs/{dispatchJob}/reopen` | `dispatch.approve_cancel` or `archive.manage` | Optional `reason` and `version`; only cancelled jobs return to `draft` |
| POST | `/operations/dispatch-jobs/{dispatchJob}/archive` | `archive.manage` | Optional `reason`; soft-deletes non-active-field jobs, closes active assignment intervals, and increments version |
| POST | `/operations/dispatch-jobs/{dispatchJob}/restore` | `archive.manage` | Optional `reason`; restores soft-deleted job while preserving lifecycle status |
| POST | `/operations/approval-requests/{approvalRequest}/decision` | Approval permission + independent actor | `decision` (approved/rejected) and required `reason` |

Assignment accepts operators, support equipment, trucks, cranes,
and rigging gear. It rejects repeated resource IDs, role/type mismatches,
inactive, suspended, unavailable, or on-leave personnel, missing/expired
required credentials, asset kind mismatches, non-dispatchable readiness,
blocking maintenance, existing assignment duplicates, and overlapping
personnel or asset schedules. The write rechecks the current database state
inside one transaction after deterministic job/personnel/asset row locks.
stale eligible page cannot bypass conflict checks. Conflicts use the
`resources`, `personnel`, or `assets` validation keys with an operational
explanation. Candidate credential numbers are not included in the page
contract. Activation requires at least one active personnel assignment and one
active asset assignment. It needs no approval for any priority, and approval
requests saved before 2026-10-07 are ignored. Activation locks and revalidates assigned
asset readiness and blocking maintenance, rejects stale versions with an
explicit refresh-and-review browser state, and records an audit attempt before
authorization and safety checks.

Assigned field progression is restricted to an active assignment owned by the
authenticated user. The domain action locks the job and the actor's assignment,
reauthorizes inside the transaction, requires the submitted optimistic version,
and accepts only the immediate canonical successor:
`dispatched → en_route → arrived → working → completed`. Accepting is recorded
on the actor's own assignment (`dispatch.assignment_accepted`) and leaves the
job status unchanged; an `accepted` status sent by older clients is handled the
same way. Starting the route needs that accepted assignment and the signed
pre-trip DVIR. Jobs already in `accepted` move on to `en_route`. Stale
versions use the `version` error key; invalid skips or reversals use `status`.
The status/version update and `dispatch.status_updated` audit event commit
atomically. Assigned-only page and collection payloads whitelist explicit view
model fields and omit co-workers' assignment records.

A service request may create multiple dispatch jobs for staged, retried, or
rescheduled work. Conversion locks the request and atomically creates the draft,
records audit history, and changes the request from `submitted` to
`dispatching` on its first conversion. Later conversions remain allowed while
the request is `dispatching`; every dispatch reference remains globally unique.
Linked writes cannot override the request-owned client, title, site, notes,
priority, or requirements.

Reassignment locks the dispatch and selected resource rows in deterministic
order, rechecks replacement eligibility inside one transaction, and increments
the dispatch version for both direct changes and approval requests. Ended rows
remain available as history. A post-activation change by a user without
`assignments.override` creates a `reassignment_override` approval; an assignment
approver revalidates and applies the complete staged change atomically.
Operations Managers and System Administrators hold the override permission, so
their reassignments apply directly. Stale,
duplicate, unavailable, unsafe, overlapping, cross-job, and terminal-job
requests fail without assignment or audit partial state.

### Module 5: Fuel Management and shared tracking

| Method | Path | Access | Request highlights |
| --- | --- | --- | --- |
| GET | `/operations/fuel-requests` | Own/all fuel policy | 25/page |
| POST | `/operations/fuel-requests` | `fuel.request` | Optional job/asset, quantity, diesel/gasoline, purpose, urgency (`normal`/`urgent`/`critical`), needed_by (≤30 days), current_fuel_level_percent (0–100) |
| POST | `/operations/fuel-requests/{fuelRequest}/status` | Stage permission | status, optional reason; for `logged`: receipt **or** no_receipt_reason (+ no_receipt_note when `other`), optional receipt_number |
| POST | `/operations/fuel-requests/{fuelRequest}/review` | `fuel.approve` (+ `fuel.forward` when `submitted`, + `fuel.verify` for 1-step release); not self-actor | decision `approved`/`rejected`, `fuel_source` (`petron_partner`/`on_site_bowser`/`other_retail`), optional preset/custom station, `external_po_number`, `po_validity_hours` (4–168), reason (required for `rejected` and `other_retail`). Atomically releases to `verified` + generates `FPO-YYYY-NNNN` when `petron_partner` |
| POST | `/operations/fuel-requests/{fuelRequest}/cancel` | `fuel.approve` or `fuel.verify` | required `reason`; cancels `approved`/`verified` request and permanently voids any issued PO |
| PATCH | `/operations/fuel-requests/{fuelRequest}/po-expiry` | `fuel.verify`; not self-actor | required `reason`, `po_validity_hours` (4–168), optional `external_po_number`; extends same-branch Petron PO keeping the same `po_number` |
| POST | `/operations/fuel-requests/{fuelRequest}/reissue` | `fuel.approve` + `fuel.verify`; not self-actor | required `reason`, new `fuel_source`/station/PO options; atomically voids old PO and creates + releases linked replacement with fresh `FPO-YYYY-NNNN` |
| GET | `/operations/fuel-requests/{fuelRequest}/po-slip` | Fuel `view` policy (`throttle:exports`) | Zero-PII mPDF PO slip for `verified`/`logged` Petron POs (`?download=1` optional; `422` for cancelled/non-Petron) |
| POST | `/operations/fuel-requests/{fuelRequest}/proxy-log` | `fuel.record_proxy` (`OperationsManager` only); not self-actor | required `proxy_reason` + standard multipart fuel log payload; creates audited proxy `FuelLog` (`fuel.proxy_logged`) |
| POST | `/operations/fuel-requests/{fuelRequest}/withdraw` | Requester only, `submitted`/`forwarded` | optional reason |
| POST | `/operations/fuel-logs/{fuelLog}/receipt-review` | `fuel.verify` | optional note; clears a pending no-receipt exception |
| GET | `/operations/locations` | `tracking.view_all` | Latest with user, 100/page |
| POST | `/operations/locations` | `tracking.share_own` | Asset?, coordinates, accuracy?, captured time, sharing flag |

Fuel command targets supported today are `forwarded`, `approved`, `rejected`, `verified`, and `logged` (`withdrawn` is reachable through `/withdraw`; `cancelled` through `/cancel` or `/reissue`). The `logged` transition creates strictly one `FuelLog` record (`UNIQUE(fuel_request_id)`) with quantity, derived/entered price per litre, total cost, odometer, hour meter, station, remarks, receipt attachment (or authorized bowser/no-receipt reason), soft anomaly flags, and audit trail.

### Modules 3–4: Fleet and crane/equipment management

| Method | Path | Access | Request highlights |
| --- | --- | --- | --- |
| GET | `/operations/assets` | Own/all asset policy | 50/page |
| POST | `/operations/assets` | Fleet/equipment register | Code, name, kind, optional subtype/specifications |
| POST | `/operations/assets/{operationalAsset}/status` | Kind-specific status permission | Status and reason |
| POST | `/operations/assets/{operationalAsset}/inspections` | Kind-specific inspect permission | Type, result, checklist, findings? |
| POST | `/operations/assets/{operationalAsset}/maintenance` | Kind-specific maintain permission | Defect and blocking flag |
| POST | `/operations/maintenance/{maintenanceWorkOrder}/release` | Kind-specific maintain permission | Work performed and optional parts |

The module-owned catalog routes provide a filtered read boundary without
duplicating the shared asset registry commands:

| Method | Path | Access | Response |
| --- | --- | --- | --- |
| GET | `/operations/fleet/assets` | Fleet own/all visibility | Trucks and vehicles only |
| GET | `/operations/fleet/assets/{operationalAsset}` | Fleet own/all visibility | One truck or vehicle only |
| GET | `/operations/equipment/assets` | Equipment own/all visibility | Cranes and equipment only |
| GET | `/operations/equipment/assets/{operationalAsset}` | Equipment own/all visibility | One crane or equipment record only |

### Rental operations flow (inbound business flow, not a module)

These session-authenticated routes are implemented backend/API slices. They
reuse the existing client, operational-asset, permission, transaction, and
audit boundaries. Creation routes in this section are transitional local
scaffolding. They are not Core 1 endpoints and do not provide the planned Core
2 receiving contract. Customer/commercial and financial workflows remain in
Core 1; the Core 2 operational UI and delivery handoffs remain incomplete.

The routes in this section are intentionally JSON-only transitional commands;
they do not redirect to an Inertia page. They use the `auth`, `active`,
`verified`, and `throttle:120,1` session middleware, retain Laravel CSRF
protection, and authorize the exact permission listed below. A JSON request from
an unauthenticated client returns `401`; inactive, unverified, or unauthorized
accounts return `403`; validation and domain conflicts return `422`; throttled
requests return `429`.

| Method | Path | Permission | Purpose | Success |
| --- | --- | --- | --- | --- |
| GET | `/operations/rental-reservations` | `rental.view` | List authorized rental reservations | `200` |
| POST | `/operations/rental-reservations` | `rental.create` | Create a reservation with server-derived days/totals | `201` |
| POST | `/operations/rental-reservations/{rentalReservation}/approve` | `rental.approve` | Approve after locked availability re-check | `200` |
| POST | `/operations/rental-reservations/{rentalReservation}/operators` | `rental.assign_operator` | Assign a qualified operator to one rental item for the inclusive rental window | `200` |
| POST | `/operations/rental-reservations/{rentalReservation}/checkout` | `rental.checkout` | Record bounded checkout evidence | `200` |
| POST | `/operations/rental-reservations/{rentalReservation}/return` | `rental.return` | Record bounded return evidence | `200` |
| POST | `/operations/rental-reservations/{rentalReservation}/operation-authorization` | `rental.operate` | Recheck checkout, assignment, qualification, asset state, and rental-window eligibility for the authenticated operator | `200` |

Successful responses use the current envelope `{"data": <model-or-paginator>}`.
List responses put Laravel's paginator object under `data` (including its
paginated `data` collection and page metadata); item responses put the
serialized model under `data`. The current transitional controllers do not
claim a stable API Resource schema. JSON validation uses Laravel's
`{"message": "The given data was invalid.", "errors": {"field": ["..."]}}`
shape; authorization and authentication use Laravel's standard `message`
error, and conflict messages are safe operator-facing text only.

Rental request bounds include a 48-character reference, active client,
inclusive `start_date`/`end_date`, `delivery_location` 2,000 characters,
`notes` 5,000 characters, at most 100 items, exactly-one physical quantity,
and rate cents from 0 through `2,147,483,647`. Operator assignment is per
rental item and accepts only the asset-matched `driver` or `operator`
type with an active qualified account, available personnel profile, and valid
credential at rental start. Checkout/return require
`condition` as a 1-50 entry object with non-blank string values at most 255
characters, plus independently bounded notes/damage notes.

Operation authorization succeeds only for a checked-out rental, a current
operator assignment for the selected item, an operable assigned/working asset,
and the inclusive rental date window. The server rechecks the operator account,
availability, and credential at operation time; assignment or operation
permission alone never bypasses the item and time-window checks.

The server ignores client attempts to provide protected rental derived
prices, days, or totals. Exact route
permissions are rechecked inside transaction-owning actions. Cross-module
asset conflicts use the Shared typed availability contract, and supported
mutations write their audit event in the same transaction as the business
change.

### Shared administration services

| Method | Path | Access | Request highlights |
| --- | --- | --- | --- |
| GET | `/operations/users` | `users.manage` | Users with roles, 50/page |
| POST | `/operations/users` | `users.manage` | Name, username, email, phone?, canonical role |
| PATCH | `/operations/users/{user}` | `users.manage` | Role and/or active state |
| PATCH | `/operations/users/{user}/personnel-profile` | `users.manage` | Availability and profile fields |
| POST | `/operations/users/{user}/credentials` | `users.manage` | Kind, number, type, dates; number unique per kind among non-removed credentials (422 otherwise) |
| DELETE | `/operations/users/{user}/credentials/{credential}` | `users.manage` | Soft-deletes the credential; its file is kept as evidence and the removal is audited |
| POST | `/operations/users/{user}/credentials/{credential}/restore` | `users.manage` | Restores a removed credential (404 if not removed; 422 if its number is now in use); audited |
| DELETE | `/operations/assets/{operationalAsset}/documents/{document}` | `fleet.update_status` or `equipment.update_status` | Soft-deletes the asset document; its file is kept as evidence and the removal is audited |
| POST | `/operations/assets/{operationalAsset}/documents/{document}/restore` | `fleet.update_status` or `equipment.update_status` | Restores a removed asset document (404 if not removed); audited |

The credential and asset-document write routes above are a temporary stand-in until the [Core 4 integration](#core-4-integration-boundary-draft--not-implemented) ships. At that point they become read-only.
| POST | `/operations/users/{user}/reset-password` | `users.manage` | Admin password reset |

### Shared records, reporting, notifications, and GPT

| Method | Path | Purpose | Response style |
| --- | --- | --- | --- |
| GET | `/operations/job-reports` | Scoped paginated completion records | Transitional JSON |
| GET | `/operations/job-reports/{jobReport}` | View one authorized completion record and attachments | Transitional JSON |
| GET | `/operations/job-reports/{jobReport}/pdf` | One completion record as a PDF | PDF |
| GET | `/operations/job-reports/packet.pdf` | Up to 50 completion records, one per page | PDF |
| POST | `/api/v1/job-reports` | Field app saves the job's completion record (summary, meter, sign-off, optional files); a second call for the same job updates it. Idempotent on `Idempotency-Key`/`command_id`. `recorded_at` is the device save time: an older version than the stored one is not applied (`200`, `applied: false`). Files already on the record are skipped | JSON `201` (`applied: true`) or `200` (`applied: false`) |
| POST | `/operations/attachments` | Upload a private, validated attachment (SHA-256 hash, max 15 MiB) | Redirect/flash or JSON |
| GET | `/operations/attachments/{attachment}/download` | Authorized, audited private download | Streamed file |
| POST | `/operations/reports/exports` | Queue a scoped CSV/PDF export | Redirect/flash |
| GET | `/operations/reports/exports/{export}/download` | Authorized signed private export download (24-hour validity) | Streamed file |
| POST | `/operations/reports/exports/{export}/retry` | Atomically retry a failed export | Redirect/flash |
| GET | `/operations/notifications` | List the authenticated user's notifications | Transitional JSON |
| POST | `/operations/notifications/{notification}/read` | Mark an authorized notification as read | Redirect/flash or JSON |
| GET | `/operations/reports/daily-summary` | Generate an authorized daily operations summary | Transitional JSON |
| GET | `/operations/reports/weekly-fuel-summary` | Weekly aggregate fuel consumption, burn rate variances, and anomalies | Transitional JSON |
| POST | `/operations/gpt-recommendations` | Queue an authorized bounded recommendation | Redirect/flash |
| POST | `/operations/gpt-recommendations/{recommendation}/accept` | Revalidate and accept a recommendation | Redirect/flash |
| POST | `/operations/gpt-recommendations/{recommendation}/reject` | Reject a recommendation with an optional reason | Redirect/flash |
| POST | `/operations/gpt-recommendations/{recommendation}/retry` | Atomically create one authorized retry | Redirect/flash |
| PUT | `/operations/gpt-circuit-breaker` | Pause or resume GPT advice explicitly (`paused`, plus a required `reason` when pausing); repeating the current state is a no-op, and each change is audited as `gpt.circuit_breaker_paused` or `gpt.circuit_breaker_resumed` | JSON |
| POST | `/operations/gpt-circuit-breaker/toggle` | Legacy flip of the same audited state; clients should use `PUT` | JSON |
| GET | `/operations/gpt-governance/telemetry` | Operational GPT cost, token, latency, and decision metrics (`acceptance_rate` is `null` when no decisions exist; `monthly_budget_ceiling_usd` comes from `OPENAI_MONTHLY_BUDGET_USD`) | Transitional JSON |
| GET | `/operations/audit-events` | Paged, server-filtered audit trail (`category`, `actor` id or `system`, `from`/`to` dates or ISO timestamps, `q` over action, reason and request ID, `page`, `per_page` ≤ 100) with per-category counts, actors, and the last-24-hour total; requires `audit.view` | JSON |

### SOS Emergency Response Operations

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/operations/sos-incidents` | `sos.view` | Real-time feed of active emergency incidents |
| GET | `/operations/sos-incidents/{sosIncident}` | `sos.view` | Incident detail, coordinates, category, and responders |
| POST | `/operations/sos-incidents/{sosIncident}/acknowledge` | `sos.respond` | Responder acknowledgment of active SOS incident |
| POST | `/operations/sos-incidents/{sosIncident}/resolve` | `sos.respond` | Resolve incident with resolution code and notes |
| POST | `/operations/sos-incidents/{sosIncident}/cancel` | `sos.respond` | Cancel false-alarm incident |
| GET | `/operations/sos-configuration/contacts` | `sos.configure` | Emergency hotline directory contacts |
| POST | `/operations/sos-configuration/contacts` | `sos.configure` | Add prioritized emergency contact |
| PUT | `/operations/sos-configuration/contacts/{sosEmergencyContact}` | `sos.configure` | Update emergency contact |
| DELETE | `/operations/sos-configuration/contacts/{sosEmergencyContact}` | `sos.configure` | Deactivate emergency contact |

### Dispatch Project Planning (`/operations/project-plans`)

Long-term project phase allocation, equipment reservation, and weekly shift coverage. Requires `auth`, `active`, `verified`, and `throttle:120,1`.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| POST | `/operations/project-plans` | `dispatch.create` | Create new multi-phase project plan draft |
| POST | `/operations/project-plans/{projectPlan}/confirm` | `dispatch.create`, `assignments.create`, `assignments.approve` | Confirm the baseline (no second approver; re-checks reservations under asset locks). Replaced `submit` and `decision` on 2026-10-08. |
| POST | `/operations/project-plans/{projectPlan}/phases/{phase?}` | `dispatch.create` | Create or update operational project phase |
| GET | `/operations/project-plans/{projectPlan}/phases/{phase}/allocation-preview/{allocation?}` | `dispatch.view_all` | Preview allocation conflicts and affected dispatches |
| POST | `/operations/project-plans/{projectPlan}/phases/{phase}/allocations/{allocation?}` | `dispatch.create` | Reserve crane/equipment asset for phase timeline |
| POST | `/operations/project-plans/{projectPlan}/phases/{phase}/shifts` | `dispatch.create` | Generate linked daily shift dispatch jobs |
| GET | `/operations/project-plans/{projectPlan}/shifts/{shift}/candidates` | `assignments.create` | Search eligible qualified crew candidates |
| POST | `/operations/project-plans/{projectPlan}/shifts/{shift}/roster` | `assignments.create` | Fill shift roster; creates exception within 24-hr lock |
| POST | `/operations/project-plans/{projectPlan}/shifts/{shift}/decision` | `assignments.approve` | Approve or reject 24-hour shift roster exception |

### Proactive GPT Advisory & Governance (`/operations/gpt-*`)

AI resource recommendation engine and governance telemetry. Throttled at `throttle:gpt` (10 requests/minute).

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| POST | `/operations/gpt-recommendations` | `gpt.use_dispatch` | Request AI resource allocation proposal for a dispatch job |
| POST | `/operations/gpt-recommendations/{recommendation}/accept` | `gpt.use_dispatch` | Review, revalidate, and apply proposed crew/assets |
| POST | `/operations/gpt-recommendations/{recommendation}/reject` | `gpt.use_dispatch` | Reject recommendation with structured rationale |
| POST | `/operations/gpt-recommendations/{recommendation}/retry` | `gpt.use_dispatch` | Retry failed recommendation |
| PUT | `/operations/gpt-circuit-breaker` | System Administrator or `gpt.configure` | Pause (with reason) or resume all new AI requests; audited |
| POST | `/operations/gpt-circuit-breaker/toggle` | System Administrator or `gpt.configure` | Legacy toggle of the same audited state |
| GET | `/operations/gpt-governance/telemetry` | System Administrator or `gpt.configure` | Monitor spend against the configured monthly budget, tokens, and response latencies |

### Admin Overrides and System Health

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| POST | `/operations/admin/dispatch-jobs/{dispatchJob}/emergency-abort` | `system.configure` | Break-glass emergency abort of active dispatch |
| POST | `/operations/admin/assets/{asset}/safety-lockdown` | `system.configure` or `OperationsManager` | Immediate safety lockdown of compromised asset |
| GET | `/operations/admin/health` | System Administrator | Database, cache, dispatch outbox, failed jobs, and Tracking readiness; broadcasting reports only `configured` or `disabled` because each browser reports its own live connection |

## Dispatch Backend V2 REST API (`/api/v2`)

The `/api/v2` route group implements the Dispatch Backend V2 state machines, readiness projections, and outbox integration. Requires `auth:sanctum`, `active`, `api-token`, and `throttle:120,1`.

| Method | Path | Controller Action | Description |
| --- | --- | --- | --- |
| GET | `/api/v2/dispatch-jobs` | `DispatchJobV2Controller@index` | List dispatch jobs with V2 projection metadata |
| GET | `/api/v2/dispatch-jobs/{dispatchJob}` | `DispatchJobV2Controller@show` | Show dispatch job with current plan version and active offers |
| GET | `/api/v2/dispatch-jobs/{dispatchJob}/readiness` | `DispatchJobV2Controller@readiness` | Evaluate `DispatchReadinessProjection` and list blockers |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/dispatch` | `DispatchJobV2Controller@dispatch` | Transition job to `dispatched` after readiness checks |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/progress` | `DispatchJobV2Controller@progress` | Monotonic forward execution (`dispatched → en_route → arrived → working → completed`) |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/cancel` | `DispatchJobV2Controller@cancel` | Cancel dispatch attempt with version and reason |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/reopen` | `DispatchJobV2Controller@reopen` | Reopen cancelled attempt as new draft |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/archive` | `DispatchJobV2Controller@archive` | Archive terminal dispatch job |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/plan/submit` | `DispatchPlanApprovalV2Controller@submitPlan` | Seal and confirm the plan version (no separate approval; the plan approve and reject endpoints were removed on 2026-10-07) |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/emergency-override` | `DispatchPlanApprovalV2Controller@grantEmergencyOverride` | Grant a time-bounded emergency override in one call. Body: `version`, `reason`, `blocker_codes` (`missing_mandatory_assignment` and/or `pending_mandatory_acceptance`), `expires_at` (within 24 hours), optional `plan_version_id` and `command_id`. Used once by dispatch. Replaced the propose and decision endpoints on 2026-10-07. |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/offers` | `AssignmentOfferV2Controller@propose` | Propose assignment offer to field worker |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/offers/{offer}/accept` | `AssignmentOfferV2Controller@accept` | Accept assignment offer (field worker) |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/offers/{offer}/reject` | `AssignmentOfferV2Controller@reject` | Reject assignment offer with reason |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/offers/{offer}/withdraw` | `AssignmentOfferV2Controller@withdraw` | Withdraw pending offer upon plan change |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/offers/{offer}/expire` | `AssignmentOfferV2Controller@expire` | Expire unresponded offer after deadline |
| POST | `/api/v2/dispatch-jobs/{dispatchJob}/lead` | `AssignmentOfferV2Controller@designateLead` | Designate accepted operator as execution lead |

## Versioned `/api/v1` Mobile REST API

The `/api/v1` prefix is composed from module- and platform-owned route files. All requests require `auth:sanctum`, `active`, and `api-token`.

### Authentication & Profiles
- `POST /api/v1/auth/login` (`throttle:5,1`): Authenticate field user (canonical `username`, temporary compatibility `email`).
- `POST /api/v1/auth/logout`: Invalidate device token.
- `GET /api/v1/auth/me` / `GET /api/v1/auth/user` / `GET /api/v1/user`: Return user profile, roles, and permissions.

### Field Dispatch & Custody Handover
- `GET /api/v1/dispatch-jobs`: List assigned jobs for the authenticated field worker.
- `GET /api/v1/dispatch-jobs/{dispatchJob}`: Show job detail, site requirements, crane slots, and route coordinates.
- `POST /api/v1/dispatch-jobs/{dispatchJob}/status`: Step forward in lifecycle (`accepted`, `en_route`, `arrived`, `working`, `completed`).
- `POST /api/v1/dispatch-jobs/{dispatchJob}/assignments/{assignment}/response`: Accept or reject assignment offer.
- `POST /api/v1/dispatch-jobs/{dispatchJob}/handover/initiate`: Initiate equipment custody handover.
- `POST /api/v1/dispatch-jobs/{dispatchJob}/handover/claim`: Claim transferred equipment custody.
- `GET /api/v1/unit-link`: The unit the authenticated operator is bound to, or `null`.
- `POST /api/v1/unit-link`: Bind the operator to an assigned unit (`operational_asset_id`, optional `dispatch_job_id`; idempotent with `X-Command-Id`). Returns `409` when another operator holds the unit or the operator holds a different one, and `422` when the unit is out of service or not assigned to them.
- `POST /api/v1/unit-link/release`: Release the operator's unit; releasing when nothing is linked returns `data: null`.

### Driver Vehicle Inspection Report (DVIR) (`/api/v1/dvir`)
- `GET /api/v1/dvir/inspections` (`throttle:60,1`): List inspection history for operator/asset.
- `POST /api/v1/dvir/inspections` (`throttle:60,1`): Submit pre-trip or post-trip inspection with equipment classification, 360-degree walkaround photos, defects, and digital signature.
- `GET /api/v1/dvir/inspections/{inspection}` (`throttle:60,1`): View detailed DVIR report and defect statuses.

### Hours of Service (HoS) (`/api/v1/hos`)
- `GET /api/v1/hos/current-shift` (`throttle:60,1`): Current shift state, elapsed driving/duty hours, and remaining cycle hours.
- `POST /api/v1/hos/shifts/start` (`throttle:60,1`): Clock in to initiate daily HoS shift.
- `POST /api/v1/hos/duty-status` (`throttle:60,1`): Transition duty status (`operating`, `driving`, `standby`, `on_break`, `off_duty`).
- `POST /api/v1/hos/shifts/certify` (`throttle:60,1`): Certify daily shift log and clock out.
- `GET /api/v1/hos/cycle-history` (`throttle:60,1`): Historical shift and duty log summary.


### Fleet & Equipment Catalogs
- `GET /api/v1/fleet/assets`, `GET /api/v1/fleet/assets/{operationalAsset}`: Read-only fleet asset specs and readiness.
- `GET /api/v1/equipment/assets`, `GET /api/v1/equipment/assets/{operationalAsset}`: Read-only crane and equipment specs.

### Fuel & Telemetry
- `GET /api/v1/fuel-requests`, `GET /api/v1/fuel-requests/{fuelRequest}`: Worker fuel requests.
- `GET /api/v1/fuel-options`: Requestable assets (with `registration_number`), jobs, `defaults` (active shift asset/job, else a single assignment), and `station_config` (Petron branch & bowser presets, PO validity bounds).
- `POST /api/v1/fuel-requests` (`throttle:30,1`, `X-Command-Id`): Submit with `client_request_id`, quantity, fuel type, purpose, optional urgency/needed_by/current_fuel_level_percent.
- `POST /api/v1/fuel-requests/{fuelRequest}/logs` (`throttle:30,1`, `X-Command-Id`): Record a verified request; multipart `receipt` or `no_receipt_reason` (+ `no_receipt_note` for `other`; auto-defaulted to `on_site_bowser` for authorized bowser requests), optional `receipt_number` and `dispensed_at`.
- `POST /api/v1/fuel-requests/{fuelRequest}/withdraw` (`throttle:30,1`, `X-Command-Id`): Requester withdrawal while `submitted`/`forwarded`; idempotent.
- `POST /api/v1/locations` (`throttle:location`): High-frequency GPS telemetry sharing pings (lat, lng, speed, heading, accuracy).
- `POST /api/v1/locations/batch` (`throttle:location`): Up to 50 pings as `{ pings: [{ command_id, ...ping }] }`, used by the phone to send a backlog. Each ping is checked and stored on its own under its own `command_id` (a resend is answered from the record), and the reply lists `{ command_id, status, message }` per ping, so one refused ping never refuses the others. The request is refused whole (422) only when it is empty, over 50, or repeats or omits a `command_id`.
- `GET /api/v1/dispatch/jobs/{id}/weather`: Real-time weather and wind telemetry for lift site.
- `POST /api/v1/dispatch/jobs/{id}/weather-standby`: Report weather hold / high wind safety delay.

### SOS Emergency Response
- `POST /api/v1/sos-incidents` (`throttle:sos`): Trigger emergency distress alert with instant GPS coordinates.
- `GET /api/v1/sos-incidents/active` (`throttle:sos`): Check active distress incident for current user.
- `PATCH /api/v1/sos-incidents/{sosIncident}/classification` (`throttle:sos`): Triage incident category (`medical`, `structural_collapse`, `rollover`, `fire`, `other`).
- `PATCH /api/v1/sos-incidents/{sosIncident}/location` (`throttle:sos`): Stream continuous coordinate updates during distress.
- `POST /api/v1/sos-incidents/{sosIncident}/cancel` (`throttle:sos`): Cancel distress call with mandatory cancellation reason.
- `GET /api/v1/sos-configuration` (`throttle:sos`): Emergency hotline directory.

## Realtime WebSocket Architecture (Laravel Reverb)

The application broadcasts live operational updates via **Laravel Reverb**.

### Private Channels (`routes/channels.php`)

1. **`operations.workspace`**:
   - **Authorization**: User is active, non-suspended, email-verified, and holds an operational role.
   - **Broadcast Events**: `App\Platform\Workspace\Events\WorkspaceUpdated`, `App\Modules\Dispatch\Events\DispatchExecutionTransitioned`, `App\Modules\Dispatch\Events\DispatchOutboxMessageDelivered`.
2. **`operations.sos`**:
   - **Authorization**: User is active, verified, non-suspended, and possesses the `sos.view` permission.
   - **Broadcast Events**: `App\Platform\Safety\Events\SosIncidentChanged`.
## Rate Limiting & Resilience Architecture

All endpoints enforce named rate limiters defined in `bootstrap/app.php` and route service providers:
- `throttle:5,1`: Web/API authentication login and password reset.
- `throttle:6,1`: Email verification requests.
- `throttle:120,1`: General web operations, planning, and admin endpoints.
- `throttle:60,1`: Mobile DVIR and Hours of Service endpoints.
- `throttle:location`: High-frequency location sharing (60 requests/minute).
- `throttle:sos`: Emergency distress operations (15 requests/minute).
- `throttle:gpt`: Advisory generation (10 requests/minute).
- `throttle:uploads`: Attachment uploads (20 requests/minute).
- `throttle:exports`: Report generation (10 requests/minute).

When a client exceeds limits, the server returns HTTP `429 Too Many Requests` with a standard `Retry-After: <seconds>` header. The native mobile client (`apiClient.ts`) and durable outbox engine (`commandOutbox.ts`) parse this header and automatically delay queued synchronization attempts using bounded exponential backoff.

## Tracking Microservice Internal REST API (`apps/tracking`)

The Tracking microservice exposes high-throughput GPS ingestion and query endpoints protected by HMAC-SHA256 service signing (`ValidateServiceSignature` middleware) and route-level throttling. Requests require `X-Service-Name: operations`, `X-Timestamp: <unix-timestamp>`, `X-Payload-Digest: <sha256-raw-body>`, and `X-Signature: <hmac-sha256>` (covering `METHOD`, normalized path + canonical sorted query string, timestamp, and payload digest). Replay defense rejects timestamps outside ±300 seconds.

| Method | Path | Middleware | Description |
| --- | --- | --- | --- |
| GET | `/ready` | `throttle:tracking-readiness` | Health readiness probe checking database connection and migration state (migration counts returned only when signed) |
| POST | `/internal/v1/locations` | `throttle:tracking-internal`, `ValidateServiceSignature` | Ingest append-only GPS location samples (`user_id`, `operational_asset_id`, `dispatch_job_id`, `latitude`, `longitude`, `speed_kph`, `heading_deg`, `accuracy_m`, `recorded_at`) |
| GET | `/internal/v1/locations/latest` | `throttle:tracking-internal`, `ValidateServiceSignature` | Fetch latest cached coordinate projection by `asset_id` |
| GET | `/internal/v1/locations/history` | `throttle:tracking-internal`, `ValidateServiceSignature` | Query historical coordinate stream for playback |
| GET | `/internal/v1/locations` | `throttle:tracking-internal`, `ValidateServiceSignature` | List locations with filtering |

*(The identical endpoint group is also aliased under `/api/internal/v1/*` for upstream gateway compatibility).*

## Canonical values

- **System Users (Roles)**: `system_administrator` (System Administrator), `operations_manager` (Operations Manager), `operator` / `crane_operator` (Operator). *(Note: there is no Rigger role; crews are staffed by Operators.)*
- **Dispatch priority**: `routine`, `priority`, `emergency`.
- **Service request status**: `submitted`, `dispatching`.
- **Dispatch execution status**: `draft`, `dispatched`, `en_route`, `arrived`, `working`, `completed`, `cancelled`.
- **Assignment offer status**: `proposed`, `offered`, `accepted`, `rejected`, `withdrawn`, `expired`, `ended`.
- **Plan version status**: `draft`, `approved` (confirmed on submit), `superseded`; `submitted` and `rejected` remain for history only.
- **Fuel status**: `submitted`, `forwarded`, `approved`, `rejected`, `verified`, `logged`, `withdrawn`.
- **Asset status**: `available`, `assigned`, `working`, `under_inspection`, `under_maintenance`, `awaiting_parts`, `ready_for_service`, `unavailable`.
- **DVIR inspection status**: `passed`, `defects_identified`, `critical_safety_lockout`.
- **HoS duty status**: `operating`, `driving`, `standby`, `on_break`, `off_duty`.
- **Project plan status**: `draft`, `submitted`, `approved`, `rejected`, `superseded`.
- **SOS status**: `triggered`, `acknowledged`, `escalated`, `resolved`, `cancelled`.
- **Rental reservation status**: `requested`, `reserved`, `checked_out`, `returned`, `closed`.
