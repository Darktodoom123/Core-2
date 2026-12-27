# Module 3 — Fleet Management

Last reviewed: 2026-12-22.

Part of the [Core-2 SRS](README.md). Code: `apps/operations/app/Modules/Fleet/`,
`app/Modules/Dvir/`, `app/Shared/Assets/`.

Fleet covers road assets (asset kinds `truck`, `vehicle`). Section 3.1 holds
the **shared asset rules** that also apply to cranes and equipment
([Module 4](m4-crane-equipment.md)); they are stated only here.

## 3.1 Shared asset rules (Fleet and Crane & Equipment)

- **BR-AST-001** · Implemented — Asset kind is one of `truck`, `vehicle`
  (Fleet) or `crane`, `mobile_crane`, `tower_crane`, `equipment` (Crane &
  Equipment). Asset codes, registration numbers and serial numbers, when
  present, are unique.
- **BR-AST-002** · Implemented — Asset status is one of `available`,
  `assigned`, `working`, `under_inspection`, `under_maintenance`,
  `awaiting_parts`, `ready_for_service`, `unavailable`. Every change goes
  through `OperationalAssetStatusGuard`, needs a reason, and is audited.
  Restoring an asset from `unavailable` after a safety lockdown requires a
  passing workshop inspection strictly after the latest `asset.safety_lockdown`
  audit event (or a managerial override); clean DVIRs never substitute for
  workshop clearance. Manual work-order, critical-inspection, and status
  lockouts cancel pending handovers through `PendingHandoverCanceller`.
  `AssetStatus`
- **BR-AST-003** · Implemented — Rated capacity and meter values cannot be
  negative.
- **FR-AST-001** · Planned — The asset register (code, name, kind, equipment
  type, plate/registration number, serial number, manufacturer, model, rated
  capacity and unit, purchase date, location) comes from Core 3
  ([IF-C3-001](interfaces.md)). Core-2 does not register assets: it has no
  create route or screen (removed 2026-11-20). Until the feed is connected,
  assets come from seed data. Imported assets start `available`; activation
  still needs BR-AST-007.
- **FR-AST-002** · Implemented — Asset visibility is all assets
  (`fleet.view_all` / `equipment.view_all`) or only assets on the user's
  active assignments (`*.view_assigned`).
- **FR-AST-003** · Implemented — An authorised user records an inspection with
  type, result, checklist, findings, technician and completion time. The asset
  pane names who recorded each inspection; Fleet → **History** →
  Workshop inspections (also under Reports → **Inspections & maintenance**) lists them across the fleet
  (`GET /operations/inspection-history`), filtered by result, type, asset
  group, equipment type, asset code or name and period.
- **BR-AST-004** · Implemented — Backend inspection type accepts `pre_operation`,
  `post_operation`, `maintenance`, `safety` or `post_repair` (the Web UI
  exposes the 3 workshop types: `post_repair`, `maintenance`, and `safety`).
  Result is `passed`, `failed` or `conditional`, with a non-empty checklist.
  `failed` or `conditional` moves the asset to `under_inspection` (or
  `under_maintenance` with a blocking work order when critical checklist items
  are present).
- **FR-AST-004** · Implemented — An authorised user opens a maintenance work
  order (defect, whether it blocks dispatch, parts, work performed, next due
  date). Opening it moves the asset to `under_maintenance`. Each order shows
  who opened and who released it; History → Maintenance lists orders across
  the fleet (`GET /operations/maintenance-history`), filtered by open,
  blocking, released or released by override. A critical DVIR lockout
  notifies users who maintain that asset class (`inspection.dvir_lockout`).
- **BR-AST-005** · Implemented — Releasing maintenance needs a passing
  `post_repair` verification. For a blocking work order, repair completion is
  recorded first and the verification must be at or after it. Pre/post-trip
  DVIRs and general inspections never substitute for post-repair
  verification. A later failed/conditional inspection or defective DVIR
  invalidates the verification. A managerial override keeps its reason and
  audit trail; the reason is stored on the work order
  (`release_override_reason`) and shown with it.
