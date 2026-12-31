# Operations Manager web user flow

Last reviewed: 2026-12-22.

This maps the **current routed Operations workspace** for an account with the standard Operations Manager role. It covers the whole manager web journey, from sign-in and daily triage through dispatch closeout. Sections appear according to server permissions; account administration and audit history belong to other permissions. Core 1 owns commercial service, rental, and project transactions. Core 2 owns operational intake, resource coverage, assignment, safety, execution, and reporting.

The routed web workspace now implements **Web v3** navigation and design, specified in [Design.md](../design/Design.md) and mapped across both office roles in [web-sidebar-user-flows.md](web-sidebar-user-flows.md). The opening flow below reflects current Web v3 navigation labels; the historical October 2026 static audit sections further down preserve their original baseline findings (see [web-sidebar-user-flows.md](web-sidebar-user-flows.md) for current cross-section link status).

## Whole-web journey

```mermaid
flowchart TD
    A[Open web app] --> B{Authenticated, active, verified?}
    B -- No --> C[Login, challenge or recovery, email verification]
    C --> B
    B -- Yes --> D[Today]
    D --> E{What needs attention?}
    E -->|Incoming work or schedule gap| F[Dispatch]
    E -->|Unsafe or unavailable asset| G[Fleet]
    E -->|Fuel decision or exception| H[Fuel]
    E -->|Emergency| I[SOS incidents]
    E -->|Completion record| J["Reports → Completion records"]
    E -->|Notification| K[Notifications]
    F --> L[Prepare and activate dispatch]
    G --> L
    L --> M[Monitor field execution]
    M --> N[Check completion record and recorded outcome]
    N --> O[Dispatch History]
    H --> D
    I --> D
    J --> D
    K --> D
    O --> D
```

**Today** is the daily decision hub. Its decision stream prioritizes unresolved SOS incidents, dispatch-blocking assets, pending approvals, and fuel decisions. The schedule and readiness summaries link into the relevant workspace. The manager can enter any permitted section directly from navigation without following the Today sequence. The historical October 2026 audit below notes bounded workspace snapshot limits to keep in mind when reading counts.

## Section map and manager decisions

