# Module 1 — Dispatch Job and Scheduling (Real-Time Activation)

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
  it stays `dispatching`.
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
  [-90, 90] and longitude in [-180, 180]. Planned crane slots must not
  overlap.
- **FR-DSP-011** · Implemented — A direct dispatch records a **typed resource
  plan**: minimum crew count per role and equipment count per type, separate
  from the free-text brief. A draft may be saved with an incomplete plan. The
  plan can be revised on a `draft` or `scheduled` dispatch using the dispatch
  version, without an approval.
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
- **BR-DSP-022** · Implemented — Every dispatch mutation requires the client's
  expected version, rejects a stale version with a conflict, and increments
  the version on success.
- **BR-DSP-023** · Implemented — `completed` and `cancelled` dispatches cannot
  be activated.

## 1.4 Activation

- **FR-DSP-020** · Implemented — An Operations Manager shall activate a
  dispatch of any priority without a separate approval. Activation sets
  `dispatched`.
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
  readiness decision.

## 1.5 Field progression

- **BR-DSP-040** · Implemented — Assigned Operators move a job only forward
  through `dispatched → en_route → arrived → working → completed`. Each step
  checks the expected version, reauthorises inside the transaction, and
  records an audit event.
- **BR-DSP-041** · Implemented — Accepting is recorded on the crew member's
  own assignment ([FR-ASG-020](m2-assignment.md)) and does not change job
  status.
- **BR-DSP-042** · Implemented — Moving to `en_route` requires that crew
  member's accepted assignment and a signed, defect-free pre-trip DVIR for
  each assigned vehicle or crane ([BR-DVR-001](m3-fleet.md)).
- **FR-DSP-030** · Implemented — An Operator may report a delay on an active
  job with a reason (`traffic`, `road_closure`, `low_clearance`,
  `site_access_restricted`, `site_not_ready`, `materials_unavailable`,
  `awaiting_clearance`, `weather`, `equipment_issue`, `other`) and a note.
  A wrong or unfit unit is reported as an `equipment_issue` delay; the
  Operator keeps the unit until dispatch reassigns it.
- **FR-DSP-031** · Implemented — Completing a job lets the crew save its
  completion record ([FR-REC-001](shared-services.md)). The `completed`
  status transition, not the record, completes the job.
- **FR-DSP-032** · Implemented — Office users see active dispatches
  (`dispatched` to `working`) in a field-execution view: recorded status,
  status milestones with times, authorised location evidence (device capture
  time and server receipt time shown separately), delays and assigned
  resources. Missing events or locations are shown as unrecorded; status
  never implies arrival, ETA or freshness.

## 1.6 Cancel, reopen, archive, restore

- **BR-DSP-050** · Implemented — Cancelling requires a reason, records the
  actor and reason, increments the version, and ends every active personnel
  and asset assignment in the same transaction. `completed` and `cancelled`
  jobs cannot be cancelled.
- **BR-DSP-051** · Implemented — Reopen requires `dispatch.approve_cancel` or
  `archive.manage`, changes only a `cancelled` job to `draft`, clears the
  cancellation fields and increments the version.
- **BR-DSP-052** · Implemented — Archive (`archive.manage`) soft-deletes a job
  not in active field work, closes remaining assignments and increments the
  version. Restore (`archive.manage`) brings back the pre-archive status,
  from the Restore action on an archived dispatch.
- **FR-DSP-040** · Implemented — A System Administrator may abort an active
  dispatch in an emergency (break-glass) with a reason; the action is
  audited. `AdminOverrideController`

## 1.7 Resource coverage (project planning)

Core 1 owns the project. A coverage record in Core-2 stores the Core 1
project reference, client and site for operational planning only; it never
creates or changes a Core 1 project. Code: `app/Modules/Dispatch/Planning/`.

- **FR-PLN-001** · Implemented — An Operations Manager shall create a coverage
  record with phases (dates, required operators and drivers per shift),
  equipment reservations per phase and maintenance windows, shown on a
  Week/Month/Quarter timeline.
- **FR-PLN-002** · Implemented — Editing a phase or reservation first shows a
  preview of the affected dispatches, conflicts and baseline impact.
- **FR-PLN-003** · Implemented — The manager confirms the baseline themselves
  (no second approver). Confirmation rechecks every reservation under asset
  locks and records who confirmed it and when.
- **FR-PLN-004** · Implemented — The system generates up to seven daily
  shifts at a time, each at most 24 hours, each linked to its own dispatch
  job that uses the normal dispatch workflow.
- **FR-PLN-005** · Implemented — **Fill coverage** shows required roles,
  selected crew and eligible people; every crew change needs a reason and is
  rechecked for availability, qualification, overlap and role coverage.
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
  History. All use server pagination (25 per page); filters apply before
  pagination and totals are shown.
- **FR-DSP-051** · Implemented — A People & assets panel shows, for a chosen
  date, permitted personnel with account and availability state, asset
  readiness, and commitments found in loaded dispatches. Missing commitments
  are never presented as proof of availability.
- **FR-DSP-052** · Implemented — The site weather panel requests Open-Meteo
  conditions only for pinned site coordinates and shows an unavailable state
  on failure. Weather never asserts ground bearing, lightning distance or
  lift clearance.
