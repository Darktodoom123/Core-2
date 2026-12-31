# Module 1 — Dispatch Job and Scheduling (Real-Time Activation)

Last reviewed: 2026-12-28.

Part of the [Core-2 SRS](README.md). Code: `apps/operations/app/Modules/Dispatch/`.
Assignment and eligibility rules are in [Module 2](m2-assignment.md); asset
readiness is in [Module 3](m3-fleet.md).

## 1.1 Intake

- **FR-DSP-001** · Partial — The system shall show incoming work from Core 1
  (job orders and delivery rentals) in a server-paginated list (25 per page),
  sorted emergencies first and then by requested date, filterable by type.
  Opening an item shows its Core 1 details read-only. Core-2 does not guess
  whether an order duplicates a manual draft; the Operations Manager checks. *Gap:* Core 1 is not
  connected; `Core1IncomingWorkSeeder` stands in (decided 2026-11-25: seed
  data only, no in-app order simulator).
- **FR-DSP-002** · Retired (2026-11-25) — Core-2 does not record clients or
  service requests locally; Core 1 owns both ([IF-C1-001](interfaces.md)).
  The `POST /operations/clients` and `POST /operations/service-requests`
  routes and their screens were removed; `GET` lists stay read-only. Until
  Core 1 is connected, `Core1IncomingWorkSeeder` supplies them. A direct
  dispatch (FR-DSP-003) names its client as free text and creates no client
  record.
- **FR-DSP-003** · Implemented — An authorised user shall create a
  **direct dispatch** with client, title, site and priority when no Core 1
  handoff exists. Its source is recorded as `manual`.
- **FR-DSP-004** · Implemented — An authorised user shall create one or more
  dispatch jobs from one service request (for staged, retried or rescheduled
  work). The first conversion moves the request from `submitted` to
  `dispatching` in the same transaction; later conversions are allowed while
  it stays `dispatching`, reachable from Dispatch Detail (`"Create another
  dispatch…"`) and Incoming's `"Include already dispatched"` toggle (keeping
  the Incoming badge count strictly unhandled).
- **BR-DSP-001** · Implemented — A dispatch linked to a service request takes
  client, title, site, notes, priority and requirements from that request.
  The client cannot override them.
- **BR-DSP-002** · Implemented — Dispatch references are unique and generated
  on the server: monotonic per year via `dispatch_reference_sequences`,
  `DSP-SRV-…` for job orders and `REN-DSP-{id}` for rentals.
- **BR-DSP-003** · Implemented — Dispatch source is one of `manual`,
  `service_request`, `rental_reservation`. `DispatchSourceType`

## 1.2 Dispatch record

- **FR-DSP-010** · Implemented — Each dispatch has a unique reference, a
  schedule window, priority, status, requirements, creator and a version
  number.
- **BR-DSP-010** · Implemented — Scheduled end is later than scheduled start.
- **BR-DSP-011** · Implemented — Priority is `routine`, `priority` or
  `emergency`. `DispatchPriority`
- **BR-DSP-012** · Implemented — Site coordinates, when set, have latitude in
  [-90, 90] and longitude in [-180, 180], updated via version-checked and
  audited PATCH endpoints (`site-coordinates`, `crane-slots`, and
  `assets/{assetAssignment}/site-coordinates`). Planned crane slots must not
  overlap, enforced server-side with Haversine jib-radius distance validation
  (`DispatchJobController::assertCraneSlotsDoNotOverlap`).
- **FR-DSP-011** · Implemented — A direct dispatch records a **typed resource
  plan**: minimum crew count per role and equipment count per type, separate
  from the free-text brief. A draft may be saved with an incomplete plan. The
  plan can be revised on a `draft` or `scheduled` dispatch using the dispatch
  version, without an approval. Non-project jobs can also be rescheduled via
  `PATCH /operations/dispatch-jobs/{dispatchJob}/reschedule`
  (`RescheduleDispatchJob`, updating the active V2 attempt and plan version
  with optimistic version checking and audit).
- **BR-DSP-015** · Implemented — A booking sent again with the same `command_id`
  by the same user returns the dispatch it already created. A changed booking
  under that id is refused. `IdempotentCommandService`
- **BR-DSP-013** · Implemented — Older manual dispatches without a typed plan
  show a readiness blocker until the plan is completed. Service and rental
  handoffs keep their source requirements until a typed mapping is defined.

## 1.3 Lifecycle

```
draft → scheduled → dispatched → en_route → arrived → working → completed
  any non-terminal state ──cancel──▶ cancelled ──reopen──▶ draft
```