| Web surface | Manager's question | Main path and outcome |
| --- | --- | --- |
| **Today** | What needs action now, and what is scheduled today? | Inspect the Next decision hero, Also waiting list, Today's dispatches agenda, and Fleet readiness; open the relevant record. |
| **Dispatch → Incoming** | Which service request or reserved rental delivery needs operational dispatch? | Review the source record; convert an eligible handoff, or use **New direct dispatch** for work without an upstream record. Unmatched handoffs need review. |
| **Dispatch → Schedule** | Which jobs and resources cover the selected day or period? | Search/filter jobs; inspect schedule (`List \| Day \| Week \| Month`), requirements, conflicts and saved assignments; select a job. Use **Assign → Coverage plans** for phases, equipment reservations, crew shifts and linked dispatches. |
| **Selected dispatch → Prepare** | Are qualified people and safe assets assigned? | Set schedule and requirements; stage personnel and assets; inspect eligibility; save assignments; resolve overlaps, maintenance, inspection, credential and coverage blockers. Staged choices are not saved readiness. |
| **Selected dispatch → Activation** | May this job start now? | Recheck the authoritative readiness state, then activate. No approval is needed for any priority. A stale version requires refresh and review. |
| **Dispatch → In progress** | What has the field actually recorded? | Monitor status events, reports, assignments and authorized shared location, with capture and receipt times. Respond to rejection, delay, safety issue or resource change through the permitted controls. |
| **Dispatch → History** | What was the recorded outcome? | Search and page through completed or cancelled dispatches and inspect their outcome. |
| **Fleet** | Is each vehicle or machine dispatchable? | Server-paginated asset list (50/page) with availability window filters (`asset_free_from`/`asset_free_until`), URL-persisted `?asset=<id>` selection (`selectedAsset` past page 1), DVIR/inspection/maintenance/`'preventive_maintenance'` blockers, **Force-release unit link…** ([FR-ASG-041](../srs/m2-assignment.md)), and Live tracking. Return an asset to service only after clearance ([BR-AST-002](../srs/m3-fleet.md)). |
| **Fuel** | Which requests and fuel records need a decision? | **Requests**, **Fuel logs** (defaulting to `fuel_status=logged`), and **Weekly summary** tabs, one **Export** button (past files are under **Reports → Generated files**) and `?inline=1` receipt previews. **Weekly summary** shows one Monday–Sunday week of logged refuels against the week before, the units and refuels over the expected rate or over the requested litres, and fuel by unit. Stage chips (including `active_po`, `expired_po`, `cancelled`), `fuel_source` filters, search and pages are applied by the server. Pick a row to open it beside the list for **Approve & release**, **Reject…**, PO controls, **Record refuel (office proxy)…**, **Cancel request…**, receipt-exception review, and **Anomaly review** ([FR-FUL-021](../srs/m5-fuel.md)), enforcing separation of duties (`BR-FUL-014`). |
| **SOS top strip and SOS incidents** | Is a field worker in immediate danger? | When enabled, acknowledge an incident, coordinate response, and resolve or cancel it with an audited outcome. Unacknowledged incidents escalate to company contacts at the configured deadline. |
| **Reports → Completion records / Hours** | Is the crew's record complete, and are any shifts stuck open? | One completion record per job, saved when the crew completes it (no approval). **Hours** shows live open duty-log minutes against the 9h/10h cap and lets authorised office users **force-close** abandoned open shifts without forging certification ([FR-HOS-007](../srs/m2-assignment.md)). **Export report** prepares a file of the open report; **Reports → Generated files** lists them (fuel files included). |
| **Notifications and account settings** | What changed, and is my account secure? | Open a notification's related work; manage profile, password, two-step sign-in, sessions and trusted devices from account settings; sign out. |

## Primary dispatch path

```mermaid
flowchart LR
    A[Incoming service / rental handoff or New direct dispatch] --> B[Draft dispatch]
    B --> C[Schedule and typed requirements]
    C --> D[Assign eligible crew and safe assets]
    D --> E{Conflicts or safety blockers?}
    E -- Yes --> F[Resolve blocker in Fleet / Assign or revise]
    F --> D
    E -- No --> I[Server readiness, safety and version check]
    I -- Stale or blocked --> F
    I -- Ready --> J["Activate directly (all priorities — no approval gate)"]
    J --> K[Operator accepts or declines]
    K -- Declines --> F
    K -- Accepts --> L["Start shift + unit link + pre-trip DVIR → en_route → arrived → working → completed"]
    L --> M["Manager monitors & checks completion record (no approval step)"]
    M --> N[Dispatch History and Reports]
```

Field status progression, DVIR walkaround, HoS duty logging, refueling and SOS initiation happen in the field client. The manager web app supervises the recorded work and handles office decisions; it does not substitute an office click for field evidence. Office users can force-close abandoned open shifts ([FR-HOS-007](../srs/m2-assignment.md)) and execute web rental checkout, return, and cancel controls (`RentalCommercialControlBox` and Incoming, [FR-RNT-001](../srs/shared-services.md)); Core 1 receiving integration and a standalone Rental screen remain pending.

## Cross-cutting branches and recovery

