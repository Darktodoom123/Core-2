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
| A10 | Asset registration | Authorised users register assets in Core-2 | Refused (403): "managed by Core 3" | FR-AST-001 |
| A11 | Role code | `operator` / `crane_operator` | Only `crane_operator` exists (labelled Operator) | overview §1.6 |
| A12 | Job reports | Submitted, reviewed and approved/rejected | One completion record per job, no review (since 2026-10-10) | FR-REC-001 |
| A13 | Asset kind | truck, vehicle, crane, equipment | Also `mobile_crane`, `tower_crane` | BR-AST-001 |

## B. Claimed as Implemented, but not in the code (now Planned or Partial)

| # | Claim | Finding | Decide |
| :- | :--- | :--- | :--- |
| B1 | +10% Night Shift Differential (22:00–06:00) | Not calculated anywhere | Drop it (WFM owns payroll), or build it |
| B2 | Automatic shift lockout and mandatory rest after 10 h | Only operating/driving switches are refused; `ShiftStatus::LOCKED_OUT` is never set; no rest-period rule | Keep current behaviour, or build lockout and rest period |
| B3 | Fatigue risk score from sleep debt | Fatigue status is just the 9 h / 10 h counter | Drop the sleep-debt claim, or build it |
| B4 | Tamper-evident duty-log edits with e-signature | No duty-log edit flow found | Drop or build |
| B5 | Project plans: predecessor dependencies, cloning, version history, estimated vs actual hours/fuel/labour cost | None of these exist in `Dispatch/Planning` | Drop or build |
| B6 | Post-trip DVIR required at completion; next operator countersigns earlier defects | Not enforced by the server | Drop or build (FR-DVR-004) |
| B7 | 4-angle DVIR photos required | Server accepts a DVIR with no photos | Enforce on the server, or keep as app guidance (FR-DVR-002) |
| B8 | SOS escalation reaches company contacts | Only `NullSosEscalationDelivery` is bound | Choose and wire a delivery channel (BR-SOS-005) |
| B9 | MMDA truck-ban windows validated for heavy transit | No check in code; the app hands off to the phone's maps | Drop or build |
| B10 | Crane load-chart / SWL verification, pre-lift checklists | Load fields stored, never checked (FR-CEQ-010/012) | Drop or build |
| B11 | Tower crane shift log | `RecordTowerCraneShiftLog` has no route | Route it or remove it (FR-CEQ-011) |
| B12 | "Mechanic" reviews DVIR defects | No mechanic role; Operations Managers do this | Remove the word from remaining docs |
| B13 | Shift-boundary check against WFM rosters | No roster data exists | Wait for IF-WFM-001 |

## C. Undecided policy

| # | Question |
| :- | :--- |
| C1 | Retention for operational records, attachments and audit (7 years was proposed, never adopted). |
| C2 | Contracts for Core 1, Core 3, Core 4, Core HR and WFM (push or pull, authentication, IDs). |
| C3 | Whether Core-2 keeps local create/edit for permits and credentials once Core 4 is connected, or becomes a read-only mirror. |
| C4 | `RentalReservationStatus::Closed` is defined but never set. Define when a rental closes, or remove it. |
| C5 | Availability, RPO and RTO targets (NFR-REL-008) need monitoring and a restore rehearsal before they can be claimed. |
