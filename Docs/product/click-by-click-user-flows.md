# Click-by-click user flows: Operations Manager and Operator

Last reviewed: 2026-10-09.

This guide shows what each role clicks in the current app, one step at a time. Button names in **bold** are the labels in the code. The Operations Manager works in the **web workspace**. The Operator works mainly in the **native field app** (`packages/field-mobile`).

These flows were written from the source code, not from a recorded browser or device session. A button appears only when the user has permission and the record is in the right state. The server checks every action again. For system rules, audit findings and return paths, see the [Operations Manager web flow](operations-manager-web-user-flow.md) and the [sidebar flows](web-sidebar-user-flows.md). Rules are in the [SRS](../srs/README.md). The button labels below are the current app's; the approved but unbuilt v2 web navigation is summarised in [Planned v2 navigation](web-sidebar-user-flows.md#planned-v2-navigation-designed-not-built).

## How the two roles work together

```mermaid
sequenceDiagram
    participant M as Operations Manager (web)
    participant S as Server
    participant O as Operator (mobile)
    O->>S: Start shift, pre-trip DVIR
    M->>S: Create draft dispatch
    M->>S: Assign operator + equipment
    M->>S: Activate dispatch
    S-->>O: Job appears under Respond
    O->>S: Accept (or Decline with reason)
    O->>S: Start Transit → Arrived On Site → Begin Work → Complete Job
    O->>S: Completion record with signature
    M->>S: Check the completion record (no approval step)
    O->>S: Post-trip DVIR, end shift
```

---

## Part A: Operations Manager (web)

### A1. Sign in

1. Open the web app. You are sent to the login page.
2. Type your **username** and **password**. Click **Sign in**.
3. If a code screen appears, type the emailed code. Click **Verify and sign in**. Click **Resend code** if it did not arrive.
4. If asked to verify your email, follow the verification screen.
5. You land on **Operation Dashboard**.

### A2. Check the dashboard first