- **Project coverage:** In **Assign → Coverage plans**, record the Core 1 project reference, phases, equipment and shifts; confirm the baseline; fill missing crew; open each linked dispatch. A change to a confirmed phase or allocation returns the baseline to draft; confirm it again and reconfirm crews.
- **Asset safety:** A critical defect or blocking maintenance prevents assignment or activation. Follow inspection → maintenance → repair → passing post-repair inspection → release before treating the asset as ready.
- **Priority and emergency dispatch:** No approval step. They activate through the same checks as routine work.
- **Stale, failed or incomplete data:** Refresh and review a changed job version. Dispatch search and calendar show the scope of totals and loaded pages; a failed search identifies when only a limited snapshot is visible. Missing location or report evidence remains explicitly unrecorded.
- **SOS release boundary:** The responder flow is implemented behind `SOS_ENABLED=false`; production use requires the enablement checks in the [SOS runbook](../runbooks/field-emergency-sos.md).
- **AI assistance:** A selected dispatch may offer advisory resource options when enabled. The manager still confirms any assignment in the normal picker. The standard manager role does not receive the GPT governance section.

## A manager's day, end to end

1. **Sign in.** Complete login and any required verification or two-step challenge. Arrive at **Today**; if the account is inactive or has no capabilities, resolve access through an administrator rather than attempting operational work.
2. **Triage emergencies first.** Check the persistent SOS top strip and **Today** decision stream. If an SOS incident is present and SOS is enabled, acknowledge it and open **SOS incidents**. Confirm the worker, dispatch, asset, received time and escalation deadline; record the outcome after coordination.
3. **Clear safety blockers.** Open a blocked unit from the queue, find it in **Fleet**, inspect the DVIR/inspection and maintenance history, and arrange repair or a different eligible asset. Do not infer that a missing item in the queue means all assets are safe.
4. **Handle remaining approvals.** Normal dispatch activation never opens an approval (`BR-DSP-032`). Only a post-activation reassignment by an actor without `assignments.override` opens a `reassignment_override` approval (standard Operations Managers and System Administrators hold `assignments.override`, so this stays empty in normal operation). If one is queued at `/?view=approvals`, review its requester, job, schedule, site, and resource delta, then approve or reject with a reason (`ApprovalRequestPolicy` blocks non-manager/non-admin self-approval while allowing Operations Managers and System Administrators to decide).
5. **Review fuel work.** Open **Fuel**, select the referenced request, and run single-step **Approve & release** or **Reject…** with a reason, or use **Extend expiry…**, **Reissue / change station…**, **Cancel request…**, or **Record refuel (office proxy)…** when needed. Review **Fuel logs** (default `fuel_status=logged`) for ≥15% variance/burn-rate & soft anomalies (clearing active alerts via anomaly review while retaining immutable flags per [FR-FUL-021](../srs/m5-fuel.md)), check receipt-exception reviews and `?inline=1` previews, and use **Weekly summary** to find which unit used too much and on which refuel. **Export** starts a file; past files are under **Reports → Generated files**. Self-review notices reflect strict separation of duties (`BR-FUL-014`).
6. **Take in new work.** Open **Dispatch → Incoming**, inspect the service or reserved-delivery rental source, and check possible draft matches. Convert the eligible handoff. Use **New direct dispatch** only when there is no upstream handoff; review unmatched handoffs separately.
7. **Plan coverage.** In **Dispatch → Schedule**, select the date and job. For a long-running project, use **Assign → Coverage plans** to create phases, reserve equipment, confirm the baseline and fill shifts. Return from a linked dispatch to the selected coverage context.
8. **Prepare the job.** Open the selected dispatch, review schedule and requirements, choose qualified people and safe equipment, save the assignments, then resolve any readiness blockers. If the candidate list is empty, change the schedule/resource plan or resolve the underlying credential, overlap or safety condition; do not bypass server checks.
9. **Activate.** Review the saved readiness state. Activate only after server revalidation. On a stale version or conflicting resource, refresh and review the changed job before trying again.
10. **Follow the field.** In **In progress**, open **Field execution** to inspect reported status, delays, the completion record, assigned resources and shared location timestamps. Missing or stale telemetry is not proof of arrival or a live position. Reassign or escalate through the permitted controls when the field rejects work or reports a blocker.
11. **Close the loop.** Check the job's **Completion record** (ending meter, sign-off, files) on the dispatch page or under **Reports → Completion records**, and use **History** to confirm the recorded dispatch outcome. Export operational records when needed with **Export report** on the matching report. A missing sign-off or a meter reading below the asset meter is a follow-up with the crew; it does not change the dispatch history.
12. **Finish the shift.** Review remaining notifications and account security as needed, then sign out.

