# Core Transaction 2 — HTTP API

**Last updated:** 2026-12-31  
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

## External sibling integration boundary (Core 1, Core 3, Core 4, Core HR, WFM)

All external sibling system integrations (`core1`, `core3`, `core4`, `core_hr`, `wfm`) use the implemented **`CORE2-INT-V1`** 7-line HMAC-SHA256 transport, per-peer `INTEGRATION_<PEER>_*` configuration, two-tier throttling, and `/api/integrations/v1/*` route namespace documented in [external-integrations.md](external-integrations.md).

- **Live handshake probe:** `GET` and `POST /api/integrations/v1/ping` (`VerifyExternalServiceSignature`, scope `ping`, all peers disabled by default).
- **Domain payload endpoints (Planned — pending [open issues C2 and C3](../srs/open-issues.md)):** No sibling domain ingestion endpoints are implemented yet. The agreed ownership split is:
  - **Core 1 (`IF-C1-001`)**: inbound `service` and `rental` handoffs.
  - **Core 3 (`IF-C3-001`)**: asset register and equipment inspections.
  - **Core 4 (`IF-C4-001`)**: fleet and equipment permits/documents (`asset_documents`).
  - **Core HR (`IF-HR-001`)**: employee identity, employment status, and personnel credentials (`personnel_credentials`, e.g. LTO licences and TESDA NC II / operator certifications).
  - **Workforce Management (`IF-WFM-001`, `IF-WFM-002`)**: approved leave/rosters inbound and certified field hours outbound.

Until those feeds are agreed and connected, Core-2's local asset-document (`/operations/assets/{operationalAsset}/documents…`) and personnel-credential (`/operations/users/{user}/credentials…`) write routes remain active. Note that the earlier 2026-10-07 Core 4 draft (`CORE4_SIGNING_SECRET`, `/api/v1/integrations/core4/documents`, 4-line Tracking signature) was superseded by `CORE2-INT-V1` in [external-integrations.md](external-integrations.md).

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
| GET | `/operations/dispatch-jobs/{dispatchJob}` | Visible scope + view policy | Inertia detail workspace; current assignments plus role-scoped eligibility/conflict data. Optional `personnel` (one user ID) and `assignment_type` return `personnel_prefill` `{person, notice}` with `assignments.view_all`; nothing is assigned. Crane operators carry `crane_certificate` `{status, types, names}`, units `crane_type`, the job `crane_types`; `activation.warnings` may hold `crane_type_mismatch` and `crane_type_not_covered` (BR-ASG-009) |
| GET | `/operations/dispatch-resources/operators` | `assignments.view_all` | Operator roster, 25/page: `search` (≤80), `state` (`all`, `ready`, `check`, `unavailable`, `blocked`), `date` (`Y-m-d`, Manila), `page`; returns `{data, meta, counts}` (`meta` repeats `search` and `state` and adds `roster_total`); invalid values are `422` |
| GET | `/operations/dispatch-resources/operators/{user}/open-jobs` | `assignments.create` + `assignments.view_all` | Jobs short of crew for one Operator, at most 20: `{data, total}`; `404` when the user is not an Operator |
| GET | `/operations/hos-shifts` | Any of `dispatch.view_all`, `fleet.view_all`, `equipment.view_all`, `assignments.create` | Duty log; `operator_id`, `flag`, `search`, `days` or `from`/`to`; `meta.operator` is `{id, name}` for the filtered Operator, else `null`; a list or non-number `operator_id`/`days` is `422` |
| PATCH | `/operations/dispatch-jobs/{dispatchJob}/site-coordinates` | `dispatch.update` | `site_latitude`, `site_longitude`; updates job site geocoordinates |
| PATCH | `/operations/dispatch-jobs/{dispatchJob}/crane-slots` | `dispatch.update` | `planned_crane_slots` JSON array for crane pad positioning |
| PATCH | `/operations/dispatch-jobs/{dispatchJob}/assets/{assetAssignment}/site-coordinates` | `dispatch.update` | Asset-specific `site_latitude`, `site_longitude` positioning |
| POST | `/operations/dispatch-jobs/{dispatchJob}/assignments` | `assignments.create` + job policy | `personnel[]`, `assets[]`, optional `crane_type_confirmations[]` `{user_id, crane_type}` (`mobile_cranes`, `tower_cranes`, `mobile_cranes+tower_cranes`; `version` is then required); a missing tick is the error `crane_type_confirmations.{user_id}.{crane_type}`; redirects to detail with typed flash or validation errors |
| POST | `/operations/dispatch-jobs/{dispatchJob}/reassign` | `assignments.reassign` + visible-job policy | `end_personnel_assignment_ids[]`, `end_asset_assignment_ids[]`, replacement resources, required `version`, optional `reason` and `crane_type_confirmations[]`; the flash may hold `open_shifts[]` `{user_id, name, hours_url, can_close}` (BR-HOS-007) |
| POST | `/operations/dispatch-jobs/{dispatchJob}/assignments/{assignment}/response` | Assigned worker + `dispatch.respond_own` | `response` (accepted/rejected), required `reason` on rejection, `version`; redirects to detail with typed flash |
| POST | `/operations/dispatch-jobs/{dispatchJob}/activate` | Activate policy | `version`, optional `crane_type_confirmations[]`; rechecks safety, locks resources, and redirects to dispatch detail |
| POST | `/operations/dispatch-jobs/{dispatchJob}/status` | Active assigned worker + status permission | `status`, `version`; redirects to detail with typed flash, validation error, or stale-version recovery |
| POST | `/operations/dispatch-jobs/{dispatchJob}/cancel` | `dispatch.cancel` or `dispatch.approve_cancel` | Required `reason` and `version`; closes active assignments, increments version, and redirects with typed flash |
| POST | `/operations/dispatch-jobs/{dispatchJob}/reopen` | `dispatch.approve_cancel` or `archive.manage` | Optional `reason` and `version`; only cancelled jobs return to `draft` |
| POST | `/operations/dispatch-jobs/{dispatchJob}/archive` | `archive.manage` | Optional `reason`; soft-deletes non-active-field jobs, closes active assignment intervals, and increments version |
| POST | `/operations/dispatch-jobs/{dispatchJob}/restore` | `archive.manage` | Optional `reason`; restores soft-deleted job while preserving lifecycle status |
| POST | `/operations/approval-requests/{approvalRequest}/decision` | Approval permission + independent actor | `status` (approved/rejected) and required `reason`; the flash may hold `open_shifts[]` as for a reassignment |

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

