# Core Transaction 2 — Product Design

**Last updated:** 2026-11-29  
**Authority:** Canonical product and interface design specification; web UI in `apps/operations/` follows **Penpot `v3 · All screens — prototype` (Web v3, Slices 0–10)** as specified in the active section below. The native Android field client follows [mobile.md](mobile.md), which extends this file and takes precedence for native-specific decisions.

## Experience direction

Core Transaction 2 should feel like a dependable operations instrument: decisive, accountable, calm, information-rich, and safety-conscious. It is light-first for bright dispatch offices and outdoor field use.

Core 1 is an external upstream system and is not designed or built in this
repository. Core 2 interfaces present the operational processing of service
and rental handoffs; they must not imitate or claim Core 1 customer-facing
CRM, sales, rental-contract, billing, or project-management screens.

Avoid decorative dashboard card grids, purple gradients, sparkle/AI branding, sci-fi control rooms, neon maps, ornamental motion, and language suggesting GPT automatically applied a decision.

## Experience principles

1. Put the next operational decision in view.
2. Explain recommendations, conflicts, and consequences before confirmation.
3. Show freshness, current owner, and synchronization state.
4. Adapt navigation and density by capability and work context.
5. Keep field actions safe, touch-first, and usable with one hand.
6. Pair semantic color with text and an icon or shape.

## Information architecture

The operational backbone is built upon the **5 Main Operational Business Modules**:

1. **Dispatch Job and Scheduling (Real-Time Activation)** (including Project Planning)
2. **Assign Driver/Operator and Equipment** (incorporating Hours of Service [HoS] compliance)
3. **Fleet Management** (incorporating Driver Vehicle Inspection Reports [DVIR])
4. **Crane and Equipment Management** (crane readiness, permits including load test certificates, inspections and maintenance; lift load data and load-chart checks are out of scope, see [FR-CEQ-010](../srs/m4-crane-equipment.md))
5. **Fuel Management** (bowsers, logs, and anomaly detection)

Tracking, reports, administration, audit, notifications, attachments, and GPT assistance are shared platform services rather than separate business modules. Upstream Core 1 transactions flow in via 2 inbound flows (Service and Rental); Core 2 does not receive or fulfill sale handoffs. Navigation is permission-filtered, but Laravel remains authoritative. See [Top-level modules](../architecture/modules.md) and [Core 1 involvement in Core 2](../README.md).

Service and rental handoffs use one shared Dispatch Workspace and one
shared dispatch execution backbone. They all use the same scheduling,
personnel and asset availability, qualification, conflict, assignment,
approval, activation, tracking, and field-progression patterns. Rental
records add source-specific requirements and completion evidence, but
they are not a separate dispatch product or separate field execution shells.
Core 2 receives these operational handoffs from Core 1 and does not recreate
the originating commercial transaction. Authorized users may also use manual
intake for Service or Rental when a Core 1 handoff is not yet available.
Manual intake creates a clearly labelled draft operational dispatch with
`manual_intake` provenance; it does not create a commercial transaction. A
later Core 1 handoff must be linked or reconciled instead of creating a
duplicate dispatch.

- The office **New dispatch** action opens an incoming-work queue. Core 1 source
  metadata routes each item to the Service or Rental workflow without
  asking the user to choose among those categories.
- **Create direct dispatch** is the explicit fallback for work without a Core 1
  handoff. It creates a manual operational draft and preserves
  `manual_intake` provenance.
- **Review unmatched handoffs** is a separate review action, not another
  dispatch source. Queue rows show the source label, source reference, client,
  status, and the next review action.
- Incoming-work rows use pressed state, 44px touch targets, concise
  descriptions, and source-specific color only as a supporting cue.
  Authorization, source lifecycle, duplicate checks, readiness, and audit
  remain server-authoritative.
  See the [dispatch intake source graph](./Diagrams/dispatch-intake-source-graph.md).

- Office roles use dense schedules, tables, maps with list alternatives, and review rails.
- The routed dispatch schedule board opens with explicit **Day**, **Week**, and
  **Month** planning views. Day provides selected-date navigation, date-overlap
  filtering, and a 7 AM–5 PM hourly timeline; Week provides a seven-day
  resource grid; Month provides a six-row calendar with job counts and conflict
  indicators. A year view remains future scope for higher-level planning and
  reporting rather than dispatch execution.
- Drivers and operators prioritize today's assigned work, job status, safety checks, location, fuel, and sync state.
- For mobile-crane driver assignments, the field client has no in-app route
  (Drive mode was removed on 2026-09-27). Directions open the phone's maps app,
  which must not be treated as safe for the assigned crane: heavy-transit routes
  come from dispatch in the job's site notes.
- Selecting a heavy-crane asset for a Driver assignment changes the assignment
  summary and field copy to identify the crane. Driving access alone never
  unlocks crane-operation controls; those controls are permission- and
  assignment-gated.
- There is no Technician role. Operations Managers handle inspections, maintenance tasks, blocking defects and release evidence on the web, so those screens are built for the office layout above ([roles](../srs/overview.md)).

The current routed workspace and richer prototype are separate implementations.
The richer role-adaptive experience is the canonical target and will be
progressively connected to live, typed Laravel data on the existing Inertia
route.

## Visual foundations

- **Typeface:** Instrument Sans, weights 400, 500, and 600 (web). The native
  field client uses the Android system font; see [mobile.md](mobile.md).
- **Scale:** 0.75rem metadata, 0.875rem secondary UI, 1rem body, 1.125rem section heading, 1.5rem page heading.
- **Spacing:** 4px base; common steps 4, 8, 12, 16, 24, and 32px.
- **Radii:** 8px controls and rows, 12px cards and selection panels. 16px is for existing workspaces only; new surfaces don't use it.
- **Row height:** 40px on desktop (`h-row`, `--spacing-row`) and 48px on touch (`h-row-touch`, `--spacing-row-touch`) for list, candidate and table rows.
- **Motion:** 150–250ms ease-out for state change only; instant under reduced-motion preference.
- **Icons:** One consistent Lucide vocabulary (web). The native field client
  uses its own icon wrapper; see [mobile.md](mobile.md).

### Color roles