## Screen-level paths and return routes

| Starting screen and trigger | Next screen or decision | How the manager gets back | What the current UI actually preserves |
| --- | --- | --- | --- |
| **Today** → **Open incident** | **SOS incidents** responder queue; acknowledge and resolve/cancel with recorded outcome | Sidebar → **Today** | SOS opens its queue; the pinned crimson SOS top strip stays visible across every page while incidents are active. |
| **Today** → **Review unit** | **Fleet**; inspect asset blockers, DVIR, and work orders | **Back** on narrow layouts, or sidebar → **Today** | Passes `asset_scope` and `asset_search` (the asset code) in the URL so the target unit is pre-filtered immediately (`today-model.ts`). |
| **Today** → **Review approval** | `/?view=approvals` queue or Dispatch detail (`return_to` preserved) | **Back to dispatch** or **Today** | Carries `return_to` origin context back to **Today** (`approvals` view handles pending reassignment approvals). |
| **Today** → **Review** (fuel request) or anomaly link | **Fuel**; open request detail, PO controls, logs, exports, or receipt/anomaly reviews | **Close request details** (desktop) or **Back to results** (phone); sidebar → **Today** | Passes `fuel_request` in the URL (`today-model.ts`). Tab, stage, search, page, and open request persist in the URL (`fuel_tab`, `fuel_status`, `fuel_search`, `fuel_page`, `fuel_request`). |
| **Today** → scheduled job reference | Direct dispatch detail (`M14`); review readiness and next operational action | **Back to dispatch** / **Today** | Job ID and `return_to` context are carried back from Today agenda links. |
| **Dispatch → Incoming** → handoff | Read-only Core 1 order review, manual duplicate reminder, then **Create draft dispatch** | Back to **Incoming** or **Schedule** | Server-paginated incoming results; **New direct dispatch** warns before discarding unsaved details. |
| **Dispatch → Schedule** → job row | Docked detail panel beside the list (readiness lines and **Open dispatch**) → full Dispatch Detail (`M14`) → **Assign crew & equipment** (`M04`) | **Back to results** on phones; **Back to dispatch** from detail | Desk URL preserves date, view, source, search, page, and selected job; list scroll and focus restoration are implemented for the desk. |
| **Assign → Coverage plans** → linked shift | Linked dispatch detail | **Return to resource coverage** | Return URL carries coverage context, phase, and timeline state. |
| **Dispatch → In progress** → job | Field execution view with status, delays, completion record, location, and resources | Return to **Dispatch** using the supplied `return_to` URL | Missing field evidence is shown as unrecorded; device capture and server receipt times are distinct. |
| **Fleet** → asset list (or the **Map** switch) → asset | Docked asset detail led by dispatch blockers (including overdue `'preventive_maintenance'`) and direct fixes, **Force-release unit link…**, then Inspections, Maintenance, Permits, DVIR, Utilization, and Trip history | **Back** on narrow layouts; **Open … details** from the map | Server-paginated (50/page); search, scope, availability window (`asset_free_from`/`asset_free_until`), list/map view (`asset_view`), and selected asset (`?asset=<id>`, including items past page 1) persist in URL parameters. |
| **Fuel** → request/log selection | Request detail beside the list, on the same tab | **Close request details** or **Back to results**; focus returns to the row | A log opens its request without leaving **Fuel logs** or **Weekly summary**. |
| **Reports → Completion records** → record selection | Completion record detail beside the list | **Close record details** (desktop) or **Back to results** (phone); focus returns to the row | Search, page, active `?report=` tab, and open record stay in the URL (`report_search`, `report_page`, `job_report`). |
| **Notifications** popover / page → alert | Destination record or section (`notificationTarget` carries record params when present in the payload) | Sidebar or browser Back | Typed record destinations open the linked dispatch, fuel request, SOS incident, or asset where supported (`FR-NTF-001`). |