- **BR-AST-006** · Implemented — An asset becomes `ready_for_service` only with
  a passing inspection and no open dispatch-blocking work.
- **BR-AST-007** · Implemented — Activation requires a completed, passing
  **workshop inspection**. A clean DVIR does not replace it; a later failed
  inspection or defective DVIR removes it.
- **BR-AST-008** · Implemented — The preventive maintenance due date is the
  `next_due_at` of the most recent **released** work order that sets one
  (`AssetPreventiveMaintenance::dueBeforeForAssets()`, ordered by
  `released_at DESC, id DESC`). Due before the job ends: warning while
  planning, blocker at activation, until maintenance is recorded with a later
  due date; Fleet surfaces overdue units with the `'preventive_maintenance'`
  blocker.
- **FR-AST-005** · Implemented — A System Administrator or an Operations
  Manager (or anyone holding `system.configure`) may lock down a compromised
  asset immediately (break-glass) with a reason; `safetyLockdownAsset` closes
  active assignments, releases open unit links (`safety_lockout`), cancels
  pending handovers, transitions the asset to `unavailable`, increments
  affected non-terminal job and V2 attempt versions, notifies `dispatch.view_all`
  holders (`dispatch.asset_locked_down`), and audits the action.
  `AdminOverrideController`
- **FR-AST-006** · Implemented — Weekly utilization per asset (truck, vehicle,
  crane, equipment). For the Monday–Sunday week in `Asia/Manila`, measured up
  to the earlier of the week end and now:
  - utilization % = min(100, U ÷ S × 100), rounded to one decimal place.
  - U (in-use minutes) = `operating_minutes` + `driving_minutes` of every
    shift recorded on the asset that overlaps the week (shift-level
    attribution without mid-shift duty-log proration is accepted capstone
    behavior, decided 2026-12-06).
  - S (scheduled minutes) = the length of the union of the asset's assignment
    windows inside the measured part of the week. A window runs from
    `active_from` (else the job's `scheduled_start`, else the assignment's
    creation) to `active_until` (else the job's `scheduled_end`, else open).
    Overlapping assignments count once.
  - When S is 0 the value is empty and shown as "No scheduled time"; when U
    exceeds S it is capped at 100 and marked capped.
  - Shown in the asset detail Overview to users who may view asset reports,
    and in the Summary of the asset weekly CSV ([FR-EXP-002](shared-services.md)).
  - `AssetUtilizationCalculator`, `AssetUtilizationQuery`,
    `GET /operations/assets/{operationalAsset}/utilization`.

## 3.2 Permits

- **BR-AST-020** · Implemented — Required permits by kind (`config/fleet.php`).
  Permit uploads are staged to private storage before the database transaction
  and cleaned up on failure; partial PATCH updates enforce
  `expires_at >= issued_at`:

  | Kind | Required permits |
  | :--- | :--- |
  | `truck`, `vehicle` | registration, insurance, emission certificate |
  | `crane`, `mobile_crane` | registration, insurance, emission certificate, load test certificate |
  | `tower_crane` | insurance, load test certificate |
  | `equipment` | insurance |

- **BR-AST-021** · Implemented — A required permit that is expired or revoked
  before the dispatch window ends blocks assignment, reassignment and
  activation. A permit is valid through its expiry date in `Asia/Manila`.
- **BR-AST-022** · Implemented — A missing permit blocks only when
  `FLEET_BLOCK_MISSING_PERMITS=true` (default `false`).
- **BR-AST-023** · Implemented — Renewing creates a new permit record and marks
  the old one `superseded`; superseded permits stay in history and no longer
  count.
- **FR-AST-020** · Implemented — The Fleet screen flags permits within 30 days
  of expiry (`permit_warning_days`).
- **FR-AST-021** · Partial — Core 4 is meant to own permit records; Core-2
  still has local create/edit/replace in `AssetDocumentController`
  ([IF-C4-001](interfaces.md)).

## 3.3 Fleet screen

- **FR-FLT-001** · Implemented — Fleet opens on a server-paginated asset list
  (50 per page), showing each asset's blockers (inspection, maintenance,
  `'preventive_maintenance'`, permits, status), availability window filters
  (`asset_free_from`/`asset_free_until`), URL-persisted `?asset=<id>`
  selection (`selectedAsset`, resolving records past page 1), the action that
  fixes each blocker, and **Force-release unit link…** ([FR-ASG-041](m2-assignment.md)).