- **BR-DSP-020** · Implemented — New dispatches start as `draft`, version 1.
- **BR-DSP-021** · Implemented — Statuses are `draft`, `scheduled`,
  `dispatched`, `en_route`, `arrived`, `working`, `completed`, `cancelled`.
  `pending_approval` and `accepted` exist only for jobs that reached them
  under the old flow; `accepted` jobs continue to `en_route`. `DispatchStatus`
- **BR-DSP-022** · Implemented — Every dispatch mutation (including
  rescheduling, site coordinates, crane slots, and asset site coordinates)
  requires the client's expected version, rejects a stale version with a
  conflict, and increments the version on success.
- **BR-DSP-023** · Implemented — `completed` and `cancelled` dispatches cannot
  be activated.

## 1.4 Activation

- **FR-DSP-020** · Implemented — An Operations Manager shall activate a
  dispatch of any priority without a separate approval. Activation sets
  `dispatched` atomically across both V1 and V2 command paths. Until then a
  `draft` or `scheduled` dispatch (or a legacy `pending_approval` one) has not
  been sent: saving crew and equipment sends nothing to the crew.
- **BR-DSP-030** · Implemented — Activation is refused unless all of these
  hold at the moment of activation (rechecked on the server under lock):
  - the expected version matches;
  - at least one active personnel assignment and one active asset assignment
    exist, and they satisfy every count in the typed resource plan;
  - every assigned person is still eligible ([BR-ASG-001](m2-assignment.md));
  - every assigned asset is dispatchable, has a completed passing workshop
    inspection, has no unreleased dispatch-blocking maintenance, has no
    overdue preventive maintenance, and has every required permit valid
    through the dispatch window ([Module 3](m3-fleet.md));
  - for a coverage shift, the coverage rules in §1.7 hold.
- **BR-DSP-031** · Implemented — Every activation command that reaches the
  domain action records an audit event, including attempts blocked by
  authorization, version, assignment, status or safety checks.
- **BR-DSP-032** · Retired 2026-10-07 — Saving assignments no longer opens an
  approval request for any priority, and activation does not wait for one.
  Approval requests recorded before then are history and block nothing.
- **FR-DSP-021** · Implemented — The dispatch detail shows readiness as three
  lines (crew, equipment, before activation) with the blockers that stop
  activation. Readiness codes are listed in `DispatchReadinessBlockerCode`.
  The desk's "Needs attention" count summarises recorded issues; it is not a
  readiness decision. What counts is defined once, in FR-DSP-053. It covers
  every open dispatch whatever its date, and the list filter with the same
  name opens exactly those dispatches; on the calendar the label names the
  period it covers. Cautions about the saved crew (FR-ASG-004) stand in the
  crew line and beside the activate button; they never block, and while there
  is one the page does not say every check has passed. The confirmation before
  activation names the time, site, crew, units and those cautions.
- **FR-DSP-022** · Implemented — The dispatch activity log lists, from the
  assignment records, who and what was assigned, who declined and why, and who
  or what was taken off, with the time and, where recorded, who assigned it.
  A crew member's acceptance is listed with the time they answered, when it
  is recorded. Closing the job is not listed as taking its crew off. A user without
  `assignments.view_all` reads only their own rows and no other names. Before
  activation the log is shown only when it has entries.

## 1.5 Field progression

- **BR-DSP-040** · Implemented — Assigned Operators move a job only forward
  through `dispatched → en_route → arrived → working → completed`. Each step
  checks the expected version, reauthorises inside the transaction, and
  records an audit event.
- **BR-DSP-041** · Implemented — Accepting is recorded on the crew member's
  own assignment ([FR-ASG-020](m2-assignment.md)) and does not change job
  status.
- **BR-DSP-042** · Implemented — Moving to `en_route` or `working` requires
  an active asset when the dispatch expects one
  (`DispatchPreTripGate::requiresActiveAsset`), that crew member's accepted
  assignment, no locked-out assigned asset
  (`DispatchPreTripGate::lockedOutAssetCodes` on `en_route`, `arrived`, and
  `working`), and a signed, defect-free pre-trip DVIR for each assigned
  vehicle or crane completed and created at or after `activated_at`
  ([BR-DVR-001](m3-fleet.md)).
- **FR-DSP-030** · Implemented — An Operator may report a delay on an active
  job with a reason (`traffic`, `road_closure`, `low_clearance`,
  `site_access_restricted`, `site_not_ready`, `materials_unavailable`,
  `awaiting_clearance`, `weather`, `equipment_issue`, `other`) and a note.
  A wrong or unfit unit is reported as an `equipment_issue` delay; the
  Operator keeps the unit until dispatch reassigns it. The office treats a
  reported delay as current while the job is `dispatched`, `accepted`,
  `en_route`, `arrived` or `working`; nobody closes a delay by hand.