## Decision, loading and error-state coverage

| Situation | Current screen behavior | Required manager response / audit judgment |
| --- | --- | --- |
| Wrong credentials, inactive account, unverified email or challenge | Authentication gates keep the user out of operational pages. | Resolve login or access before work. No operational fallback should bypass this gate. |
| No Today queue items | Shows empty decision state with authoritative server scope. | Counts reflect the server-backed workspace totals rather than silently truncating unshown items. |
| Today schedule cannot load | Schedule panel shows an error and **Retry**; other Today data remains usable. | Retry or open **Dispatch** before using schedule counts for decisions. |
| Dispatch search fails | Explicit warning says whether a last loaded page or limited initial snapshot is visible, with **Retry search**. | Do not treat the fallback list or its counts as a complete queue. This is a sound recovery pattern. |
| No eligible person or asset / safety or overlap conflict | Candidate and readiness views describe eligibility/blockers; server rejects invalid assignment/activation. | Adjust schedule, fix credentials/safety, or choose another candidate; refresh after changes. |
| Reassignment approval rejected | A reason is required; the original crew and equipment stay assigned. | Revise the reassignment or keep the current resources. |
| Dispatch version changed | Server rejects stale mutation; the detail workflow calls for refresh and review. | Re-read assignments and readiness before resubmitting. |
| No recent field location/report/status evidence | Field execution distinguishes unrecorded evidence and location capture/receipt times. | Contact the field or wait for sync; do not infer status or ETA from the planned route. |
| Completed without a record | The dispatch page says the job has no completion record. | Ask the crew for the ending meter and sign-off; the job stays completed. |
| SOS unavailable in production | SOS remains behind `SOS_ENABLED=false` pending runbook gates. | Follow the organization's external emergency procedure; the web flow cannot be relied upon until enabled and drilled. |

## UX audit findings and action order

Originally recorded as a static audit in October 2026 and reconciled against the Web v3 codebase on 2026-12-22.

| ID / priority | Finding and current Web v3 status | Manager impact | Acceptance outcome |
| --- | --- | --- | --- |
| **A1 / P1 — resolved** | Resolved: **Today** decision counts and empty states now expose their authoritative scope and route queued approvals (`/?view=approvals`), fuel requests, and blocked assets directly. | Managers no longer risk misreading a bounded snapshot as an all-clear. | Keep server totals and scope labels synchronized across Today cards. |
| **A2 / P2 — resolved** | Resolved: **Today** links pass `fuel_request` for Fuel requests and `asset_scope`, `asset_search`, and URL-persisted `?asset=<id>` (`selectedAsset` resolves records past page 1) for blocked units. | Managers land directly on the target Fuel request or Fleet asset without re-searching. | Preserve typed record params (`fuel_request`, `asset`, `asset_scope`/`asset_search`) and return context across new Today cards. |
| **A3 / P2 — resolved** | Notification targets now route to linked records (dispatch, fuel request, SOS incident, or asset) whenever the payload names one (`FR-NTF-001`, `notification-center-popover.tsx`, `notifications-workspace-section.tsx`). | Clicking an alert jumps to the referenced record rather than a generic section. | Maintain explicit fallback handling for deleted, archived, or unauthorized targets. |
| **A4 / P2 — resolved** | Resolved: Workspace section transitions (`visitSection` in `use-workspace-navigation.ts`) provide error recovery with **Retry** and safe return instead of stranding a loading placeholder. | Failed partial Inertia visits recover cleanly without losing prior usable state. | Keep retry and back recovery wired for any future section loader. |
| **A5 / P3 — resolved** | Resolved: **Today** scheduled job and approval links pass `return_to` origin context back to **Today** (including `/?view=approvals`). | Returning from a scheduled job or approval lands back on the originating Today context. | Preserve `return_to` propagation on new agenda or triage cards. |

