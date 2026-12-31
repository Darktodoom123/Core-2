# Shared services

Last reviewed: 2026-12-31.

Part of the [Core-2 SRS](README.md). These serve all five modules; none of
them is a module. Code: `apps/operations/app/Platform/`, plus
`app/Modules/Rental/` for the Rental flow.

## S.1 Identity and access (IAM)

Code: `app/Platform/Identity/`.

- **FR-IAM-001** · Implemented — Operational routes require an authenticated,
  active, non-suspended internal account with a verified email.
- **FR-IAM-002** · Implemented — Users sign in with a **username**. Web and
  current mobile builds send the username; older mobile builds may send email
  until `AUTH_LEGACY_EMAIL_LOGIN_UNTIL` (default 2026-11-07). Email stays the
  identifier for verification, password reset and notifications.
- **BR-IAM-001** · Implemented — Usernames are trimmed and lowercased before
  validation, lookup or throttling; 3–50 ASCII letters, digits, `.`, `_`, `-`,
  starting and ending with a letter or digit; unique in the database.
- **BR-IAM-002** · Implemented — Each user has exactly one of the three roles
  ([overview §1.6](overview.md)). Authorization uses server-side policies,
  permissions and scoped queries; what the UI shows is never an authorization
  boundary. The server sends the user's capabilities to the client.
- **BR-IAM-003** · Implemented — Invalid credentials return a generic message.
  Sessions are regenerated at sign-in; changing a user's role or active status
  immediately revokes all active web sessions, mobile bearer tokens, and
  trusted devices. Suspending a user or changing their role away from
  `crane_operator` also releases any open unit link
  (`UnitLinkReleaseReason::AccountSuspended`).
- **BR-IAM-004** · Implemented — The last active System Administrator cannot
  be suspended or demoted.
- **FR-IAM-003** · Implemented — A System Administrator manages users (create,
  edit, suspend, reactivate, role change) and personnel profiles
  (availability, credentials). Availability (available, unavailable, on
  leave), employee number and emergency contact are set from **Edit profile**
  on the Personnel row (`PATCH /operations/users/{user}/personnel-profile`,
  audited with before and after values). Users see and can revoke their own
  sessions and mobile tokens: **My account** lists signed-in browsers and
  unexpired phone tokens, **Sign out other sessions** ends both, and each is
  audited. The Personnel credentials table is searched, counted and paged (25
  rows) by the server over everyone (`GET /operations/personnel-credentials`,
  `users.manage`).
- **FR-IAM-004** · Implemented — The mobile app uses Sanctum bearer tokens,
  stored in the phone's secure storage. A revoked token fails closed: the phone
  also drops its offline session and cached wallet, so the account cannot be
  reopened offline. A sign-out that cannot reach the server is kept and retried,
  including a request to forget the device.
- **FR-IAM-006** · Implemented — Two-step sign-in sends a 6-digit email code
  (5-minute code TTL, separate from the 15-minute challenge session window)
  when signing in on a browser or phone that is not trusted. It turns on when
  an email is verified. Users may turn it off with their password and a code;
  System Administrators cannot. Off means the password alone signs in.
