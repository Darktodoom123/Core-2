# Module 3 — Fleet Management

Last reviewed: 2026-12-31.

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
  are present). On the web every checklist item starts unticked, and `passed`
  is refused (422 on `checklist`, nothing saved) unless the five standard items
  (brakes, steering, tires or tracks, hydraulics, lights and signals) and every
  added item are ticked. A `post_repair` `passed` must also confirm the defect
  of each open blocking work order whose repair is recorded
  (`work_order_{id}`), checked after the asset is locked. `failed` and
  `conditional` are never held back. An item that is not fitted is ticked and
  named in the findings. Records show which items were ticked and which were
  not. This applies from 2026-12-30: until then the web form ticked every item
  by itself, so ticks saved earlier prove little.
  `/api/v1` applies the same rule from 2026-12-31. A phone may send the web's
  form, or a list of its own items (`{id, label, status}`). In a list the
  standard items are not expected, but every item needs the status `good`,
  `ok`, `pass` or `passed`; any other status, or none, refuses `passed`. When an
  id comes twice, the entry that is not OK counts. The defect of a repaired
  blocking order is confirmed by an item with the id `work_order_{id}`. A resend
  of an inspection that was saved before the rule gets its first answer again
  and saves nothing new. Inspections already on file are not changed: one saved
  as `passed` with an item that is not OK still counts for BR-AST-007 until a
  newer inspection replaces it. `InspectionChecklist`
