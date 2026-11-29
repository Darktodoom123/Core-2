# Module 2 — Assign Driver/Operator and Equipment

Part of the [Core-2 SRS](README.md). Code: `apps/operations/app/Modules/Assignment/`,
`app/Modules/HoursOfService/`, `app/Shared/Assets/` (availability).

## 2.1 Assigning resources

- **FR-ASG-001** · Implemented — An Operations Manager shall assign zero or
  more Operators (as crane operator or driver) and assets to a dispatch,
  using validated assignment types, through one staged picker (Employees and
  Assets) with server search, pagination and eligibility evidence.
- **FR-ASG-002** · Implemented — The picker and the server show, for each
  candidate, why they are or are not eligible.
- **BR-ASG-001** · Implemented — A person is assignable only when all hold at
  the scheduled start: the account is active and not suspended; availability
  is not `unavailable` or `on_leave`; the role fits the assignment type; the
  required credential is active, already issued and not expired; and there is
  no overlapping active assignment. `DispatchResourceEligibility`
- **BR-ASG-002** · Implemented — Required credential by assignment type:
  `driver` → `driver_license`; `crane_operator`, `field_foreman`, `foreman`,
  `lead` → `operator_certification`. Other types need none.
- **BR-ASG-003** · Implemented — An asset is assignable only when its status is
  `available` or `ready_for_service`, it has no unreleased dispatch-blocking
  maintenance, its required permits are valid through the dispatch window,
  and it has no overlapping active use by a dispatch, rental or coverage
  reservation. Asset rows are locked in ascending ID order before the check.
- **BR-ASG-004** · Implemented — An Available asset still awaiting its first
  workshop inspection may be selected for planning; the missing inspection is
  shown as an activation blocker ([BR-DSP-030](m1-dispatch.md)).
- **BR-ASG-005** · Implemented — Preventive maintenance due before the job
  ends is a warning while planning (draft, scheduled) and a blocker at
  activation ([BR-AST-008](m3-fleet.md)).
- **BR-ASG-006** · Implemented — "Own" always means the authenticated user is
  the requester or holds an active assignment. A client-supplied user ID is
  never trusted.

## 2.2 Assignment offers (Operator response)

- **FR-ASG-020** · Implemented — An Operator shall accept or reject their own
  pending assignment. Responses are `pending`, `accepted`, `rejected`.
- **BR-ASG-020** · Implemented — Rejecting requires a reason, records the
  response time and ends the assignment's active interval so dispatch can
  reassign it.
- **BR-ASG-021** · Implemented — Accepting changes the crew member's
  assignment only, never the job status.

## 2.3 Ending and reassigning

- **BR-ASG-030** · Implemented — Ending an assignment sets `active_until` and
  keeps the historical row.
- **BR-ASG-031** · Implemented — Reassignment requires the dispatch version
  and a scheduled window. Replacements pass the same checks as initial
  assignment (BR-ASG-001, BR-ASG-003).
- **BR-ASG-032** · Implemented — Reassignment applies directly, before and
  after activation, for a user who holds `assignments.override`. Both roles
  that can reassign (Operations Manager and System Administrator) hold it, so
  no approval step happens in practice (decided 2026-11-03). The code still
  keeps a `reassignment_override` approval for an actor without the
  permission; no standard role is in that position. Either path rechecks and
  applies the whole change atomically and increments the version.
  `ReassignDispatchResources`
- **BR-ASG-033** · Implemented — Only pending approvals can be decided, every
  decision needs a reason, and a requester cannot decide their own request
  unless they are an Operations Manager or System Administrator.

## 2.4 Unit link and handover (field)

- **FR-ASG-040** · Implemented — An Operator on site shall link their phone to
  the assigned unit; while linked, their shared location represents that unit.
  The app asks the Operator to confirm they are physically at the unit before
  sharing starts.
- **BR-ASG-040** · Implemented — A unit already linked to another Operator, or
  in a locked-out status, cannot be linked. `LinkUnit`
- **FR-ASG-041** · Implemented — An Operator shall release the unit, which
  stops location sharing for it. Ending a shift while still linked asks the
  Operator to release first.
