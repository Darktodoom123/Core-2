# Core Transaction 2 — Database

**Last updated:** 2026-12-06  
**Source of truth:** Laravel migrations and Eloquent models  
**Local / Docker default:** `core2` (Operations) and `core2_ms_tracking` (Tracking)  
**Production target (HostForge):** Managed PostgreSQL 16 (`core2_production` for Operations and `core2_tracking_production` for Tracking), accessed only by persistent Laravel web and worker services. Supabase is no longer used.

## Security boundary

Laravel is the only client of the database. Browsers and the mobile app never connect to PostgreSQL; they call Laravel, and Laravel authentication, policies, permissions, scopes, validation and transactions enforce access. No database account is issued to any client.

Web services and queue workers connect directly to PostgreSQL on port 5432 over HostForge's internal network (see [deployment.md](./deployment.md)). There is no connection pooler, and migrations use the same `pgsql` connection. The database queue is the initial queue topology.

## Module ownership

The persistence model supports the **5 core operational modules** and the operational data models for the **2 inbound business flows** (Service and Rental) plus direct dispatch:

Core 1 owns Sales, CRM, Client, Job Order, Rental, and Project Management. Core
2 receives Core 1 service and rental handoffs and persists the
operational records needed for readiness, scheduling, fulfillment, dispatch,
asset state, and audit. The schema contains operational entities for both inbound flows.
Core 2 does not receive or fulfill sale handoffs; the former sales tables were
dropped by `2026_09_25_130000_remove_sales_module.php`, which also converted
existing sale-sourced dispatches to direct (manual) dispatches. Core 1 itself is outside this repository's scope. The
Core 2 receiving adapter and delivery handoffs remain unfinished; commercial
contracts, customer-facing screens, payments, billing, and invoicing remain
owned by Core 1. See [SRS overview](../srs/overview.md) and
[Modular Monolith](./modular-monolith.md).

### 5 Main Operational Business Modules
1. **Dispatch Job and Scheduling (Real-Time Activation)** — clients, service requests, dispatch jobs, approval requests, and multi-phase project planning.
2. **Assign Driver/Operator and Equipment** — personnel and asset assignment relations, and Hours of Service (HoS) compliance records.
3. **Fleet Management** — fleet vehicle records, roadworthiness lifecycle, and Driver Vehicle Inspection Reports (DVIR).
4. **Crane and Equipment Management** — crane and heavy equipment records, permits and certifications (including load test certificates), inspections, and the tower crane shift log. Lift load data and load-chart or safe-working-load checks are out of scope ([FR-CEQ-010](../srs/m4-crane-equipment.md), retired).
5. **Fuel Management** — fuel requests, verified fuel logs, burn rate baselines, and anomaly detection.

### Inbound Flow Entities
- **Rental Operations** — reservations, reservation items, checkout, returns, and condition diff records.

Fleet and Crane/Equipment Management intentionally share the
`operational_assets` table and Eloquent model. Identity, location, audit,
reports, attachments, notifications, and GPT records are shared platform data. See [Top-level modules](./modules.md).

## Domain map

