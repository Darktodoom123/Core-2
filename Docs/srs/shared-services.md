# Shared services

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
  trusted devices.
- **BR-IAM-004** · Implemented — The last active System Administrator cannot
  be suspended or demoted.
- **FR-IAM-003** · Implemented — A System Administrator manages users (create,
  edit, suspend, reactivate, role change) and personnel profiles
  (availability, credentials). Availability (available, unavailable, on
  leave), employee number and emergency contact are set from **Edit profile**
  on the Personnel row (`PATCH /operations/users/{user}/personnel-profile`,
  audited with before and after values). Users see and can revoke their own
  sessions and mobile tokens.
- **FR-IAM-004** · Implemented — The mobile app uses Sanctum bearer tokens,
  stored in the phone's secure storage. A revoked token fails closed.
- **FR-IAM-006** · Implemented — Two-step sign-in sends a 6-digit email code
  when signing in on a browser or phone that is not trusted. It turns on when
  an email is verified. Users may turn it off with their password and a code;
  System Administrators cannot. Off means the password alone signs in.
- **BR-IAM-005** · Implemented — After a code, users other than System
  Administrators may trust the device for 30 days. Users see, revoke, or
  report lost their trusted devices; reporting lost ends all sessions and
  tokens. A password reset revokes every trusted device. A sign-in that passes
  a code on a new device emails the owner an alert.
- **FR-IAM-005** · Planned — Accounts and availability fed from Core HR and
  Workforce Management ([IF-HR-001](interfaces.md)).

## S.2 Live tracking (TRK)

Code: `app/Platform/Tracking/` (relay) and `apps/tracking/` (storage).

- **FR-TRK-001** · Implemented — A field user with `tracking.share_own`
  submits their own location (coordinates, capture time, accuracy, optional
  asset, sharing state). Operations validates the active assignment and
  relays the sample to the Tracking service, then broadcasts a workspace
  update.
- **BR-TRK-001** · Implemented — Users submit only their own location.
  Latitude −90..90, longitude −180..180, capture time not in the future.
  Device capture time and server receive time are both stored.
- **BR-TRK-002** · Implemented — Precise location is collected only while the
  user is sharing and has active assigned work with a linked unit. It is never
  collected merely because a shift has started.
- **BR-TRK-003** · Implemented — Only holders of `tracking.view_all` see the
  operations-wide location feed. Operators see only their own.
- **BR-TRK-004** · Implemented — **Freshness** of a location: `fresh` up to 3
  minutes old, `delayed` under 15 minutes, `stale` up to 30 minutes, `offline`
  after 30 minutes or when sharing is off. `LatestLocation::computeFreshness`
- **BR-TRK-005** · Implemented — Precise coordinates are deleted after 30 days
  in both services (`location:prune`).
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
  an optional category and GPS position. Each incident receives a monotonic
  server-generated reference (`SOS-YYYY-NNNN` via `sos_reference_sequences`).
  The alert is sent when the hold completes, with no second confirmation; for
  the next 5 seconds the phone offers **Cancel alert**, which cancels it as a
  false alarm (BR-SOS-003), or withdraws it if it has not left the phone yet.
  After sending, the phone shows the configured call and text actions
  (BR-SOS-007); when none are configured it offers a manual **Call 911**,
  dialled only if the operator taps it.
- **BR-SOS-001** · Implemented — SOS is off unless `SOS_ENABLED=true`.
- **BR-SOS-002** · Implemented — Categories: `unclassified`,
  `vehicular_accident`, `site_accident`, `critical_asset_malfunction`,
  `other_immediate_danger`.
- **BR-SOS-003** · Implemented — Statuses: `active` → `acknowledged` →
  `resolved`; `active` → `escalated` when not acknowledged in time;
  `cancelled` for a false alarm. Only `active` or `escalated` incidents can be
  acknowledged.
- **BR-SOS-004** · Implemented — Raising an SOS broadcasts on the
  `operations.sos` channel and queues responder notifications (database and
  real-time) on the `emergency` queue.
- **BR-SOS-005** · Partial — An incident not acknowledged within
  `SOS_ACK_DEADLINE_SECONDS` (default **180 s**) becomes `escalated`, is
  audited, and queues an escalation to company emergency contacts. An
  acknowledgement that arrives after the deadline still escalates. Core-2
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
- **BR-SOS-008** · Implemented — SOS coordinates are kept 30 days
  (`SOS_COORDINATE_RETENTION_DAYS`). SOS requests are limited to 12 per
  minute per user and token.
- **FR-SOS-002** · Implemented — Operations Managers see a live incident list
  with acknowledgement, responder and escalation state. SOS history is
  web-only and supports both a synchronized past-incidents list and a
  multi-pin history map plotting trigger-time coordinates retained within the
  30-day window (`BR-SOS-008`), filtered by outcome and search query.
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

The capstone title says "GPT Mini", but the model is whatever `OPENAI_MODEL` sets (`config/services.php` `services.openai.model`, currently `gpt-6-luna`); whether to keep it or switch to a GPT mini model is an open decision for the team ([open issue C7](open-issues.md)).

- **FR-AI-001** · Implemented — An Operations Manager may request an AI
  resource recommendation for a non-terminal dispatch. It is generated
  asynchronously on the `ai` queue and shows its explanation and conflicts.
- **FR-AI-002** · Implemented — The system may generate proactive suggestions
  for scheduled jobs missing resources (`OPENAI_PROACTIVE_ENABLED`, batches of
  10, 5-minute cooldown), within the same quotas.