- **FR-DSP-031** · Implemented — Completing a job releases open unit links
  (`UnitLinkReleaseReason::DispatchCompleted`), cancels pending handovers,
  auto-closes pending approval requests (`approval.auto_closed`), and lets
  the crew save its completion record ([FR-REC-001](shared-services.md)). The
  `completed` status transition, not the record, completes the job.
- **FR-DSP-032** · Implemented — Office users see active (`dispatched` to
  `working`) and `completed` dispatches in a field-execution view: recorded
  status, status milestones with times, authorised location evidence (device
  capture time and server receipt time shown separately), delays, assigned
  resources, and rental handover/commercial controls where applicable. Missing
  events or locations are shown as unrecorded; status never implies arrival,
  ETA or freshness.

## 1.6 Cancel, reopen, archive, restore

- **BR-DSP-050** · Implemented — Cancelling requires a reason, records the
  actor and reason, increments the version, ends every active personnel and
  asset assignment, releases open unit links
  (`UnitLinkReleaseReason::DispatchCancelled`), cancels pending handovers, and
  auto-closes pending `ApprovalRequest` rows (`approval.auto_closed`) in the
  same transaction. `completed` and `cancelled` jobs cannot be cancelled.
- **BR-DSP-051** · Implemented — Reopen requires `dispatch.approve_cancel` or
  `archive.manage`, changes only a `cancelled` job to `draft`, clears the
  cancellation fields and increments the version.
- **BR-DSP-052** · Implemented — Archive (`archive.manage`) soft-deletes a job
  not in active field work, closes remaining assignments, releases open unit
  links (`UnitLinkReleaseReason::DispatchCancelled`), cancels pending
  handovers, auto-closes pending `ApprovalRequest` rows
  (`approval.auto_closed`), and increments the version. Restore
  (`archive.manage`) brings back the pre-archive status, from the Restore
  action on an archived dispatch.
- **FR-DSP-040** · Implemented — A System Administrator may abort an active
  dispatch in an emergency (break-glass) with a reason; it releases open unit
  links (`dispatch_cancelled`), cancels pending handovers, auto-closes pending
  approvals (`approval.auto_closed`), safely restores non-trashed assets
  without overwriting stricter states, and is audited.
  `AdminOverrideController`
- **FR-DSP-041** · Implemented — A requester may withdraw their own pending
  approval request via
  `POST /operations/approval-requests/{approvalRequest}/withdraw`. Approval
  decisions reject stale dispatch versions; post-activation reassignment
  enforces a minimum of 1 active assignment per modified resource dimension
  (crew or asset).

## 1.7 Resource coverage (project planning)

Core 1 owns the project. A coverage record in Core-2 stores the Core 1
project reference, client and site for operational planning only; it never
creates or changes a Core 1 project. Code: `app/Modules/Dispatch/Planning/`.

- **FR-PLN-001** · Implemented — An Operations Manager shall create a coverage
  record (`POST /operations/project-plans`, redirecting to
  `/?view=assign&assign_tab=coverage&project={id}`) with phases (dates,
  required operators and drivers per shift), equipment reservations per phase
  and maintenance windows, shown on a Week/Month/Quarter timeline.
- **FR-PLN-002** · Implemented — Editing a phase or reservation first shows a
  preview of the affected dispatches, conflicts and baseline impact.
- **FR-PLN-003** · Implemented — The manager confirms the baseline themselves
  (no second approver). Confirmation rechecks every reservation under asset
  locks and records who confirmed it and when.
- **FR-PLN-004** · Implemented — The system generates up to seven daily
  shifts at a time, each at most 24 hours, each linked to its own dispatch
  job that uses the normal dispatch workflow. Draft shift rosters assign via
  `DispatchAssign`.
- **FR-PLN-005** · Implemented — **Fill coverage** shows required roles,
  selected crew and eligible people; every crew change needs a reason and is
  rechecked for availability, qualification, overlap and role coverage.
- **FR-PLN-006** · Implemented — An authorised planner may delete an unused
  equipment allocation (`DELETE .../allocations/{allocation}`), phase
  (`DELETE .../phases/{phase}`), or coverage plan
  (`DELETE /operations/project-plans/{projectPlan}`).
- **FR-PLN-007** · Implemented — An authorised planner may swap an asset on an
  active coverage shift via
  `POST /operations/project-plans/{projectPlan}/shifts/{shift}/swap-asset`
  (`ProjectShiftService::swapAsset`) without resetting the confirmed baseline.