### What is already working well

- Dispatch desk search gives explicit page scope, a stale/snapshot warning, and a retry action. Its detail URL and phone **Back to results** path preserve context cleanly.
- Approval decisions (`ApprovalRequestPolicy` / `DecideApprovalRequest`) require a decision reason, audit every decision, and block self-approval by non-manager/non-admin requesters (while permitting Operations Managers and System Administrators to decide), and Fuel (`BR-FUL-014`) strictly enforces separation of duties for all actors including managers.
- Field execution separates planned information from actual reported status and location timestamps; missing evidence is described rather than filled in.
- Fleet, Fuel, and Reports each provide URL-persisted filters/tabs/selection (including `?asset=<id>`), exports, and narrow-screen list-to-detail return controls.

### Ongoing release verification checks

1. Seed more than 50 assets and more than 100 pending fuel/approval records. Confirm dashboard counts and empty wording match server totals, and every queued item opens the correct record even past page one (`?asset=<id>`).
2. Open an asset, fuel request, dispatch, approval (`/?view=approvals`), and SOS alert from Today and notifications at desktop and phone widths. Confirm record identity, `return_to` / Back behavior, filters, scroll, and keyboard focus.
3. Force a failed partial section load, failed daily schedule fetch, failed dispatch search, stale dispatch version, and no eligible asset. Confirm the exact next action and retry path on each screen.
4. Exercise Fleet **Force-release unit link…**, Fuel anomaly review (including SoD rejection notice), web Rental checkout/return/cancel (`RentalCommercialControlBox`), and HoS force-close (`FR-HOS-007`) alongside keyboard navigation and Axe contrast/hit-target checks.

## Permission boundary

The standard Operations Manager role can work across dispatch, assignments, assets, fuel review, tracking, safety, SOS response and reports. **Users & access**, **Audit trail**, **Archived dispatches**, and **GPT AI Advisory governance** are not standard manager navigation items. Visibility is permission-scoped and every mutation is authorized again by the server.

## Sources checked

- [Current web navigation and capabilities](../../apps/operations/app/Platform/Workspace/ViewModels/OperationsWorkspaceViewModel.php)
- [Manager role permissions](../../apps/operations/database/seeders/RolePermissionSeeder.php)
- [Workspace section loading and navigation](../../apps/operations/resources/js/components/workspace/workspace-page/use-workspace-navigation.ts) and overview data limits in the [workspace controller](../../apps/operations/app/Platform/Workspace/Http/Controllers/OperationsWorkspaceController.php) and its [record lists](../../apps/operations/app/Platform/Workspace/Support/WorkspaceRecordData.php)
- [Today dashboard](../../apps/operations/resources/js/components/dashboards/today/manager-today.tsx), [Today decisions](../../apps/operations/resources/js/components/dashboards/today/today-decisions.tsx), [fleet selection](../../apps/operations/resources/js/components/workspace/fleet/surface/use-fleet-surface-view.tsx), [fuel selection](../../apps/operations/resources/js/components/workspace/fuel/surface/use-fuel-surface.tsx), and [notification destinations](../../apps/operations/resources/js/components/workspace/notification-center-popover.tsx)
- [Dispatch desk](../../apps/operations/resources/js/components/workspace/dispatch-desk/dispatch-desk.tsx), [dispatch search recovery](../../apps/operations/resources/js/components/workspace/dispatch-desk/use-dispatch-search.ts), and [detail return path](../../apps/operations/resources/js/pages/dispatch-detail.tsx)
- [Office dispatch workspace](dispatch-workspace.md) and [resource coverage](dispatch-project-planning.md)
- [Requirements (SRS)](../srs/README.md) and [SOS runbook](../runbooks/field-emergency-sos.md)