- **FR-FLT-002** · Implemented — Each asset shows one readiness answer (can be
  dispatched, can't be dispatched with the first reason, or in use); permits
  that do not block are shown separately as reminders. "Needs attention" means
  cannot be dispatched for any reason other than being out on a job (`assigned`,
  `working`); those units read "In use". It is filtered (`asset_attention`) and counted on the
  server over the whole list, with the same rule as the sidebar badge
  (`NonDispatchableAssetFilter`). Release has one form: the verified path first,
  and the managerial override as a separate step with a typed reason
  ([BR-AST-005](#31-shared-asset-rules-fleet-and-crane--equipment)).

## 3.4 Driver Vehicle Inspection Report (DVIR)

DVIR is a feature of Fleet; it also covers cranes. Code: `app/Modules/Dvir/`.

- **FR-DVR-001** · Implemented — An assigned Operator submits a `pre_trip` or
  `post_trip` DVIR from the phone: asset, dispatch, checklist items (each
  `good`, `attention`, `critical` or `pending`, with notes), odometer and
  engine hours, remarks, signature flag and up to 8 photos. The phone shows an
  inspection as saved, and runs its lockout steps, only once it is stored; if
  storing fails it says so and keeps what was entered.
- **BR-DVR-001** · Implemented — Before a job moves to `en_route` (or to work),
  each assigned vehicle or crane needs a signed, defect-free pre-trip DVIR for
  that job, submitted by an assigned field worker for an asset actively
  assigned to that dispatch. `TransitionDispatchJob`, `CreateDvirInspectionAction`
- **BR-DVR-002** · Implemented — **Safety lockout.** Any `attention` or
  `critical` item, or the Operator declaring a defect, moves the asset to
  `under_maintenance` in the same transaction. Repeated defective DVIRs append
  to and reuse the existing open blocking work order (`maintenance.updated`)
  instead of stacking duplicate orders. The asset then follows the
  maintenance release rules (BR-AST-005).
- **BR-DVR-003** · Implemented — The server derives "has defects" from the
  checklist, so the flag cannot contradict the items.
- **BR-DVR-004** · Implemented — Photo angles are `front`, `back`,
  `driver_side`, `passenger_side`, `cab` or `defect`; each photo is at most
  15 MiB. Photos are uploaded before the database transaction and deleted
  again if the transaction fails.
- **FR-DVR-002** · Implemented — The phone guides a 4-angle walkaround
  (`front`, `back`, `driver_side`, `passenger_side`) and defect close-ups.
  The walkaround photos are optional on pre- and post-trip (decided
  2026-10-23); whatever is taken is sent with the inspection, and neither the
  phone nor the server requires them.
- **FR-DVR-003** · Implemented — Office users see each asset's DVIR history,
  filterable by all, needs attention, pre-trip and post-trip, with photos.
  Fleet → **History** → Field DVIRs (also under Reports → **Inspections & maintenance**) lists the same records across every
  vehicle, crane and equipment unit the user can see, newest first, narrowed
  by asset group, equipment type, asset code or name and period.
  `GET /operations/assets/{asset}/dvir-history`, `GET /operations/dvir-history`.
- **FR-DVR-004** · Deferred — outside capstone scope (decided 2026-12-06).
  Requiring a post-trip DVIR at job completion and next-Operator
  countersignature on prior defect resolutions are not enforced; pre-trip DVIR
  gating ([BR-DVR-001](#34-driver-vehicle-inspection-report-dvir)) and
  automatic defect lockout ([BR-DVR-002](#34-driver-vehicle-inspection-report-dvir))
  remain the active safety controls.
