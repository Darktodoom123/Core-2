# Product Requirement Document (PRD) — v1.1

## Mobile-First Field Asset Tracking & Operator Shift Lifecycle

**Version:** 1.1 (2026-09-26, revised 2026-09-27)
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
    the jobsite arrival, which is the job's `Arrived On Site` step. The
    server refuses `Start Transit` until a passing pre-trip DVIR is on record
    (BR-DVR-001), so the pre-trip comes before transit.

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
| **7. Release / Handover** | `On Duty`             | **Released (`Available`)**    | **Disabled**          | `Stale` (Last Known Location)            |
| **8. End Shift**          | `Off Duty`            | Unassigned                    | Disabled              | `Offline` / `Stale`                      |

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
- **Option A — Accept:** Operator taps `Accept`. Dispatch dashboard updates to _Confirmed/Accepted_. Telemetry remains **OFF** (protects personal privacy). The button updates to `I'm at CRN-101 — start unit`.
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

### Step 7: Post-Trip DVIR & Release Asset / Handover

- **Description:** Work concluded or relief crew arrives.
- **Location:** **Your assignments** card.
- **Step A (Post-Trip Check):** Operator taps `Post-Trip (DVIR)` to log ending engine hours, fuel levels, and defects.
- **Step B (Release or Handover):** Operator taps `Complete & Release Unit` (or `Handover to Relief Operator`).
- **System State:**
    - Phone GPS immediately unbinds from `CRN-101`.
    - Top vehicle metadata resets to unassigned.
- **Dashboard Update:** `CRN-101` changes from `Fresh` to `Stale / Last Known Location`, freeing the unit in the database for another operator to claim.

### Step 8: End Shift (HoS)

- **Description:** Workday closed for labor and payroll tracking.
- **Location:** `Hours of Service` tile or top status banner.
- **Action:** In Hours of Service, the operator taps `End shift & go off duty` (or `Release [unit] & end shift` while still linked).
- **Safeguard Intercept:** If the operator forgot to release the machine in Step 7, an intercept modal displays: _"You are still linked to CRN-101. Release unit and turn off tracking?"_ Tapping **Confirm** unbinds the unit automatically.
- **System State:** Duty status reverts to _Off Duty_. Daily shift hours are submitted to payroll.

### Step 9: Finished Work History

- **Description:** Work the server has finished leaves live work and becomes a read-only record the operator can look back on.
- **Rule:** Only the server moves an item into history. A `Complete` still waiting in the phone's outbox stays live and shows as waiting to send. History items carry no actions.
- **Jobs:**
    - A job is finished when the server reports `completed` or `cancelled`. The server stamps `completed_at` / `cancelled_at` when the status changes and clears them if the job is reopened.
    - `GET /api/v1/dispatch-jobs` returns live jobs only; `?scope=history` returns the operator's finished jobs from the last 30 days (`?days=` up to 90), newest first, paginated.
    - A job is in an operator's history only if they were still assigned when it finished. Declined jobs and jobs they were reassigned off are excluded.
    - Dispatch shows **Needs Response · Active · History**. Home, the Dispatch badge and location sharing use live jobs only; the unit's position is never sent against a finished job.
    - Opening a finished job (`GET /api/v1/dispatch-jobs/{id}/history`) shows the status steps the server recorded with their times, the job's delays, and the operator's own completion record (summary, ending meter and sign-off; there is no review status). Steps the server never recorded are left out, not inferred.
    - A finish time is shown only when the server recorded one; otherwise the card shows the scheduled date, labelled as such.
- **DVIR:** History lists server inspections from the last 30 days. It starts empty, never shows sample records, and marks an inspection saved on the phone as _Saved on this phone_ until the server returns it.
- **Fuel:** Requests read **Ready to refuel · In progress · Finished**, where finished means `logged`, `rejected` or `withdrawn`.
- **Failure states:** A history list that fails to load says so and offers a retry. It never shows an empty state that implies there is no history.
- **Out of scope for the phone:** SOS incident history stays on the web. Rental and equipment handover records are reviewed on the web.

---

## 4. Edge Cases & System Guardrails

### 4.1. Shift & Order Lifecycle

- **Starting Shift Without an Accepted Dispatch:**
    - _Scenario:_ Operator clocks in on HoS for general yard work or maintenance before any dispatch order is created.
    - _System Rule:_ Allow HoS clock-in. The assignments card displays _"Standby / No Active Dispatch"_. Vehicle remains unlinked and telemetry stays disabled.
- **Dispatch Assigned Mid-Shift:**
    - _Scenario:_ Operator is already 3 hours into an On-Duty shift when a new dispatch arrives.
    - _System Rule:_ Push an urgent in-app banner and sound alert. Populate the assignments card with `Accept` / `Decline`. The operator accepts without resetting their active HoS shift timer.