- **BR-IAM-005** · Implemented — After a code, users other than System
  Administrators may trust the device for 30 days. Users see, revoke, or
  report lost their trusted devices; `DeviceTrustService::markDeviceLost`
  revokes `remember_token`, all Sanctum tokens, and all web sessions (except
  the caller's current session when reporting a different device from web). A
  password reset revokes every trusted device. A sign-in that passes a code on
  a new device emails the owner an alert.
- **FR-IAM-005** · Planned — Accounts, personnel credentials, and availability
  fed from Core HR ([IF-HR-001](interfaces.md)) and Workforce Management
  ([IF-WFM-001](interfaces.md)).

## S.2 Live tracking (TRK)

Code: `app/Platform/Tracking/` (relay) and `apps/tracking/` (storage).

- **FR-TRK-001** · Implemented — A field user with `tracking.share_own`
  submits their own location (coordinates, capture time, accuracy, optional
  asset, sharing state). Operations validates the active assignment and
  relays the sample to the Tracking service (batch ingestion at `location/batch`
  short-circuits immediately on `503` with `Retry-After: 5`), then broadcasts
  a workspace update. Under the `database` driver, `DatabaseTrackingClient`
  groups latest positions by `user_id` and strips coordinates when sharing is
  off.
- **BR-TRK-001** · Implemented — Users submit only their own location.
  Latitude −90..90, longitude −180..180, capture time not in the future.
  Device capture time and server receive time are both stored.
- **BR-TRK-002** · Implemented — Precise location is collected only while the
  user is sharing and has active assigned work with a linked unit. It is never
  collected merely because a shift has started.
- **BR-TRK-003** · Implemented — Only holders of `tracking.view_all` see the
  operations-wide location feed. Operators see only their own, and an asset
  they once reported from is hidden once they are no longer assigned to it.
- **BR-TRK-004** · Implemented — **Freshness** of a location: `fresh` up to 3
  minutes old, `delayed` under 15 minutes, `stale` up to 30 minutes, `offline`
  after 30 minutes or when sharing is off. `LatestLocation::computeFreshness`
- **BR-TRK-005** · Implemented — Precise coordinates are deleted after 30 days
  in both services (`location:prune`), covering `location_updates`,
  `operator_duty_logs`, `location_samples`, `latest_locations`,
  `command_logs.response_payload` (Operations, scrubbing embedded coordinates in
  recent delayed replays), and `tracking_command_receipts.response_payload`
  (Tracking) while preserving `payload_hash` deduplication.
- **FR-TRK-002** · Implemented — The map shows freshness with a text label
  and icon, and has a synchronized list alternative.
- **FR-TRK-003** · Partial — The phone shares location in the background
  while a unit is linked and resumes after restart. *Gap:* final physical
  lock-screen/background proof is open.
- **FR-TRK-004** · Implemented — Office users with `tracking.view_all` who can
  view the asset see one Philippine-time day of an asset's route (line, start
  and end markers, stops of at least 5 minutes within 150 m, total distance) in
  the asset detail **Trip history** tab, for Fleet and Cranes & equipment. Any
  day from today back to the 30-day retention (BR-TRK-005) can be chosen.
  Positions with sharing off are never shown, and a position that would need
  more than 200 km/h from the last accepted one is dropped as a GPS glitch so
  it cannot inflate the distance. At most 1,000 positions per day;
  more are flagged as truncated. When the Tracking service is down the screen
  says so and no stale data is shown. Code: `AssetLocationHistoryController`,
  `AssetTripHistoryBuilder`, `GET /operations/assets/{operationalAsset}/location-history`.

## S.3 Emergency SOS (SOS)

Code: `app/Platform/Safety/`. Procedure: [runbooks/field-emergency-sos.md](../runbooks/field-emergency-sos.md).

- **FR-SOS-001** · Implemented — An active field user with `sos.trigger`
  raises an SOS from the phone by holding the SOS control for 2 seconds, with
  an optional category, GPS position, and `device_activated_at` (allowing up to
  +5 minutes clock skew). Each incident receives a monotonic server-generated
  reference (`SOS-YYYY-NNNN` via `sos_reference_sequences`).
  Letting go or closing the sheet before then sends nothing.
  The alert is sent when the hold completes, with no second confirmation; for
  the next 5 seconds the phone offers **Cancel alert**, which cancels it as a
  false alarm (BR-SOS-003), or withdraws it if it has not left the phone yet.
  An alert never waits behind other uploads: when the phone is already sending
  something, the alert goes out beside it.
  If the cancel fails, the phone says the alert may still be active. Details
  typed for one alert are cleared before the next.
  The hold control is always on the SOS sheet, whatever happened to the last
  alert; only the 5-second cancel window takes its place, and an SOS that is
  switched off (BR-SOS-001). It does not wait for a send that hangs. After an
  alert that expired or was never confirmed, the sheet says so, keeps the call
  actions and is ready for a new alert; the old one stays under Saved actions.
  An alert that runs out of its sending time expires on the phone at that moment,
  also with no signal, so the sheet never promises to send what it will not.
  An alert whose outcome is unknown reads **Emergency not confirmed**, never as
  if nothing was sent.
  While an alert is out the control reads **Hold to alert again** (BR-SOS-009)
  and the sheet shows when SOS was pressed again and whether that press was
  sent, is still on the phone or was not confirmed. **Cancel this press** takes
  back only a repeat that has not left the phone; it never cancels the first
  alert, and otherwise the phone says the alert may still be active.
  After sending, the phone shows the configured call and text actions
  (BR-SOS-007); when none are configured it offers a manual **Call 911**,
  dialled only if the operator taps it.
