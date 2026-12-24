# Product Requirement Document (PRD) — v1.1

## Mobile-First Field Asset Tracking & Operator Shift Lifecycle

**Version:** 1.1 (2026-09-26, revised 2026-09-27; reconciled with SRS & code 2026-12-22)
**Supersedes:** the v1.0 baseline (removed; see git history)

## Change log

Changes from the v1.0 baseline:

1. **Visual styling moved out of the PRD.** v1.0 set colors for specific
   controls ("Blue HoS tile", "Green DVIR tile", "red Routes button") and for
   map status ("Glowing Green", "Gold"). These conflicted with the color roles
   in [Design.md](../../design/Design.md), where red means blocked or
   destructive and brand gold must not be used for warnings. v1.1 names the
   control or status role only, and drops screen-position wording such as "at
   the bottom of the home screen". Colors, tiles, and layout are defined in
   [Docs/design/mobile.md](../../design/mobile.md).
2. **Dashboard status roles aligned with the web map.** Offline is neutral,
   Fresh is the success role, Delayed is the warning role, and Stale is the
   critical role. v1.0 showed Delayed and Stale as gold.
3. **Freshness thresholds aligned with the server.** The server classifies
   location freshness as fresh up to 3 minutes, delayed until 15 minutes, stale
   through 30 minutes, and offline after that
   (`apps/operations/app/Platform/Tracking/Models/LocationUpdate.php`). v1.0
   stated the 3- and 15-minute steps; v1.1 adds the 30-minute offline step.
4. **Drive Routes entry point marked as not yet shipped.** The field client
   currently hides the Drive Routes tile. The MMDA routing requirement in 5.2
   is unchanged.
5. **Offline storage narrowed to SQLite.** v1.0 listed "SQLite / Room /
   CoreData"; the Expo Android client uses Expo SQLite.
6. **In-app Drive Mode removed (2026-09-27).** The field client no longer has
   a Drive Routes / Drive Mode screen. While a job is accepted, dispatched or
   en route, its card offers **Directions**, which opens the phone's maps app
   at the site pin, or the site address when no pin is set. Transit is still
   recorded through the job's `Start Transit` / `Arrived On Site` steps and
   the _On Duty — Driving / Transit_ HoS status. See 5.2 for truck-ban routing.
7. **Finished-work history added (2026-09-27).** New Step 9 defines how
   completed and cancelled jobs, DVIRs, fuel requests and safety reports
   leave live work and become read-only history.
8. **Unit changes go through dispatch (2026-09-27).** 4.2 _Wrong Equipment on
   Site_ asked for an operator-side `[ Change Unit ]` that updates the record.
   The server has no endpoint for an operator to reassign a unit, and the
   earlier client only changed the unit on the phone. The client now offers
   **Ask dispatch for a replacement** instead: it sends an `equipment_issue`
   delay on the job with the operator's note, and the operator stays on the
   assigned unit until dispatch reassigns the job. Taking over a unit from
   another operator still uses the PIN-protected relief handover. An
   operator-side substitution needs a server endpoint first.
9. **Hours of Service shows the DOLE rule only (2026-09-27).** The field
   client's shift clock is operating + driving time against the DOLE-OSHC
   10h cap, with the warning at 9h, as in section 5. It no longer shows US
   trucking limits (11h drive, 14h window, 70h/8-day cycle, 30-minute
   break), and the server no longer calculates them. The server enforces the
   cap: once a shift reaches 10h of operating + driving it refuses a switch to
   Operating or Driving, while Standby, Break and Off Duty stay allowed, and
   the phone greys those two options out. A duty change counts only once the
   server accepts it, and a
   rejected change is shown with its reason and can be discarded. The
   4.5-hour prompt is a fatigue suggestion, not a legal limit. The +10%
   night-shift differential is out of scope for the field client.
