# Click-by-click user flows: Operations Manager and Operator

Last reviewed: 2026-12-09.

This guide shows what each role clicks in the current Web v3 workspace and native Android field app, one step at a time. Button names in **bold** match the labels in the code. The Operations Manager works in the **Web v3 workspace**. The Operator works only in the **native Android field app** (`packages/field-mobile`).

These flows were checked against the current source code. A button appears only when the user has permission and the record is in the right state, and the server authorizes and validates every action again. For system rules, audit findings, and return paths, see the [Operations Manager web flow](operations-manager-web-user-flow.md) and the [whole-web sidebar flows](web-sidebar-user-flows.md). Authoritative requirements and business rules live in the [SRS](../srs/README.md).

## How the two roles work together

```mermaid
sequenceDiagram
    participant M as Operations Manager (Web v3)
    participant S as Server
    participant O as Operator (Android app)
    M->>S: Create draft dispatch (Incoming or New direct dispatch)
    M->>S: Assign crew & equipment (eligibility + safety checks)
    M->>S: Activate dispatch (all priorities — no approval gate)
    S-->>O: Assignment appears under Respond
    O->>S: Accept (or Decline with reason)
    O->>S: Start shift (HoS 9h/10h), link unit, signed pre-trip DVIR
    O->>S: Start transit → Arrived on site → Begin work → Complete job
    O->>S: Save completion record (signature or No client on site reason)
    M->>S: Inspect completion record under Reports → Completion records (no approval step)
    O->>S: Release unit (GPS stops) & end shift (post-trip DVIR optional)
```

---

## Part A: Operations Manager (Web v3)

### A1. Sign in

1. Open the web app. You are sent to the login page.
2. Type your **username** and **password**. Click **Sign in**.
3. If the two-step code screen appears, type the 6-digit emailed code and click **Verify and sign in** (or click **Resend code** if it did not arrive).
4. If asked to verify your email, complete the verification screen.
5. You land on **Today**.

### A2. Check Today first