```mermaid
erDiagram
    USERS ||--o| PERSONNEL_PROFILES : has
    USERS ||--o{ PERSONNEL_CREDENTIALS : holds
    CLIENTS ||--o{ SERVICE_REQUESTS : submits
    SERVICE_REQUESTS o|--o{ DISPATCH_JOBS : becomes
    DISPATCH_JOBS ||--o{ DISPATCH_PERSONNEL_ASSIGNMENTS : staffs
    USERS ||--o{ DISPATCH_PERSONNEL_ASSIGNMENTS : receives
    DISPATCH_JOBS ||--o{ DISPATCH_ASSET_ASSIGNMENTS : equips
    OPERATIONAL_ASSETS ||--o{ DISPATCH_ASSET_ASSIGNMENTS : allocated
    DISPATCH_JOBS ||--o{ APPROVAL_REQUESTS : requires
    OPERATIONAL_ASSETS ||--o{ INSPECTIONS : inspected
    OPERATIONAL_ASSETS ||--o{ MAINTENANCE_WORK_ORDERS : maintained
    USERS ||--o{ FUEL_REQUESTS : requests
    FUEL_REQUESTS ||--o{ FUEL_LOGS : produces
    USERS ||--o{ LOCATION_UPDATES : shares
    DISPATCH_JOBS ||--o| JOB_REPORTS : documents
    JOB_REPORTS ||--o{ ATTACHMENTS : owns
    USERS ||--o{ AUDIT_EVENTS : acts
    USERS ||--o{ DVIR_INSPECTIONS : inspects
    OPERATIONAL_ASSETS ||--o{ DVIR_INSPECTIONS : inspected_in
    DVIR_INSPECTIONS ||--o{ DVIR_INSPECTION_CHECKS : contains
    DVIR_INSPECTIONS ||--o{ DVIR_INSPECTION_PHOTOS : documented_by
    USERS ||--o{ OPERATOR_SHIFTS : logs
    OPERATOR_SHIFTS ||--o{ OPERATOR_DUTY_LOGS : segments
    DISPATCH_PROJECT_PLANS ||--o{ DISPATCH_PROJECT_PHASES : divides
    DISPATCH_PROJECT_PHASES ||--o{ DISPATCH_PROJECT_ALLOCATIONS : reserves
    DISPATCH_PROJECT_PHASES ||--o{ DISPATCH_PROJECT_SHIFTS : rosters
    DISPATCH_PROJECT_SHIFTS ||--o| DISPATCH_JOBS : links
    DISPATCH_JOBS ||--o{ DISPATCH_JOB_DELAYS : delayed_by
    OPERATIONAL_ASSETS ||--o{ ASSET_DOCUMENTS : permits
    OPERATIONAL_ASSETS ||--o{ TOWER_CRANE_SHIFT_LOGS : logged_in
    CLIENTS ||--o{ RENTAL_RESERVATIONS : rents
    RENTAL_RESERVATIONS ||--o{ RENTAL_RESERVATION_ITEMS : contains
    OPERATIONAL_ASSETS ||--o{ RENTAL_RESERVATION_ITEMS : reserved
    RENTAL_RESERVATIONS ||--o| RENTAL_CHECKOUTS : checked_out
    RENTAL_RESERVATIONS ||--o| RENTAL_RETURNS : returned
    RENTAL_RESERVATIONS ||--o{ RENTAL_HANDOVER_EVIDENCES : evidenced_by
    USERS ||--o{ USER_DEVICE_TOKENS : registers
    USER_DEVICE_TOKENS ||--o{ PUSH_DELIVERIES : receives
```

## Table catalog

### Identity and access

The `users` table stores a required unique normalized `username` alongside the
required unique `email`. Email remains the verification and recovery address;
the username migration does not replace or rewrite it.

- `users`: identity, normalized username, email, phone, activation, and suspension metadata for interactive web and mobile software users. Username is unique and non-null after migration; email remains unique and is not replaced.
- Spatie RBAC tables: roles, permissions, and role/user mappings for the **3 canonical system users** (`system_administrator`, `operations_manager`, `operator` / `crane_operator`).
- `personnel_profiles`: employee number, availability, emergency contact, tracking operational employees who hold Core-2 accounts.
- `personnel_credentials`: license, certification, or qualification validity and verification (e.g., TESDA Crane NC II, TESDA Rigging NC II, DOLE-BOSH).
- `email_one_time_codes`: hashed email one-time codes per user and challenge, with purpose, attempt and resend counters, expiry and verification time.
- `trusted_devices`: devices a user chose to trust after a code challenge; stores a hashed device key, label, platform, last use and expiry.
- `user_device_tokens`: Expo push tokens per user and app installation (unique per user and installation), with active and revoked state.
- `push_deliveries`: one row per push notification sent to a device token: event, deduplication key, provider status and error, and queued, sent, delivered and opened times.
- Laravel tables: `sessions`, `password_reset_tokens`, `personal_access_tokens` (issued via Sanctum for mobile field users), `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs`, and `migrations`.

