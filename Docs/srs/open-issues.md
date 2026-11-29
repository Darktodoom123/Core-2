# Open issues

Part of the [Core-2 SRS](README.md). Found while consolidating the old
requirement documents on 2026-10-16. In each case the SRS follows the code;
this list records what the old documents claimed so a person can decide
whether the code or the intent should change.

Close an item by changing the code or the SRS, then delete the row.

## A. Old documents disagreed with the code (SRS now follows the code)

| # | Topic | Old documents said | Code does | SRS ref |
| :- | :--- | :--- | :--- | :--- |
| A1 | Fuel anomaly threshold | Variance over **25%** | **15%** for quantity variance and for burn rate over baseline | BR-FUL-032 |
| A2 | Location freshness | Fresh ≤2 min, delayed ≤10, stale >10, offline at 30 | Fresh ≤3 min, delayed <15, stale ≤30, offline after | BR-TRK-004 |
| A3 | DVIR lockout status | Asset goes to `grounded` (no such status) or `under_inspection` | Any `attention`/`critical` item moves it to `under_maintenance` | BR-DVR-002 |
| A4 | SOS statuses | Starts `triggered` | Starts `active`; also `acknowledged`, `cancelled` | BR-SOS-003 |
| A5 | SOS resolution codes | `all_clear`, `assistance_rendered`, `evacuated`, `medical_attended`, `false_alarm` | `worker_safe`, `medical_assistance`, `emergency_services_contacted`, `asset_secured`, `other` | BR-SOS-006 |
| A6 | SOS escalation timeout | "Configurable" in one place, 180 s in another | Configurable, default 180 s | BR-SOS-005 |
| A7 | Emergency contact hashing | Salted SHA-256 | HMAC-SHA256 keyed with the app key | BR-SOS-007 |
| A8 | Rate limits | `sos` 15/min, default API 60/min, a `safety` limiter at 30/min | `sos` 12/min, API 180/min signed in, no `safety` limiter; extra limiters for downloads, handover, weather, geocoding | N.2 |
| A9 | Operator credentials | Operators need **both** an operator certification and a driving licence | One credential by assignment type: driver → licence, crane operator → operator certification | BR-ASG-002 |
| A11 | Role code | `operator` / `crane_operator` | Only `crane_operator` exists (labelled Operator) | overview §1.6 |
| A12 | Job reports | Submitted, reviewed and approved/rejected | One completion record per job, no review (since 2026-10-10) | FR-REC-001 |
| A13 | Asset kind | truck, vehicle, crane, equipment | Also `mobile_crane`, `tower_crane` | BR-AST-001 |
| A14 | Attachment size | At most 15 MiB per file | Permit and asset document uploads allow at most 10 MB | BR-REC-010 |

## B. Claimed as Implemented, but not in the code (now Planned or Partial)