- **Rejecting an Order at the Last Minute:**
    - _Scenario:_ Operator accepts the order at 7:00 AM, but falls ill or experiences travel issues at 7:45 AM.
    - _System Rule:_ Provide a `Cancel / Relinquish Assignment` option with mandatory reason logging, available up until the moment `Start Unit` is pressed. Instantly updates the dispatch order to _Unassigned_ in the central console.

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
    - _System Rule:_ App caches coordinate pings and inspection forms locally via SQLite. When signal is re-established, the app automatically flushes backlogged points in compressed batches (max 100 points/payload) using the recorded device timestamps.
- **Operator Leaves Machine for Lunch / Personal Errand:**
    - _Scenario:_ Operator steps away from the parked crane for lunch but forgets to pause telemetry.
    - _System Rule:_ Provide a persistent `[ Pause Telemetry / Step Away ]` toggle on the home screen. If the client detects sustained walking or driving speed away from the parked coordinates, send a local push notification: _"Are you still operating CRN-101? Tap to pause tracking."_

### 4.4. Handover & Shift Closure

- **Hot-Seating / Direct Equipment Handover:**
    - _Scenario:_ Day shift operator hands the running machine directly over to the night shift operator.
    - _System Rule:_ Operator A taps `Handover Unit`, generating a secure 4-digit code or on-screen QR code. Operator B scans it, instantly transferring the telemetry stream and vehicle binding from Operator A to Operator B with zero coordinate drop on the dispatch map.
- **Operator Leaves Without Releasing Unit or Clocking Out:**
    - _Scenario:_ Operator finishes shift at 5:00 PM and drives home with the unit still linked.
    - _System Rule (Automated Guardrail):_
        - If shift exceeds scheduled duration or 10-hour limit, send a high-priority alert: _"Shift Overrun: End shift now?"_
        - If the device registers sustained highway speeds (>60 km/h) while bound to heavy machinery, automatically pause telemetry and update dashboard status: _"Unit Auto-Paused — Potential Operator Separation"_.
- **Failed Post-Trip Inspection (DVIR Defect Flagged):**
    - _Scenario:_ Operator flags a critical safety fault (e.g., hydraulic line leak) during the post-trip DVIR.
    - _System Rule:_ Unbind the operator upon submission, but immediately flag the machine's dashboard status as `Out of Service / Maintenance Required`, preventing dispatch from reassigning that unit until cleared by a mechanic.

---

## 5. Regional Operating Constraints (Philippine Context)

### 5.1. Labor Compliance & Shift Architecture (DOLE Guidelines)

- **Standard Workday Baseline:** 8 hours regular working time + 1 mandatory unpaid meal break (minimum 60 minutes).
- **Duty Cap (The 10-Hour Banner Limit):**
    - Crane operators and heavy rigging specialists operate under a strict **10-hour maximum duty cycle** (8 regular hours + max 2 hours allowable overtime).
    - **System Alert:** At **9.0 hours elapsed**, trigger a high-priority warning: _"You're close to the 10-hour limit. Plan a handover or end your shift."_ with a full-width **Relief handover** button under it.
- **Night Shift Differential (NSD):**
    - For night infrastructure shifts (e.g., Metro Manila Subway, continuous foundation pours), the system must flag operating hours performed between **10:00 PM and 06:00 AM** to calculate the mandatory +10% NSD payroll differential.

### 5.2. Heavy Equipment Transit & MMDA Truck Ban Windows

For transit operations involving lowbed/flatbed units (`TRK-202`) carrying crane components or counterweights within Metro Manila:

- **Truck Ban Blackout Windows:**
    - Morning Window: **06:00 AM – 10:00 AM**
    - Evening Window: **05:00 PM – 10:00 PM**
- **Dispatch Scheduling Rule:**
    - Dispatch orders tagged as `Heavy Transit / Mobilization` must validate departure and arrival windows outside of these blackout periods (e.g., standard off-peak transit runs from **10:00 PM to 05:00 AM**).
- **Routes Integration:**
    - The field client has no in-app routing. **Directions** hands navigation to the phone's maps app, which does not apply truck bans, bridge weight limits or clearances. For heavy transit, dispatch must put the MMDA-compliant route (for example via C-5, Roxas Boulevard or R-10, avoiding restricted local roads) in the job's site notes.

### 5.3. Supported Shift Profiles

1. **Day Shift (Standard Site Work):** `07:00 AM – 05:00 PM` (10 hours total: includes pre-trip DVIR and 1-hour lunch).
2. **Night Shift (Concrete Pour / Steel Erection):** `08:00 PM – 05:00 AM` (Triggers NSD pay rules).
3. **24/7 Site Rotation (Two-Shift Split):** `07:00 AM – 07:00 PM` / `07:00 PM – 07:00 AM` (Requires the on-site hot-seating handover flow).