10. **Shift start and step order follow the app and server (2026-10-23).**
    There is no `Start Shift / Clock In` button: the shift starts with the
    first duty status the operator chooses in Hours of Service. The unit link,
    labelled `I'm at [unit] — start unit` (formerly `I'm On Site — Start
    Unit`), is done at the machine, which may still be at the depot; it is not
    the jobsite arrival, which is the job's `Arrived on site` step. The
    server refuses `Start transit` until a passing pre-trip DVIR is on record
    (`BR-DVR-001`), so the pre-trip comes before transit.
11. **Reconciled with implemented mobile client and SRS (2026-12-09; updated 2026-12-22).**
    Removed contradictory +10% Night Shift Differential pay rules in §5.1/§5.3
    (`FR-HOS-004` deferred) and MMDA truck-ban server validation in §5.2
    (`IF-UI-003`); aligned Step 7 / §4.1 / §4.3 / §4.4 with `offline` freshness
    on unit release (`BR-TRK-004`), deferred mandatory Post-Trip DVIR at job
    completion (`FR-DVR-004`), 4-digit PIN/token handover only (no QR code,
    `FR-ASG-042`), actual outbox ping batching (25 mobile / max 50 server), and
    added `cancelled` fuel status + offline Petron PO pass card to Step 9.
    Added early `Release unit`, `canStartUnit` pending-acceptance guard,
    `Release [unit] without post-trip` (`preTripCleared=false`), **Parked &
    Secured** checklist, outbox photo recapture and unresolved-item discard
    rules, SOS `unclassified` notes and inline errors, `RentalHandoverScreen`
    reservation picker, and Documents Wallet error/retry card with `401` token
    refresh.

All other requirements are unchanged from v1.0.

---

## 1. Executive Summary & Objective

Enable real-time tracking of unpowered or non-GPS-equipped heavy equipment (e.g., `CRN-101`, `TRK-202`) on the central field tracking dashboard using the assigned operator’s mobile device as an active tracking proxy.

**Core Architectural Principle:** Decouple worker labor hours (**Hours of Service / HoS**) from machine tracking (**Unit Telemetry**). This ensures operators can clock in for morning meetings, travel, briefings, and inspections without falsely broadcasting their personal coordinates (e.g., home or commute) as the machine's jobsite location.

---

## 2. Master System State Machine

| Operational Phase         | HoS Duty Status       | Assigned Unit Status          | Mobile Background GPS | Dashboard Status (Web Map)               |
| :------------------------ | :-------------------- | :---------------------------- | :-------------------- | :--------------------------------------- |
| **1. Dispatch Sent**      | `Off Duty`            | Dispatched (`Pending`)        | Disabled              | `Offline` (neutral)                      |
| **2. Order Accepted**     | `Off Duty`            | Accepted (`Awaiting Arrival`) | Disabled              | `Offline` (neutral)                      |
| **3. Shift Started**      | `On Duty`             | Accepted (`Unlinked`)         | Disabled              | `Offline` (neutral)                      |
| **4. On-Site Unit Start** | `On Duty`             | **Linked (`CRN-101`)**        | **Active Stream**     | **`Fresh` (success)**                    |
| **5. Pre-Trip DVIR**      | `On Duty (Operating)` | Inspected & Operating         | Active Stream         | **`Fresh` (success)**                    |
| **6. Break / Lunch**      | `Rest / Meal Break`   | Linked (`Telemetry Paused`)   | Paused / Standby      | `Delayed` (warning) / `Stale` (critical) |
| **7. Release / Handover** | `On Duty`             | **Released (`Available`)**    | **Disabled**          | **`Offline` (neutral, sharing off — `BR-TRK-004`)** |
| **8. End Shift**          | `Off Duty`            | Unassigned                    | Disabled              | `Offline` (neutral)                      |