- **BR-AST-009** · Implemented — An inspection the server refuses stays on the
  phone under Saved actions as **Inspection not accepted**. It gives the
  server's reason, says that the inspection is saved only on that phone and does
  not clear the unit, and sends the operator to the Operations Manager. It is
  not sent again; the operator can remove it. A refused `passed` inspection does
  not hold up later actions for the same job. A refused `failed` or
  `conditional` one still does, because it reports a defect. Older app versions
  also keep a refused inspection and do not resend it, but show the reason
  without this advice. The current app has no screen that records workshop
  inspections; only ones saved by an older version are still sent.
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
  invalidates the verification. The release also refuses a verification
  that marks an item as not OK (not ticked, or `critical`, `attention`,
  `failed`, `bad` or `pending`); one with no checklist is accepted. A
  managerial override keeps its reason and audit trail; the reason is stored on
  the work order (`release_override_reason`) and shown with it. Before it is
  confirmed, the override names the open defect, what is known of the repair,
  and whether dispatch stays blocked. A web override without a recorded repair
  leaves the repair date empty, and the history says "No repair recorded"
  (from 2026-12-30; earlier overrides, and those through `/api/v1`, carry the
  release time as the repair date). The audit event of every override keeps the
  work order as it was, the open defect, the work performed, whether a repair
  was recorded and verified, and the latest defective DVIR
  ([BR-AUD-001](shared-services.md)).
  The finish time of a repair comes from the client, so a
  verification covers a blocking order only when it confirms that order's
  defect or was made at or after the time the server first recorded the repair
  (`repair_recorded_at`, from the first `maintenance.completed` audit event).
  The asset panel applies the same rule when it names the next step.
  On the web, a repair cannot be recorded with a finish time earlier than a
  passed post-repair inspection that is already on file; that inspection did not
  cover it, so a new one is needed.
  A repair can still reach the server late through `/api/v1`. The release
  therefore accepts an inspection only when it was made after the server
  recorded the repair, or when it confirms the defect of that work order. From
  2026-12-31 the `/api/v1` release follows the same rules.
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
    behavior, decided 2026-12-06). A shift stores a duty period when it ends;
    one still running counts up to the end of the measured part, and only from
    the start of the week (`ShiftMinutes`, the calculation Hours of Service
    uses). The duty figures of the asset weekly report, on screen and in its
    CSV and PDF, follow the same rule.
  - S (scheduled minutes) = the length of the union of the asset's assignment
    windows inside the measured part of the week. A window runs from
    `active_from` (else the job's `scheduled_start`, else the assignment's
    creation) to `active_until` (else the job's `scheduled_end`, else open).
    Overlapping assignments count once.
  - When S is 0 the value is empty and shown as "No scheduled time"; when U
    exceeds S it is capped at 100 and marked capped. The same U ÷ S without
    the cap (`actual_percent`) is given beside it, for display only.
  - Shown as **Used this week** in the asset panel's figures (FR-AST-008) to
    users who may view asset reports, and in the Summary of the asset weekly CSV
    ([FR-EXP-002](shared-services.md)). The panel names U as operating plus
    driving time and says when a duty period still running is included. When U exceeds S the panel shows both times and no percentage.
  - `AssetUtilizationCalculator`, `AssetUtilizationQuery`. The panel reads them
    through `GET /operations/assets/{operationalAsset}/snapshot`;
    `GET /operations/assets/{operationalAsset}/utilization` has no web caller
    and is to be removed in the Slice 8 cleanup.
- **FR-AST-007** · Implemented — **Due soon.** A unit is due soon when its next
  preventive maintenance (BR-AST-008) falls within 14 days
  (`fleet.pm_warning_days`, counted in Manila days) or a required permit
  expires within 30 days (`permit_warning_days`). Being due soon never blocks
  dispatch. Every day at 06:00 Manila time the people who maintain that kind of
  unit (`fleet.maintain` or `equipment.maintain`) are alerted about maintenance
  and required permits that are due soon or overdue. One item, stage and date is
  announced once; a changed date or stage is a new alert. Missing and revoked
  permits are not announced. `SendFleetDueAlerts`; events
  `maintenance.pm_due_soon`, `maintenance.pm_overdue`,
  `maintenance.permit_expiring`, `maintenance.permit_expired`.
- **FR-AST-008** · Implemented — An asset snapshot gives the next job that has
  not started, and this Manila week's fuel and utilization
  ([FR-AST-006](#31-shared-asset-rules-fleet-and-crane--equipment)). The next job
  needs `dispatch.view_all` and fuel needs `fuel.view_all`; a part the user may
  not see is named as restricted, never shown as empty.
  `AssetSnapshotQuery`, `GET /operations/assets/{operationalAsset}/snapshot`.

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
- **FR-FLT-003** · Implemented — The asset list carries each unit's next
  maintenance date and its state (`ok`, `due_soon`, `overdue`, `not_recorded`),
  and filters and counts the units that are due soon on the server
  (`asset_attention=due_soon`, FR-AST-007).
- **FR-FLT-004** · Implemented — The list has one row of scope tabs, search, one
  **Filter** (needs attention, due soon, the exceptions, permit state,
  readiness, equipment type, free in a window), a **List | Map** switch and a
  **History** link. Needs attention, due soon, the exceptions and permit state
  are one group, one at a time. Each filter in force is a removable chip, with
  **Clear all**; filters are kept in the address and survive reload. Each filter
  or page change is one Back step (refining a search is not), and where the unit
  panel replaces the list, an opened unit is a step of its own. Back returns to
  the same place in the list. Stale GPS is judged in the browser and covers the
  loaded page only.
- **FR-FLT-005** · Implemented — An inspection is recorded from the asset panel
  only. When a repair is done, the form opens with the type set to post-repair;
  the result is never preselected and no checklist item is ticked
  ([BR-AST-004](#31-shared-asset-rules-fleet-and-crane--equipment)). A held unit is announced once: a status or a
  defect warning that only repeats the open blocker is not shown again.
  After a repair, an inspection or a release is saved, the keyboard moves to the
  next step's button, or to the unit's heading when none is left.
- **FR-FLT-006** · Implemented — **Where the unit is** has one answer in the
  list, the asset panel, the map and Today: the last position with its source
  and age; else the job site, only once the work there has begun (the job is
  Arrived or Working, and the unit was on it when it arrived); else the asset
  register's place, labelled "Asset register"; else "Not recorded". The server
  decides whether the unit is at the site (`UnitsAtJobSite`, `at_site`). A job
  the unit has not gone to, late ones included, is never shown as its place.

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
- **FR-DVR-005** · Implemented — Defects reported on DVIRs in the last 90 days
  are counted by the category stored with the checklist item, with the critical
  ones and the number of units; any category outside the phone's list counts as
  "Other / not categorised". The asset filters of FR-DVR-003 apply. The same
  defect reported on two inspections counts twice.
  `DvirDefectCausesQuery`, `GET /operations/dvir-defect-causes`. Fleet →
  **History** → Field DVIRs shows them above the records, following the group,
  type and search of the list (not its result or period); no inspection in the
  period is stated as such, not as "no defects". A cause does not filter the
  records.
- **FR-DVR-004** · Deferred — outside capstone scope (decided 2026-12-06).
  Requiring a post-trip DVIR at job completion and next-Operator
  countersignature on prior defect resolutions are not enforced; pre-trip DVIR
  gating ([BR-DVR-001](#34-driver-vehicle-inspection-report-dvir)) and
  automatic defect lockout ([BR-DVR-002](#34-driver-vehicle-inspection-report-dvir))
  remain the active safety controls.