- **BR-PLN-001** · Implemented — Any phase or reservation change returns the
  baseline to draft; affected shifts cannot dispatch until the baseline and
  their crews are confirmed again. Changes to a phase used by an active shift
  are rejected.
- **BR-PLN-002** · Implemented — Crew changes within 24 hours of shift start,
  or on an active shift, apply at once, need `assignments.approve`, and are
  audited as `project_shift.locked_change_applied`. An active shift cannot be
  left with an incomplete crew.
- **BR-PLN-003** · Implemented — A coverage shift activates only with a
  confirmed baseline, crew confirmed against it, complete coverage, an asset
  reservation for the full shift, no overlapping maintenance, and the normal
  activation checks (BR-DSP-030).
- **BR-PLN-004** · Implemented — Reservations take part in the shared
  availability checks, so dispatches, rentals and coverage cannot double-book
  an asset.
- **BR-PLN-005** · Implemented — Limits: 10 plans per page, 25 candidates per
  search page, at most 32 phases and 1,000 linked shifts per plan.

## 1.8 Office desk

- **FR-DSP-050** · Implemented — The dispatch desk has four sections:
  Incoming work, Schedule (day/week/month calendar and list), In progress and
  History. Lists use server pagination (25 per page); filters apply before
  pagination and totals are shown. The calendar asks once for its whole
  window (`calendar=1`, at most 42 days) and receives up to 500 dispatches;
  beyond that the answer says it is `truncated`.
- **FR-DSP-051** · Implemented — A People & assets panel shows, for a chosen
  date, permitted personnel with account and availability state, asset
  readiness, and commitments found in loaded dispatches. Missing commitments
  are never presented as proof of availability.
- **FR-DSP-052** · Implemented — The site weather panel requests Open-Meteo
  conditions only for pinned site coordinates and shows an unavailable state
  on failure. Weather never asserts ground bearing, lightning distance or
  lift clearance.
- **FR-DSP-053** · Implemented — An open dispatch (not completed or cancelled)
  needs attention when at least one of these holds:
  - a crew member declined and was not replaced ([BR-ASG-022](m2-assignment.md));
  - a delay is current (FR-DSP-030);
  - its planned start has passed and it has not started (`scheduled` or
    `dispatched`, legacy `accepted` included): `not_started`;
  - its planned end has passed and it is still open: `past_end`;
  - an assigned person or unit is on another open dispatch at the same time;
  - an assigned unit has a real problem (status, blocking work order or no
    valid clearance); being out on its job is not a problem;
  - it is `draft`, `pending_approval` or `scheduled` without any crew or any
    equipment, or with fewer of a type than its typed plan asks for;
  - it is complete but was never activated, and its planned start is before the
    end of tomorrow in Asia/Manila, a passed start included: `ready_to_send`,
    tagged `Not sent`. Complete means `draft`, `pending_approval` or
    `scheduled` with nothing missing, the resource plan activation asks for
    recorded, no unreplaced decline, no double booking and no unit problem.
    Only a user who may activate (`dispatch.activate`) gets this cause;
  - such a job whose resource plan is missing (no required crew type or no
    required equipment type, where activation asks for one) is `plan_missing`
    instead, tagged `No resource plan`, with the same window and permission.
    Today says it is not sent because its resource plan is missing and offers
    "Add the resource plan", as does the assign page where activation is
    locked;
  - an approval is pending that this user may decide;
  - an AI suggestion awaiting review reports conflicts.

  The desk filter, its counts and the `attention_causes` sent with each desk
  job all use this rule, and so does the job page. Today lists the same causes
  for today and the near future only. `DispatchAttentionRules`
  `not_started` and `past_end` are information only: they change no status and
  block nothing. Today and the desk tag such a job `Late` with its planned time;
  a job with a current delay is tagged `Delayed` instead. The In progress filter
  "Late or delayed" lists both.
- **FR-DSP-054** · Implemented — The Dispatch sidebar badge counts what waits
  there: incoming work, plus open dispatches the user may see that have an
  unreplaced decline, are late or delayed, are ready but not sent, or are not
  sent because the resource plan is missing (FR-DSP-053). A dispatch with more than one of these counts once.
  `WorkspaceBadgesQuery`
- **FR-DSP-055** · Implemented — Today lists each dispatch in one row, which
  states everything wrong with it and offers the action that solves it. Active
  SOS is listed apart. The order is: first, dispatches nobody has set off on
  that are held back (declined, missing crew or equipment, blocked unit, double
  booked, not sent) or late, and that start within the hour or should already
  have started, earliest start first; then everything else by kind, the nearest
  start first within a kind. `today-model.order.ts`
