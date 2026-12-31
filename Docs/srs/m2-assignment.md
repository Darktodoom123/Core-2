# Module 2 — Assign Driver/Operator and Equipment

Last reviewed: 2026-12-29.

Part of the [Core-2 SRS](README.md). Code: `apps/operations/app/Modules/Assignment/`,
`app/Modules/HoursOfService/`, `app/Shared/Assets/` (availability).

## 2.1 Assigning resources

- **FR-ASG-001** · Implemented — An Operations Manager shall assign zero or
  more Operators (as crane operator or driver) and assets to a dispatch,
  using validated assignment types, through one staged picker (Employees and
  Assets) with server search, pagination and eligibility evidence.
- **FR-ASG-002** · Implemented — The picker and the server show, for each
  candidate, why they are or are not eligible. A person who declined this
  dispatch is marked with their latest reason and listed after people who did
  not; they stay selectable. A person who today declined another dispatch,
  offered for a dispatch that runs today, carries the caution "Declined DSP-…
  today: reason" and is listed the same way. It is shown only to someone who
  sees all assignments, about dispatches they can see. People are searched by
  name; the count belongs to
  the list on screen, and a search that failed is said instead of showing the
  earlier list as its result. The role the dispatch still needs, from its
  requirements or from the person who declined, is listed first. Each person's
  row carries their hours today with the day those hours belong to; the
  warning ([BR-HOS-002](#25-hours-of-service-hos)) is given only when the
  dispatch starts today (Asia/Manila), should already have started, or starts
  within 8 hours (the shift open now still counts), because today's hours say
  nothing about a later day. A person on a job right now is
  shown as "On a job now" with that job; they stay selectable for later work.
  Someone who already reached the 10-hour cap on the day of the dispatch stays
  selectable, is listed after everyone else who can be assigned, and is marked
  as a danger ("Over 10 h today", "12.2 of 10 h today: the phone will not let
  them start work."). When the hours so far plus the planned length of the
  dispatch pass 10 h, the person also stays selectable and is marked as a danger
  ("Would pass 10 h today", "9.6 h so far today; this 3 h job would take them to
  about 12.6 h. The limit is 10 h."). On a dispatch that is `working` only the
  planned time still left counts. Nothing is added when the hours are not known:
  no open shift, no full schedule, no planned time left, or a dispatch longer
  than 24 hours. These people, and people with an unresolved SOS (only for a
  user with `sos.view`), are listed after everyone without a danger, also with
  "Eligible only", and before those already over the cap. Each row also names the person's other open dispatches on
  the Asia/Manila day or days of this one: at most five, with the full count.
- **FR-ASG-003** · Implemented — While choosing a time, a user who may create
  dispatches or see all assignments can read how many people (by role) and
  units (by kind) are free in that window
  (`GET /operations/dispatch-availability`, at most 31 days). The numbers come
  from the same checks as the picker (BR-ASG-001, BR-ASG-003), name nobody,
  and reserve nothing. When a dispatch is moved, its own crew and units count
  as free. `not_ready` counts, per kind of unit, those of the free ones the
  picker marks as not ready to be dispatched yet; `free` still includes them.
- **FR-ASG-004** · Implemented — For the saved crew of a dispatch that is not
  activated yet, the server sends cautions with the activation check: hours
  today at or over the warning ([BR-HOS-002](#25-hours-of-service-hos)), a
  dispatch that would take them past the cap (FR-ASG-002, same words), and an
  unresolved SOS of that person (only to a user with `sos.view`). Hours count
  only when the dispatch starts today (Asia/Manila), should already have
  started, or starts within 8 hours. A user without `assignments.view_all` gets only their own. Cautions
  inform; they never block and add no rule. After activation the cautions stay
  for each person who has not accepted yet, also for a replacement on a running
  dispatch. A danger (over the 10-hour limit or past it with this dispatch, an
  unresolved SOS) comes first: in the readiness list, beside the activate
  button, in the confirmation ("Activate anyway") and on the sent dispatch, and
  never together with "Nothing blocks activation". `SavedCrewCautions`
- **FR-ASG-005** · Implemented — Ticked people and units that are not saved
  are kept in the browser's memory, per user and dispatch, when an SOS takes
  the screen, and are ticked again on return. Those the fresh list shows as no
  longer assignable are taken out and named. They are forgotten after saving,
  clearing or a confirmed leave. The server checks everything again on save.
- **FR-ASG-006** · Implemented — The Operator roster is served 25 at a time
  with search (name or certificate), a readiness filter and a chosen day
  (Asia/Manila, today by default)
  (`GET /operations/dispatch-resources/operators`, and the `operators` prop of
  Assign). Readiness (BR-ASG-007) is judged for that day. Each person carries
  every open assignment touching that day, with `has_overlap` when two of them
  are at the same time. A job without a full schedule is listed on every day.
  The counts per state follow the search, not the state filter. Requires
  `assignments.view_all`. `OperatorRosterQuery`
- **FR-ASG-007** · Implemented — **Assign to a job** from the roster: the
  server lists the jobs still short of crew that are not activated yet, those
  this person can take first, then soonest, at most 20, with what each needs
  and the first reason when the person does not fit
  (`GET /operations/dispatch-resources/operators/{user}/open-jobs`). Choosing
  one opens the dispatch with that person ticked in the picker after a new
  server check, or with a plain reason why not. Nobody is assigned until the
  manager saves. Requires `assignments.create` and `assignments.view_all`.
  `OpenJobsForOperator`, `PersonnelPrefill`
- **FR-ASG-008** · Implemented — The typed plan is a minimum
  ([FR-DSP-011](m1-dispatch.md)), so more crew or units than it asks for may be
  assigned. It is never silent: before saving, "This job asks for 1 crane
  operator; 2 are chosen. Untick one, or save to send both." stands with Save;
  once saved and until activation, "2 crane operators are assigned; the job asks
  for 1" is a caution in readiness, beside the activate button and in the
  confirmation. Roles and kinds count exactly, as in
  [BR-DSP-030](m1-dispatch.md). A dispatch without a typed plan gets none. When
  a save was refused because someone else changed the dispatch, refreshing it
  names who and what is already saved. `ExtraResourceCautions`
- **BR-ASG-001** · Implemented — A person is assignable only when all hold at
  the scheduled start: the account is active and not suspended; availability
  is not `unavailable` or `on_leave`; the role fits the assignment type; the
  required credential is active, already issued and not expired; and there is
  no overlapping active dispatch assignment or overlapping active
  `rental_operator_assignments` record. `DispatchResourceEligibility`
- **BR-ASG-002** · Implemented — Required credential by assignment type
  (standardized across V1 and V2 in `DispatchReadinessResourceEvaluator`,
  `DispatchLeadCommandService`, `DispatchResourceEligibility`, and
  `ProposeAssignmentOfferV2Request`):
  `driver` → `driver_license`; `crane_operator`, `operator`, `lead`,
  `foreman`, `field_foreman` → `operator_certification`. Other types need
  none.
- **BR-ASG-008** · Implemented — A certificate is described the same way in
  the picker, the saved crew, the roster and AI suggestions: its recorded
  name, its kind, its status and its expiry date (`CredentialSummary`). Dates
  are compared with the stored date of the scheduled start (BR-ASG-001). A
  certificate that was valid then and has expired since does not block a
  dispatch that is late; the row cautions "TESDA NC II expired 27 Dec 2026.".
  What the name says about crane types is compared with the job (BR-ASG-009).
- **BR-ASG-009** · Implemented — **Crane type on the certificate.** For each
  person whose assignment needs an operator certification (BR-ASG-002; a lead
  or foreman may operate too, so they are included), the crane types named by
  all their operator certifications valid at the scheduled start are compared
  with the crane types of the job after the save: its open units plus the typed
  plan's cranes no unit fills yet. It never blocks, never changes who is eligible or whether a job is
  ready, and never ends a saved assignment. Drivers and trucks are not
  checked. `CraneTypeCheck`, `CraneTypeConfirmations`
  - The types are tower, truck-mounted, rough terrain, crawler, and
    gantry/overhead/bridge; TESDA certifies each separately. A certificate,
    unit or plan that only says "mobile crane" (or "all terrain") does not
    state its kind and fits any of the three mobile kinds. A loader crane's
    kind is not stated either. A confirmation recorded for "a mobile crane"
    does not cover a stated kind, so activation asks again.
  - *Match*: a named type is on the job. Nothing extra is shown, and nobody is
    called qualified.
  - *Mismatch*: types are named and none is on the job. The person's row warns.
    A save that makes the pair (the person is added, or a crane is added beside
    them) is refused until the manager ticks "I checked that this person may
    operate this crane".
  - *Not stated*: no valid certificate names a type. A note, no tick. An
    unclear name is never read as a match: a type word that belongs to
    something else ("Crane and Mobile Plant Operator"), a crane left out
    ("excl. mobile"), work around a crane (rigger, banksman, mechanic,
    inspector) or a trainee or pending certificate.
  - A job without a known crane type (no crane, or a plan that only says
    "crane") is not compared.
  - Activation asks for each mismatch without a recorded confirmation for the
    same job, person, crane types and certificate names. It also asks when a
    crane type on the job is named by nobody and nobody's certificate is
    unclear (a lead or foreman counts for this only when nobody else on the
    job operates); so does adding a crane operator or a crane to a sent job.
    Only ending an assignment never asks.
  - A tick is asked in the web assignment, reassignment, AI suggestion,
    project crew, project unit swap and activation. For a change that needs
    approval the requester ticks, and the approver and the history see who and
    which crane type was confirmed; if the certificates or cranes changed since,
    the approval is refused and a new request is needed.
  - The phone's handover and unit link, `/api/v2` dispatch and accepting an
    offer on a job already sent do not ask and answer as before; a mismatch is
    recorded as not checked and shown on the dispatch page, also after the
    person accepted. A rental keeps the fact in its history only.
  - Each tick is one audit event `dispatch.crane_type_confirmed` (person,
    certificate names and types, crane types, units, path, version; never the
    certificate number); a change nobody could tick is
    `dispatch.crane_type_unconfirmed`.
- **BR-ASG-003** · Implemented — An asset is assignable only when its status is
  `available` or `ready_for_service`, it has no unreleased dispatch-blocking
  maintenance, its required permits are valid through the dispatch window,
  and it has no overlapping active use by a dispatch, rental or coverage
  reservation. Asset rows are locked in ascending ID order before the check.
  The reason names what holds the unit ("CRN-203 is still out on DSP-…; it can
  be assigned when that job is finished.", "Out on rental now: …", "Out of
  service: under maintenance"), not the stored status. This holds for a later
  dispatch too, unlike for a person on a job now (FR-ASG-002).
  `AssetCurrentUse`
- **BR-ASG-004** · Implemented — An Available asset still awaiting its first
  workshop inspection may be selected for planning; the missing inspection is
  shown as an activation blocker ([BR-DSP-030](m1-dispatch.md)).
- **BR-ASG-005** · Implemented — Preventive maintenance due before the job
  ends is a warning while planning (draft, scheduled) and a blocker at
  activation ([BR-AST-008](m3-fleet.md)).
- **BR-ASG-007** · Implemented — The Operator roster on Assign lists Operators
  only and takes each one's readiness and reason from the same service as the
  picker (`DispatchResourceEligibility::standing`), judged for the chosen day
  (Manila, today by default) without a job: `ready` (assignable and recorded `available`), `check`
  (assignable, but availability is not recorded or is `assigned`; never shown
  as ready), `unavailable` (`unavailable`, `on_leave`) and `blocked` (account
  inactive or suspended, or no valid driver licence and no valid operator
  certification). A ready person who is on an `en_route`, `arrived` or
  `working` job right now is listed under "Check availability first" as "On a
  job now", and so is a ready person booked on two jobs at the same time on that
  day. Neither changes who is `blocked` or `unavailable`. Today names the `blocked` and `unavailable` people with the same
  reasons (`crewStanding`). Hours of Service do not change readiness: they are shown as
  a warning, as in the picker ([BR-HOS-002](#25-hours-of-service-hos)).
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
- **BR-ASG-022** · Implemented — A decline stays visible on an open dispatch,
  with the person, role, reason and time, until someone is assigned to the
  same role on it at or after the response. One person fills one gap, the
  oldest first: two declines need two replacements, and a replacement who
  declines leaves one gap. It is shown apart from the crew
  and never counts as crew. A user limited to their own assignments sees only
  their own decline.

## 2.3 Ending and reassigning

- **BR-ASG-030** · Implemented — Ending an assignment sets `active_until` and
  keeps the historical row.
- **BR-ASG-031** · Implemented — Reassignment requires the dispatch version
  and a scheduled window. Replacements pass the same checks as initial
  assignment (BR-ASG-001, BR-ASG-003). Replacing someone who declined needs
  no assignment to end, before or after activation.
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
  Operator to release first. Office users holding `assignments.override` or
  `system.configure` (and Operations Managers / System Administrators) may
  non-destructively force-release a stuck open link via
  `POST /operations/admin/assets/{asset}/release-unit-link`
  (`UnitLinkReleaseReason::OfficeOverride`, audited as
  `fleet.unit_link_force_released`). `UnitLinkReleaser` also closes open unit
  links automatically on `shift_ended`, `handover`, `safety_lockout`,
  `reassigned`, `dispatch_cancelled`, `dispatch_completed`, and
  `account_suspended` (`UnitLinkReleaseReason`).
- **FR-ASG-042** · Implemented — An Operator shall hand a linked unit to a
  relief Operator with a 4-digit PIN or token. `InitiateEquipmentHandover`
  and `ClaimEquipmentHandover` enforce recipient eligibility, credentials,
  active-job/lockout checks, multi-asset constraints, and HoS limits before
  transferring custody. The handover is cancelled after 5 wrong PINs, and
  claims are limited to 10 per minute.
  `InitiateEquipmentHandover`, `ClaimEquipmentHandover`

## 2.5 Hours of Service (HoS)

Code: `app/Modules/HoursOfService/`.

- **FR-HOS-001** · Implemented — An Operator shall start and end a shift and
  record duty status changes. Starting a shift does not start location
  sharing; sharing begins only when a unit is linked.
- **BR-HOS-001** · Implemented — Duty statuses are `operating`, `driving`,
  `standby`, `on_break`, `off_duty`. Shift statuses are `active`, `on_break`,
  `locked_out` (set automatically when a shift reaches the 10.0-hour DOLE
  operating cap, notifying the office via `safety.hos_cap_reached`), and
  `completed`. Mandatory between-shift rest-period enforcement is out of
  capstone scope (decided 2026-12-06). `RecordDutyStatusTransitionAction`
- **BR-HOS-002** · Implemented — **DOLE-OSHC operating limit.** Operating plus
  driving time in a shift is counted against a 10.0-hour cap (600 minutes)
  with a warning at 9.0 hours (540 minutes). Once the cap is reached the
  server refuses a switch to `operating` or `driving`; `standby`, `on_break`
  and `off_duty` stay allowed. `DoleOperatingLimit`
- **BR-HOS-003** · Implemented — Fatigue status is derived strictly from the
  9h / 10h operating-and-driving counter: `normal` below 9h, `warning` from 9h,
  `critical` at 10h, `violation` above 10h. Sleep-debt fatigue scoring is out
  of capstone scope (decided 2026-12-06). `CalculateHosClocksQuery`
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
  start. When finishing (`OFF_DUTY`) or certifying a shift after a mid-job
  reassignment, `AssertShiftAssignment::assertAssignedOrOnShift` accepts the
  job or unit already recorded on that shift or its duty logs while still
  rejecting unrelated IDs. `AssertShiftAssignment`, `shift_early_start_minutes`
  in `config/hours_of_service.php`
- **BR-HOS-007** · Implemented — Taking a person off a job on the web, directly,
  through an approved request or by changing the crew of a running project
  shift, never ends or changes their shift. When that shift is still open, the
  manager is told so, with a link to the person in Reports → **Hours** if they
  may open it: the person ends the shift in the app, or a manager closes it
  there (FR-HOS-007). It is not mentioned when it belongs to another open job
  on which the person is still assigned. `OpenShiftsAfterReplacement`
- **FR-HOS-002** · Implemented — Standby time may be marked as demurrage
  billable with a `standby_reason` (honored on shift start and duty
  transitions), and the clock shows when demurrage is accruing.
- **FR-HOS-003** · Implemented — A shift can be certified by the Operator, and
  the duty log keeps its history. Office users see that history under
  Reports → **Hours** (`GET /operations/hos-shifts`,
  `ShiftHistoryQuery`): every shift newest first with operating, driving,
  standby and break time, counted time against the 9.0h warning and 10.0h cap
  ([BR-HOS-002](#25-hours-of-service-hos)) and certification. The duty still
  running is included in its own column and in the counted time, so the parts
  add up. The list is
  filtered by operator name, one operator (`operator_id`, whose name is
  returned with the list), period and flag (reached 9h, hit 10h cap, not
  certified, open). The former Hours tab of Assign (`?assign_tab=hours`)
  redirects here with its filters. The Operations Manager is notified when a shift locks at
  the cap (`safety.hos_cap_reached`).
- **FR-HOS-004** · Deferred — outside capstone scope. Night Shift Differential
  (+10% for 22:00–06:00). _Reason:_ pay differentials are payroll, which
  Workforce Management owns; Core-2 records duty hours only and calculates no pay.
- **FR-HOS-005** · Deferred — outside capstone scope. Export of certified
  field hours to Workforce Management timesheets ([IF-WFM-002](interfaces.md)).
  _Reason:_ Workforce Management is not connected and its timesheet contract is
  undecided (open issue C2). The `duty_hours` export
  ([FR-EXP-001](shared-services.md)) is a plain office log, not this certified
  export.
- **FR-HOS-006** · Implemented — **View hours** on the web: from an hours
  warning on Today, an Operations Manager opens that Operator's current
  shift read-only (`HosSummaryModal` backed by
  `GET /operations/operators/{user}/current-shift` in
  `OperatorCurrentShiftController` with hydrated `asset.hos` fallback): duty
  timeline, operating plus driving time against the 9.0h warning and 10.0h cap
  ([BR-HOS-002](#25-hours-of-service-hos)) and the fatigue status (BR-HOS-003).
  The web cannot edit duty status or hours; only the Operator's field app
  records them (for closing an abandoned open shift from the office, see
  FR-HOS-007).
- **FR-HOS-007** · Implemented — **Automatic cap sweep and office force-close.**
  `SweepHosOperatingCapJob` (`hos:cap-sweep`, scheduled every minute in
  `bootstrap/app.php`) evaluates live open duty logs and idempotently locks
  shifts at the 10.0h operating cap, emitting `safety.hos_cap_reached`.
  `ShiftHistoryQuery` mirrors live open duty-log minutes for `near_limit` and
  `cap_reached` flags. Office users holding `assignments.override` or
  `system.configure` may close an abandoned open shift via
  `POST /operations/hos-shifts/{operatorShift}/force-close`
  (`ForceCloseOperatorShiftAction`): it records a closing `off_duty` duty log,
  sets `is_certified = false` (never forging operator certification), releases
  any open unit link with `UnitLinkReleaseReason::OfficeOverride`, and audits
  `hos.shift_force_closed`.