- **FR-AI-003** · Implemented (off by default) — With
  `OPENAI_BLOCKER_RESOLUTION_ENABLED=true`, the dispatch panel addresses one
  resource blocker at a time: it vets up to three eligible options, and the
  model only ranks them and picks which verified fact to show. With zero or
  one option the server answers without a model call.
- **BR-AI-001** · Implemented — AI output is advisory only. It never changes
  data. Accepting a suggestion opens the normal picker, and saving goes
  through the same authorization, version, eligibility, conflict and safety
  checks as a manual change.
- **BR-AI-002** · Implemented — Suggestions expire after 15 minutes or when the
  dispatch changes. Expired suggestions are hidden.
- **BR-AI-003** · Implemented — Limits: 10 requests per user per hour, 100 per
  day system-wide, 32,000 input tokens, USD 0.05 estimated cost per request,
  10 requests per minute at the route. Failures fail closed.
- **BR-AI-004** · Implemented — Secrets, unnecessary personal data and precise
  location are removed from model context. Raw prompts and responses are not
  stored. Recommendations and metrics are purged after 90 days.

## S.5 Completion records and attachments (REC)

- **FR-REC-001** · Implemented — Each dispatch has at most one completion
  record (`job_reports`, unique per job), saved by the crew when they
  complete it: work summary, optional remarks, ending meter value and type,
  optional files and an optional site sign-off (signer name, role, time).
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
- **BR-REC-003** · Implemented — An ending meter higher than the asset's meter
  updates the asset. A lower one stays on the record and is audited
  (`job_report.meter_below_current`).
- **FR-REC-002** · Implemented — Completion records appear on the dispatch page
  and in a read-only Completion records list.
- **BR-REC-010** · Implemented — Attachments are private: at most 15 MiB each
  and 10 per owning record; JPEG, PNG, HEIC/HEIF or PDF after content-based
  MIME checks; SHA-256 checksum stored; downloaded only through an
  authorised, signed link.

## S.6 Notifications, exports and reports

- **FR-NTF-001** · Implemented — Users receive in-app notifications grouped by
  category (`dispatch.*`, `safety.*`, `fuel.*`, `system.*`). Field users
  receive push notifications for new assignments. Opening a notification goes
  to its record (the dispatch job, fuel request, SOS incident or asset) when
  the payload names one. Office users are also notified when an Operator
  declines an assignment (`dispatch.assignment_declined`), a critical DVIR
  locks out a unit (`inspection.dvir_lockout`) or a shift reaches the 10h
  cap (`safety.hos_cap_reached`).
- **FR-EXP-001** · Implemented — Users with `reports.export` export CSV or PDF
  in the background on the `reports` queue: `dispatches`, `job_reports`
  (completion records), `fuel_logs`, `weekly_fuel_consumption`,
  `maintenance_logs`, `location_audit`, `system_audit`,
  `daily_accomplishment`. Retries are deduplicated;
  downloads are private and signed; files are purged after 7 days.
- **FR-EXP-002** · Implemented — Daily operations summary and weekly per-asset
  report are available to permitted users. The weekly per-asset report Summary
  includes scheduled hours, in-use hours and utilization
  ([FR-AST-006](m3-fleet.md)).

## S.7 Audit (AUD)

- **BR-AUD-001** · Implemented — Every important mutation records an audit
  event with actor, subject, action, before/after summary where relevant,
  reason, request ID, IP and time, in the same transaction as the change.
- **BR-AUD-002** · Implemented — Audit events are not edited or deleted
  through the product. Viewing needs `audit.view`.

## S.8 Real-time updates

- **FR-RT-001** · Implemented — Changes are broadcast over Laravel Reverb so
  open workspaces refresh without reloading (`WorkspaceUpdated`,
  `operations.sos`).

## S.9 Rental flow (RNT)

Inbound flow from Core 1, handled by the modules. Code: `app/Modules/Rental/`.

- **FR-RNT-001** · Partial — Authorised users create a rental reservation,
  approve it, assign an operator, check the assets out, optionally create a
  delivery dispatch, and record the return. *Gap:* no Core 1 receiving
  adapter and no routed Rental screen; the routes are JSON endpoints.
- **BR-RNT-001** · Implemented — Statuses: `requested → reserved →
  checked_out → returned`; any other source state is rejected. (`closed` is
  defined but never set — see [open-issues.md](open-issues.md).)
- **BR-RNT-002** · Implemented — Rental dates are inclusive business dates,
  checked as the half-open window `[start 00:00, end + 1 day 00:00)` in the
  app time zone.
- **BR-RNT-003** · Implemented — Create, approve and checkout lock the assets
  in ascending ID order and recheck status, maintenance, inspection and
  overlapping rental or dispatch use. A losing concurrent request gets a
  conflict and leaves nothing partial.
- **BR-RNT-004** · Implemented — Checkout and return need condition evidence:
  1–50 entries, each a non-blank string of at most 255 characters. Return
  never overwrites a stricter asset state (maintenance, inspection,
  unavailable).
- **BR-RNT-005** · Implemented — Days, rates and totals are server-derived
  integer cents; each line has quantity 1; at most 100 items; values fit a
  signed 32-bit integer and overflow is rejected before any write.
- **BR-RNT-006** · Implemented — A rental operator must fit the asset type,
  role, availability and credential at rental start and cannot have
  overlapping rental assignments. Operation requires a checked-out rental,
  the operator's active assignment, the rental window and `rental.operate`.
- **BR-RNT-007** · Implemented — Each mutation needs its exact `rental.*`
  permission, reauthorises inside the transaction, and commits its audit
  event with the change. Condition text and personal details are not copied
  into audit snapshots.