The personal-access-token table is used by the versioned field API. Tokens are
issued and revoked through Sanctum.

### Username migration and backfill

The users table shall add a unique, non-null `username` column. Application
boundaries trim and lowercase usernames, then validate 3-50 ASCII characters
against the documented safe format. The database uniqueness
constraint remains authoritative for concurrent writes.

The one-time backfill reads users in ascending `id` order and derives a base
from the email local-part before `@`: lowercase it, replace runs of characters
outside `[a-z0-9._-]` with `-`, trim leading/trailing non-alphanumeric
separators, and fall back to `user-{id}` when empty or shorter than three
characters. Long bases are truncated to fit within 50 characters. A collision
gets the next deterministic numeric suffix (`-2`, `-3`, ...), truncating the
base further when necessary. Existing email values are never reset, deleted,
or exposed. The migration must complete with every username non-null and
unique before enforcing the final constraint. The focused migration and
backfill tests cover the schema, uniqueness, deterministic assignment, and
collision behavior.

### Modules 1–2: Dispatch and Assignment tables

- `clients`: unique code, company/contact details, active/inactive status, soft delete.
- `service_requests`: client, request/project identity, location, schedule, priority, `submitted`/`dispatching` status, requirements, creator, soft delete. One request may produce multiple dispatch jobs.
- `dispatch_jobs`: optional service request, unique reference, operational client/title/site snapshot, schedule, priority, status, requirements, `site_latitude`, `site_longitude`, `planned_crane_slots` JSON, creator/activator/canceller, optimistic `version`, soft delete.
- `dispatch_personnel_assignments`: job/user, assignment type, pending/accepted/rejected response status, `responded_at` timestamp, optional `response_reason`, assign/reassign and approval metadata, active interval.
- `dispatch_asset_assignments`: job/asset, assignment type, `site_latitude`, `site_longitude`, assign/approval metadata, active interval.
- `approval_requests`: polymorphic subject, kind, requested changes, requester, pending/approved/rejected status, decider and reason.
- `dispatch_job_delays`: a delay reported against a job, optionally tied to an execution attempt and asset: `context` (`transit` or `on_site`), reason code and label, estimated minutes, notes, job version at report time, reporter, `reported_at`, and a unique `command_id` for idempotent retries.
- `geocoded_places`: cache of reverse-geocoded place names keyed by a rounded coordinate (`coordinate_key`), with provider and resolved or failed time. Used to show readable locations instead of raw coordinates.

### Dispatch Project Planning tables (`app/Modules/Dispatch/Planning`)

Resource coverage (project planning) is a feature of Module 1. Its tables carry the `dispatch_project_` prefix.

- `dispatch_project_plans`: unique `source_reference`, name, client and site (plain text), status (`draft`, or `approved` meaning confirmed by the manager; older `pending` and `rejected` rows read as not confirmed), `version` and `approved_version`, creator, submitter, confirmer (`approved_by`, `approved_at`) and `decision_reason`.
- `dispatch_project_phases`: parent plan (`project_plan_id`), name, kind, `starts_at`/`ends_at`, and a `coverage` JSON of the crew and equipment each shift needs.
- `dispatch_project_allocations`: equipment reserved for a phase: phase, asset, kind, `starts_at`/`ends_at` window (indexed per asset for overlap checks) and notes.
- `dispatch_project_shifts`: one row per dispatch job generated for a phase (unique `dispatch_job_id`), with `version`, `confirmed_plan_version`, requester and reason. `pending_roster` is no longer written (`2026_10_08_100000_clear_pending_shift_crew_changes`); locked-shift crew changes apply at once.

### Modules 3–4: Fleet and crane/equipment management