- **BR-SOS-001** · Implemented — SOS is off unless `SOS_ENABLED=true`.
- **BR-SOS-002** · Implemented — Categories: `unclassified`,
  `vehicular_accident`, `site_accident`, `critical_asset_malfunction`,
  `other_immediate_danger`. Incidents may accept note updates while
  `unclassified`, but a classified incident cannot revert to `unclassified`.
- **BR-SOS-003** · Implemented — Statuses: `active` → `acknowledged` →
  `resolved`; `active` → `escalated` when not acknowledged in time;
  `acknowledged` → `active` when SOS is pressed again (BR-SOS-009);
  `cancelled` for a false alarm. Only `active` or `escalated` incidents can be
  acknowledged. An Operator has at most one open incident: another SOS raised
  while it is open is added to that incident (`TriggerSosIncident`).
- **BR-SOS-004** · Implemented — Raising an SOS broadcasts on the
  `operations.sos` channel and queues responder notifications (database and
  real-time) on the `emergency` queue. The alerts are queued before the
  broadcast, and a failed broadcast is reported but never stops an alert or
  turns a saved SOS into an error for the phone.
- **BR-SOS-005** · Partial — An incident not acknowledged within
  `SOS_ACK_DEADLINE_SECONDS` (default **180 s**) becomes `escalated`, is
  audited, and queues an escalation to company emergency contacts. An
  acknowledgement that arrives after the deadline still escalates. Pressing
  SOS again never extends a running deadline; an acknowledged incident that
  becomes `active` again gets a new one and can escalate again, but a contact
  already reached is not messaged twice. Core-2
  never contacts public authorities automatically. *Gap:* `SafetyServiceProvider`
  supports `null`, `log`, and `webhook` delivery drivers (default `null`), so
  no external message leaves the system unless a delivery driver is configured.
- **BR-SOS-006** · Implemented — Resolution needs `sos.respond`, a resolution
  code (`worker_safe`, `medical_assistance`, `emergency_services_contacted`,
  `asset_secured`, `other`) and notes.
- **BR-SOS-007** · Implemented — Emergency contact phone numbers are stored
  encrypted at rest (`phone_e164`) alongside an HMAC-SHA256 `phone_hash` keyed
  with the application key for duplicate checks, and are never returned to web
  clients or written to logs.
- **BR-SOS-008** · Implemented — SOS coordinates, those of repeated presses
  included, are kept 30 days (`SOS_COORDINATE_RETENTION_DAYS`). SOS requests
  are limited to 12 per minute per user and token.
- **BR-SOS-009** · Implemented — A new SOS press while the Operator's incident
  is open is saved on that incident (`sos_incident_repeats`), audited as
  `safety.sos_repeated` without note or coordinates, and shown at once as
  "Pressed again" with its time on the SOS strip, on the incident and in the
  spoken alert; on another open incident than the one the strip names, only a
  wide strip has room for it, beside "+1 more". The first details are never
  overwritten; the office sees the newest position, job, unit and reason, also
  after the incident is closed, and so do the notification, the push and the
  message to company contacts. A job or unit that cannot be matched is left
  empty and never stops the repeat. Responders are alerted again at most once
  every 60 seconds per incident; a responder who was added since, or an alert
  that did not go out, does not wait for that minute. An `active` or
  `escalated` incident keeps its status and deadline. An `acknowledged` incident
  becomes `active` again with a new deadline and always alerts; when nobody can
  respond it escalates at once. A retry of the same press does nothing, also
  after the incident is closed, unless no responder was ever told: then the
  alert is queued again. The Operator cannot cancel an incident that was pressed
  again (422, the phone says it is still active). A manager can cancel or
  resolve it on the web only with the number of repeats that was on the screen
  when the dialog was opened (`repeat_count`): when SOS was pressed since, or the
  number is missing, nothing is closed and the dialog says when it was pressed
  (`SosRepeatsSeenCheck`). `/api/v1` has no such number, so a cancel there is
  refused once SOS was pressed again. Until the migration of the table has run,
  a repeat is not stored or shown, but it is audited, reopens and alerts.