- White/cool blue-gray: canvas and surfaces.
- Graphite: primary text; slate: secondary text.
- Gold `#FFBF00`: brand, primary action, selection, and current
  navigation across web and field mobile (plus focus in mobile; see Web redesign v3 below for web's neutral `focus-ring`).
- Warning and conflict states use semantic orange/amber tokens, distinct from
  brand gold, with explicit state text and icons. Use readable dark-orange text
  on light warning surfaces and pale orange text in dark mode.
- Cobalt: optional informational or data-series accent, not the primary brand.
- Red: blocked, critical, or destructive. Red fills that carry white text,
  such as the emergency strip, use `danger-solid`. In dark mode the `danger`
  red is lightened so red text reads on dark surfaces, and white text on it
  would fall below 4.5:1.
- Green: confirmed, available, or synchronized.

The shared gold family replaces the previous yellow, amber, and orange palette
in both clients. `#FFBF00` is the primary accent; supporting tints and darker
tones preserve readable text, borders, and focus states. Status badges pair
their color with explicit text and an icon; cobalt remains informational.

## Layout patterns

- Web uses a 232px sidebar and flexible workspace (see [Web redesign v2](#web-redesign-v2)).
- Guided dispatch uses request context, decision workspace, and review rail.
- Schedules and maps use dense tables/rails instead of card grids.
- Manager surfaces collapse from two columns at tablet widths.
- Below 768px, field workflows become full-screen mobile layouts.
- Mobile targets are at least 44px and keep safety/sync state visible.
- Responsive web and the focused React Native field application are parallel
  capstone workstreams. They share interaction language and state vocabulary,
  but native field workflows may use platform-appropriate navigation. Native
  typography, touch targets, tiles, dark HUD mode, and Android behavior are
  defined in [mobile.md](mobile.md).

### Heavy-crane driver mobile flow

- **Drive mode:** Removed from the field client on 2026-09-27; job cards offer
  **Directions** to the phone's maps app instead (see
  [mobile-lifecycle-v1.1.md](../prds/mobile-prd/mobile-lifecycle-v1.1.md),
  change log item 6). Kept for reference if in-app routing returns: use a compact route card on the assigned-work screen and open
  the full map for deliberate review. Show the current position, destination,
  site gate or staging area, ETA, and route freshness. If routing data supports
  them, surface heavy-vehicle constraints such as clearance, weight, access,
  or turning restrictions; do not invent restrictions that the server has not
  provided.
- While the crane is moving, keep instructions glanceable and voice- or
  haptic-friendly. Do not require typing or map panning to advance the job.
- **Park and secure:** Arrival is not the same as readiness to operate. Require
  an explicit parked-and-secured confirmation before exposing crane setup or
  operation actions.
- **Crane setup mode:** After the vehicle is secured, show the site map, setup
  point, work zone, exclusion area, hazards, and required safety checks. Keep
  operation controls blocked until all blocking prerequisites are confirmed.
- If one person has both driver and operator responsibilities, the mode switch
  must be explicit. If responsibilities are split, expose setup/operation
  surfaces only to the authorized role.
- Offline or stale maps must be labeled with their last-synced time and must not
  imply that the server accepted a status change. Provide a synchronized list
  alternative for map information.

### Assignment workspace flow

This describes the current app. v2 replaces it with "Assign on one page" in
[Web redesign v2](#web-redesign-v2).

- Dispatch detail hands off to a focused setup workspace that keeps the job
  reference, schedule, site, and version visible while resources are selected.
- The setup sequence is explicit: review dispatch, assign eligible resources,
  then activate dispatch after the server readiness check passes.
- The progress map remains visible, but only the active stage is expanded.
  Completed and next stages are compact summaries that expose their status and
  one clear route into the next review or action.
- Resource selection and the save action stay together in a left work area and
  persistent review rail; current assignments and activation blockers remain
  visible without competing with the selection task. Activation details stay
  collapsed until the user opens the readiness review or the assignment is
  ready for activation.

### Live tracking

In v2, tracking moves off Today onto its own **Live tracking** screen, opened
from Fleet and from the tracking status on Today. It uses one compact
equipment workspace, with a narrow unit list beside a larger map on desktop and
a Map/List switch on phones. Search, asset type, assigned jobsite, and
attention filters apply to the list and map together. Assigned jobsite is job
context, not proof of a unit's GPS position. When the tracking service is
offline, a single notice says so and the list stays usable.

The heading is **Live tracking** (the current app calls it **Field tracking**). A summary reports unit and freshness counts;
feed connection state is separate from whether equipment reports are fresh.
**Needs attention** includes delayed, stale, or offline reports and active SOS.
It must not imply a machine-health or maintenance diagnosis.

Rows lead with asset ID or personnel name, then equipment identity, assigned
jobsite when known, freshness, and report age. Selecting a unit synchronizes its
map marker and detail summary. Units without coordinates remain inspectable.
Captured and received timestamps have distinct labels, and old coordinates are
identified as last reported locations rather than current positions.

Overlapping markers expose the number of units and let the operator choose each
unit, even at identical coordinates. SOS priority determines both grouping and
the rendered anchor, keeping the urgent state with its group marker. Large
result sets retain visible cluster counts and selected-member state; an SOS
overlay opens a synchronized chooser for the units beneath it. Zoom and fit
controls stay accessible; secondary controls are grouped under **Map options**.
Map attribution, provider restrictions, and the synchronized list fallback
remain.

The interaction references are Trackunit Manager's equipment map and Cat
VisionLink's assigned-jobsite organization, adapted to the existing Core 2
visual system and supported telemetry. Do not add synthetic weather, health,
utilization, or movement claims to fill the interface.

## Web redesign v2

**Status:** target design, approved 2026-11-12, implemented across all Operations Manager and System Administrator surfaces (2026-11-13 through 2026-11-19). Built:

- Shell and navigation (2026-11-13): 232px sidebar, page header with SOS badge, notifications bell, single primary action, Fleet / Cranes & equipment split, and Records → Completion records / Reports (Operations Manager) or Archived dispatches (System Administrator; Open Issue D3 resolved 2026-11-19 — admin exports stay on Audit trail).
- Today for both roles (`M01`): Do now, Today's agenda, Readiness bars, `"Handled today"` (`IF-UI-005`, actor-scoped), and `"View hours"` read-only HoS modal (`FR-HOS-006`, backed by `GET /operations/operators/{user}/current-shift`).
- Command palette (`F20`, `Ctrl K`, `IF-UI-004`) backed by permission-filtered `GET /operations/search`, and authenticated 403 `M18` No access inside the v2 shell (`2026-11-19`).
- Dispatch (`M02`, `M03`, `M14`, `M21–M26`): docked 400px panel on Schedule and Incoming work (`lg:grid-cols-[minmax(0,1fr)_25rem]`), status chips separate from readiness chips, seven-step tracker, one List / Day / Week / Month control, read-only Core 1 fields and duplicate note on Incoming work, `"New dispatch"` in the page header, `"AI suggestion"` heading (`BR-AI-001`), and `F07` Cancel dispatch modal (`2026-11-19`).
- Assign & Coverage (`M15`, `M04`, `M19–M20`, `F12–F17`): People & assets and Coverage plans tabs, `F15` Confirm baseline confirmation dialog, and `F16` Phase impact preview (`FR-PLN-002` / `BR-PLN-001`) with required change reason (`2026-11-19`).
- Fleet & Cranes & equipment (`M05–M06`, `T05–T08`, `F03–F06`, `F09`): blocker/warning strips with inline fixes, dedicated top-level `DVIR` tab (`T06`) with 4 filter chips, `F06` Change status modal, and `F09` break-glass safety lockdown dialog (`2026-11-19`).
- Fuel (`M07`, `T09–T10`, `F08`, `F31`): `F08` Reject fuel request modal (`BR-FUL-013` reason enforced server-side), `T10` Weekly summary tab wired to `GET /operations/reports/weekly-fuel-summary`, and capability-gated `F31` Fuel export modal (`2026-11-19`).
- Completion records, Reports, Account, SOS incidents, Archived dispatches, Notifications, AI advice, Audit trail, and Users & access on v2 surfaces; unused legacy v1 dashboard JSX files removed (`2026-11-19`).
- **Feedback after an action (2026-11-21):** Success on a list or form shows the success toast
  (top right, soft green, one line, Dismiss button, `role="status"`). It stays at least
  5 s plus 60 ms per word and pauses while hovered or focused (WCAG 2.2.1). The
  changed row or status pill must also update, so the toast is never the only
  feedback. On a record's own page (dispatch detail) use the inline status banner
  under the header instead. Errors and warnings stay inline. After a dialog
  closes, focus returns to its trigger, or to `main` if the trigger is gone.
- **Coverage timeline:** Week, Month and Quarter each show four intervals; a gold
  "Today" line marks the current date; maintenance bars are striped, not colour
  only; a Table view lists every phase and allocation with dates.
- **Deliberate web-over-Penpot alignments (2026-11-19):** Toast `Undo` is omitted on audited state-machine mutations (`BR-AUD-001`); Dispatch data-entry flows (`F10`, `F11`, `F18`, `F19`) and Account profile/password forms (`F21`, `F23`) remain inline (`F24`/`F25` remain modals); export queued status (`F33`) stays inline inside `JobReportExportDialog` / `ExportsSurface` (no nested modals); CSS `oklch` tokens and `.dark` theme remain active.

Screens are in Penpot, project "Core-2 Product Design":

- **Core-2 · Web — Operations Manager**, pages "1 · Start here" (index and
  how to play the flows), "2 · Design system" (tokens and components),
  "3 · Screens & dialogs" and "4 · Loading, empty & error states" (S08–S14,
  which no button leads to). Page 3 holds everything that can be clicked, so
  the flow "Redesign v2 — Operations Manager" plays end to end: screens
  M00–M26 (M19 coverage record, M20 fill coverage, M21–M26 AI suggestion
  states), the new-dispatch form F01–F02, dialogs F03–F19 as pop-up
  overlays, error and saving variants F10e, F18e and F09s, tabs T01–T12 and
  sign-in states S01–S07.
- **Core-2 · Web — System Administrator**, pages "1 · Start here" and
  "2 · Screens & dialogs": screens A00–A21 (A21 is Users & access → SOS
  contacts, [FR-SOS-003](../srs/shared-services.md)), dialogs AF01–AF15 as
  pop-up overlays, and the detail screens AF04, AF08 and AF09. The shared
  tabs, states and AI suggestion states in the Manager file apply to both
  roles, with the role's own sidebar.
- **Core-2 · Shared components** is the component library the files use.

In both web files, "Old app (before v2) — reference only" shows the current
app for comparison, and the Manager file's "Archive — pilot" page is a
superseded draft. Neither is a source.

The brand is unchanged: Instrument Sans, gold `#FFBF00`, graphite ink, and the
color roles above. v2 changes structure, density and flow so that each screen
shows less text, less empty space and one clear next action.

### Navigation

The sidebar follows the five business modules, with a home screen first.

| Group          | Operations Manager                                       | System Administrator                             |
| :------------- | :------------------------------------------------------- | :----------------------------------------------- |
| (top)          | Today, Dispatch, Assign, Fleet, Cranes & equipment, Fuel | Today, Dispatch, Fleet, Cranes & equipment, Fuel |
| Records        | Completion records, Reports, SOS incidents               | Archived dispatches, SOS incidents               |
| Administration | —                                                        | Users & access, AI advice, Audit trail           |

- **SOS incidents** lives as an unbadged item under **Records** for users with `sos.view`, giving Operations Managers triage + web-only resolved/cancelled incident history ([FR-SOS-002](../srs/shared-services.md), [BR-SOS-006](../srs/shared-services.md)) and System Administrators read-only history, while the sticky `SosTopStrip` (`Alt+S`) exclusively owns active red emergency urgency. Emergency escalation contacts remain in **Users & access → SOS contacts** ([FR-SOS-003](../srs/shared-services.md)).

- **Fleet** lists trucks and vehicles only; **Cranes & equipment** lists
  cranes, tower cranes and equipment ([BR-AST-001](../srs/m3-fleet.md)).
  The current app combines them on one "Fleet & Equipment" page.
- **Assign** opens People & assets for a chosen day
  ([FR-DSP-051](../srs/m1-dispatch.md)) and the coverage plans
  ([FR-PLN-001](../srs/m1-dispatch.md)). Assigning crew to one job still starts
  from that dispatch.
- System Administrators have no Assign item even though they hold the
  assignment permissions. Day-to-day assigning is the manager's work; an
  administrator can still assign from a dispatch's detail page.
- The sidebar is 232px, holds a search field at the top and the signed-in
  account at the bottom. Navigation counts are small neutral badges; Fuel and
  Users & access use the warning tint when something waits.
- The page header carries the title, a short subtitle, a compact red SOS badge
  while an incident is open, the notifications bell and at most one primary
  action. There is no separate top bar and no stacked warning strips.

### Today

Today replaces the dashboard. It is a single screen with no page scroll at
1440 × 1000.

- **Do now** lists what needs a person, most urgent first: SOS, readiness
  blockers, schedule conflicts, decisions waiting (fuel, AI), hours past the
  9 h warning, then anomalies. Each row has an icon, a one-line title, one
  line of facts, an age or deadline, and one action. Actions that need a
  reason (reject, cancel) end with "…" and ask for it.
- The right column holds today's dispatches as a short agenda with a "now"
  marker, and readiness figures as labelled bars.
- System Administrators see the same pattern with platform health, accounts
  missing credentials, AI proposals and recent audit activity. They can view
  an SOS but not acknowledge or resolve it ([BR-SOS-006](../srs/shared-services.md)).

### Layout patterns

- **List with docked panel (operational triage queues).** For high-churn queues
  (Dispatch list, Incoming work, Fuel requests/logs, Completion records), lists
  start at full width and open the selected item beside the list (400px docked
  panel on desktop, never covering queue columns, dismissing on `Escape`). Low-frequency
  registries and multi-tab domain workbenches use purpose-matched layouts instead
  of a blanket `400px` dock (see [Layout archetypes](#layout-archetypes-7-purpose-built-patterns)).
  The selected row uses a raised surface with a clear left edge indicator.
- **Status and readiness are separate.** The status chip shows only a real
  lifecycle status ([BR-DSP-021](../srs/m1-dispatch.md)). Missing crew,
  overlaps and other problems are readiness chips with a warning or blocker
  icon beside it, never a status of their own.
- **Status tracker.** The dispatch panel and detail show the seven-step
  lifecycle: Draft, Scheduled, Dispatched, En route, Arrived, Working,
  Completed.
- **Readiness in three lines:** crew, equipment, and what is checked at
  activation ([FR-DSP-021](../srs/m1-dispatch.md)).
- **Blockers and fixes.** An asset screen lists each blocker with the action
  that fixes it ([FR-FLT-001](../srs/m3-fleet.md)), coloured by whether it
  blocks or only warns.
- **Assign on one page.** Crane and operator are chosen on the same screen.
  Every candidate row says why it can or cannot be picked, using the server's
  eligibility reasons ([FR-ASG-002](../srs/m2-assignment.md)). Saving the
  assignment and activating the dispatch stay separate actions.
- **Read-only sources.** Core 1 requests and completion records are marked
  read-only. Incoming work states that Core 2 does not detect duplicates
  ([FR-DSP-001](../srs/m1-dispatch.md)).
- **Break-glass.** Force-abort and safety lockdown use a dedicated dialog that
  lists the consequences and requires a reason, with a solid red confirm
  button.
- **AI is a suggestion.** The card is called "AI suggestion" everywhere (the
  administrator's governance page stays "AI advice"). It says whether it was
  requested or automatic, never saves anything itself, and "Review & apply"
  opens the normal picker ([BR-AI-001](../srs/shared-services.md)). Stale or
  failed suggestions say so and offer a refresh, never an old answer.
- **Unrecorded is not empty.** Missing locations, delays or commitments are
  shown as "not recorded", never as proof of a position or of availability.

### Density and type

- Two-line list rows (identifier above title, or title above facts) are
  56–72px; single-line table rows keep `h-row` (40px).
- Card titles are 15–16px semibold; page titles 26px semibold.
- Small section labels inside cards are drawn in Penpot as uppercase tracked
  text. Build them in sentence case, per the surface rules below.

### Implemented v2 patterns with their SRS entries

- Search or jump (Ctrl K): [IF-UI-004](../srs/interfaces.md).
- "Handled today" list on Today: [IF-UI-005](../srs/interfaces.md).
- "View hours" from Today to an operator's shift: [FR-HOS-006](../srs/m2-assignment.md).

## Web redesign v3

**Status:** implemented across Operations Manager and System Administrator surfaces (2026-11-22).

v3 keeps the v2 information architecture while unifying visual tokens, dialog safety, empty/error states, and cross-screen behavior:

- **Surface ladder and neutral focus (`resources/css/app.css`):** Canvas ground (`#edf0f4`), sunken filter/bar surface (`#f5f7fa`), and white sheets (`#ffffff`) paired with a 3:1 control border (`#7a8494`) and neutral keyboard focus ring (`--color-focus-ring`: `#0f172a` light / `#f8fafc` dark). Gold (`#ffbf00`) is reserved for brand accents, at most one primary button per region, active sidebar navigation, and selected row edge/tint.
- **Shared primitives and X1–X10 rules:** `DetailLayoutContainer` (which allocates the `25rem` docked column only when a docked panel is open, leaving zero permanent blank column at rest) and `DetailPanel` (`400px` docked panel with responsive overlay/sheet modes and `Escape` dismissal without blocking the `40px` SOS strip), focusable locked controls (`aria-disabled="true"` with plain-language reason), unified export dialog flow with inline queued notice (no nested modal or transient toast), submit-time validation with error summary focus management, unified `UtilizationMeter`, and flat `V3Illustration` empty/auth/error artwork (`v3-illustration.tsx`).
- **Standardized dialog classes (`dialog-classes.tsx`) and SOS non-interference:**
    - **Class A (`StandardDialog`):** standard confirmation with primary gold verb and optional safe Cancel autofocus (`focusCancel`, e.g. archive dispatch restore).
    - **Class B (`DestructiveDialog`):** destructive confirmation (`Suspend account`, `Reset password`, `Change role`, `Reject proposal`, `Pause AI advice`, `Remove credential`, `Deactivate contact`, `End assignment`, `Discard direct dispatch draft`, `Leave dispatch without assigning`) with autofocus on the safe `"Keep …"` / `"Stay …"` / `"Cancel"` button.
    - **Class C (`BreakGlassDialog`):** high-consequence break-glass actions (`Force-abort` per `FR-DSP-040`, safety lockdown per `FR-AST-005`, maintenance override release per `BR-AST-005`, active field cancel) requiring typed record ID confirmation, a required reason, red top edge, and audit warning.
    - **Non-dismissable reveal (`TempPasswordDialog`):** blocks Esc/backdrop dismissal until the user copies the one-time temporary password or ticks `"I've saved it"`.
    - **SOS strip & modal layer isolation:** sticky SOS alert strip (`z-[70]`) renders above modal/popover backdrops (`DateTimePicker` `z-[55]` + top offset, `NotificationCenterPopover` `z-[55]`/`z-[54]`, `SuccessToast` `z-[55]` + SOS offset) and is never obstructed by `DvirWalkaroundModal` (`<Modal size="xl">`, optional 4-angle copy per `FR-DVR-002`) or blocked by unsaved-draft navigation guards (`isSosNavigationUrl`).
- **Role & surface completion:** Auth/OTP/error screens (`Login`, `TwoFactor`, `Error`), 5-module top sidebar alignment (`Today`, `Dispatch`, `Assign`, `Fleet` [`asset_scope=fleet`], `Cranes & equipment` [`asset_scope=equipment`], `Fuel`) alongside shared `Live tracking` discoverability (`Today -> Open map` -> `/?view=assets&asset_view=map` with header `Live tracking` / `Live positions` + `Search or jump` -> `Live tracking`), Manager and Admin `Today` (5-subsystem health strip), `Dispatch` (`List`/`Day`/`Week`/`Month`/History/Incoming/Detail, `"AI suggestion"` toggle), `Assign` (`People & assets`, `Coverage plans`), `Fleet` & `Cranes & equipment` (`Free in window`, DVIR, release stepper, Trips), `Fuel` (stage-first with `Withdrawn`, verify before log, Reject in More, Weekly summary, Export), `Approvals` (`<h2>` section heading under shell `<h1>`), `Completion records` & `Exports`, `Account` link-list + unified Change email, and Admin (`Users & access` with keyboard-navigable `Accounts`, `Personnel credentials`, and `SOS contacts` tabs + priority reordering, `AI advice` without Admin Accept, `Audit trail` with `Recent exports` anchor, and `Archived dispatches` with on-demand slide-over detail and Class A restore), plus unbadged `Records -> SOS incidents` (`Active` triage + web-only `History` tabs for resolved and cancelled incidents per `FR-SOS-002` / `BR-SOS-006`).

### Layout archetypes (7 purpose-built patterns)

Instead of stamping every screen with a permanent `400px` right panel, v3 matches each surface to one of seven layout archetypes while sharing the same tokens, focus rings, dialog classes, and `40px` SOS strip rules:

|   #   | Archetype                                   | Desktop Structure (`≥1024px`)                                                                                                                 | Screens                                                                                                                                                                                                         |
| :---: | :------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Command Briefing**                        | Priority action stream (`1fr`) + compact status/agenda rail (`25rem`)                                                                         | Manager Today (`M01`), Admin Today (`A01`)                                                                                                                                                                      |
| **2** | **Operational Triage Queue**                | `100%`-width table at rest → docks `400px` `DetailPanel` on selection (`Esc` closes & restores row focus)                                     | Dispatch List / In Progress / History (`M02`/`T03`/`T04`), Incoming Work (`M03`), Fuel Requests & Logs (`M07`/`T09`), Completion Records (`M08`)                                                                |
| **3** | **Wide Domain Workbench**                   | Compact left list rail (`~30–35%`) + wide multi-tab/map workspace (`~65–70%`)                                                                 | Fleet & Cranes (`M05`/`M06`), SOS Incidents (`T12`/`M12`)                                                                                                                                                       |
| **4** | **Spatial / Temporal Canvas**               | Full-bleed schedule grid, timeline, or MapLibre map + on-demand inspector                                                                     | Dispatch Schedule Day / Week / Month (`T01`/`T02`), Coverage Record (`M19`), Live Tracking (`M16`)                                                                                                              |
| **5** | **Full-Width Actionable Registry**          | `100%`-width grouped table/ordered list with inline actions + focused Class A/B dialogs (no docked panel)                                     | Personnel Credentials (`A03`), SOS Contacts (`A21`), Assign → People & Assets (`M15`), Coverage Plans List (`M19L`)                                                                                             |
| **6** | **Investigative Table + Slide-Over Drawer** | `100%`-width multi-column table + on-demand dismissible right overlay drawer (`Esc` closes; stays below SOS strip)                            | Archived Dispatches (`A06`), Users & Access → Accounts (`A02`), AI Advice (`A04`), Audit Trail (`A05`)                                                                                                          |
| **7** | **Dedicated Task Workspace**                | Record command (`2/3 + 1/3`), staged allocation picker, centered form (`640px`), builder + queue, summary tables, feed, or settings link-list | Dispatch Detail (`M14`), Assign (`M04`) & Fill Coverage (`M20`), New Dispatch (`F01`), Exports (`M09`), Weekly Summaries (`T10`/`M09b`), Notifications (`M13`), Account (`M10`/`T11`/`T13`), Auth & Error pages |

### Declutter and hierarchy rules (2026-11-23)

- **One gold button per screen.** On Today it goes to the first Do now action, so the header's "New dispatch" is secondary there. Export, empty-state shortcuts and duplicate entry points stay secondary.
- **Say each action once.** When the Fleet detail header's gold action fixes the first blocker, the blocker strip drops that row's button, and the toolbar drops "Change status…" when the gold action is the status change.
- **No repeated or developer text.** Do not repeat the page title in a sub-header (keep it as a screen-reader-only `h2`), do not repeat the same empty value on every row (show "—"), and move caveats into a `details` disclosure.
- **Lead rows with meaning, not IDs.** Fuel requests lead with the purpose and completion records with the job title; generated references sit underneath in small mono text.
- **Triage queue tables sit in a raised card.** On Fuel and Completion records the filter bar and table share one `elevation-1` card on the canvas, so a short list ends with an edge instead of trailing into empty grey. The card uses `overflow-clip`, not `overflow-hidden`, so the docked detail panel stays sticky.
- **Sentence case** for every label, tab, title and toast. Labels that the server also sends (export column headers, permit type names) change on both sides together.

### Layered depth, elevation, and Penpot v3 fidelity (2026-11-23)

- **Layered surface ladder & multi-stop elevation (`resources/css/app.css`):**
    - `--surface-0` (`#edf0f4` light / `#0b1120` dark): canvas ground.
    - `--surface-inset` (`#e6eaf0` light / `#090e1a` dark) + `--shadow-inset-well`: recessed filter wells (`FilterBar`, `.ui-filter-well`), search inputs, segmented controls, and progress meter tracks.
    - `--surface-1` (`#ffffff` light / `#0f172a` dark) + `--border-raised` (`#dce2e9`) + `--hl-top`: raised section sheets (`SectionCard`).
    - `--surface-2` (`#f8fafc` light / `#162033` dark): table header bands, docked inspector headers, and raised interactive sub-cards.
    - `--surface-3` (`#ffffff` light / `#1d2a40` dark): floating menus, popovers, drawers, and modals.
    - **Calibrated elevation ladder (`elevation-1..4` / `--shadow-raise-1..4`):**
        - `elevation-1`: quiet resting section sheets (`0 1px 2px rgba(15,23,42,0.06), 0 2px 6px -1px rgba(15,23,42,0.05)`).
        - `elevation-2`: primary focal cards (`Today` Hero Focus Card, `DispatchDetail` readiness card, `FleetDetailPane` workbench stage) and docked `DetailPanel` (`0 1px 2px rgba(15,23,42,0.07), 0 6px 16px -4px rgba(15,23,42,0.09)`).
        - `elevation-3`: slide-over drawers, command palette, and overflow menus (`0 4px 8px -2px rgba(15,23,42,0.10), 0 16px 32px -6px rgba(15,23,42,0.14)`).
        - `elevation-4`: modal dialogs and emergency SOS banner (`0 8px 16px -4px rgba(15,23,42,0.14), 0 24px 48px -12px rgba(15,23,42,0.22)`).
    - **Border + elevation reconciliation:** Section cards use a subtle 1px structural edge (`--border-raised`) plus calibrated `elevation-1`/`elevation-2` so sheets remain distinct on both low-contrast office monitors and in dark mode (where lightness steps carry the primary separation). Penpot frames approximate negative-spread CSS shadows with zero-spread two-stop drops (`spread: 0`) because Penpot's SVG renderer does not support negative shadow spread.
- **Normalized z-index scale:** `--z-sidebar: 30`, `--z-header: 30`, `--z-drawer: 40`, `--z-toast: 45`, `--z-modal: 50`, `--z-sos: 60`. `SuccessToast` portals to `document.body` inside `role="region" aria-label="Notifications"` at `--z-toast` (`45`) and suppresses/pauses while any modal dialog (`--z-modal`, `50`) is open so toasts never float over modal backdrops.
- **Open-canvas page header (`LiveWorkspaceShell`, `DispatchDetailHeader`):** On desktop (`≥840px`), the page title, subtitle, and actions sit directly on `--color-canvas` without a white boxed top bar, so elevated section cards float as distinct sheets beneath it. Freshness text (`Updated HH:MM · Refresh`) appears only when data is stale or actively refreshing.
- **Today Hero Focus Card (`M01` / `A01`):** The first urgent `Do now` item renders as a step-2 `Next decision · 1 of N` Hero Focus Card (`data-focus-card="true"`, `elevation-2`, 3px gold top accent bar, category pill, `22px` title, single gold primary CTA, `Skip` cycling button, and available-crane strip), while remaining items sit in a quieter `Also waiting` sheet below. Active SOS urgency is deduplicated from `Do now` whenever `SosTopStrip` is active, and `Handled today` starts collapsed by default.
- **Shared `DetailPanel` (`DS4`) and `RowActions` (`A03`):**
    - All four operational triage queues (`M02` Dispatch review, `M03` Incoming work, `M07` Fuel request, `M08` Completion records) share `DetailPanel` (`--surface-2` header band, directional left shadow `.detail-panel-docked`, sticky footer with `--shadow-up-2`, single primary CTA + `More` overflow).
    - Table rows never show inline solid red `Delete` buttons alongside `Edit`; destructive row actions live inside the accessible WAI-ARIA APG `RowActions` (`...`) overflow menu (`components/ui/row-actions.tsx`) and open a Class B `DestructiveDialog`.
    - Unrecorded availability or telemetry uses `<StatusBadge status="unknown" />` (`"Not recorded"`, neutral slate with dashed 3:1 border and hollow ring dot), never a green `"Ready"` pill.

### Illustration system (proposed, not implemented)

**Status:** proposed on 2026-11-23 by a three-role panel (art director, UX designer, front-end engineer), and not yet approved or built. Today's art is the 11 flat SVGs in `apps/operations/public/images/illustrations/`. They are rendered as decorative `<img>` by `components/ui/v3-illustration.tsx`, use hardcoded hex colours, and don't follow dark mode. The direction below replaces them so the art doesn't look flat.

**Style: sheet-lit site dioramas.**

- **Layers:** each piece is three layers (background, subject, ground) on a rounded base that matches the layered-sheet UI. Nothing floats on an ellipse shadow.
- **Light:** one key light from the top left. Every shape has a lit, mid and shadow face. Cast shadows are sharp, low-opacity shapes with a soft edge built from two stacked layers, not a blur filter. Metal on medium and hero art gets a thin highlight edge.
- **Colour:** four base colours (slate, cobalt, construction orange, gold), each with lit, mid and shadow steps calculated from its token. Shadow steps lean slightly cool. Green and red appear only as small status details.
- **SOS red:** art never uses SOS or alert red. Orange is the construction colour only and must stay clearly distinct from SOS red.
- **Texture:** one shared grain tile at 6–9% opacity. Halftone dots go on shadow faces in medium and hero art only. Far layers fade toward the canvas colour.
- **Viewpoint:** spot and medium art is isometric. Hero art uses a low three-quarter view with a horizon. Flat side views are not used.
- **Lines:** shapes are filled, not outlined. Strokes are used only for cables, crane lattice and rebar, in the neighbouring shadow colour, never black.
- **Gold:** exactly one focal detail per piece, under 5% of the area. Error and offline art has no gold.
- **Local detail:** rebar-topped columns, hollow-block walls, barricades, cones, corrugated-roof barracks, acacia trees, and a Metro Manila skyline. A jeepney appears in hero art only.
- **People:** they appear only in the login and first-run hero art. They are small and faceless, wear correct safety gear, and vary in skin tone and gender. People never appear in error or SOS art.
- **Dark mode:** dark mode swaps colour tokens and adds one dusk overlay layer. There is no second file.
- **Readability check:** each piece must still read as one object when shown at 96px in greyscale.

**Motifs (large / empty state).**

| Area                        | Large (header or first run)                         | Empty state                                              |
| :-------------------------- | :-------------------------------------------------- | :------------------------------------------------------- |
| Dispatch and scheduling     | Mobile crane on outriggers over a half-built frame  | Job tickets on a clipboard                               |
| Assign + hours of service   | Boom truck with a hard hat on the seat              | Cab clock on a base                                      |
| Fleet + DVIR                | Truck cab with the inspection clipboard on its door | Four corner cones around an empty slab                   |
| Cranes and equipment        | Crawler crane with lattice boom                     | Crane hook resting on a pallet                           |
| Fuel                        | Fuel bowser with hose reel                          | Nozzle hung on the bowser                                |
| Login                       | Three-quarter crane-site scene                      | —                                                        |
| Today                       | First run: early-morning site with no people        | "Nothing needs you": parked crane with the boom down     |
| Errors (404, 429, 500, 503) | Lost map pin, hourglass, crane on a service stand   | The same art at spot size on phones                      |
| Offline                     | —                                                   | Unplugged cable reel                                     |
| Reports and exports         | —                                                   | Document tray                                            |
| AI advice                   | —                                                   | Shown only before the first question                     |
| SOS contacts                | —                                                   | Phone and radio in muted slate, with no red and no siren |

**Placement.** Art appears only at the edges of work: empty, first-run, success, sign-in and error states. There is at most one piece per screen.

- **Where it goes, by layout archetype:**
    - Today: "all clear" and a dismissible first-run band.
    - Triage queues: empty and success states only. A list filtered to zero rows shows text only.
    - Workbench: empty states only, never on SOS incidents.
    - Spatial canvas: none.
    - Registries: empty states only.
    - Investigative tables: empty states only, never in drawers or the audit trail.
    - Task workspaces: the login hero at `≥1024px` and the error pages only, never on forms or dispatch detail.
- **No-art zones:** tables and lists with rows, the schedule board, the map, forms, dialogs, drawers, toasts, stats, the sidebar, and print.
- **Size and order:** art takes at most 25% of viewport height and 35% of content width. The order is always heading, one line of copy, the primary action, then the art. Below 768px, art drops to spot size. It is hidden in docked panels narrower than 400px. Loading shows skeletons, never art.
- **SOS:** no art within 16px of the strip and none on SOS incident screens. While an SOS is active, all other art is hidden.
- **Fatigue:** first-run bands can be dismissed and retire after the first action in that area. Empty-state art is full size for the first three views, then spot size. Success art shows once a day.
- **Hiding art:** an Account setting hides decorative art, and so do reduced-data mode, print and forced-colours mode.
- **Motion:** one fade of 200ms or less when the art appears, skipped under reduced motion. There are no loops.

**Delivery (planned).**

- **Component files:** each asset is a hand-written `.tsx` component that returns `<svg>`, with no new SVG build plugin. Assets load lazily with `React.lazy` inside a fixed-size box, so the page doesn't shift.
- **Locations:** the wrapper and registry go in `resources/js/components/illustration/`. Assets go in `resources/js/assets/illustrations/{spot,medium,hero}/<area>-<subject>.tsx`. Each registry entry states its slot (empty, first-run, success, auth or error) and its size.
- **Tokens:**
    - The four base colours plus paper, ground, ink, shadow, highlight and grain opacity, defined as `--illo-*` tokens.
    - Each token aliases an existing `--color-*` token and is set in both `:root` and `.dark`.
    - Shade steps are derived in oklch.
    - Raw hex colours in art are rejected.
- **Texture:** grain is one shared tile pattern, and halftone is a `<pattern>`. There are no live `feTurbulence` or blur filters.
- **Budgets (gzipped):** spot 1.5 KB, medium 3 KB, hero 10 KB. Each asset is at most 20 KB minified, and the full set of about 16 assets is about 120 KB.
- **Accessibility:** art is decorative by default (`aria-hidden`, `focusable="false"`). An optional `title` turns it into `role="img"`. The meaning is always in the adjacent text.
- **Migration:**
    - `V3Illustration` stays as a wrapper, so its current call sites don't change.
    - Assets are repainted in this order: login, errors, empty states, then the area art.
    - The `public/` SVGs are deleted at the end.
- **Vitest guards:**
    - Every registry entry resolves, and each asset is used only in its declared slot.
    - Art is decorative by default.
    - The fixed-size box renders before the art loads.
    - Art contains no raw colours, and all ids are unique.
    - Each asset stays within its budget.
    - Every token is defined in both themes.
    - No art renders on SOS or incident routes, or while an SOS is active.

**Open decisions:**

- Depth level: the full layered scenes, or the UX preference of two-tone with one shadow.
- Where to store the fatigue counters: a per-user server preference or browser storage.
- Who produces the art.
- Whether field mobile shares this style.

## Component rules

- Use explicit verb–object labels such as “Activate dispatch” and “Release asset.”
- A panel uses border or elevation, not both decoratively.
- Avoid nested cards; use headings, spacing, and dividers.
- Loading uses skeletons; empty states explain the next useful action.
- Errors stay near the field/action and preserve entered data.
- Disabled actions explain the unmet rule when safe to disclose.
- Menus and dialogs escape clipping and restore focus on close.
- **Overlays.** A detail panel docked beside its list is non-modal: it has no scrim and no focus trap, and Escape returns focus to the row. Anything that slides over the page is a modal `Drawer` (`components/ui/drawer.tsx`):
    - It is `role="dialog"` with `aria-modal="true"`, rendered into `<body>`.
    - The sidebar and `main` become `inert`, and the scrim (`--scrim`) covers the sidebar.
    - Focus moves to the drawer heading, Tab stays inside, and focus returns to the trigger on close (or to `main`, never `<body>`).
    - Widths come only from `--drawer-w` (26rem) and `--drawer-w-wide` (32rem). Drawers are full width on phones.
- **Why the drawer is not a native `showModal()` dialog.** A native modal would make the SOS strip inert. The strip stays outside every inert region and above every overlay, and a drawer or dialog never covers or disables it.
- **Stacking.** `Modal` also renders into `<body>`, so a confirmation opened from a drawer sits above it. Escape and Tab act only on the topmost layer (`hooks/use-overlay-stack.ts`), so the first Escape closes the confirmation and the second closes the drawer.
- Confirmations name the record, consequence, and approval requirement.

## Surface rules

These apply to new and redesigned operations screens. Existing screens move
over one at a time; until then they keep `Panel`.

- **Section card** (`SectionCard`, `SectionCardHeader`, `SectionCardBody`):
    - one per section on the light canvas: a list, the selected-item panel, a summary, a settings group;
    - white surface, 1px border, 12px radius, 1px shadow;
    - the header has 12px by 16px padding, a 15px semibold title, an optional one-line description, and actions on the right;
    - the card is a named region, labelled by its title.
- **No card inside a card.** Inside a card, use flat rows with dividers (`SectionCardBody flush`), headings or spacing. Nesting a `SectionCard` logs an error in development.
- **Context band** (`ContextBand`): a full-width white band under the page header that holds the page's subject, such as the job identity and its readiness checks. It has no radius and is a named region.
- **Filter bar** (`FilterBar`): a `surface-subtle` tinted bar at the top of a list card that groups the controls that change that list. It is a named group and at least one row tall.
- **Rows:**
    - one row per job, candidate or asset, at `h-row` (40px) on desktop and `h-row-touch` (48px) on touch, with secondary facts inline;
    - `<Table density="compact">` gives 40px header rows, tighter cells and sentence-case column headers;
    - `<Table stack>` turns each row into a labelled block below 760px; give every `TableCell` a `label`.
- **Headings and labels** are sentence case. Don't use uppercase tracked labels on new surfaces.
- **Metrics:** use `Stat` for a set of comparable figures, not to box a single value. A lone value goes inline (`DataPair`) or in a section header.
- **Gold** marks one primary action per region, the current navigation item and the selected row.

## Required states

Every operational surface deliberately handles loading, empty, validation error, authorization denied, stale/concurrent update, success, disabled/safety blocked, and—where relevant—offline, queued, syncing, conflict, synchronized, live, delayed, stale, and offline telemetry.

The routed live workspace now implements loading skeletons, instructional empty
states, field validation, typed success/error notices, a two-minute stale-data
notice, explained disabled actions, and responsive navigation/detail layouts.
The assigned field route also implements a direct `Today's work` list,
44px-or-larger actions, text-and-icon status steps, inline consequence-specific
confirmation, processing lockout, success announcement, recoverable errors,
stale-version refresh, focus restoration, and a completed terminal state.
The routed tracking surface also implements MapLibre map/list views with a
configurable Stadia basemap, visible attribution, freshness filters, measured
15-second polling, location sharing, and browser outbox states for queued,
syncing, failed, conflict, and synchronized writes. Map/style/tile/WebGL
failures preserve the synchronized list alternative. Stadia Free is limited to
local development/evaluation; paid provider configuration is required before
operational deployment.
The native field client queues offline writes in an Expo SQLite outbox and
shows queued, syncing, failed, conflict, and synchronized states.

Location presentation uses the server thresholds in
`apps/operations/app/Platform/Tracking/Models/LocationUpdate.php`: fresh within
3 minutes, delayed until 15 minutes, stale through 30 minutes, and offline when
reported by the client or after 30 minutes without an update. Fresh uses the
success role, delayed the warning role, stale the critical role, and offline a
neutral tone, each with a text label and icon.

## Accessibility acceptance

- Meet WCAG 2.2 AA contrast and semantics.
- Provide complete keyboard flow, skip navigation, and visible focus.
- Give controls accessible names/descriptions and announce async results.
- Support reduced motion and functional layouts at 200% zoom.
- Never rely on color alone for status or map markers.
- Provide a synchronized list alternative to every map.
- Preserve focus after dialogs/popovers close.

## GPT presentation

- Label output as a recommendation or proposal, not an action.
- Show reasons, assumptions, conflicts, source freshness, and model time.
- Separate “Accept recommendation” from “Activate dispatch.”
- Revalidate conflicts at acceptance time.
- Show the responsible human in history.

## Design QA checklist

- Is the next decision visible without losing job context?
- Are safety blocks and approvals unmistakable?
- Does each role see only relevant navigation and data?
- Are mobile primary actions reachable with one hand?
- Are stale, offline, and queued states visible before action?
- Is status understandable without color?
- Are fixture/prototype data and live server data clearly separated during development?

## Reusable design implementation prompt

Use this prompt when asking an implementation agent to create or refine a CT2
web interface. Replace the bracketed fields and include the relevant product
documents for the workflow. For the native field client in
`packages/field-mobile`, point the agent at [mobile.md](mobile.md) and the
[mobile lifecycle PRD v1.1](../prds/mobile-prd/mobile-lifecycle-v1.1.md)
instead of the web stack and token lines below.

```text
You are implementing Core Transaction 2 (CT2), a safety-conscious operations
platform built with Laravel 13, Inertia 3, React 19, TypeScript, Tailwind CSS 4,
and Lucide React.

Surface or workflow: [NAME]
Primary user and context: [ROLE, DEVICE, AND OPERATING ENVIRONMENT]
Operational decision or task: [WHAT THE USER MUST UNDERSTAND OR COMPLETE]
Required data and actions: [INPUTS, OUTPUTS, AND ACTIONS]
Known constraints: [AUTHORIZATION, BUSINESS RULES, OR TECHNICAL LIMITS]

Before editing:
1. Read Docs/README.md, Docs/design/Design.md, and the product documents
   relevant to the workflow.
2. Inspect the affected Laravel route, policy, request/action, view model,
   React components, CSS tokens, and focused tests.
3. Treat product documents as intended behavior and migrations/application
   code/tests as current implementation evidence.
4. Do not copy an older or supplemental stack, state, target, palette, or
   typeface unless the canonical documents explicitly accept it.

Required behavior:
- Keep Laravel authoritative for permissions, validation, state transitions,
  safety rules, optimistic concurrency, transactions, and audit behavior.
- Use explicit verb-object labels and name the record and consequence before
  destructive, dispatch, assignment, approval, or release actions.
- Handle loading, empty, validation error, authorization denied,
  stale/concurrent update, success, and explained disabled/safety-blocked
  states. Add queued, syncing, failed, conflict, synchronized, live, delayed,
  stale, and offline states where relevant.
- Frame GPT output as an expiring, explainable recommendation. Keep acceptance
  separate from the real operational action and revalidate before mutation.
- Keep live server data and fixture/prototype behavior visibly separate.

Accessibility and responsive acceptance:
- Meet WCAG 2.2 AA.
- Preserve complete keyboard flow, visible focus, async announcements, focus
  restoration, reduced motion, and functional 200% zoom.
- Pair status color with text and an icon or shape.
- Provide a synchronized list alternative for maps.
- Keep interactive touch targets at least 44px on mobile/coarse pointers and
  safety/sync context visible.

Implementation quality:
- Reuse established Inertia, React, TypeScript, CSS, and mobile patterns.
- Do not invent backend fields, permissions, production integrations, or live
  capabilities.
- Add focused tests for externally visible authorization, validation, state,
  conflict, audit, accessibility-critical semantics, and meaningful failures.
- Update affected canonical documentation and feature maturity in the same
  change.

Before finishing, verify the relevant focused checks and report any check that
could not run.
```

## Web redesign — Penpot v3 (`v3 · All screens — prototype`, 2026-11-29, active canonical web spec)

The web operations workspace (`apps/operations/`) implements **Penpot `v3 · All screens — prototype`** (Slices 0–10) while preserving all Laravel/SRS business rules, RBAC/PII privacy boundaries, live APIs, and dark-mode parity:

- **Palette & typography (`resources/css/app.css`, `resources/views/app.blade.php`)**:
    - Light-first **v3** surfaces: canvas and flat sidebar share `#EDF0F4` (`--surface-0`, `--color-rail`), cards `#FFFFFF` (`--surface-1`), subtle surface `#F5F7FA` (`--surface-2`), segmented inset `#E2E7ED` (`--surface-inset`), card/panel border `#DCE2E9` (`--color-line`), row divider `#EEF1F4` (`--color-divider`), control border `#7A8494` (`--color-border-control`, ≥ 3:1 on white), primary ink `#0F172A`, secondary `#475569`, muted `#64748B`.
    - Zero-blur modal and drawer scrims (`--scrim: rgb(15 23 42 / 0.45)`, `--scrim-drawer: rgb(15 23 42 / 0.4)`).
    - Brand gold `#FFBF00` (`#F2B500` hover, `#E5AC00` active, `#FFF3C4` soft tint, `#6B4E00` strong text on soft tint, `#1A1300` contrast ink) owns **at most one primary CTA per screen** (`variant="primary"` — demoted to `secondary` in the page header whenever a docked panel owns the primary gold CTA). Selected table rows use `#FEF3C7` (`--color-row-selected`) with `#B45309` inset border (`--color-row-selected-border`, no left accent bars).
    - Keyboard focus ring: neutral high-contrast `--color-focus-ring: #0F172A` in light mode and `#F8FAFC` in `.dark` (`2px solid`, `2px` offset, ≥ 3:1 non-text contrast per WCAG 2.2 SC 1.4.11).
    - Semantic tokens: Info `#175CD3` / `#E0EDFF` (`#1849A9`), Success `#067647` / `#DCFAE6` (`#054F31`), Warning `#B54708` / `#FEF0C7` (`#7A2E0E`), Danger `#B42318` / `#FEE4E2` (`#912018`, `#BB0916` solid in `.dark`, `#912018`/`#991B1B` final 30s) with active SOS row tint `#FEF3F2`.
    - **Green-pill discipline on operational logs**: Read-only compliance and operational log views (`M09i`/`M09w`/`M09m` Inspections & maintenance, `M09h` Hours, `M09s` SOS incidents, `T06` Asset inspections, `T16` Operator shift history, `A05` Audit trail) render normal/passed states as calm text or neutral surfaces without `#DCFAE6` green pill clutter.
    - **Crimson discipline**: Solid crimson (`bg-danger-solid`) is reserved strictly for active SOS surfaces (sticky SOS top strip, SOS incident banner, SOS acknowledge actions) and Class C destructive confirmations (`variant="danger"`). The white `Open SOS` pill button inside `SosTopStrip` uses fixed `#912018` ink (`8.32:1` contrast) in both light and dark modes. Commercial `Emergency` priority pills remain visually distinct from life-safety SOS.
    - Mapped `.dark` equivalents preserve semantic roles and WCAG 2.2 AA contrast using `@custom-variant dark`.
    - Typefaces: **Instrument Sans** (UI sans) and system monospace (`ui-monospace`) for references, IDs, coordinates, and checksums.
- **Shell, flat sidebar, and SOS top strip**:
    - `232px` flat `#EDF0F4` sidebar (`bg-rail`), `Search or jump (Ctrl K)` command palette trigger (`F20`), group headings (`Operations`, `Records`, `Administration`), and pinned `SidebarAccount` footer.
    - Page header holds the title, optional breadcrumb/back control (`M14`), at most one primary action, the contextual Help drawer trigger (`?`, `H01`), and the Notifications bell popover. All interactive shell/toolbar controls maintain `>= 44px` targets at `<= 768px` (`max-md:min-h-11`) and on coarse pointers.
    - **Sticky SOS top strip (`SosTopStrip`)**: Pinned `40px` full-width crimson strip (`--sos-strip-h` on `<html>`, `--z-sos: 60`) on every in-app page whenever an unresolved SOS incident exists, collapsing to `24px` once all active incidents are acknowledged, with `Alt+S` shortcut and `Skip to active SOS` skip link. `Records → SOS incidents` remains permanently visible without a counter badge.
- **Core screens & responsive tables**:
    - **Segmented controls (`SegmentedTabs`)**: `#E2E7ED` rounded track with elevated white active pill (`#FFFFFF` + `#0F172A` text), decorative `aria-hidden` count badges, roving-tabindex arrow-key support, and `>= 44px` mobile/coarse targets.
    - **Auth (`M00`) & Error (`M18`)**: Split login/2FA shell (`public/images/auth-hero-crane.png`) with single-announcement `id="auth-error"` `role="alert"` wiring (no duplicate `sr-only` field error copy when matching `topError`); error cards with soft-tinted Lucide icon tiles, Reference ID copy, and static emergency fallback line on `500`/`503`.
    - **Today (`M01` / `A01`)**: `Next decision` hero card (owning the single gold CTA while header `New dispatch` stays secondary), `Also waiting` queue, collapsible `Handled today` disclosure, `Today's dispatches`, and `Readiness` card (`Fleet →` opens Fleet / Live Tracking).
    - **Notifications (`M13`)**: Category filter tabs only (`All`, `Safety`, `Dispatch`, `Fuel`, `System`; no free-text search) grouped under `Safety · Needs you`, `Dispatch`, `Fuel`, and `System`; calm secondary white row actions while the SOS strip owns emergency urgency.
    - **Dispatch (`M02`/`M03`/`T01–T04`/`F01`/`M14`/`M04`)**: `Incoming | Schedule | In progress | History` tabs + `List | Day | Week | Month` switcher (`WeekBoard` & `MonthBoard`), `@container`-responsive `DeskJobTable` (preventing narrow-screen column collapse), wrapping `DeskToolbar` (keeping `Clear filters` visible beside docked panels), full-page `F01` Direct dispatch, and `M14` Dispatch Detail overview (`Assign crew & equipment` enters `M04` picker on the same page; `#assignment-summary`, `#crew-candidates`, `#equipment-candidates`, `#dispatch-context`, `#dispatch-details` deep-link directly into assign mode; `F07` Cancel modal with consequence copy `"All crew and equipment assignments end now."` and break-glass confirmation when in-field).
    - **Assign (`M15`, `T14–T16`, `M19L`/`M20`)**: 2 scope tabs (`Operators · N`, `Coverage plans`) + `Fleet availability` link; 3-group full-page Operators roster (`Needs attention (blocked)`, `Ready to assign`, `On leave / vacation`) with unified `#EMP-{id} · Operator` labels, non-PII docked inspector with blue DOLE-OSHC meter (`bg-info`), and `Open full` opening `OperatorDetailModal` (`T14` Qualifications & licences, `T15` Leave & schedule, `T16` Hours & dispatches from `/operations/hos-shifts`); weekly shift matrix on `M20` `CoverageForm`.
    - **Unified Fleet (`M05`, `T05–T08`, `M16`)**: `All | Vehicles | Cranes & equipment` tabs, zero left side accent bars, unified `Operator` copy, Class B `DestructiveDialog` for document removal (`T08`), fleet-wide history (`asset_view=dvir|inspections|maintenance`), and Live Tracking (`/?view=assets&asset_view=map`, `M16`).
    - **Fuel (`M07`) & 7-Tab Reports Hub (`M08`, `M09i`/`M09w`/`M09m`, `M09h`, `M09s`, `M09b`, `M09f`, `M09`)**: Requests/Logs/Weekly summary on Fuel; 7 URL-synced (`?report=`) tabs on Reports (`Job reports`, `Inspections & maintenance` [Field DVIRs, Workshop inspections, Maintenance], `Hours`, read-only `SOS incidents`, `Asset weekly`, `Fuel summary`, and 7-dataset `Exports`).
    - **Audit trail (`A05`)**: Server-filtered event log wrapped in `workspace-width-contained` with `@container`-responsive columns (`When`, `What happened`, `Details` on phones; `Who` at `@md`, `Record` at `@lg`), zero `#DCFAE6` green pills, and CSV/PDF export queue.

An earlier blue/Inter component proposal was not adopted and is not part of
the design system.
