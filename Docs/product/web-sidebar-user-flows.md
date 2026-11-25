# Whole-web sidebar and user flows

Last reviewed: 2026-10-09.

This maps the **routed** Core 2 web workspace at `/` and `/operations`, including every standard sidebar item and shared header destination for the two office roles: System Administrator and Operations Manager. Operators use only the native field app: the web refuses their sign-in and ends any existing Operator web session (`EnsureWebWorkspaceRole`). Riggers are non-software workforce crew: they have no web or mobile login journey. The separate [Operations Manager web audit](operations-manager-web-user-flow.md) gives the deeper dispatch-to-closeout journey and manager findings.

This is a code and documentation audit, not a completed browser walkthrough. The legacy read-only prototype at `resources/js/pages/operations.tsx` and the native field app are separate surfaces. Current implementation, seeded permissions, and tests take precedence over older product prose.

## Entry and navigation model

```mermaid
flowchart TD
    A[Open web app] --> B{Authenticated and active?}
    B -- No --> C[Login / recovery / two-step challenge]
    C --> B
    B -- Yes --> R{Operator?}
    R -- Yes --> S[Signed out: use the field app]
    R -- No --> D{Email verified?}
    D -- No --> E[Email verification]
    E --> D
    D -- Yes --> F[Permission-scoped Operation Dashboard]
    F --> G{Choose sidebar or shared header action}
    G --> H[Core Operations]
    G --> I[Field Governance]
    G --> J[Safety & System]
    G --> K[Notifications / active SOS]
    G --> L[My Account / theme / sign out]
    H --> F
    I --> F
    J --> F
    K --> F
```

The shell groups server-provided navigation into **Core Operations**, **Field Governance**, and **Safety & System**. Navigation changes the `view` parameter through an Inertia partial visit. The first permitted item is the default. On narrow screens the sidebar becomes a dialog with Escape, Tab containment, and focus restoration. The header holds notification access, active SOS response when permitted, refresh/freshness notices, and the account menu. A sidebar item being hidden does not replace server authorization for its actions.

## Who sees each sidebar item

The table reflects the two office roles, not custom permissions. Operators have no web sidebar. ✓ means present in the sidebar; — means absent. The legacy `rigger` role was removed on 2026-09-29 (finding W1, resolved).

| Sidebar item | Administrator | Manager | Primary destination |
| --- | :---: | :---: | --- |
| Operation Dashboard | ✓ | ✓ | Role-specific overview and next actions. |
| Dispatch workspace | ✓ | ✓ | Office dispatch desk. |
| Fleet & Equipment | ✓ | ✓ | Asset list (map on request) and detail, scoped by permissions. |
| Fuel Management | ✓ | ✓ | Office review of requests that Operators submit and record in the field app. |
| Completion records | — | ✓ | Manager reads the one completion record per job that Operators save in the field app when they complete it; there is no approval. Administrators have no Completion records item and cannot file records (`JobReportPolicy`). |
| Archived dispatches | ✓ | — | Search and inspect archived/cancelled jobs; authorized restore. |
| GPT AI Advisory | ✓ | — | Recommendation lifecycle, governance telemetry and circuit-breaker controls. |
| Users & access | ✓ | — | Account management and personnel credentials. |
| Audit trail | ✓ | — | Audit event search, detail, export, and the administrator's own audit export downloads. |

**Sidebar notes:** Notifications opens from the header. **SOS incidents** lives as an unbadged item under **Records** (`sos.view`) with live triage and web-only resolved/cancelled history (`FR-SOS-002` / `BR-SOS-006`), while active emergencies interrupt through the sticky SOS top strip for responders; the standard Administrator can view but not respond, and the Manager can respond. Tracking uses the Fleet & Equipment map (`Live tracking`), so there is no separate standard Tracking item. The approval renderer exists, but standard manager approvals are entered from the dashboard or dispatch detail rather than an Approvals sidebar item. Account settings is reached from the account menu, not the sidebar.

## v2 navigation (shell built, pages in progress)