- **FR-SOS-002** · Implemented — Operations Managers see a live incident list
  with acknowledgement, responder and escalation state. SOS history is
  web-only and supports both a synchronized past-incidents list and a
  multi-pin history map plotting the last coordinates sent with a press,
  retained within the 30-day window (`BR-SOS-008`). The server searches
  (reference, reporter, job, unit, reason), filters by outcome and by the Manila
  days SOS was received, counts and pages the history 25 at a time; the map pins
  the page on screen. The **Reports** SOS log uses the same list and also shows
  open incidents.
- **FR-SOS-004** · Implemented — While an SOS is open, every web screen that
  lists its worker, unit or job marks it: the Assign roster, person panel and
  picker, Fleet rows and map list, the asset header, Today's dispatches, the
  Dispatch list, day, week and month, and the dispatch panel and page. When the phone names no unit, the strip and the
  incident list the units out on that job and say the phone named none, and
  those units read "SOS active on this job"; every other mark reads
  "SOS active". The strip gives the position the phone reported;
  with none it gives the job's site, labelled "Job site".
  Every signed-in web screen keeps itself current while nobody touches it: it
  asks for open incidents every 15 seconds, and at once on an `operations.sos`
  broadcast. On pages outside the workspace (a job, Account) this asks for the
  strip only (`useSosWatch`), so unsaved work stays as it is.
- **FR-SOS-003** · Implemented — A user with `sos.configure` (System
  Administrator) manages the company emergency contacts used for escalation on
  the **Users & access → SOS contacts** tab: name, role, phone in E.164 format
  and escalation order (`PUT /operations/sos-configuration/contacts/reorder`,
  audited). Active and deactivated contacts can be inspected
  (`?include_inactive=1`), contacts are deactivated rather than deleted, and
  deactivation is audited. A saved phone number cannot be shown again
  (BR-SOS-007), so editing requires entering it again. `SosConfigurationController`.

## S.4 AI advice (AI)

Code: `app/Platform/Gpt/`. Model: OpenAI `gpt-6-luna`.

The capstone title retains "GPT Mini" historically; the configured model is set by `OPENAI_MODEL` (`config/services.php` `services.openai.model`, kept on `gpt-6-luna`, decided 2026-12-06).

- **FR-AI-001** · Implemented — An Operations Manager may request an AI
  resource recommendation for a dispatch that still accepts new assignments:
  Draft, Pending approval or Scheduled (with inline legacy review on Dispatch
  Detail). From activation onward, and once completed or cancelled, both a new
  request and a retry are refused, a queued request is not sent, and Dispatch
  Detail does not offer it. Crew and equipment then change by reassignment. It
  is generated asynchronously on the `ai` queue, shows its explanation and
  conflicts, and supports recovery for stuck `draft`/`processing`
  recommendations (`GptRecommendation::isStuckPending()`). The queued job holds
  only the recommendation id; the worker rebuilds the context from current
  records and checks the requester's access again before it calls the model.
- **FR-AI-002** · Implemented — The system may generate proactive suggestions
  for jobs with a planned window that still accept new assignments (the
  FR-AI-001 statuses), have a resource gap and have not passed their planned end
  (`OPENAI_PROACTIVE_ENABLED`, batches of 10). Each dispatch waits at least 5
  minutes between automatic suggestions, and gets a new one only when its own
  schedule, requirements, assignments or eligible resources change. Automatic
  work never replaces a stuck request; a person retries it.
- **FR-AI-003** · Implemented (off by default) — With
  `OPENAI_BLOCKER_RESOLUTION_ENABLED=true`, the dispatch panel addresses one
  resource blocker at a time: it vets up to three eligible options, and the
  model only ranks them and picks which verified fact to show. The server
  prefers people recorded as available and equipment with the fewest open
  activation constraints. This is the only advice given on a live dispatch,
  and only to replace an assigned resource that no longer qualifies, because
  reassignment can still save it. Equipment offered there must already
  meet the activation checks that reassignment applies. With zero or
  one option the server answers without a model call. The FR-AI-002 cooldown
  applies here too.
- **BR-AI-001** · Implemented — AI output is advisory only. It never changes
  data. The model may propose only people and equipment the server offered as
  eligible; an unknown, repeated or ineligible id fails the whole suggestion.
  The model is told to treat text typed into the dispatch as untrusted data.
  "Review & apply" opens the normal assignment picker with the suggestion
  selected (`GET /operations/dispatch-jobs/{id}?advice_id=`), and saving goes
  through the same authorization, version, eligibility, conflict and safety
  checks as a manual change. The suggestion is recorded as accepted only when
  that save succeeds and keeps at least one proposed resource. The separate
  `accept` endpoint only acknowledges advice that proposed no resources.