Status roles map to colors in [Docs/design/mobile.md](../../design/mobile.md#telemetry-freshness). Every status also shows a text label and an icon.

---

## 3. End-to-End Operational Lifecycle

### Step 1: Dispatch Assignment Sent

- **Description:** Dispatch console creates an order and assigns an operator.
- **Office Action:** Dispatch assigns Unit `CRN-101`, jobsite destination, report time, and work scope to the operator's account.
- **Operator View:** A push notification arrives; the order populates inside the **Your assignments** card on the mobile home screen.
- **Telemetry Status:** **OFF** (Asset remains `Offline` on the dashboard).

### Step 2: Order Acceptance or Rejection

- **Description:** Operator reviews job scope from home or depot.
- **Option A — Accept:** Operator taps `Accept`. Dispatch dashboard updates to _Confirmed/Accepted_. Telemetry remains **OFF** (protects personal privacy). The button updates to `I'm at CRN-101 — start unit` (`canStartUnit` refuses linking while an assignment offer is still pending acceptance).
- **Option B — Reject / Decline:** Operator taps `Decline` and selects a mandatory reason (e.g., _Sick Leave_, _Hours Conflict_). The assignment clears from the operator's app and alerts dispatch to reassign the unit.

### Step 3: Start Shift (HoS)

- **Description:** Workday labor clock begins.
- **Location:** `Hours of Service` tile or top duty status banner.
- **Action:** Operator opens Hours of Service, chooses the duty status they start in (for example _Standby_ or _Driving_), certifies it and taps `Change to …` (change log item 10).
- **System State:** Duty status switches from _Off Duty_ to _On Duty_. Shift timer and daily driving/operating limit counters begin.
- **Telemetry Status:** **OFF**. The operator is clocked in for payroll (meetings, commute, briefings), but no asset is bound yet.

### Step 4: Link Asset & Begin Telemetry

- **Description:** Operator is physically standing at the machine, which may still be at the depot. This is not the jobsite arrival.
- **Location:** **Your assignments** card.
- **Action:** Operator taps `I'm at CRN-101 — start unit`.
- **System State:**
    - Top metadata dynamically switches from `None` (or placeholder) to `Vehicle: CRN-101`.
    - Mobile client launches a persistent background foreground service (`GPS SHARING: Live Sharing` shows the active state in the success role).
- **Dashboard Update:** On the web map, `CRN-101` transitions from `Offline` to `Fresh`, centering directly on the reported site coordinates.

### Step 5: Pre-Trip Inspection (DVIR)

- **Description:** Mandatory pre-operation walk-around safety check.
- **Location:** `Vehicle Inspection (DVIR)` tile.
- **Action:** Operator selects _Pre-Trip Inspection_, completes safety checklists (hydraulics, tires, fluids, outriggers), attaches photos of defects if present, and signs digitally.
- **System State:** Work order updates to _Active / Inspected_; equipment is cleared for operation. The job's `Start Transit` is refused until this pre-trip has passed (BR-DVR-001).

### Step 6: In-Service Operations & Break Handling

- **Description:** Continuous active field tracking during operational hours.
- **Active Work:** Phone automatically broadcasts GPS coordinates in the background under unit `CRN-101`.
- **Breaks / Lunch:** Operator switches HoS to _Rest / Meal Break_. If leaving the machine parked to eat off-site, the operator taps `Pause Telemetry` so personal errands do not alter the machine's map pin.

### Step 7: Optional Post-Trip DVIR & Release Asset / Handover

- **Description:** Work concluded or relief crew arrives.
- **Location:** **Your assignments** card / **Hours of Service**.
- **Step A (Optional Post-Trip Check):** Operator may submit a `Post-Trip (DVIR)` (including the **Parked & Secured** checklist) to log ending engine hours or defects. Requiring a post-trip DVIR at job completion is deferred outside capstone scope (`FR-DVR-004`); if submitted with any `attention` or `critical` defect, it still triggers an immediate `under_maintenance` safety lockout (`BR-DVR-002`).
- **Step B (Release or Handover):** Operator taps `Release unit` early (from the active unit card before ending the shift), `Release [unit] & end shift`, `Release [unit] without post-trip` (leaving `preTripCleared=false` so the next operator must clear pre-trip), or initiates a 4-digit PIN **Relief Handover** to transfer custody to a relief Operator (`FR-ASG-042`).
- **System State:**
    - Phone GPS immediately unbinds from `CRN-101` and stops sharing.
    - Top vehicle metadata resets to unassigned.
- **Dashboard Update:** Because sharing is off, `CRN-101` transitions to **`Offline`** on the web map (`BR-TRK-004`), freeing the unit for another Operator to link.

### Step 8: End Shift (HoS)

- **Description:** Workday closed for operational HoS tracking.
- **Location:** `Hours of Service` tile or top status banner.
- **Action:** In Hours of Service, the operator taps `End shift & go off duty` (or `Release [unit] & end shift` while still linked).
- **Safeguard Intercept:** If the operator forgot to release the machine in Step 7, an intercept modal prompts them to release the unit and turn off tracking before going off duty (`FR-ASG-041`).
- **System State:** Duty status reverts to _Off Duty_. Shift hours remain in Core-2 HoS history (`FR-HOS-003`); automated export to Workforce Management timesheets is deferred (`FR-HOS-005`).

### Step 9: Finished Work History

- **Description:** Work the server has finished leaves live work and becomes a read-only record the operator can look back on.
- **Rule:** Only the server moves an item into history. A `Complete` still waiting in the phone's outbox stays live and shows as waiting to send. History items carry no actions.
- **Jobs:**
    - A job is finished when the server reports `completed` or `cancelled`. The server stamps `completed_at` / `cancelled_at` when the status changes and clears them if the job is reopened.
    - `GET /api/v1/dispatch-jobs` returns live jobs only; `?scope=history` returns the operator's finished jobs from the last 30 days (`?days=` up to 90), newest first, paginated.
    - A job is in an operator's history only if they were still assigned when it finished. Declined jobs and jobs they were reassigned off are excluded.
    - Dispatch shows **Respond · Scheduled · Active · History** (pending vs accepted/live vs finished). Home, the Dispatch badge and location sharing use live jobs only; the unit's position is never sent against a finished job.
    - Opening a finished job (`GET /api/v1/dispatch-jobs/{id}/history`) shows the status steps the server recorded with their times, the job's delays, and the operator's own completion record (summary, ending meter and sign-off; there is no review status). Steps the server never recorded are left out, not inferred.
    - A finish time is shown only when the server recorded one; otherwise the card shows the scheduled date, labelled as such.
- **DVIR:** History lists server inspections from the last 30 days. It starts empty, never shows sample records, and marks an inspection saved on the phone as _Saved on this phone_ until the server returns it.
- **Fuel:** Requests group into **Ready to refuel · In progress · Finished**, where **Ready to refuel** displays an offline-capable high-daylight **Petron PO pass** (`FPO-YYYY-NNNN`, authorized station, expiry) or **On-site bowser** authorization card (`FR-FUL-031`), and **Finished** includes `logged`, `rejected`, `withdrawn`, and `cancelled` requests.
- **Failure states:** A history list that fails to load says so and offers a retry. It never shows an empty state that implies there is no history.
- **Out of scope for the phone:** SOS incident history stays on the web. In the phone app, SOS supports adding notes while `unclassified` and surfaces inline errors on failed submissions (`BR-SOS-002`). `RentalHandoverScreen` provides a reservation picker for field handovers; full rental history stays on the web. Documents Wallet displays an explicit error/retry card on load failure and refreshes tokens cleanly on `401`.

---

## 4. Edge Cases & System Guardrails

### 4.1. Shift & Order Lifecycle

- **Starting Shift Without an Accepted Dispatch:**
    - _Scenario:_ Operator clocks in on HoS for general yard work or maintenance before any dispatch order is created.
    - _System Rule:_ Allow HoS clock-in. The assignments card displays _"Standby / No Active Dispatch"_. Vehicle remains unlinked and telemetry stays disabled.
- **Dispatch Assigned Mid-Shift:**
    - _Scenario:_ Operator is already 3 hours into an On-Duty shift when a new dispatch arrives.
    - _System Rule:_ Push an urgent in-app banner and sound alert. Populate the assignments card with `Accept` / `Decline`. The operator accepts without resetting their active HoS shift timer.
- **Unable to Continue After Accepting an Order:**
    - _Scenario:_ Operator accepts the order at 7:00 AM, then falls ill or encounters a blockage at 7:45 AM.
    - _System Rule:_ `Decline` (with mandatory reason) applies while the assignment offer is `pending` (`FR-ASG-020`). Once accepted, the Operator cannot self-unassign on the phone; they report a delay (`Report delay`, `FR-DSP-030`) or contact the Operations Manager, who reassigns or cancels the job on the server (`BR-ASG-031`).

### 4.2. Linking & Equipment Operations

- **Operator Taps "Start Unit" Too Early (Commute Leaks):**
    - _Scenario:_ Operator accidentally taps `I'm at CRN-101 — start unit` while still commuting in a personal vehicle.
    - _System Rule:_ Display a confirmation modal prior to telemetry activation: _"Start CRN-101? Confirm you're at CRN-101. Location sharing turns on for this unit."_ with `[ Start unit ]` and `[ Cancel ]`. The modal never says "on site", which means the jobsite only.
- **Conflicting Unit Claims (Double-Booking):**
    - _Scenario:_ Operator A runs late; dispatch reassigns `CRN-101` to Operator B. Operator A arrives and attempts to link to `CRN-101`.
    - _System Rule:_ Check machine lock status via API. If already bound by Operator B, reject Operator A's request with an alert: _"Unit CRN-101 is actively bound to Operator B. Contact dispatch."_
- **Wrong Equipment on Site:**
    - _Scenario:_ Dispatch sheet specifies `CRN-101`, but site supervisor reallocates the operator to `CRN-102` due to mechanical readiness.
    - _System Rule:_ The operator taps `[ Ask dispatch for a replacement ]` and writes what is wrong. This files an equipment delay on the job so dispatch can reassign it; the phone keeps the assigned unit until dispatch does (see change log item 8).

### 4.3. Telemetry, App & Device Failures

- **Phone Battery Dies Mid-Operation:**
    - _Scenario:_ Operator's phone battery depletes while operating equipment.
    - _System Rule (Dashboard):_ After 3 minutes of silence, degrade status from `Fresh` to `Delayed`. After 15 minutes, transition to `Stale (Last Known Location)`. After 30 minutes, transition to `Offline`. Retain the pin and the operator’s name on the asset card.
    - _System Rule (App):_ Upon phone reboot, the app must auto-resume the foreground tracking service without requiring manual re-linking.
- **Cellular Dead Zones (No Signal on Remote Sites):**
    - _Scenario:_ Jobsite loses cellular coverage for an extended duration.
    - _System Rule:_ App caches coordinate pings and inspection forms locally via Expo SQLite. When signal is re-established, the app flushes backlogged pings in idempotent batches (`25` pings per request from the mobile client; the server accepts up to `50` pings per request per `StoreLocationBatchRequest::MAX_PINGS`), preserving device capture timestamps and deduplicating by `command_id`. If an outbox photo file is missing or unreadable, the app prompts recapture before resend; unresolved failed items expose **Acknowledge & remove** / discard controls so operators are never trapped with dead-letter items.
- **Operator Leaves Machine for Lunch / Personal Errand:**
    - _Scenario:_ Operator steps away from the parked crane for lunch.
    - _System Rule:_ Provide a persistent **Pause Telemetry** / **Resume Telemetry** toggle on the home screen so personal errands do not broadcast under the linked machine.

### 4.4. Handover & Shift Closure

- **Hot-Seating / Direct Equipment Handover:**
    - _Scenario:_ Day shift operator hands the running machine directly over to the night shift operator.
    - _System Rule:_ Operator A initiates **Relief Handover**, generating a secure **4-digit PIN or handover token** (no QR code; `FR-ASG-042`). Operator B enters the PIN/token to claim custody (`ClaimEquipmentHandover`), transferring the unit link and telemetry stream cleanly. The handover is cancelled after 5 wrong PINs, and claims are rate-limited to 10 per minute.
- **Operator Approaches 10h Cap or Ends Shift While Still Linked:**
    - _Scenario:_ Operator approaches the DOLE-OSHC operating limit or ends their shift while still linked to a unit.
    - _System Rule (Automated Guardrails):_
        - At **9.0 hours** of operating + driving time, display the warning banner with a **Relief handover** shortcut; at **10.0 hours**, lock the shift (`locked_out`), refuse further switches to `operating` or `driving`, and notify Operations Managers (`safety.hos_cap_reached`, `BR-HOS-001`, `BR-HOS-002`).
        - Ending a shift while still linked prompts the Operator to release the unit first (`FR-ASG-041`), stopping GPS sharing so freshness becomes `Offline`.
- **Defective DVIR Flagged (Pre-Trip or Post-Trip):**
    - _Scenario:_ Operator flags an `attention` or `critical` safety fault (e.g., hydraulic line leak) during a pre-trip or optional post-trip DVIR.
    - _System Rule:_ Immediately move the machine's status to `under_maintenance` in the same transaction (`BR-DVR-002`), notify maintenance-authorized office users (`inspection.dvir_lockout`), and prevent assignment or activation until an Operations Manager records repair completion, a passing `post_repair` workshop inspection, and work-order release (`BR-AST-005`).

---

## 5. Regional Operating Constraints (Philippine Context)

### 5.1. Labor Compliance & Shift Architecture (DOLE-OSHC Guidelines)

- **Duty Cap (The 10-Hour Operating Limit):**
    - Operators operate under a strict **10.0-hour maximum operating + driving cap** (600 minutes per shift) with a **9.0-hour warning** (540 minutes, `BR-HOS-002`).
    - **System Alert:** At **9.0 hours**, trigger a high-priority warning: _"You're close to the 10-hour limit. Plan a handover or end your shift."_ with a full-width **Relief handover** button under it. At **10.0 hours**, the server refuses switches to `operating` or `driving` while `standby`, `on_break`, and `off_duty` stay allowed.
- **Night Shift Differential (Out of Scope / Deferred):**
    - The +10% Night Shift Differential (22:00–06:00) is **deferred outside capstone scope** (`FR-HOS-004`). Pay differentials belong to payroll / Workforce Management; Core-2 records duty hours only and performs no pay calculation.

### 5.2. Heavy Equipment Transit & MMDA Truck Ban Guidance

For transit operations involving lowbed/flatbed units (`TRK-202`) carrying crane components or counterweights within Metro Manila:

- **Operational Context (Manual Dispatch Planning):**
    - Metro Manila MMDA truck ban windows (e.g., morning `06:00–10:00` and evening `17:00–22:00`) are an operational planning concern handled by dispatchers; Core-2 does **not** enforce server-side MMDA truck-ban schedule validation (`IF-UI-003`).
- **External Maps Handoff:**
    - The field client has no in-app routing. **Directions** hands the site pin or address to the phone's maps app, which does not apply truck bans, bridge weight limits, or overhead clearances. For heavy transit, dispatchers put any required route instructions (for example via C-5, Roxas Boulevard, or R-10) in the job's site notes.

### 5.3. Supported Shift Profiles

1. **Day Shift (Standard Site Work):** e.g., `07:00 AM – 05:00 PM` (within the 10.0-hour DOLE-OSHC operating + driving cap).
2. **Night Shift (Concrete Pour / Steel Erection):** e.g., `08:00 PM – 05:00 AM` (recorded as HoS duty hours under the same 9.0h / 10.0h cap; no NSD pay calculation per `FR-HOS-004`).
3. **24/7 Site Rotation (Two-Shift Split):** e.g., rotating 10–12h site coverage windows using the on-site 4-digit PIN **Relief Handover** flow (`FR-ASG-042`) so each Operator stays within the 10.0-hour operating + driving cap.