- `operational_assets`: unique code/registration/serial number, purchase date, kind/subtype, manufacturer/model, specifications, capacity, meter, location, lifecycle status, `baseline_burn_rate`, `burn_rate_unit`, soft delete.
- `inspections`: asset, technician/operator, type, result, checklist, findings, completion time.
- `maintenance_work_orders`: asset, technician/operator, status, defect, blocking flag, schedule/due dates, work, parts, release evidence and verifier.
- `asset_documents`: permits and compliance documents for an asset: category (default `road_permits`), document type, title, number, issuing authority, issue and expiry dates, status, notes, creator and updater, soft delete. Expiry drives the permit checks in [Module 3 §3.2](../srs/m3-fleet.md).
- `tower_crane_shift_logs`: one row per tower crane shift: job, asset, operator, shift date and type, pre-climb checks (harness, ladder), anemometer check, operating hours, lift count, free slew, notes. The table and the `RecordTowerCraneShiftLog` action exist, but no route writes to it ([FR-CEQ-011](../srs/m4-crane-equipment.md)).
- `unit_links`: which operator (`user_id`) is physically bound to which unit (`operational_asset_id`) on which job (`dispatch_job_id`), from `linked_at` to `released_at`, with `release_reason` (`released`, `shift_ended`, `handover`, `safety_lockout`). Partial unique indexes allow one open link per unit and one per operator. Ending a shift, a DVIR safety lockout, or a claimed handover closes the link.
- `equipment_handovers`: durable hot-seat handover custody records for active jobs (`dispatch_job_id`, `outgoing_user_id`, optional `relief_user_id`, normalized `asset_code`, SHA-256 `handover_token_hash`, `APP_KEY`-keyed HMAC-SHA256 `pin_hash`, `wrong_pin_attempts`, non-secret `payload` JSON, `expires_at`, `claimed_at`, `claimed_by`, `cancelled_at`). Replaces ephemeral cache storage so active handovers and wrong-PIN lockouts survive cache evictions and multi-container restarts without storing plaintext PINs or tokens.

### Module 5: Fuel management and shared platform records

- `fuel_requests`: requester, optional `submitted_by`, optional job/asset/shift, quantity/type/purpose, ordered review/approval/verification metadata, `fuel_source` (`petron_partner`/`on_site_bowser`/`other_retail`), `authorized_station_code`/`name`, immutable unique `po_number` (`FPO-YYYY-NNNN`), optional active-unique `external_po_number`, `po_issued_at`/`by`, `po_expires_at`, `cancelled_by`/`at`/`cancellation_reason`, and self-referential `superseded_from_request_id`.
- `fuel_po_sequences`: yearly monotonic sequence (`reference_year` PK, `next_number`) locked after `fuel_requests` to generate collision-free `FPO-YYYY-NNNN` PO numbers.
- `fuel_logs`: strictly 1:1 verified fuel event (`UNIQUE(fuel_request_id)`), quantities, meter readings, station, price/cost, `variance_litres`, `variance_percentage` (`decimal(10,2)`), canonical `effective_burn_rate` (`decimal(10,4)` in `L/km` or `L/hr`), `burn_rate_unit`, `is_anomaly` flag, `anomaly_reason`, receipt path/number/state, `is_proxy_recorded`, `proxy_reason`, and recorder/verifier.
- `location_updates`: user, optional asset/job, coordinates, accuracy, speed, sharing, source, capture/receive times. Freshness is exposed by the model; the scheduled `location:prune` command clears coordinates older than 30 days while retaining non-coordinate metadata.
- `gpt_recommendations`: polymorphic subject, requester/decider, context hash, automation hash, recommendation payload, conflicts, model metadata, lifecycle, usage and expiry. Includes 15-minute recommendation expiry and circuit breaker integration.
- `gpt_recommendation_metrics`: stores safe aggregate operational metrics, cascading with 90-day recommendation pruning.
- `job_reports`: one completion record per dispatch job (unique `dispatch_job_id`): author, work interval, summary, remarks, `ending_meter_value`, `meter_type`, `latitude`, `longitude`, signer name/role/time, device save time (`recorded_at`, used to refuse older versions replayed late), and server save time. Review status, rejection reason and resubmission count were removed by `2026_10_10_100000_make_job_reports_one_record_per_job`.
- `attachments`: polymorphic owner, private storage metadata, MIME, size, checksum (SHA-256) and retention. Accepted limits are 15 MiB/file, 10 files/owner.
- `report_exports`: creator, report type, format (CSV/PDF), status, attempts, error, file path, download token, expired_at.
- `notifications`: recipient, optional dispatch, status/data/read time, with authorized list and mark-read routes.
- `command_logs`: authenticated user, command UUID, action, payload hash, expected version, response/status, and replayable response payload for idempotent command processing. A 5xx answer (for example, `503` while the Tracking service is down) is not stored and its writes are rolled back, so a retry under the same command UUID runs again instead of replaying the refusal.
- `audit_events`: actor, polymorphic subject, action, before/after JSON, reason, request ID, IP and occurrence time.