- **BR-AI-002** · Implemented — Suggestions expire after 15 minutes. A change to
  the dispatch (including its status) or archiving it marks every suggestion
  waiting for review as stale (`DispatchAdviceObserver`); other changes to
  eligibility are caught when it is reviewed or saved. Expired and stale
  suggestions cannot be applied. A decided suggestion keeps its own status.
- **BR-AI-003** · Implemented — Limits: 10 requests per user per hour, 100 per
  day system-wide, 32,000 input tokens, USD 0.05 estimated cost per request,
  10 requests per minute at the route. Automatic work stops at 5 per user per
  hour and 60 per day, so a person can still ask. A request that is rolled back
  returns its quota. Cost is recorded for every answer that reports usage, even
  an unusable one. Only HTTP 429 and 503 are tried again, once, and never when
  the account has no credit. A pause by a System Administrator also stops
  requests that are already queued. Failures fail closed.
- **BR-AI-004** · Implemented — The model receives people and equipment that are
  eligible now, with people identified only by id. Email addresses, phone
  numbers, keys, passwords and precise coordinates are removed from what is sent
  and from what comes back (`SensitiveTextRedactor`). Raw prompts and responses
  are not stored. Recommendations and metrics are purged after 90 days,
  including older rows saved without a purge date.

## S.5 Completion records and attachments (REC)

- **FR-REC-001** · Implemented — Each dispatch has at most one completion
  record (`job_reports`, unique per job), saved by the crew on `working` or
  `completed` jobs (view/upload authorized across multi-crew assignments): work
  summary, optional remarks, ending meter value and type, optional files and an
  optional site sign-off (signer name, role, time).
  Sending it again updates the same record. The phone asks for the client's
  signature and offers **No client on site**, which needs a reason that is
  saved in the remarks.
- **BR-REC-001** · Implemented — A completion record has no review, approval
  or rejection, and never changes job status.
- **BR-REC-002** · Implemented — A resent command with the same command ID
  returns its first answer and changes nothing. A device version recorded
  before the stored one is ignored and audited
  (`job_report.stale_version_ignored`). A file already on the record is not
  attached again.
- **BR-REC-003** · Implemented — An ending meter matching the asset's meter
  family and higher than its current meter updates the asset
  (`SubmitJobReport::applyEndingMeter()`). A lower one stays on the record and
  is audited (`job_report.meter_below_current`).
- **FR-REC-002** · Implemented — Completion records appear on the dispatch page
  and in a read-only Completion records list.
- **BR-REC-010** · Implemented — Attachments are private: at most 15 MiB each
  and 10 per owning record; JPEG, PNG, WEBP (`image/webp`), HEIC/HEIF or PDF
  after content-based MIME checks (`config/attachments.php`); SHA-256 checksum
  stored; downloaded through the authenticated, policy-authorized route
  `/operations/attachments/{id}/download` (or `/api/v1/attachments/{id}/download`,
  enforcing `AttachmentPolicy::download` and audited on each download, with
  `?inline=1` for safe MIME inline preview or optional `?temporary_url=1`
  redirecting to a 15-minute temporary storage URL on R2/S3).

## S.6 Notifications, exports and reports

- **FR-NTF-001** · Implemented — Users receive in-app notifications grouped by
  category (`dispatch.*`, `safety.*`, `fuel.*`, `system.*`). Field users
  receive push notifications for new assignments. Opening a notification goes
  to its record (the dispatch job, fuel request, SOS incident or asset) when
  the payload names one. The count beside each category is the server total for
  that person, not the rows loaded so far, and choosing a category lists it
  from the server (`category` on `GET /operations/notifications`). Office users are also notified when an Operator
  declines an assignment (`dispatch.assignment_declined`), a critical DVIR
  locks out a unit (`inspection.dvir_lockout`), an assigned asset is locked
  down (`dispatch.asset_locked_down`), or a shift reaches the 10h cap
  (`safety.hos_cap_reached`).