| POST | `/operations/users/{user}/reset-password` | `users.manage` | Admin password reset |

Asset-document write routes stand in until Core 4 (`IF-C4-001`) connects, and personnel-credential write routes stand in until Core HR (`IF-HR-001`) connects (see [External sibling integration boundary](#external-sibling-integration-boundary-core-1-core-3-core-4-core-hr-wfm) and [open issue C3](../srs/open-issues.md)).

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
| GET | `/operations/reports/weekly-fuel-summary` | Fuel consumption, burn rate variances, and anomalies of a week (`date`) or of any report period (`from`, `to`); refuel rows give `recorded_at` (logged), `pumped_at` (null unless pumped on an earlier Manila day) and `is_proxy_recorded`; judged units and refuels give `over_litres` (negative when under) and `over_cost` (null without a price), per [BR-FUL-034](../srs/m5-fuel.md) | Transitional JSON |
| GET | `/operations/reports/overview` | One line per module for a period (`from`, `to`; [FR-RPT-002](../srs/shared-services.md)) | JSON |
| GET | `/operations/reports/dispatch` | Dispatch outcomes, delay causes and cancellations (`from`, `to`, `outcome`, `page`; FR-RPT-003) | JSON |
| GET | `/operations/reports/operators` | Jobs, hours and qualifications per Operator (`from`, `to`, `page`; FR-RPT-004) | JSON |
| GET | `/operations/reports/utilization` | Used and scheduled hours per unit (`from`, `to`, `scope`, `sort`, `page`; FR-RPT-005) | JSON |
| GET | `/operations/reports/exports/estimate` | Row count, limits and date basis of an export before it is requested (FR-EXP-003) | JSON |
| GET | `/operations/assets/{operationalAsset}/snapshot` | Next job, fuel and utilization of one asset this week ([FR-AST-008](../srs/m3-fleet.md)) | JSON |
| GET | `/operations/dvir-defect-causes` | DVIR defects by stored category, last 90 days ([FR-DVR-005](../srs/m3-fleet.md)) | JSON |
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
| GET | `/operations/project-plans/{projectPlan}/shifts/{shift}/candidates` | `assignments.create` | Search eligible qualified crew candidates, each with `crane_certificate` and `warnings` |
| POST | `/operations/project-plans/{projectPlan}/shifts/{shift}/roster` | `assignments.create` | Fill shift roster; creates exception within 24-hr lock; optional `crane_type_confirmations[]`; for a running shift the flash may hold `open_shifts[]` as for a reassignment |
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

### Workshop inspections and maintenance release
- `POST /api/v1/assets/{operationalAsset}/inspections`: Record an inspection. `passed` is refused with `422 validation_failed` on `checklist` when an item is not OK or a repaired blocking order is not confirmed (BR-AST-004). `checklist` is the web's `{item: true}` form or a list of `{id, label, status}`; an item `work_order_{id}` confirms a repair.
- `POST /api/v1/maintenance/{maintenanceWorkOrder}/release`: Release a work order. Refused with `422 validation_failed` on `inspection` under the same rules as the web release (BR-AST-005).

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

When a client exceeds limits, the server returns HTTP `429 Too Many Requests` with a standard `Retry-After: <seconds>` header. The native mobile client (`apiClient.ts`, with response handling in `api/fieldApiBase.ts`) and durable outbox engine (`commandOutbox.ts`, with the backoff in `outbox/outboxSettlementLayer.ts`) parse this header and automatically delay queued synchronization attempts using bounded exponential backoff.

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
- **Fuel status**: `submitted`, `forwarded`, `approved`, `rejected`, `verified`, `logged`, `withdrawn`, `cancelled`.
- **Asset status**: `available`, `assigned`, `working`, `under_inspection`, `under_maintenance`, `awaiting_parts`, `ready_for_service`, `unavailable`.
- **DVIR inspection status**: `passed`, `defects_identified`, `critical_safety_lockout`.
- **HoS duty status**: `operating`, `driving`, `standby`, `on_break`, `off_duty`.
- **Project plan status**: `draft`, `submitted`, `approved`, `rejected`, `superseded`.
- **SOS status**: `active`, `escalated`, `acknowledged`, `resolved`, `cancelled`.
- **Rental reservation status**: `requested`, `reserved`, `checked_out`, `returned`.