### Driver Vehicle Inspection Report (DVIR) tables (feature of Module 3: Fleet Management)

- `dvir_inspections`: inspection record, inspector/operator ID (`user_id`), asset ID (`operational_asset_id`), linked dispatch job ID (`dispatch_job_id`), inspection type (`inspection_type`: `pre_trip`, `post_trip`), asset code/name, inspector name, starting/ending odometer km, engine hours, `has_defects` boolean flag, `critical_defects_count`, `signature_captured` flag, remarks, and `completed_at` timestamp.
- `dvir_inspection_checks`: parent DVIR inspection ID (`dvir_inspection_id`), external ID, component category, check label, status (`good`, `attention`, `critical`, `pending`), status label, notes, and sort order.
- `dvir_inspection_photos`: linked DVIR inspection ID (`dvir_inspection_id`), exterior camera angle (`front`, `back`, `driver_side`, `passenger_side`), storage disk, file path, original filename, mime type, byte size, SHA-256 checksum, caption, and upload timestamp.

### Hours of Service (HoS) tables (feature of Module 2: Assign Driver/Operator and Equipment)

- `operator_shifts`: driver/operator ID (`user_id`), assigned asset ID (`operational_asset_id`), linked dispatch job ID (`dispatch_job_id`), shift status (`active`, `on_break`, `locked_out`, `completed`), `started_at`, `ended_at`, cumulative `operating_minutes`, `driving_minutes`, `standby_minutes`, `break_minutes`, `is_certified` boolean, `certified_at` timestamp, certification statement, remarks, and partial unique index on `(user_id, status)` for active shifts.
- `operator_duty_logs`: shift ID (`operator_shift_id`), user ID (`user_id`), per-event equipment/job links (`operational_asset_id`, `dispatch_job_id`), previous/new duty status (`previous_duty_status`, `duty_status`: `operating`, `driving`, `standby`, `on_break`, `off_duty`), standby reason (`standby_reason`), `is_demurrage_billable` boolean flag for client delay billing, interval bounds (`started_at`, `ended_at`, `duration_minutes`), event occurrence and server acceptance timestamps (`occurred_at`, `accepted_at`), and the event location snapshot (`latitude`, `longitude`, `accuracy_metres`, `location_observed_at`, `location_source`, `location_freshness`, `location_name`). Open intervals are unique per shift; the server closes the previous interval at the next event occurrence and never reopens a completed shift for a delayed event.

HOS event coordinates are intentionally stored with the accepted duty record because an offline transition must retain the location observed when the operator acted; they are not a copy of the asset's latest tracking projection and are never replaced during synchronization. This is a documented extension of the existing location privacy boundary: the `location:prune` command applies the same configured 30-day retention window to duty-event coordinates, accuracy, and precise freshness based on the observation/event timestamp (not delayed server receipt), preserving the duty transition, occurrence/acceptance metadata, source, and an explicit `Location unavailable` state after redaction. The authenticated HOS API and existing visibility/authorization checks remain the access boundary; no separate latest-location table or tracking projection is used for historical event snapshots.

Operator HOS minutes remain canonical on `operator_shifts` and `CalculateHosClocksQuery`. Equipment-linked duty intervals are reported separately; an estimated equipment-use total is emitted only when an explicit equipment-kind policy names the statuses that count. Official meter readings remain sourced from the existing authorized meter-reading or telemetry workflows and are never modified by duty selections.

### Rental flow tables (inbound business flow, not a module)

The following five tables are implemented operational mirrors for the partial backend/API slice:

- `rental_reservations`: unique 48-character reference, client, creator, optional approver/dispatch job, `requested`/`reserved`/`checked_out`/`returned` status, inclusive start/end dates, fulfillment mode, location/notes, derived `total_cents`, soft delete, and status/date indexes.
- `rental_reservation_items`: reservation, physical operational asset, quantity (supported value exactly 1), server-derived rate and line total; asset and reservation index.
- `rental_operator_assignments`: per-rental-item qualified operator, matched operator type, assigning actor, and half-open active interval bounded by the inclusive rental dates; unique item/operator assignment and operator-window index.
- `rental_checkouts`: one row per reservation through a unique reservation key, actor/time, nullable legacy `condition_before` JSON, and notes.
- `rental_returns`: one row per reservation through a unique reservation key, actor/time, nullable legacy `condition_after` JSON, and damage notes.
- `rental_handover_evidences`: evidence captured at a rental handover: reservation, optional job, execution attempt and asset, submitter, `handover_type`, hour meter, fuel percent, condition assessment and notes, damage flag and notes, photos JSON, signature path, signee name and role, and `submitted_at`.

### Unused safety governance tables

`2026_08_29_170000_create_safety_governance_tables` originally created four tables:
- `critical_lift_plans` was dropped by `2026_11_02_100000_drop_critical_lift_plans_table` when lift load data went out of scope ([FR-CEQ-010](../srs/m4-crane-equipment.md), retired).
- `site_hazard_tickets` and `toolbox_meetings` were dropped by `2026_12_06_100000_drop_unused_site_hazard_and_toolbox_tables` ([open issues B14](../srs/open-issues.md), decided 2026-12-06).
- `work_stoppage_notices` (notice number, site, issuer `issued_by`, DOLE regulation reference, reason, affected assets and area, active flag, and acknowledgement and lifting details) is intentionally retained for potential future DOLE work-stoppage workflows, though no model, action, route, or screen writes to it yet.

### Dispatch V2, reference sequence, and Emergency SOS tables

The Dispatch V2 persistence foundation and monotonic reference sequence generator belong to Module 1 (Dispatch Job and Scheduling). Emergency SOS is a cross-cutting platform service (`app/Platform/Safety/`), not a module. Their tables complete the operational catalog:

- `dispatch_handoffs`: inbound operational handoff envelope, external reference, payload hash, and legacy dispatch job link.
- `dispatch_execution_attempts`: versioned attempt lifecycle (`draft` -> `dispatched` -> `en_route` -> `arrived` -> `working` -> `completed`/`cancelled`), correlation ID, and designated lead link.
- `dispatch_plan_versions`: immutable plan version snapshots and SHA-256 content hashes.
- `dispatch_plan_requirement_slots`: discrete staffing and equipment requirement allocations per plan version.
- `dispatch_plan_approvals`: historical plan approval records tied to specific plan versions. Read-only since 2026-10-07; submitting a plan confirms it and creates no row.
- `dispatch_assignment_offers`: individual worker job offers with response lifecycle (`proposed` -> `offered` -> `accepted`/`rejected`/`withdrawn`/`expired`/`ended`).
- `dispatch_emergency_overrides`: time-bounded, single-use readiness waivers for the two crew blockers. Since 2026-10-07 each row is created already in force (`approved`) by one grant call; `proposed` and `rejected` rows are history.
- `dispatch_idempotency_keys`: distributed command deduplication ledger with replayable response snapshots.
- `dispatch_audit_lineage`: causal relational graph connecting audit events to V2 entities.
- `dispatch_outbox_messages`: transactional outbox guaranteeing at-least-once delivery for asynchronous integration events.
- `dispatch_reference_sequences`: year-scoped atomic counters for monotonic reference generation (`sequence_key`, `year`, `last_value`).
- `sos_incidents`: high-priority emergency alerts with coordinates (`latitude`, `longitude`), category, escalation timeout, and resolution metadata.
- `sos_incident_recipients`: designated responders, management escalation targets, and acknowledgement timestamps.
- `sos_incident_repeats`: every further press of SOS on an open incident (unique `command_id`, job, unit, category, note, coordinates pruned like those of the incident, whether it reopened the incident and alerted the responders); server-only by RLS like the other SOS tables.
- `sos_emergency_contacts`: prioritized hotline directory with salted SHA-256 phone hashes for fast lookup.
- `sos_delivery_attempts`: multi-channel delivery tracking (push, SMS, webhook) with idempotency keys and retry counters.