- **FR-EXP-001** · Implemented — Users with `reports.export` export CSV or PDF
  in the background on the `reports` queue: `dispatches`, `job_reports`
  (completion records), `fuel_logs`, `weekly_fuel_consumption`,
  `maintenance_logs`, `location_audit`, `system_audit` (gated separately by
  `audit.view`), `daily_accomplishment`, `dispatch_outcomes`,
  `operator_summary`, `utilization`, `inspections`, `sos_incidents` and
  `duty_hours`. Each also needs the permission of the same data on screen.
  A dataset filters whole Manila days on its work date and prints that date in
  the PDF header: dispatches by scheduled start (else created); completion
  records by work start (else sent, else created); work orders by scheduled day
  (else opened); fuel when recorded; inspections when completed; SOS when
  received; shifts by start; location when captured. A dataset that matches a
  report on screen prints the same totals: above the PDF table, after the CSV
  rows. `weekly_fuel_consumption` has one row per unit; single fills are in
  `fuel_logs`. No export has a phone, employee or licence number or a
  coordinate, and `sos_incidents` leaves out typed notes. `duty_hours` is a
  plain office log, not the timesheet export of
  [FR-HOS-005](m2-assignment.md). Retries are
  deduplicated (`request_fingerprint` cleared on completion or failure, with
  stale `processing` recovery after 360 s and immediate failure on
  `InvalidArgumentException`, `LengthException`, or
  `AuthorizationException`); `/exports` redirects are role-aware; downloads are
  private and signed, and refused once the user no longer holds the permission
  of the data; a download link works for 24 hours and files are purged after
  7 days, said in the same words wherever files are offered. The export form
  keeps what was changed while the screen is left (for an SOS), and the chosen
  format stays for the rest of the tab. Reversed days are refused as soon as
  they are chosen. Each generated file's row
  and PDF header name the days it covers; a file about a period asked for
  without days covers the week it was asked in, also when it is made or retried
  later, because those days are stored with the request; any other covers all
  dates. Times are printed in Manila time.
- **FR-EXP-002** · Implemented — Daily operations summary and weekly per-asset
  report are available to permitted users. The weekly per-asset report Summary
  includes scheduled hours, in-use hours and utilization
  ([FR-AST-006](m3-fleet.md)).
- **FR-EXP-003** · Implemented — The size of an export is checked before it is
  queued: at most 10,000 rows for CSV and 1,000 for PDF. A larger one is refused
  with the advice to choose CSV or a shorter range, and
  `GET /operations/reports/exports/estimate` gives the row count first (10 a
  minute for locations, 60 for the others, apart from the limit on requests).
  When the tracking service cannot be reached to count locations, the export is
  still queued. The job keeps the same limits. `ReportExportLimits`
- **FR-RPT-001** · Implemented — Every report covers whole Manila days, the
  first and last included: this Monday–Sunday week unless other days are chosen,
  at most 366 days. `ReportPeriod`, `ReportPeriodRequest`
- **FR-RPT-002** · Implemented — **Overview** gives one line for each of the five
  modules: a headline, main figures and what needs a look, each linked to its
  report. The figures are those of the linked report. When no
  fuel litre has a price, the cost is left empty and the line reads _cost not
  recorded_, never 0. When shifts of the days name no unit, it says once beside
  Fleet and Equipment how many, with their hours. A module the user may not
  see has no line. Each view is audited. `OverviewReport`
- **FR-RPT-003** · Implemented — **Dispatch report** (`dispatch.view_all`), by
  scheduled start. Every dispatch has one outcome: _on time_ (completed by the
  scheduled end with no delay reported), _finished late_ (completed after the
  scheduled end), _finished in time after a delay_, _completed, times not
  recorded_ (no scheduled end or completion time), _cancelled_ or _still open_.
  On time % = on time ÷ completed dispatches with recorded times. _Delayed_
  counts any dispatch with a reported delay beside its outcome. Delays are
  grouped by cause with the minutes the crew estimated, or "not recorded".
  Archived dispatches are not counted. `DispatchOutcomeReport`
- **FR-RPT-004** · Implemented — **Operators report** (`dispatch.view_all` and
  `assignments.view_all`): for each Operator the jobs assigned, completed and
  declined (by scheduled start), hours, days at 9 hours or more and at the
  10-hour limit ([BR-HOS-002](m2-assignment.md)), and qualifications expired or expiring within
  30 days of today, by name and date only. Those two lists and their counts take
  every active credential with an expiry date, driver licences included. The
  certificate and licence are otherwise judged as Assign judges them today, so
  the two never disagree: an Operator with neither on record is said to have
  none, never that none is expiring; one without a usable certificate is shown
  with a valid driver licence and its expiry; one whose only paper is revoked or
  not yet valid is shown with the reason Assign gives. Only the first of these
  is counted as having none. A
  job counts when the Operator did not decline it and was still on it at its
  scheduled start, and counts once in the totals however many Operators were on
  it (_jobs with an operator assigned_). Hours are whole shift
  totals plus the duty still running, as in the Hours list
  ([FR-HOS-003](m2-assignment.md)): a shift counts in the period, and on the
  Manila day, it started, and is not split at midnight.
  `OperatorSummaryReport`
