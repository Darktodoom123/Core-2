# Open issues

Last reviewed: 2026-12-22.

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
| B8 | SOS escalation reaches company contacts | `SafetyServiceProvider` supports `null`, `log`, and `webhook` drivers (default `null`) | Choose and wire a live delivery target in production (BR-SOS-005) |
| B10 | Pre-lift checklists | Guidance only, not server-recorded (FR-CEQ-012). Load-chart / SWL checks were dropped on 2026-11-02 (FR-CEQ-010 retired) | **Decided 2026-11-18:** deferred, outside capstone scope (FR-CEQ-012) |
| B13 | Shift-boundary check against WFM rosters | No roster data exists | Wait for IF-WFM-001 |
| B14 | Safety governance records (`work_stoppage_notices`) | `critical_lift_plans` was dropped on 2026-11-02 (FR-CEQ-010); `site_hazard_tickets` and `toolbox_meetings` were dropped on 2026-12-06 (`2026_12_06_100000_drop_unused_site_hazard_and_toolbox_tables`). Only `work_stoppage_notices` remains, with no model, action, route, or screen yet | **Decided 2026-12-06:** keep `work_stoppage_notices` for potential future DOLE work-stoppage workflows |

## C. Undecided policy

| # | Question |
| :- | :--- |
| C1 | Retention and pruning policy for operational records and audit events (private attachments already enforce 7-year retention [`retention_days => 2555`] with daily `03:00` pruning via `PruneExpiredAttachmentsJob`). |
| C2 | Contracts for Core 1, Core 3, Core 4, Core HR and WFM (push or pull, authentication, IDs). Transport/HMAC layer (`CORE2-INT-V1`) is built; domain payload schemas remain undecided. |
| C3 | Whether Core-2 keeps local create/edit for asset permits/documents once Core 4 (`IF-C4-001`) connects and for personnel credentials once Core HR (`IF-HR-001`) connects, or transitions them to read-only mirrors. |
| C5 | Availability, RPO and RTO targets (NFR-REL-008) need monitoring and a restore rehearsal before they can be claimed. **Decided 2026-11-18:** deferred, outside capstone scope (NFR-REL-008). |