- **FR-ASG-042** · Implemented — An Operator shall hand a linked unit to a
  relief Operator with a 4-digit PIN or token. The handover is cancelled after
  5 wrong PINs, and claims are limited to 10 per minute.
  `ClaimEquipmentHandover`

## 2.5 Hours of Service (HoS)

Code: `app/Modules/HoursOfService/`.

- **FR-HOS-001** · Implemented — An Operator shall start and end a shift and
  record duty status changes. Starting a shift does not start location
  sharing; sharing begins only when a unit is linked.
- **BR-HOS-001** · Implemented — Duty statuses are `operating`, `driving`,
  `standby`, `on_break`, `off_duty`. Shift statuses are `active`, `on_break`,
  `completed` (and `locked_out`, which is defined but never set — see
  [open-issues.md](open-issues.md)).
- **BR-HOS-002** · Implemented — **DOLE-OSHC operating limit.** Operating plus
  driving time in a shift is counted against a 10.0-hour cap (600 minutes)
  with a warning at 9.0 hours (540 minutes). Once the cap is reached the
  server refuses a switch to `operating` or `driving`; `standby`, `on_break`
  and `off_duty` stay allowed. `DoleOperatingLimit`
- **BR-HOS-003** · Implemented — Fatigue status is derived from the same
  counter: `normal` below 9h, `warning` from 9h, `critical` at 10h,
  `violation` above 10h. `CalculateHosClocksQuery`
- **BR-HOS-004** · Implemented — A duty change counts only after the server
  accepts it. A rejected change is shown with its reason and can be
  discarded on the phone.
- **BR-HOS-005** · Implemented — A duty event's location is fresh if captured
  within 180 seconds; a capture more than 300 seconds in the future is
  rejected. Event coordinates are kept 30 days.
  `config/hours_of_service.php`
- **BR-HOS-006** · Implemented — Starting a shift, changing duty status or
  certifying a shift against a job or unit requires the Operator to be
  assigned to it (a declined assignment does not count) or to hold an open
  unit link for it. An assignment counts from up to 180 minutes before it
  becomes active, so the drive to site can be logged before the scheduled
  start. `AssertShiftAssignment`, `shift_early_start_minutes` in
  `config/hours_of_service.php`
- **FR-HOS-002** · Implemented — Standby time may be marked as demurrage
  billable, and the clock shows when demurrage is accruing.
- **FR-HOS-003** · Implemented — A shift can be certified by the Operator, and
  the duty log keeps its history. Office users see that history under
  Assign → **Hours history** (`GET /operations/hos-shifts`,
  `ShiftHistoryQuery`): every shift newest first with operating, driving,
  standby and break time, counted time against the 9.0h warning and 10.0h cap
  ([BR-HOS-002](#25-hours-of-service-hos)) and certification, filtered by
  operator name, period and flag (reached 9h, hit 10h cap, not certified,
  open). The Operations Manager is notified when a shift locks at the cap
  (`safety.hos_cap_reached`).
- **FR-HOS-004** · Deferred — outside capstone scope. Night Shift Differential
  (+10% for 22:00–06:00). _Reason:_ pay differentials are payroll, which
  Workforce Management owns; Core-2 records duty hours only and calculates no pay.
- **FR-HOS-005** · Deferred — outside capstone scope. Export of certified
  field hours to Workforce Management timesheets ([IF-WFM-002](interfaces.md)).
  _Reason:_ Workforce Management is not connected and its timesheet contract is
  undecided (open issue C2).
- **FR-HOS-006** · Implemented — **View hours** on the web: from an hours
  warning on Today, an Operations Manager opens that Operator's current
  shift read-only (`HosSummaryModal` backed by
  `GET /operations/operators/{user}/current-shift` in
  `OperatorCurrentShiftController` with hydrated `asset.hos` fallback): duty
  timeline, operating plus driving time against the 9.0h warning and 10.0h cap
  ([BR-HOS-002](#25-hours-of-service-hos)) and the fatigue status (BR-HOS-003).
  The web cannot change duty status or hours; only the Operator's field app
  records them.