### Former Supabase hardening migrations

While the project targeted Supabase, migrations such as `2026_07_17_033615_secure_supabase_server_only_tables` and the later `harden_*` migrations enabled PostgreSQL row-level security on many tables and revoked privileges from Supabase's `anon` and `authenticated` roles, so that Supabase's public Data API could not reach them. They stay in the migration history and still run:

- On PostgreSQL without those roles, such as HostForge and local Docker, the revokes are skipped (the migrations check `pg_roles` first).
- RLS is enabled with no policies but not forced, so the Laravel connection, which owns the tables, is unaffected.

Newer tables were not added to these migrations. That no longer matters: with no Data API, Laravel's own checks are the access boundary ([NFR-SEC-004](../srs/non-functional.md)).

## Integrity and performance

- Unique identifiers protect clients, jobs, assets, credentials, and fuel requests.
- Foreign keys use cascade, restrict, or null-on-delete according to record ownership.
- PostgreSQL checks cover selected status sets, time order, coordinates, positive quantities, accuracy, capacity, meters, and costs.
- Common schedule, status, ownership, subject, and relationship lookups are indexed.
- Critical workflows use transactions and row locks; dispatch status also uses
  optimistic versions. Service-request conversion locks the request and commits
  the draft, request-state change, and audit records together. Resource
  assignment locks the job and selected personnel/assets in deterministic ID
  order, validates the complete batch, then commits assignments, exceptional
  approval, and audit history together.

Application logic enforces personnel role/type qualification, credential
validity, availability and schedule overlap, asset kind/readiness and schedule
overlap, blocking maintenance, duplicate prevention, independent approval,
ordered transitions, post-repair inspection, and assignment-scoped visibility.

## Current caveats

- The schema does not yet have a canonical Core 1 source-system reference,
  source transaction type/reference, source timestamp, or inbound idempotency
  record. The current client, service-request, rental, quote, and order creation
  paths are transitional until the Core 2 receiving model is designed.
- Some enum domains are enforced in PHP rather than database checks, and PostgreSQL-only checks do not run in SQLite tests.
- Duplicate active assignments are not prevented by a dedicated unique database
  constraint; personnel and asset conflicts are serialized through locked
  resource rows and rechecked transactionally in application code.
- Idempotency is enforced across all mutating API endpoints via `IdempotentCommandService` and unique command UUIDs. The native field mobile client implements a durable SQLite outbox (`packages/field-mobile`) with bounded exponential backoff and HTTP 429 `Retry-After` rate limit handling. Granular named rate limiters protect all operational and mobile surfaces.
- Several foreign-key actor/approver columns may need additional indexes as volume grows.
- Laravel timestamps are not explicitly documented as timezone-aware database types.
- [`Diagrams/operations-erd.prisma`](../design/Diagrams/operations-erd.prisma) is a
  conceptual visual reference, not an executable Prisma schema; Laravel
  migrations remain authoritative for the implemented database.

## Follow-up

Migration note: `2026_08_09_130000_add_usernames_to_users_table` adds the
username column, backfills existing users in deterministic bounded batches from
email local-parts with collision suffixes, verifies completion, and then adds
the required unique constraint.

- Complete exports, archived-record management, and routed UI for the report,
  attachment, notification, and GPT workflows.
- Add production location-retention enforcement, private-object versioning,
  finer-than-daily database recovery, independent logical backups, and
  rehearsed procedures proving the 15-minute RPO and 4-hour RTO.
- Verify query plans and index use with representative production data.

The operational-record/attachment retention schedule and AI audit retention
beyond 90 days remain **UNDECIDED** pending legal and business policy; the
implemented GPT metadata/metric boundary is 90 days.