1. At the top, look for the red **Active emergency response** banner. If present, go to [A9 SOS](#a9-respond-to-an-emergency-sos) now.
2. Read the **Manager action & exception queue**. Use the filter chips (**All**, **Emergency SOS**, **Blocked unit**, **Approval**, **Fuel request**, **Fuel anomaly**).
3. Click an item to handle it:
   - **Approval** → **Review approval** opens the dispatch. Only reassignments after activation can still need approval; see [A6](#a6-approve-or-reject-a-reassignment).
   - **Blocked unit** → opens **Fleet & Equipment**. Go to [A8](#a8-fix-a-blocked-asset-fleet--equipment).
   - **Fuel request** or **Fuel anomaly** → opens **Fuel Management**. Go to [A10](#a10-review-fuel-requests).
4. Check today's schedule panel. Filter by source (**All**, **Service**, **Rental**, **Manual intake**). Click a job to open it.

> The queue shows loaded records only (finding A1). An empty queue does not prove that no approvals, fuel requests or blocked assets remain.

### A3. Create a dispatch from incoming work

1. In the sidebar, click **Dispatch workspace**.
2. Click the **Incoming work** tab.
3. Pick the type of work:
   - **Service request:** Click a request under **Service demand awaiting dispatch**. Click **Review**. Click **Check for duplicates**. Set **Dispatch start**, **Dispatch end** and **Priority** (**Routine**, **Priority** or **Emergency**). Click **Create draft dispatch**.
   - **Rental delivery:** Click a reservation marked **Reservation confirmed**. Check the **Delivery location**. Click **Create rental dispatch**.
4. The new dispatch opens as a draft. Continue with [A5](#a5-assign-people-and-equipment-then-activate).

### A4. Create a direct dispatch (no Core 1 record)

Use this only when there is no service request or rental.

1. In **Dispatch workspace**, click **New dispatch**, then **Direct intake**.
2. Fill in **Client**, **Dispatch title**, **Job site**, **Work type**, **Scheduled start**, **Scheduled end** and priority.
3. Under requirements, click **Select recommended** or **Add requirement** for equipment and crew.
4. Check the **Draft summary**. Fix anything under **Missing required fields**.
5. Click **Create draft dispatch**.

### A5. Assign people and equipment, then activate

1. Open the dispatch from **Schedule** (click the row, then **Open dispatch** in the panel beside the list) or from the dashboard.
2. Read the three readiness checks at the top: **Crew**, **Equipment** and **Before activation**. Each says what is missing and links to where you fix it. **Schedule and requirements** (collapsed, below the lists) has the site, window and recorded requirements.
3. Choose the crew and equipment in the lists on the page:
   1. Under **People**, filter with **Crane operators** or **Drivers**, or turn on **Show eligible only**. Tick an operator marked **Can assign**.
   2. Under **Equipment**, filter by type. Tick a unit marked **Can assign**. An orange **Can assign** means a check is still open before activation, for example an inspection.
   3. People and units that can't be assigned are grouped under **N can't be assigned**, with each reason written out.
4. The **Assignment summary** on the right tags your choices **Selected** and what is already on the job **Saved**. Click **Save assignment**. Saving checks availability again and creates no approval request, whatever the priority.
5. Click **Activate dispatch**. If it is disabled, the summary names what is still missing, and a fix link opens the asset in **Fleet & Equipment** when an asset check is open.
   - **This dispatch changed. Refresh before activating.**: someone else changed the job. Click **Refresh**, review, then try again.
6. On a phone the same single action sits in the bar at the bottom of the screen.
7. The job moves to the operator's **Respond** tab on the mobile app.

### A6. Approve or reject a reassignment

Dispatches no longer need approval. An approval request now appears only when someone without the override permission replaces crew or equipment after activation. Operations Managers and System Administrators hold that permission, so with the standard roles this list stays empty. They can also decide their own requests.

1. In **Dispatch workspace**, open **Needs attention** and find the approval.
2. Read the requester, schedule, site and resource changes.
3. Approve, or reject with a reason.

### A7. Watch the job in the field

1. In **Dispatch workspace**, click the **In progress** tab and click the job.
2. Read **Recorded progress**, **Execution issues** (delay reports) and **Shared location**. Capture and receipt times are shown separately.
3. If the operator declined or cannot continue, open the dispatch and click **Replace operator**, **Replace driver** or **Replace equipment**. Choose the replacement, fill in **Reassignment reason / notes**, and click **Review replacement**.
4. To stop a job, open **Administrative actions**. Click **Cancel dispatch**, give a reason, and click **Confirm cancellation**.

### A8. Fix a blocked asset (Fleet & Equipment)

1. In the sidebar, click **Fleet & Equipment**.
2. The list opens first; **Show map** switches to the map. Narrow the list with **Needs attention** or **Missing permits**, the **Exceptions** menu (**Lockouts**, **Blocking orders**, **Permit expired**, **Stale GPS**), or search. Click the unit.
3. The top of the detail names each reason it cannot be dispatched, with its fix: **Record inspection**, **View work orders**, **View permits** or **Change status**. Review the **Latest field DVIR** and **Walkaround Photos**.
4. Under maintenance, click **Open maintenance work order**. Describe the issue and whether it blocks dispatch. Click **Create work order**.
5. After the repair, click **Record repair**. Fill in **Work performed** and **Parts used**. Click **Record repair completion**.
6. Under inspections, click **Record workshop inspection**. Choose the post-repair inspection type and **Passed**. Click **Save inspection record**.
7. Back in maintenance, click **Release work order**, then **Confirm release**. The asset becomes dispatchable only when no blocking work remains.

### A8b. Check a crane before assigning it (Crane & Equipment)

Cranes and heavy equipment share the **Fleet & Equipment** screen with trucks; there is no separate crane page. The rules are in [Module 4](../srs/m4-crane-equipment.md).

1. In the sidebar, click **Fleet & Equipment**.
2. Click **Filter** and choose **Mobile cranes**, **Tower cranes** or **Heavy equipment**. Only categories that have assets are listed. To see only usable units, choose **Ready for dispatch** instead.
3. Click the crane. The detail shows the current operation, the asset profile and **Specifications & references**, such as maximum load, boom length, maximum radius and maximum load moment. These figures are for reference; the app does not check a lift against them ([FR-CEQ-010](../srs/m4-crane-equipment.md)).
4. Click **Permits**. A lifting asset needs a valid **Load test cert** as well as its other permits. If it is missing or expiring, click **Upload** or **Renew** on that row, attach the file and dates, and click **Upload Document**. To add any other document, click **Add Document**.
5. Click **Readiness** and **Inspections**. Fix anything that blocks dispatch the same way as in [A8](#a8-fix-a-blocked-asset-fleet--equipment).
6. When the crane is ready, assign it to the job as in [A5](#a5-assign-people-and-equipment-then-activate). In the field, the Operator does the pre-trip DVIR on the crane ([B5](#b5-do-the-pre-trip-inspection-dvir)) and can open **Machine Profile** to see its specs.

The tower crane shift log and pre-lift checklists are not on any screen yet ([FR-CEQ-011, FR-CEQ-012](../srs/m4-crane-equipment.md)).

### A9. Respond to an emergency (SOS)

SOS is behind `SOS_ENABLED`. Follow the [SOS runbook](../runbooks/field-emergency-sos.md) before relying on it.

1. Click **Open emergency queue** on the red banner.
2. Click the incident. Click **Acknowledge emergency**.
3. Call the worker and coordinate help using the location and contact details.
4. When it is over, pick an **Outcome code** (**Worker safe**, **Medical assistance**, **Emergency services contacted**, **Asset secured** or **Other outcome**). Write a **Closure note**. Click **Resolve emergency**.
   - If it was not real, click **Record false alarm** and give a reason.
5. Click **Return to Operations Overview**.

### A10. Review fuel requests

1. In the sidebar, click **Fuel Management**. The **Requests** tab opens with one chip per stage, such as **Pending review (2)**. The counts cover every request, not only the loaded page.
2. Click **Pending review**, then click a request row. Its detail opens beside the list; on a phone it replaces the list, with **Back to results**.
3. Click **Approve request**, or type a **Note for the requester** and click **Reject request**. A rejection needs the note. You cannot decide a request you made yourself.
4. When a request is **Approved**, open it and click **Verify allocation**. The operator then refuels and logs it in the field app.
5. Open **Fuel logs**. Click **Receipt review**, open the log, and click **Mark exception reviewed**.
6. Open **Consumption** to compare burn rates with each unit's baseline. Click **Anomalies** to see only flagged logs. If a unit has no baseline or earlier meter reading, the tab says there is not enough data yet.

### A11. Check the completion record

The operator completes the job in the field app; there is nothing to approve.

1. Open the dispatch. Its **Completion record** panel shows the ending meter, client sign-off, files and the work done. If the job is completed without one, the panel says so.
2. To see every record, click **Completion records** in the sidebar and search by job, title, crew or text. Click a row to open it beside the list; on a phone it replaces the list, with **Back to results**.
3. Check the elapsed time, ending meter, site check-in, sign-off, work summary, delays, linked inspections and fuel, and files. If it says **No client sign-off recorded**, check the paper ticket or delivery slip.
4. For one record, use the **PDF** or **CSV** link at the bottom of its detail. For many, click **Export records** in the toolbar.
5. In **Dispatch workspace**, click the **History** tab to confirm the job is completed.

### A12. Finish the day

1. Click the bell icon to read any remaining notifications.
2. Open the account menu. Click **Sign out**.

---

## Part B: Operator (mobile field app)

### B1. Sign in

1. Open the field app.
2. Type your **Username** and **Password**. Tap **Sign in**.
3. If **Device Verification** appears, type the code. Tap **Verify and Sign In**. Tap **Resend code** if needed.
4. You land on the **Home** screen with its tiles: **Dispatch**, **Fuel**, **Hours of Service**, **Vehicle Inspection**, **Documents**, **Machine Profile** and **Rental Handover**.

### B2. Respond to a new job

1. Tap the **Dispatch** tile, or **View dispatch orders** on the assignment card.
2. Open the **Respond (n)** tab.
3. Read the job: site, schedule, equipment and contact.
4. Either:
   - Tap **Accept**. The job moves to **Scheduled**. Location sharing stays off.
   - Tap **Decline**, choose a reason (or **Other** with details), and tap **Decline**. Tap **Keep assignment** to go back. A declined job returns to the manager.

### B3. Start your shift

There is no separate clock-in button: the shift starts with the first duty status you choose.

1. Tap the **Hours of Service** tile.
2. Under **CHANGE DUTY STATUS**, tap the status you are starting (for example operating, driving or standby).
3. Add any remarks, tick the certification, and tap **Change to …**.
4. Go back to **Home**. Starting a shift does not share your location.

### B4. Start the unit

Do this when you are standing at your assigned machine, which may still be at the depot. It is not the same as arriving at the jobsite (B6).

1. On **Home**, tap **I'm at [unit] — start unit**.
2. Read **Start [unit]?**, then tap **Start unit**. Tap **Cancel** if you are not at the machine yet.
3. Your phone is now linked to the unit, and its location is shared for that unit only. The vehicle card shows **Pre-Trip Due**.

### B5. Do the pre-trip inspection (DVIR)

The server refuses **Start Transit** until a passing pre-trip DVIR for this job is on record.

1. On **Home**, tap **Start Pre-Trip DVIR Inspection**, or tap the **Vehicle Inspection** tile.
2. Confirm the assigned unit. Under **Choose inspection type**, pick pre-trip.
3. Take the walkaround photos if you can: **driver side**, **front**, **passenger side** and **back**. They are optional ([FR-DVR-002](../srs/m3-fleet.md)).
4. Enter the meter readings (engine hours is required, the odometer is optional) and go through each check item.
5. If something is wrong, tap **Add defects**, pick the defect and add a photo and description. A defect locks the unit. You will see **SAFETY LOCKOUT**. Tap **Ask for replacement** or **Standby / Await Dispatch** and wait for the manager.
6. Read **CONFIRM INSPECTION** and tick it. Tap **Submit inspection**. Until everything required is filled in, the footer lists what is **Still needed**.
7. When you see **Saved · Back to …**, tap it to return.

### B6. Do the job

1. Open the **Scheduled** tab and find the job.
2. **Press and hold** **Start Transit** until the bar fills. The job moves to **Active** (en route).
3. When you reach the jobsite, **press and hold** **Arrived On Site**.
4. Tap **Begin Work**.
5. If you are held up at any point, tap **Report Delay**. Answer **Where are you?** (**Driving** or **On site**), pick the reason and how late you'll be, choose a unit or **Whole job**, and tap **Report to Dispatch**.
6. When the work is finished, tap **Complete Job**.
7. In the signature screen:
   1. Type the **Work summary** and, if you have it, the **Ending meter reading**.
   2. If a client representative is there: type their full name and role, have them sign (use undo or clear if needed), and tap **Sign & Complete Job**.
   3. If no client is on site: tick **No client on site to sign**, type why, and tap **Complete Job**. The reason is saved with the record ([FR-REC-001](../srs/shared-services.md)).
8. The job moves to **History** with its completion record. There is no review step; if something in the record is wrong, tell the manager.

> If you see **Refresh and review**, the job changed on the server. Refresh and check it before tapping again. Actions made offline are saved first and sent when you reconnect. The status pill shows **Waiting to sync**, **Syncing** or **Needs attention**.

### B7. Request and record fuel

1. Tap the **Fuel** tile.
2. Tap **Request fuel**.
3. Choose **Equipment**, the job (or **No job**), fuel type (**Diesel** or **Gasoline**), **Current fuel level**, **Urgency** (**Normal**, **Urgent** or **Critical**), **Needed by** and **Purpose**.
4. Tap **Submit fuel request**. It shows **Waiting to sync**, then **Submitted**.
5. Wait for the office. When it says **Ready to refuel**, open it and tap **Record refueling**.
6. Enter litres received, **Engine hours** or **Odometer**, **Total cost** and station.
7. Tap **Take photo** to capture the receipt. If there is no receipt, choose a reason instead.
8. Tap **Save refueling**.
9. To cancel a request before a decision, tap **Withdraw request**, then **Confirm withdraw**.

### B8. Emergency SOS

1. Tap the floating **SOS** button, which is on every screen. The Emergency SOS sheet opens.
2. Choose the emergency type and add hazards and notes if you can. All of these are optional.
3. Press and hold **HOLD 2 SECONDS TO BROADCAST** until it fills. A quick tap does not send. The alert goes out as soon as the hold completes.
4. If it was a mistake, tap **Cancel alert** within 5 seconds. The alert is cancelled as a false alarm.
5. You can still add details after it sends. Pick the type, tag hazards or type notes, then tap **Send update**.
6. Watch the status, for example **Alert sent**, then **A manager is responding**. Use the call button under **Operations desk** to phone the desk, or **Call 911** when no company number is set up; Core-2 never calls anyone for you. If the signal is weak, the alert is saved on the phone and sent when possible.
7. Tap **Done** when an operations manager resolves it.

### B9. End your shift

1. Tap **Hours of Service**.
2. If the button says **Do post-trip inspection**, tap it. Complete the **Post-Trip DVIR** the same way as B5.
3. Back in **Hours of Service**, tap **Release [unit] & end shift** or **End shift & go off duty**.
4. At 9.0 hours of operating plus driving you get a warning. At 10.0 hours you can no longer switch to Operating or Driving this shift; Standby, Break and Off Duty stay available ([BR-HOS-002](../srs/m2-assignment.md)).
5. To sign out, tap **Profile**, then **Sign Out**.

### Other operator screens

| Tile or button | Use it to |
| --- | --- |
| **Documents** | View your permits and certificates. |
| **Machine Profile** | Check the assigned unit's specs and readiness. |
| **Rental Handover** | Record the condition evidence when rental equipment goes out (**Save checkout evidence**) or comes back (**Save return evidence**). The office does the rental checkout and return itself. |
| **Relief Handover** | Hand the unit to a relief crew during a shift. |
| **Pause Telemetry** / **Resume Telemetry** | Stop or restart location sharing. |

Operators use only the mobile app. The web app refuses an Operator's sign-in and tells them to use the field app (`EnsureWebWorkspaceRole`).

## Sources checked

- Web: [dashboard action queue](../../apps/operations/resources/js/components/dashboards/manager/manager-action-queue.tsx), [dispatch desk](../../apps/operations/resources/js/components/workspace/dispatch-desk/dispatch-desk.tsx), [incoming work](../../apps/operations/resources/js/components/workspace/live-dispatch-intake.tsx), [dispatch detail](../../apps/operations/resources/js/pages/dispatch-detail.tsx) and its [components](../../apps/operations/resources/js/components/dispatch-detail/), [fleet](../../apps/operations/resources/js/components/workspace/fleet/), [fuel](../../apps/operations/resources/js/components/workspace/fuel/), [job reports](../../apps/operations/resources/js/components/workspace/reports-workspace-section.tsx), [SOS](../../apps/operations/resources/js/components/sos/)
- Mobile: [login](../../packages/field-mobile/src/auth/LoginScreen.tsx), [home tiles](../../packages/field-mobile/src/screens/AssignedJobsListScreen.tsx), [dispatch orders](../../packages/field-mobile/src/screens/DispatchOrdersScreen.tsx), [job card actions](../../packages/field-mobile/src/components/cards/job-card/job-card-actions.tsx), [DVIR](../../packages/field-mobile/src/screens/dvir/), [Hours of Service](../../packages/field-mobile/src/screens/hos/), [fuel](../../packages/field-mobile/src/components/fuel/), [SOS](../../packages/field-mobile/src/components/sos/)