- **FR-RPT-005** · Implemented — **Utilization report** for every unit the user
  may see, by the rule of [FR-AST-006](m3-fleet.md) over the chosen days: used
  and scheduled hours, the capped and the uncapped percentage, and units not used
  (not scheduled, or scheduled but not used). A unit used with no scheduled time
  has no percentage, so it is not counted as used more than scheduled; it is
  counted as used without a schedule. Shifts that name no unit cannot be
  counted for any unit: the screen and the file say how many there are and their
  operating and driving hours. `UtilizationReport`

## S.7 Audit (AUD)

- **BR-AUD-001** · Implemented — Every important mutation records an audit
  event with actor, subject, action, before/after summary where relevant,
  reason, request ID, IP and time, in the same transaction as the change. A
  managerial override of a maintenance release records the open defect and the
  state of the repair as well ([BR-AST-005](m3-fleet.md)).
- **BR-AUD-002** · Implemented — Audit events are not edited or deleted
  through the product. Viewing needs `audit.view`. The trail is searched by
  action, reason, request ID or dispatch reference.

## S.8 Real-time updates

- **FR-RT-001** · Implemented — Changes are broadcast over Laravel Reverb so
  open workspaces refresh without reloading (`WorkspaceUpdated`,
  `operations.sos`).

## S.9 Rental flow (RNT)

Inbound flow from Core 1, handled by the modules. Code: `app/Modules/Rental/`.

- **FR-RNT-001** · Partial — Authorised users create a rental reservation,
  approve it, assign an operator, check the assets out, optionally create a
  delivery dispatch, record the return, or cancel a requested/reserved rental
  (`POST /operations/rental-reservations/{rentalReservation}/cancel`,
  `CancelRentalReservation`, cascading cancellation to its linked dispatch).
  Web office checkout, return, and cancel controls live in
  `RentalCommercialControlBox` and Incoming. *Gap:* no Core 1 receiving
  adapter and no standalone routed Rental screen.
- **BR-RNT-001** · Implemented — Statuses: `requested → reserved →
  checked_out → returned`, plus `cancelled` from `requested` or `reserved`
  (`rental.cancel`); `returned` and `cancelled` are terminal and any other
  source state is rejected (`RentalReservationStatus`).
- **BR-RNT-002** · Implemented — Rental dates are inclusive business dates,
  checked as the half-open window `[start 00:00, end + 1 day 00:00)` in the
  app time zone.
- **BR-RNT-003** · Implemented — Create, approve and checkout lock the assets
  in ascending ID order and recheck status, maintenance, inspection and
  overlapping rental or dispatch use. A losing concurrent request gets a
  conflict and leaves nothing partial.
- **BR-RNT-004** · Implemented — Checkout and return need condition evidence:
  1–50 entries, each a non-blank string of at most 255 characters. Return
  closes active `rental_operator_assignments` and never overwrites a stricter
  asset state (maintenance, inspection, unavailable). Evidence sent from the
  phone names the reservation and machine the operator chose, and is refused
  if its dispatch job was raised for a different reservation.
- **BR-RNT-005** · Implemented — Days, rates and totals are server-derived
  integer cents; each line has quantity 1; at most 100 items; values fit a
  signed 32-bit integer and overflow is rejected before any write.
- **BR-RNT-006** · Implemented — A rental operator must fit the asset type,
  role, availability and credential at rental start and cannot have
  overlapping active rental or dispatch assignments (cross-module overlap
  check). Operation requires a checked-out rental, the operator's active
  assignment, the rental window and `rental.operate`.
- **BR-RNT-007** · Implemented — Each mutation needs its exact `rental.*`
  permission (including `rental.cancel`), reauthorises inside the transaction,
  and commits its audit event with the change. Condition text and personal
  details are not copied into audit snapshots.