| # | Claim | Finding | Decide |
| :- | :--- | :--- | :--- |
| B1 | +10% Night Shift Differential (22:00–06:00) | Not calculated anywhere | **Decided 2026-11-18:** deferred, outside capstone scope (FR-HOS-004) |
| B2 | Automatic shift lockout and mandatory rest after 10 h | Only operating/driving switches are refused; `ShiftStatus::LOCKED_OUT` is never set; no rest-period rule | Keep current behaviour, or build lockout and rest period |
| B3 | Fatigue risk score from sleep debt | Fatigue status is just the 9 h / 10 h counter | Drop the sleep-debt claim, or build it |
| B4 | Tamper-evident duty-log edits with e-signature | No duty-log edit flow found | Drop or build |
| B5 | Project plans: predecessor dependencies, cloning, version history, estimated vs actual hours/fuel/labour cost | None of these exist in `Dispatch/Planning` | Drop or build |
| B6 | Post-trip DVIR required at completion; next operator countersigns earlier defects | Not enforced by the server | Drop or build (FR-DVR-004) |
| B8 | SOS escalation reaches company contacts | Only `NullSosEscalationDelivery` is bound | Choose and wire a delivery channel (BR-SOS-005) |
| B9 | MMDA truck-ban windows validated for heavy transit | No check in code; the app hands off to the phone's maps | Drop or build |
| B10 | Pre-lift checklists | Guidance only, not server-recorded (FR-CEQ-012). Load-chart / SWL checks were dropped on 2026-11-02 (FR-CEQ-010 retired) | **Decided 2026-11-18:** deferred, outside capstone scope (FR-CEQ-012) |
| B11 | Tower crane shift log | `RecordTowerCraneShiftLog` has no route | Route it or remove it (FR-CEQ-011) |
| B12 | "Mechanic" reviews DVIR defects | No mechanic role; Operations Managers do this | Remove the word from remaining docs |
| B13 | Shift-boundary check against WFM rosters | No roster data exists | Wait for IF-WFM-001 |
| B14 | Safety governance records (site hazard tickets, toolbox meetings, work stoppage notices) | The three tables exist from `2026_08_29_170000_create_safety_governance_tables`, but no model, action, route or screen uses them. The fourth, `critical_lift_plans`, was dropped on 2026-11-02 with FR-CEQ-010 | Build on them, or drop the tables |
| B15 | Local asset registration (FR-AST-001, `POST /operations/assets`) | **Decided 2026-11-20:** assets come only from Core 3. The registration route, request, policy check, screen and tests were removed | Done. Waiting on IF-C3-001 for the feed |

## C. Undecided policy

| # | Question |
| :- | :--- |
| C1 | Retention for operational records, attachments and audit (7 years was proposed, never adopted). |
| C2 | Contracts for Core 1, Core 3, Core 4, Core HR and WFM (push or pull, authentication, IDs). |
| C3 | Whether Core-2 keeps local create/edit for permits and credentials once Core 4 is connected, or becomes a read-only mirror. |
| C4 | `RentalReservationStatus::Closed` is defined but never set. Define when a rental closes, or remove it. |
| C5 | Availability, RPO and RTO targets (NFR-REL-008) need monitoring and a restore rehearsal before they can be claimed. **Decided 2026-11-18:** deferred, outside capstone scope (NFR-REL-008). |
| C6 | Utilization (FR-AST-006) counts a shift's whole operating and driving minutes in every week the shift overlaps, and on the shift's own asset even if the operator switched units mid-shift. Decide whether to prorate by duty-log time and asset. |
| C7 | The capstone title says "GPT Mini", but the AI model is set by `OPENAI_MODEL` (default and `.env.example` value `gpt-6-luna`, `config/services.php`). Decide whether to keep `gpt-6-luna` and explain the title, or configure a GPT mini model (S.4, IF-EXT-001). |

## D. SRS disagrees with the code (found 2026-11-12)

Found while checking the web redesign against the SRS. Here the SRS does not
yet follow the code; decide which one is right, then fix the other.

| # | Topic | SRS says | Code does | Decide |
| :- | :--- | :--- | :--- | :--- |
| D1 | Who can lock down an asset | Only a System Administrator (FR-AST-005) | `AdminOverrideController::safetyLockdownAsset` also allows the Operations Manager role or `system.configure`, and the workspace exposes `safety_lockdown_asset` to managers. The demo audit trail shows a manager using it | **Resolved 2026-11-12:** the code is right; FR-AST-005 now covers Operations Managers |
| D2 | Restoring archived dispatches | *Gap:* restore has no web screen yet (BR-DSP-052) | `POST /operations/dispatch-jobs/{dispatchJob}/restore` exists and `archive-workspace-section.tsx` shows a Restore button | **Resolved 2026-11-12:** BR-DSP-052 marked Implemented; `DispatchCancellationAndArchiveTest` covers restore |
| D3 | Administrator "Reports" item | The v2 navigation in [Design.md](../design/Design.md#navigation) gives the System Administrator a Records → Reports item | The administrator has no reports page: completion records are hidden from that role, and its exports are collected on the Audit trail. The v2 sidebar (built 2026-11-13) shows Records → Archived dispatches only | **Resolved 2026-11-19:** keep the code — System Administrators do not get a separate Reports page; exports remain on the Audit trail and [Design.md](../design/Design.md#navigation) updated accordingly |