1. At the top of every page, look for the pinned crimson **Active SOS** top strip (`Go to active SOS` / `Alt+S`). If present, go to [A9 SOS](#a9-respond-to-an-emergency-sos) immediately.
2. On **Today**, act on the **Next decision** hero card and scan **Also waiting** (prioritizing unresolved SOS incidents, blocked units, readiness/conflict alerts, HoS 9h+ warnings, pending reassignment approvals, and fuel requests):
   - **Open incident** → opens **SOS incidents**. Go to [A9](#a9-respond-to-an-emergency-sos).
   - **Review unit** → opens **Fleet** pre-filtered by the asset code. Go to [A8](#a8-fix-a-blocked-asset-fleet).
   - **Review** (fuel request) → opens **Fuel** with that request selected. Go to [A10](#a10-review-fuel-requests-petron-fuel-po).
   - **Review approval** → opens the dispatch detail; pending reassignment approvals are decided via `/?view=approvals`. Go to [A6](#a6-approve-or-reject-a-reassignment).
3. Scan **Today's dispatches**, **Handled today**, and the **Readiness** card (click **Fleet →** to open the **Fleet** asset list).

> The Today decision stream is built from the loaded workspace snapshot; an empty list does not prove that no approvals, fuel requests, or blocked assets remain outside the initial snapshot bounds.

### A3. Create a dispatch from incoming work

1. In the sidebar, click **Dispatch**.
2. Click the **Incoming** tab.
3. Select a row to inspect its read-only Core 1 details in the docked panel (Core-2 does **not** automatically check for duplicate manual drafts — compare against **Schedule** yourself per `FR-DSP-001`, and Core 1 priority/details cannot be overridden per `BR-DSP-001`):
   - **Job order (Service request):** Click **Create dispatch**. Set **Schedule start** and **Schedule end**, then click **Create draft dispatch**.
   - **Delivery rental:** Click **Create dispatch**. Review the copied rental period, client, and delivery site, then click **Create draft dispatch**.
4. Core-2 generates the reference on the server (`DSP-SRV-…` or `REN-DSP-{id}`) and opens **Schedule** with the new draft selected. Continue with [A5](#a5-assign-people-and-equipment-then-activate).

### A4. Create a direct dispatch (no Core 1 record)

Use this only when there is no Core 1 service request or rental handoff (`source_type = manual`).

1. In **Dispatch**, click **New direct dispatch** in the header.
2. Fill in **Client**, **Dispatch title**, **Job site**, **Work type**, **Scheduled start**, **Scheduled end**, and **Priority** (**Routine**, **Priority**, or **Emergency**).
3. Under resource requirements, record the typed crew and equipment plan (use **Select recommended** or **Add requirement**).
4. Review the **Draft summary** and resolve any missing required fields.
5. Click **Save draft**. Continue with [A5](#a5-assign-people-and-equipment-then-activate).

### A5. Assign people and equipment, then activate

1. Open the dispatch from **Schedule** (select the row, then click **Open dispatch** in the docked panel) or from **Today**.
2. The job opens on the **Dispatch Detail overview** (`M14`), showing the three readiness lines (**Crew**, **Equipment**, **Before activation**), timeline, site pin (**Set site pin**), and requirements (**Edit requirements**).
3. Click **Assign crew & equipment** to open the staged resource picker (`M04`):
   1. Under **People**, filter by role or turn on **Show eligible only**. Tick an operator marked **Can assign**.
   2. Under **Equipment**, filter by type. Tick a unit marked **Can assign**. An orange **Can assign** means a readiness check (such as a workshop inspection) is still open before activation.
   3. People and units that cannot be assigned appear under **N can't be assigned** with the exact server eligibility reason.
4. Review the **Assignment summary** (**Selected** vs already **Saved**) and click **Save assignment**. Saving rechecks availability under lock and creates **no** approval request, whatever the priority (`BR-DSP-032`).
5. Click **Activate dispatch**. Activation runs server readiness, safety, permit, and version checks across all priorities (Routine, Priority, and Emergency) with no second approver (`FR-DSP-020`, `BR-DSP-030`).
   - If the button is disabled, the readiness summary names each blocker and links straight to **Fleet** when an asset check is open.
   - If you see **This dispatch changed. Refresh before activating.**, click **Refresh**, review the updated state, and try again.
6. The job moves to `dispatched` and appears in the Operator's **Respond** tab on the Android field app.

### A6. Approve or reject a reassignment

Normal dispatch activation never opens an approval (`BR-DSP-032`). A `reassignment_override` approval request only appears if an actor without `assignments.override` replaces crew or equipment after activation. Standard Operations Managers and System Administrators hold `assignments.override` (so this queue normally stays empty) and are also permitted by `ApprovalRequestPolicy` to decide their own requests if one is ever queued.

1. Open `/?view=approvals` (or follow a pending approval link from **Today**).
2. Inspect the requester, dispatch reference, schedule, site, and proposed resource changes.
3. Click **Approve** or **Reject**, entering a mandatory decision reason (`BR-ASG-033`).

### A7. Watch the job in the field

1. In **Dispatch**, click the **In progress** tab and open the job.
2. Review **Recorded progress** (status milestones with timestamps), **Execution issues** (operator delay reports), **Shared location** (device capture time and server receipt time shown separately), and assigned resources.
3. If an Operator declines or cannot continue, open the dispatch and click **Replace operator**, **Replace driver**, or **Replace equipment**, pick an eligible replacement, enter a **Reassignment reason**, and confirm.
4. To stop a non-terminal dispatch, use the **Cancel dispatch** card on the dispatch detail page (placed directly on the page outside **Administrative actions**): click **Cancel dispatch…**, enter a mandatory reason (and confirm the job reference when cancelling an active in-field job), then click **Cancel dispatch**.

### A8. Fix a blocked asset (Fleet)

1. In the sidebar, click **Fleet**.
2. The asset list opens first (use **All** / **Vehicles** / **Cranes & equipment** scope tabs; the **List | Map** switch opens **Live tracking**). Narrow the list with search or **Filter** (**Needs attention**, **Due soon**, **Lockouts**, **Blocking orders**, **DVIR defects**, **Stale GPS**; **Permit expired**, **Permit expiring**, **Permit missing**; `Can be dispatched`, `Working / assigned`, `Holds / maintenance`, `Inspection required`; asset type; **Free in window**). Each filter shows as a chip; **Clear all** removes them. Click the unit.
3. The top of the asset detail lists every dispatch blocker and its direct fix action (**Record inspection**, **Go to work order**, **Open work order**, **View work orders**, **View permits**, or **Change status**). Review the **Latest field DVIR** and **Walkaround Photos**.
4. Under **Maintenance**, click **Open maintenance work order**. Describe the defect and whether it blocks dispatch, then submit. Opening a work order moves the asset to `under_maintenance` (`FR-AST-004`).
5. Once repaired, click **Record repair**, fill in **Work performed** and **Parts used**, and click **Record repair completion**.
6. Under **Inspections**, click **Record workshop inspection**. Choose **Post-repair verification** (`post_repair`, one of the three workshop types exposed in the web UI alongside `maintenance` and `safety`) and the result. The checklist starts unticked: tick each item you checked and found OK, and the row that confirms the defect on the work order is fixed. If an item is not fitted, tick it and say so in **Findings**. **Passed** is saved only when every item is ticked; otherwise choose **Failed** or **Conditional** (`BR-AST-004`, `BR-AST-005`).
7. Back in **Maintenance**, click **Release to service…**, enter the work performed and click **Release to service** (without a passing post-repair verification, choose **Release by managerial override…**, read the open defect and repair status it names, and give a reason; if no repair was done, write "No repair done" under **Work performed**). The asset becomes dispatchable only when no blocking work orders remain and permits/PM are valid.

### A8b. Check a crane before assigning it (Fleet → Cranes & equipment)

Cranes and heavy equipment share the **Fleet** screen with trucks and vehicles ([Module 4](../srs/m4-crane-equipment.md)).

1. In the sidebar, click **Fleet**, then switch to the **Cranes & equipment** tab (or use **Filter** → **Mobile cranes**, **Tower cranes**, or **Heavy equipment**).
2. Click the unit to inspect its current operation, weekly utilization (`FR-AST-006`), profile, and reference specifications. Lift load-chart engineering is retired (`FR-CEQ-010`).
3. Open **Permits**. Lifting assets (`crane`, `mobile_crane`, `tower_crane`) require a valid **Load test cert** alongside required registration/insurance/emission permits (`BR-AST-020`, `BR-CEQ-002`). Click **Upload** or **Renew** on any missing or expiring row to attach the document and validity dates.
4. Resolve any open inspection or maintenance blockers as in [A8](#a8-fix-a-blocked-asset-fleet), then assign the crane in [A5](#a5-assign-people-and-equipment-then-activate).

### A9. Respond to an emergency (SOS)

SOS is gated by `SOS_ENABLED`. Follow the [SOS runbook](../runbooks/field-emergency-sos.md) before relying on it in production.

1. Click the pinned crimson **Active SOS** top strip (or press `Alt+S`, or open **SOS incidents** in the sidebar).
2. Select the incident and click **Acknowledge emergency** (must occur before the 180-second deadline to stop auto-escalation to company emergency contacts).
3. Call the Operator and coordinate help using the location and dispatch context.
4. Once resolved, select an **Outcome code** (**Worker safe**, **Medical assistance**, **Emergency services contacted**, **Asset secured**, or **Other outcome**), write a **Closure note**, and click **Resolve emergency** — or click **Record false alarm** with a reason if triggered in error.

### A10. Review fuel requests (Petron Fuel PO)

1. In the sidebar, click **Fuel**. The surface has three tabs: **Requests**, **Fuel logs**, and **Weekly summary**. Server-side stage chips and filters (including `active_po`, `expired_po`, and `cancelled`) cover every permitted record.
2. On **Requests**, select a pending request to open its docked detail panel.
3. Click **Approve & release** (for managers holding `fuel.forward`, `fuel.approve`, and `fuel.verify`, this atomically forwards, approves, and verifies in one step per `BR-FUL-012`), or click **Reject…** and provide a mandatory rejection reason. You cannot decide a request you submitted yourself (`BR-FUL-014`).
4. In the **Approve & release fuel** dialog:
   - Choose **Fuel source**: **Petron PO** (`petron_partner`, default for road units), **On-site bowser / yard** (`on_site_bowser`, default for stationary/site rigs), or **Other retail station** (`other_retail`, requires a mandatory justification note).
   - Pick the authorized Petron branch or bowser (or enter custom text), optional **External PO number**, and **PO validity** (default 48h, configurable 4–168h).
   - Click **Approve & release**. Releasing a Petron PO generates a unique, immutable monotonic PO number (`FPO-YYYY-NNNN`) and sends the Operator a **Ready to refuel** notification with an offline digital PO pass.
5. While a released request is `verified` with zero logs, managers can use mid-flight PO controls in the detail panel:
   - **Print PO slip** — opens the no-PII printable mPDF PO slip (displays an `EXPIRED` banner if past `po_expires_at`).
   - **Extend expiry…** — extends `po_expires_at` on the same Petron branch while keeping the same `FPO-YYYY-NNNN` PO number.
   - **Reissue / change station…** — atomically cancels the old request (voiding its PO number) and creates a linked replacement with a new PO number.
   - **Record refuel (office proxy)…** — Operations Manager fallback (`fuel.record_proxy`, requires a mandatory `proxy_reason`, cannot self-log) when the Operator cannot log from the phone (`BR-FUL-023`).
   - **Cancel request…** — permanently voids the PO number and prevents logging or slip printing.
6. Open **Fuel logs** to inspect logged refills, ≥15% quantity/burn-rate anomalies (`BR-FUL-032`), soft PO/station/receipt anomaly flags (`BR-FUL-033`), and non-bowser missing-receipt exceptions (**Receipt review** → **Mark exception reviewed**; neither the requester nor the recorder may review their own log).
7. Open **Weekly summary** (also available under **Reports → Fuel summary**) to inspect priced vs unpriced litres, average price per litre, Petron compliance %, anomaly counts, and proxy logs, or export it as CSV or PDF.

### A11. Check the completion record & reports

The Operator completes the job in the field app; completion records have no approval step (`BR-REC-001`).

1. Open the dispatch to inspect its **Completion record** panel (ending meter, client sign-off or no-client reason, files, and work summary).
2. To browse all records, click **Reports** in the sidebar and choose **Completion records** (under **Dispatch**). Reports opens on **Overview**, one line per module; the period control above every report defaults to this week and lists also offer **All dates**. Search or select a row to open its docked detail panel.
3. Check elapsed time, ending meter, sign-off, work summary, delays, linked inspections/fuel, and attached files.
4. For exports, use **PDF** / **CSV** on an individual record, or **Export report** on any report: check the size, choose **Prepare file**, then download it from the message or from **Reports → Generated files**.
5. In **Dispatch**, open the **History** tab to confirm completed or cancelled job outcomes.

### A12. Finish the day

1. Click the header bell icon to review unread notifications (or **View all notifications**).
2. Click your profile menu at the bottom left of the sidebar (`SidebarAccount`) to switch Light/Dark/System theme, open **My account** (`/account`), or click **Sign out**.

---

## Part B: Operator (native Android field app)

### B1. Sign in

1. Open the field app (`packages/field-mobile`).
2. Type your **Username** and **Password**, then tap **Sign in**.
3. If **Device Verification** appears, type the 6-digit email code and tap **Verify and Sign In** (or **Resend code**).
4. You land on **Home** with its operational tiles: **Dispatch**, **Fuel**, **Hours of Service**, **Vehicle Inspection**, **Documents**, **Machine Profile**, and **Rental Handover**.

### B2. Respond to a new job

1. Tap the **Dispatch** tile (or open the assignment card on **Home**).
2. Open the **Respond** tab and inspect the site, schedule, assigned equipment, and notes.
3. Either:
   - Tap **Accept**. Your assignment is confirmed while job status stays `dispatched` and location sharing stays **off**.
   - Tap **Decline**, choose a mandatory reason (or **Other** with details), and confirm **Decline**. The assignment closes and notifies the Operations Manager to reassign.

### B3. Start your shift (DOLE-OSHC HoS)

There is no separate clock-in button: your shift begins with the first duty status you record.

1. Tap the **Hours of Service** tile.
2. Choose your starting duty status (for example `driving`, `operating`, or `standby`), add optional remarks, certify, and confirm.
3. Starting a shift does **not** start GPS location sharing. You receive a warning at **9.0 hours** of operating + driving time and are locked from switching to `operating` or `driving` at the **10.0-hour** DOLE-OSHC hard cap (`BR-HOS-002`).

### B4. Link the unit (start location sharing)

Do this when you are physically at your assigned machine (which may still be at the depot — not the same as arriving at the jobsite).

1. On **Home**, tap **I'm at [unit] — start unit**.
2. Read the confirmation prompt and tap **Start unit** (or **Cancel** if you are not at the machine yet).
3. Your phone is now linked to the unit and shares GPS coordinates for that unit only.

### B5. Do the pre-trip inspection (DVIR)

The server refuses **Start transit** until a signed, defect-free pre-trip DVIR for this job is on record (`BR-DVR-001`).

1. On **Home** (or **Machine Profile**), tap **Start pre-trip inspection**, or open the **Vehicle Inspection** tile and choose **Pre-trip**.
2. Capture optional walkaround photos (**driver side**, **front**, **passenger side**, **back**) and the optional **Cab / dashboard** photo (`cab`) (`FR-DVR-002`).
3. Enter meter readings (engine hours required; odometer optional) and review every checklist item.
4. If anything is unsafe, tap **Add defects**, pick the defect, add notes, and attach an optional defect close-up photo (`defect`). Submitting any `attention` or `critical` defect immediately triggers **SAFETY LOCKOUT** (`under_maintenance`, `BR-DVR-002`); tap **Ask for replacement** or wait on standby while dispatch reassigns.
5. Confirm the inspection declaration and tap **Submit inspection**.

### B6. Execute and complete the job

1. Open your accepted dispatch and press and hold **Start transit** until the bar fills (`en_route`). Tap **Directions** if you want to hand the site pin/address off to your phone's maps app.
2. When you reach the jobsite, press and hold **Arrived on site** (`arrived`).
3. Tap **Begin work** (`working`).
4. If delayed at any active step, tap **Report delay**, choose where you are, the delay reason, estimated impact, and target unit (or whole job), and submit to dispatch.
5. When the job is done, tap **Complete job** (`completed`).
6. In the completion screen:
   1. Enter the **Work summary** and, if available, the **Ending meter reading**.
   2. If a client representative is present, enter their name and role, capture their signature, and confirm.
   3. If no client is present, tick **No client on site to sign**, enter the mandatory reason (saved in remarks per `FR-REC-001`), and tap **Complete job**.
7. The job moves to **History** with its completion record. There is no manager approval step.

> If you see **Refresh and review**, the job changed on the server (`409` version conflict) — refresh before retrying. Actions made offline queue in SQLite and replay automatically via the sync chip (`Waiting to sync`, `Syncing`, or `Needs attention`).

### B7. Request and record fuel (Petron Fuel PO)

1. Tap the **Fuel** tile, then tap **Request fuel**.
2. Fill in **Equipment** (optional), **Job** (optional / **No job**), fuel type (**Diesel** or **Gasoline**), **Requested quantity** (litres), **Current fuel level**, **Urgency** (**Normal**, **Urgent**, or **Critical**), **Needed by**, and **Purpose**. (There is no fuel-source picker on mobile — the office assigns the source on approval per `BR-FUL-016`.)
3. Tap **Submit fuel request**.
   - Before an office decision, you can cancel via **Withdraw request** → **Confirm withdraw**.
   - If the office rejects your request, open it and tap **Revise & Resubmit** to adjust and send a new request.
4. When approved and released, the request moves to **Ready to refuel** and displays an offline-capable **Petron PO pass** (`FPO-YYYY-NNNN`, authorized station, quantity, expiry) or **On-site bowser** authorization card (`FR-FUL-031`).
5. At the pump or bowser, show the PO pass, then tap **Record refueling**:
   - Enter **Actual quantity** (litres) and **Engine hours** or **Odometer (km)**.
   - Enter **Charge slip / Invoice #**, **OR number**, or **Receipt number** (optional) and **Total cost** (optional for Petron SOA slips and on-site bowser).
   - Attach a receipt photo (**Take photo** / **Choose photo**) or pick a no-receipt reason. For an authorized **On-site bowser** request, no receipt photo is required (auto-defaults to `on_site_bowser` and skips the office receipt-review queue per `BR-FUL-022`).
   - Tap **Save refueling**. Unfinished forms auto-save to SQLite drafts.

### B8. Emergency SOS

1. Tap the floating **SOS** button available across the field app.
2. Optionally choose the emergency category, tag hazards, and add notes.
3. Press and hold **Hold to send alert** for **2 seconds** until it completes (`FR-SOS-001`). A quick tap never triggers an alert.
4. If triggered by mistake, tap **Cancel alert** within **5 seconds** to cancel it as a false alarm.
5. After sending, watch live responder status (**Alert sent** → **A manager is responding**). Use the manual call button under **Operations desk** (or manual **Call 911** if no company number is configured; Core-2 never dials emergency services automatically).
6. Tap **Done** once an Operations Manager resolves the incident.

### B9. Release unit and end your shift

1. Tap **Hours of Service**.
2. Optional: complete a post-trip DVIR via **Vehicle Inspection** if needed (post-trip DVIR is not required to complete a job per `FR-DVR-004`).
3. Tap **Release [unit] & end shift** (or **End shift & go off duty** if already unlinked). Releasing the unit immediately stops GPS location sharing (asset freshness becomes `offline` per `BR-TRK-004`).
4. To sign out, open **Profile → Settings → Sign out**.

### Other operator screens

| Tile or control | Use it to |
| --- | --- |
| **Documents** | View your own credentials, licences, and certificates. |
| **Machine Profile** | Check the assigned unit's specs, readiness, and **Start pre-trip inspection** shortcut. |
| **Rental Handover** | Record checkout or return condition evidence for rental equipment (`Save checkout evidence` / `Save return evidence`). |
| **Relief Handover** | Hand a linked unit to a relief Operator using a 4-digit PIN (`FR-ASG-042`). |
| **Pause Telemetry** / **Resume Telemetry** | Temporarily pause or resume GPS sharing during breaks. |

Operators use only the mobile app. The web workspace refuses an Operator's sign-in and ends any existing Operator web session (`EnsureWebWorkspaceRole`).

## Sources checked

- Web: [Today dashboard](../../apps/operations/resources/js/components/dashboards/today/manager-today.tsx), [Today decisions](../../apps/operations/resources/js/components/dashboards/today/today-decisions.tsx), [dispatch desk](../../apps/operations/resources/js/components/workspace/dispatch-desk/dispatch-desk.tsx), [incoming work](../../apps/operations/resources/js/components/workspace/incoming-work/incoming-work-detail.tsx), [direct dispatch](../../apps/operations/resources/js/components/workspace/direct-dispatch/direct-dispatch-view.tsx), [dispatch detail](../../apps/operations/resources/js/pages/dispatch-detail.tsx), [lifecycle controls](../../apps/operations/resources/js/components/dispatch-detail/lifecycle-controls-panel.tsx), [fleet](../../apps/operations/resources/js/components/workspace/fleet/), [fuel](../../apps/operations/resources/js/components/workspace/fuel/), [reports](../../apps/operations/resources/js/components/workspace/reports-workspace-section.tsx), [SOS](../../apps/operations/resources/js/components/sos/)
- Mobile: [login](../../packages/field-mobile/src/auth/LoginScreen.tsx), [home tiles](../../packages/field-mobile/src/screens/AssignedJobsListScreen.tsx), [unit actions](../../packages/field-mobile/src/components/home/unit-actions.tsx), [job primary actions](../../packages/field-mobile/src/components/cards/job-card/job-primary-action.tsx), [DVIR](../../packages/field-mobile/src/screens/dvir/), [Hours of Service](../../packages/field-mobile/src/screens/hos/), [fuel](../../packages/field-mobile/src/components/fuel/), [SOS hold button](../../packages/field-mobile/src/components/sos/sos-hold-button.tsx), [profile settings](../../packages/field-mobile/src/screens/profile/ProfileScreen.tsx)