Added 2026-11-12. The web redesign v2 is the approved target in
[Design.md](../design/Design.md#web-redesign-v2); its screens and click-through
flows are in the two Penpot "live app" files. The v2 sidebar and page header
were built on 2026-11-13: the item names, groups, the Fleet / Cranes &
equipment split, Assign (its own page with People & assets and Coverage
plans tabs), the sidebar search (it filters the sidebar's pages; record
search is still IF-UI-004, Planned), the account at the bottom and the header
SOS badge in place of the banner. The pages themselves, and everything else on
this page, still describe the current app until each v2 screen is built.

| Current sidebar item | v2 item (Manager) | v2 item (Administrator) | What changes |
| --- | --- | --- | --- |
| Operation Dashboard | Today | Today | A single "Do now" list, most urgent first, one action per row. The map moves to Live tracking. |
| Dispatch workspace | Dispatch | Dispatch | Same four sections (Incoming work, Schedule, In progress, History). The selected job opens in a panel beside the list, and List, Day, Week and Month sit in one toolbar. |
| — | Assign | — | New page: People & assets for a day, and coverage plans. Assigning crew to one job still starts from the dispatch. |
| Fleet & Equipment | Fleet, and Cranes & equipment | Fleet, and Cranes & equipment | Split by module: trucks and vehicles in Fleet, cranes and equipment in their own page. Each asset lists its blockers with the action that fixes them. With tracking access, the asset detail also shows a day's trip history. With report access, the asset overview also shows this week's utilization ([FR-AST-006](../srs/m3-fleet.md)). |
| Fuel Management | Fuel | Fuel | Requests, logs and weekly summary as tabs, with status counts and the decision beside the list. |
| Completion records | Completion records | — | Unchanged role scope. |
| Archived dispatches | — | Archived dispatches | Unchanged role scope. |
| GPT AI Advisory | — | AI advice | Renamed. Shows running state, spend, waiting proposals and decision history. |
| Users & access | — | Users & access | Accounts and Personnel credentials as tabs; a missing credential shows on the account with an Add button. |
| Audit trail | — | Audit trail | Category filters with counts, a list, and the selected event's before/after beside it. |
| (header) Notifications | Notifications page | Notifications page | Grouped by safety, dispatch and fuel; each row opens its own record rather than only the section (addresses W4). |
| (banner) SOS queue | Records → SOS incidents | Records → SOS incidents (view only) | Added under Records (`sos.view`) with live triage + resolved/cancelled history; the sticky SOS strip owns active red emergency alerts while Managers acknowledge/resolve and Administrators stay view-only. |
| Fleet map | Live tracking | Live tracking | Its own screen with the unit list beside the map, opened from Fleet and from the tracking status on Today. |

Other v2 changes: a search field at the top of the sidebar, the account at the
bottom of the sidebar instead of a top-right menu, and no stacked warning
strips. The Ctrl K command palette, the "Handled today" list and "View hours"
need SRS entries before they are built.

## Screen paths for every destination

| Start → click | Next decision and completion | Return / recovery |
| --- | --- | --- |
| **Operation Dashboard** → action card or schedule item | Administrator checks service health, users, audit, AI and operations; Manager triages SOS, blocked assets, approvals and fuel. | Use the relevant section's Back control or sidebar Dashboard. Dashboard cards can open only a broad section; linked-record gaps are documented below and in the manager audit. |
| **Dispatch workspace** → Incoming work / Schedule / In progress / History | Office role reviews Core 1 handoff or direct intake, plans and assigns resources, activates, monitors field work and reviews history. Schedule → Resource coverage handles phases and shifts. | Desk URL preserves its filters, page, selected job and date; detail uses `return_to`. Failed search has an explicit limited-snapshot warning and Retry. See [office dispatch flow](dispatch-workspace.md). |
| **Fleet & Equipment** → asset list/map → asset detail | Inspect recorded location freshness, DVIR, inspections, maintenance and dispatch readiness; authorized users can record maintenance or release after clearance. | Back to fleet list on narrow screens; search/category live in URL. Missing location is labelled unavailable. A dashboard blocked-unit action does not preselect the asset. **History** lists field DVIRs (`asset_view=dvir`), workshop inspections (`asset_view=inspections`) and maintenance work orders (`asset_view=maintenance`) across vehicles, cranes and equipment ([FR-DVR-003, FR-AST-003, FR-AST-004](../srs/m3-fleet.md)); **Open asset** returns to that unit's detail. Cranes and heavy equipment use the same screen through **Filter**; see the [crane flow](click-by-click-user-flows.md#a8b-check-a-crane-before-assigning-it-crane--equipment). |
| **Fuel Management** → Requests / Fuel logs / Consumption | Pick a row to open the request beside the list; approve, reject (with a note) or verify there as permitted. Inspect anomalies and receipt exceptions. Stage counts cover every request. | **Close request details**, or **Back to results** on a phone. The tab, stage, search, page and open request stay in the URL. Validation errors stay on the form. A dashboard fuel action does not preselect its request. |
| **Completion records** → record list → record detail | Operations Manager reads a job's completion record (ending meter, sign-off, files) or exports permitted records from the toolbar. The asset weekly report is a second tab. | **Close record details**, or **Back to results** on a phone. Search, page and the open record stay in the URL. An `exports` link opens Completion records, or the audit trail for administrators. |
| **Archived dispatches** → archived row | Administrator reviews reference, client, status, cancellation/archive reason and timestamp; restores when permitted. | Remain in archive after action. Search is local to the loaded archive sample; see W2. |
| **GPT AI Advisory** → recommendation history/detail or governance | Administrator inspects pending, accepted, rejected, stale or failed recommendations; can retry permitted failures and review governance telemetry/circuit breaker. | Stay in governance list/detail. A selected recommendation ID supports deep linking; failed telemetry fetch shows retry before circuit-breaker action. Advice never directly changes dispatch without normal validation. |
| **Users & access** → Accounts / Personnel credentials | Administrator searches software accounts, creates one of the three interactive roles, changes role or active state, resets password, reviews sign-in activity; credentials are managed in the other tab. | Return to account list or switch tabs. Riggers should appear as workforce personnel profiles, without an account; current candidate/credential paths are partly user-linked (W3). |
| **Audit trail** → event row/detail/export | Administrator filters by category, person, date range and text (action, reason or request ID) on the server, pages through every recorded event, inspects the field-level before/after and request ID, and queues a CSV/PDF export for a date range. | Close detail to the same filtered page. "Show everything from this request" searches by the event's request ID. Exports cover the whole date range and leave out free-text reasons. |
| **Header → Notifications** → alert | Mark/read the alert and open its destination section, or load older notifications. | Use sidebar or browser Back. Alert navigation currently carries section only, not the specific record; see manager finding A3. |
| **Banner/header → SOS queue** → incident | Authorized office responder acknowledges, coordinates and resolves/cancels with an audited outcome. | Return by sidebar; response is feature-gated in production per the [SOS runbook](../runbooks/field-emergency-sos.md). |
| **Account menu → My Account** | Update profile/password, email verification-code two-step sign-in, sessions and trusted devices; choose light/dark/system theme or sign out. | Return to workspace with browser Back or app navigation. Logout ends the session. |

## Role journeys across the sidebar

### System Administrator

Sign in → **Operation Dashboard** "Needs your attention" list (degraded subsystems with their cause, expired or missing operator credentials, suspended accounts, paused AI advice, AI spend near the configured budget), live subsystem checks, and recent audit activity → **Users & access** account/credential work → **Audit trail** to verify access changes → **GPT AI Advisory** for advisory governance → **Archived dispatches** for restore/history → operational sections for oversight → Notifications/My Account → sign out. Administrator has broad read and governance permissions but does not receive the standard manager's SOS response, field fuel recording, own tracking sharing or field SOS trigger permission.

### Operations Manager

Sign in → Dashboard triage → Dispatch intake/schedule/resource coverage → assign → activate → monitor field execution → Fleet/Fuel/Safety decisions → check completion records and Dispatch History → notifications and sign out. See the [detailed manager flow and audit](operations-manager-web-user-flow.md).

### Operator

No web journey. Operators do all field work (assigned dispatch response and status, DVIR, HoS, fuel requests and logs, job reports, location sharing, SOS) in the native field app. The web sign-in refuses them, and an existing Operator web session is ended on its next request.

### Riggers: removed

Core-2 has no Rigger role or rigger crew slot (removed 2026-09-29). Crews are staffed by Operators, as crane operators or drivers. On-site rigging checks and lift milestones are recorded by the Operator or Manager in their own authenticated workflow.

## Whole-web audit findings outside the manager flow

| ID / priority | Evidence and effect | Recommended acceptance outcome |
| --- | --- | --- |
| **W1 / P1 — resolved** | Resolved 2026-09-29: migration `2026_09_29_120000_remove_rigger_role_and_crew_slot` deleted the `rigger` role and its permissions, deactivated rigger-only accounts and revoked their API tokens. | None. `RoleName` no longer defines a rigger role, and user management rejects it. |
| **W2 / P2** | Resolved for **Audit trail** on 2026-09-29 (server paging and filtering through `/operations/audit-events`). **Archived dispatches** still loads 100 jobs and filters only that array, while its empty/search copy reads as if it covers the full history. | Add server pagination/search and clear result scope, or label both as recent/loaded records and link to a complete authorized query. Verify record 101 can be found. |
| **W3 / P1 — resolved** | Resolved 2026-09-29 by removing the rigger crew slot from dispatch requirements, crew assignment, and project planning coverage. Crews are Operators only. | None. |
| **W4 / P2** | Cross-section navigation generally passes a section ID. The manager audit identifies lost asset/fuel record context, and notifications also open only the destination section. The same navigation contract is shared across roles. | Use typed destinations carrying record identity, permissions, return URL and missing-record fallback. Test each sidebar-adjacent alert/card jump. |
| **W5 / P2** | Partial section visits show a loading placeholder while required props are absent, but navigation has no local visit-error state/retry. This affects every sidebar item, not only Manager screens. | Provide a section-load error and Retry/Back, preserving the prior usable section. Exercise failure for each data-heavy destination. |

The manager-specific findings A1–A5 remain in the [manager audit](operations-manager-web-user-flow.md). Three focused React test files passed (24 tests) for the overview dashboard, user management and GPT governance. This document does not claim a visual or accessibility pass: no local web server was available for browser inspection. A complete release review should execute each **interactive** role journey above at desktop and phone widths, with keyboard and Axe checks, stale/error fixtures and more than 100 audit/archive records.

## Evidence checked

- [Role names](../../apps/operations/app/Platform/Identity/Enums/RoleName.php), [seeded permissions](../../apps/operations/database/seeders/RolePermissionSeeder.php), [server sidebar builder](../../apps/operations/app/Platform/Workspace/ViewModels/OperationsWorkspaceViewModel.php)
- [Sidebar shell](../../apps/operations/resources/js/components/workspace/live-workspace-shell.tsx), [workspace section loader](../../apps/operations/app/Platform/Workspace/Http/Controllers/OperationsWorkspaceController.php), [section renderers](../../apps/operations/resources/js/components/workspace/live-workspace-sections.tsx)
- [Role-specific dashboards](../../apps/operations/resources/js/components/dashboards/operations-overview-dashboard.tsx), [dispatch entry](../../apps/operations/resources/js/components/workspace/dispatch-workspace-entry.tsx), [dispatch desk](../../apps/operations/resources/js/components/workspace/dispatch-desk/dispatch-desk.tsx)
- [Account role options](../../apps/operations/resources/js/components/workspace/personnel/user-management-workspace-section.tsx), [server assignable roles](../../apps/operations/app/Platform/Identity/Http/Controllers/UserManagementController.php), [archive](../../apps/operations/resources/js/components/workspace/archive-workspace-section.tsx), [GPT governance](../../apps/operations/resources/js/components/workspace/gpt-workspace-section.tsx)
- [Workforce boundary](../srs/interfaces.md), [web credential check](../../apps/operations/app/Platform/Identity/Http/Requests/Auth/LoginRequest.php), [mobile token issuance](../../apps/operations/app/Platform/Identity/Http/Controllers/Api/V1/AuthController.php), [mobile client role check](../../packages/field-mobile/src/auth/fieldRoles.ts), [assignment candidates](../../apps/operations/app/Modules/Assignment/Queries/PersonnelCandidateQuery.php)
