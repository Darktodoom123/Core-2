# Core Transaction 2 — Product Design

**Last updated:** 2026-12-28  
**Authority:** Canonical product and web interface design specification for Core Transaction 2 (`apps/operations/`), aligned to **Penpot `v3 · All screens — prototype` (Web v3)** and verified against the implemented codebase and SRS. The native Android field client follows [mobile.md](mobile.md), which extends this file and takes precedence for native-specific decisions.

## Scope and precedence

When sources disagree for the web operations workspace, resolve them in this order:

1. Safety and regulatory guardrails (DOLE-OSHC 9.0h warning / 10.0h cap, safety lockouts, emergency SOS rules in [Docs/srs/](../srs/README.md)).
2. Implemented server behavior, migrations, manifests, and passing tests (Laravel is authoritative for permissions, validation, state transitions, concurrency, and audit).
3. This document for web visual design, layout patterns, components, and interaction rules (and [mobile.md](mobile.md) for the native Android field client).
4. Penpot `v3 · All screens — prototype` boards for visual direction.

## Experience direction

Core Transaction 2 should feel like a dependable operations instrument: decisive, accountable, calm, information-rich, and safety-conscious. It is light-first for bright dispatch offices and outdoor field use, with mapped dark-mode parity.

Core 1 is an external upstream system and is not designed or built in this repository. Core 2 interfaces present the operational processing of inbound Service and Rental handoffs; they must not imitate or claim Core 1 customer-facing CRM, sales, rental-contract, billing, or commercial project-management screens.

Avoid decorative dashboard card grids, purple gradients, sparkle/AI branding, sci-fi control rooms, neon maps, ornamental motion, and language suggesting GPT automatically applied a decision.

## Experience principles

1. Put the next operational decision in view.
2. Explain recommendations, conflicts, and consequences before confirmation.
3. Show freshness, current owner, and synchronization state.
4. Adapt navigation and density by capability and work context.
5. Keep field actions safe, touch-first, and usable with one hand.
6. Pair semantic color with text and an icon or shape.

## Information architecture

The operational backbone covers the **5 Main Operational Business Modules**:

1. **Dispatch Job and Scheduling (Real-Time Activation)** (including Resource Coverage / Project Planning)
2. **Assign Driver/Operator and Equipment** (incorporating Hours of Service [HoS] compliance)
3. **Fleet Management** (incorporating Driver Vehicle Inspection Reports [DVIR])
4. **Crane and Equipment Management** (crane readiness, permits including load test certificates, inspections, and maintenance; lift load data and load-chart checks are out of scope, see [FR-CEQ-010](../srs/m4-crane-equipment.md))
5. **Fuel Management** (Petron POs, bowsers, logs, receipt review, and variance/anomaly detection)

Tracking, reports, administration, audit, notifications, attachments, SOS, and GPT advice are shared platform services rather than separate business modules. Upstream Core 1 transactions arrive via 2 inbound flows (Service and Rental); Core 2 does not receive or fulfill sale handoffs. Navigation is permission-filtered, and Laravel remains authoritative. See [modules](../architecture/modules.md) and [external system boundaries and roles](../srs/overview.md).

### Roles and client split

Core 2 defines exactly three software roles ([roles](../srs/overview.md)):

- **System Administrator (`system_administrator`)**: Web workspace oversight, user/access/credential/SOS-contact management, AI governance, audit trail, archived dispatches, and read-only SOS viewing. Does not receive `Assign` or `Reports` in the sidebar, and cannot acknowledge/resolve SOS or proxy-log fuel.
- **Operations Manager (`operations_manager`)**: Full web operations workspace — daily triage, dispatch scheduling and activation, operator assignment and coverage planning, unified fleet/crane readiness, inspections/maintenance/release evidence, fuel release and logging, reports hub, and active SOS response.
- **Operator (`crane_operator`)**: Native Android field app only (`packages/field-mobile`, governed by [mobile.md](mobile.md) and [mobile-lifecycle-v1.1.md](../prds/mobile-prd/mobile-lifecycle-v1.1.md)). Web sign-in is rejected and `EnsureWebWorkspaceRole` terminates any Operator web session.

There is no Technician role (Operations Managers handle inspections, maintenance, blocking defects, and release evidence on the web) and no Rigger role or crew slot (crews are staffed by unified Operators).

### Shared dispatch intake and field execution contracts

- **Shared Dispatch Workspace**: Service and Rental handoffs share one Dispatch Workspace and execution backbone. Rental records add checkout/return evidence requirements without creating a separate dispatch shell.
- **Incoming work vs. direct dispatch**: Core 1 handoffs arrive read-only in **Dispatch → Incoming** with source metadata routing them to Service or Rental ([FR-DSP-001](../srs/m1-dispatch.md)). Core 2 does not automatically detect duplicates against manual drafts and states this explicitly. When no Core 1 handoff exists yet, authorized office users open **New direct dispatch** (`F01`), creating a manual operational draft with `manual_intake` UI provenance (`manual` source type in persistence) that can be linked or reconciled later. See the [dispatch intake source graph](./Diagrams/dispatch-intake-source-graph.md).
- **Heavy-crane driver field flow (native client, carried over by [mobile.md](mobile.md))**:
  - In-app Drive mode was removed from the field client on 2026-09-27; job cards open the phone's maps app via **Directions** ([mobile-lifecycle-v1.1.md](../prds/mobile-prd/mobile-lifecycle-v1.1.md), change log item 6). Consumer map directions must never be treated as heavy-crane route clearance; heavy-transit routes come from dispatch site notes.
  - **Park and secure**: Arrival is distinct from readiness to operate; require explicit parked-and-secured confirmation before exposing crane setup or operation actions.
  - **Crane setup mode**: Show site context, setup/exclusion hazards, and required safety checks; keep operation controls blocked until all prerequisites pass.
  - Driving access alone never unlocks crane-operation controls; those controls remain permission- and assignment-gated.

## Visual foundations

Canonical CSS tokens live in `apps/operations/resources/css/app.css` and font loading lives in `apps/operations/resources/views/app.blade.php` (`@fonts`) and `apps/operations/vite.config.ts`. The native Android client uses Android system typography and its own token file; see [mobile.md](mobile.md).

### Typography

- **UI typeface:** **Instrument Sans**, self-hosted via `@fonts` (Bunny Fonts, Latin normal weights `400`, `500`, `600`, `700`, with `'Instrument Sans fallback'` metric-override fallback in `--font-sans`; `font-synthesis: none`; `font-variant-numeric: tabular-nums` globally on `body`).
- **Monospace:** System `ui-monospace` (`font-mono`) for dispatch references, PO numbers, asset/employee codes, coordinates, request IDs, and checksums.
- **Scale (web):**

  | Role | Size / Line height | Weight | Usage |
  | :--- | :--- | :--- | :--- |
  | Metadata / captions | `0.75rem` (12px) | 400–500 | Timestamps, secondary references, pill badges |
  | Secondary UI / table cells | `0.875rem` (14px) | 400–600 | Controls, table cells, filters, sidebar items |
  | Section card title | `0.9375rem`–`1rem` (15–16px) | 600 | `SectionCardHeader` titles (`15px`), body copy (`16px`) |
  | Panel / modal / hero heading | `1.25rem`–`1.5rem` (20–24px) | 600–700 | `DetailPanel`, `Modal`, `TodayHero` (`24px`), `Error` (`24px`) |
  | Workspace page `<h1>` | `1.25rem` mobile / `1.75rem` (`28px` / `34px`) `>=640px` | 600–700 | Open-canvas page title in `LiveWorkspaceShell` |

- **Sentence case** for every label, tab, heading, section label, table column header, and toast. Do not use uppercase tracked eyebrow labels on new or updated web surfaces. Labels shared with server exports or permit types change on both sides together.

### Color roles

Shared across web and field mobile (native token overrides live in [mobile.md](mobile.md)):

- **Cool neutral canvas & white sheets:** Canvas (`#EDF0F4`) and flat sidebar share cool slate ground so elevated white `#FFFFFF` section cards read as crisp sheets. Graphite (`#0F172A`) carries primary ink; slate (`#475569` / `#64748B`) carries secondary and muted ink.
- **Brand gold (`#FFBF00`):** Primary brand accent and **at most one primary CTA per screen** (`variant="primary"` — demoted to `secondary` in the page header whenever the Today hero card or a docked detail panel owns the primary action). Active web sidebar navigation uses a **zero-gold** white raised pill with an ink indicator (`#0F172A` / `#F8FAFC`). Selected table rows use soft amber tint (`#FEF3C7`) with a `1px` inset border (`#B45309`) and **no left accent bar**.
- **Neutral keyboard focus ring (web):** `--color-focus-ring` is `#0F172A` in light mode and `#F8FAFC` in `.dark` (`2px solid`, `2px` offset, `>= 3:1` non-text contrast per WCAG 2.2 SC 1.4.11). Do not use gold focus outlines on web inputs or buttons.
- **Warning (semantic orange/amber):** Distinct from brand gold (`#B54708` / `#FEF0C7` / `#7A2E0E` light; `#FB923C` / `#FDBA74` dark). Always pair with explicit state text and an icon or distinct indicator.
- **Cobalt (`--color-info` / `--color-accent`):** Informational accents, action links (`--color-brand-link` via `<ActionLink>` — never use `--color-brand-strong` / `#6B4E00` for clickable text links), active progress bars (DOLE-OSHC meter), and data series — never the primary brand CTA.
- **Crimson (`--color-danger` / `--color-danger-solid`):** Blocked, critical, or destructive states. Solid crimson (`bg-danger-solid`: `#B42318` light / `#BB0916` dark, `#912018`/`#991B1B` final 30s) is **strictly reserved** for active SOS surfaces (`SosTopStrip`, SOS incident banner, SOS acknowledge actions) and Class C destructive confirmations (`variant="danger"`). White ink on solid danger requires `danger-solid` (never lightened dark-mode `--color-danger`). Commercial `Emergency` dispatch priority pills use warning-tinted soft surfaces with danger border so they never visually mimic an active life-safety SOS.
- **Green (`--color-success`):** Confirmed, available, or synchronized states. **Green-pill discipline on operational logs:** Read-only compliance and operational log views (`Reports` Inspections & maintenance, Hours, SOS history; `Fleet` inspections; `Assign` shift history; `Audit trail`) render normal/passed states as calm text or neutral surfaces without `#DCFAE6` green pill clutter; status badges default to `showIcon = true` without static `role="status"` live-region spam.

### Web token reference (`apps/operations/resources/css/app.css`)

Dark mode toggles `.dark` and `data-theme="dark"` on `<html>` via `public/js/theme-init.js` and `lib/use-theme.ts` (`localStorage['core2-theme-preference']`: `light | dark | system`, default `light`) using `@custom-variant dark`.

| Role / CSS Variable | Light (`:root`) | Dark (`.dark`) | Usage |
| :--- | :--- | :--- | :--- |
| `--surface-0` / `--color-canvas` | `#edf0f4` | `#0b1220` | Page canvas ground |
| `--surface-1` / `--color-surface` | `#ffffff` | `#162033` | Section cards, panels, modals, drawers, `.ui-filter-well` |
| `--surface-2` / `--color-surface-subtle` | `#f5f7fa` | `#1a263b` | Subtle bands, secondary button hover |
| `--surface-3` | `#ffffff` | `#1c283e` | Floating overlay surface step |
| `--surface-inset` / `--color-surface-inset` | `#e2e7ed` | `#0f172a` | `SegmentedTabs` track, recessed inset cards (darker than `--surface-1` in dark mode) |
| `--color-rail` | `#edf0f4` | `#0f172a` | `232px` flat sidebar |
| `--color-ink` / `--color-ink-soft` / `--color-muted` | `#0f172a` / `#475569` / `#64748b` | `#f8fafc` / `#cbd5e1` / `#94a3b8` | Primary, secondary, muted text |
| `--color-line` / `--border-raised` | `#dce2e9` | `#253247` | Card, panel, and drawer `1px` border |
| `--color-divider` | `#eef1f4` | `#253247` | Row and section dividers |
| `--color-line-strong` / `--color-border-control` | `#b3b8be` / `#7a8494` | `#3b4b63` / `#3b4b63` | Structural lines; inputs & secondary buttons (`>= 3:1` light) |
| `--color-focus-ring` | `#0f172a` | `#f8fafc` | Keyboard `focus-visible` ring (`2px`, `2px` offset) |
| `--color-brand` / `-hover` / `-active` | `#ffbf00` / `#f2b500` / `#e5ac00` | `#ffbf00` / `#f2b500` / `#e5ac00` | Primary gold button fill |
| `--color-brand-edge` / `-contrast` / `-strong` / `-soft` | `#9a7200` / `#1a1300` / `#6b4e00` / `#fff3c4` | `#ffbf00` / `#0f172a` / `#ffd54f` / `rgb(255 191 0 / 0.16)` | Primary edge, ink on gold, strong text, soft tint |
| `--color-row-selected` / `-border` | `#fef3c7` / `#b45309` | `rgb(255 191 0 / 0.11)` / `#f59e0b` | Selected table row tint & `1px` inset border |
| `--color-pill-neutral` / `--color-neutral-fg` | `#e4e7ec` / `#475467` | `#1e293b` / `#cbd5e1` | Neutral status pills (`>= 9:1` dark contrast) |
| `--color-disabled-bg` / `-border` / `-fg` | `#f5f7fa` / `#c4ccd6` / `#667085` | `#1e293b` / `#334155` / `#94a3b8` | Disabled and locked (`aria-disabled`) buttons |
| `--color-brand-link` / `--color-info` / `-strong` / `-soft` | `#175cd3` / `#175cd3` / `#1849a9` / `#e0edff` | `#60a5fa` / `#60a5fa` / `#93c5fd` / `rgb(59 130 246 / 0.18)` | Links, info status, HoS meter |
| `--color-success` / `-strong` / `-soft` / `-edge` | `#067647` / `#054f31` / `#dcfae6` / `#abefc6` | `#22c55e` / `#86efac` / `rgb(34 197 94 / 0.16)` / `#15803d` | Success states |
| `--color-toast-success-bg` / `-fg` / `-border` | `#ecfdf3` / `#054f31` / `#abefc6` | `#112c1d` / `#86efac` / `#22c55e` | `SuccessToast` banner |
| `--color-warning` / `-strong` / `-soft` / `-edge` | `#b54708` / `#7a2e0e` / `#fef0c7` / `#d97706` | `#fb923c` / `#fdba74` / `rgb(249 115 22 / 0.18)` / `#f59e0b` | Warning / conflict / delayed states |
| `--color-danger` / `-strong` / `-soft` / `-edge` / `-row` | `#b42318` / `#912018` / `#fee4e2` / `#d92d20` / `#fef3f2` | `#f87171` / `#fca5a5` / `rgb(239 68 68 / 0.18)` / `#ef4444` / `rgb(187 9 22 / 0.16)` | Blocked / critical / stale / active SOS row tint |
| `--color-danger-solid` / `--color-sos-final` / `-contrast` | `#b42318` / `#912018` / `#ffffff` | `#bb0916` / `#991b1b` / `#ffffff` | Solid crimson SOS & Class C confirm buttons |
| `--scrim` / `--scrim-drawer` | `rgb(15 23 42 / 0.45)` / `rgb(15 23 42 / 0.4)` | `rgb(2 6 23 / 0.68)` / `rgb(2 6 23 / 0.6)` | Zero-blur modal and drawer scrims |

### Elevation, borders, spacing, radii, and z-index

- **Border + elevation reconciliation:** Section sheets combine a subtle `1px` structural border (`--border-raised` / `--color-line`) with calibrated zero-spread `#101828` elevation shadows (matching Penpot v3 boards) so cards stay legible on low-contrast office monitors and in dark mode. Do not add decorative borders or shadows to non-sheet containers inside a card.
- **Elevation ladder (`app.css`):**
  - `elevation-1` (`--shadow-card`): `0 1px 2px 0 rgb(16 24 40 / 0.06)` (dark: `0 2px 10px 0 rgb(0 0 0 / 0.28)`) — resting `SectionCard` sheets.
  - `elevation-2` (`--shadow-panel`): `0 4px 10px 0 rgb(16 24 40 / 0.08), 0 1px 3px 0 rgb(16 24 40 / 0.06)` (dark: `0 4px 14px 0 rgb(0 0 0 / 0.36), 0 1px 3px 0 rgb(0 0 0 / 0.28)`) — docked `DetailPanel` (`.detail-panel-docked`) and elevated `SectionCard elevation={2}` focal cards.
  - `elevation-3` (`--shadow-hero` / `--shadow-raise-3`): `0 12px 28px 0 rgb(16 24 40 / 0.14), 0 2px 6px 0 rgb(16 24 40 / 0.06)` (dark `--shadow-hero`: `0 12px 28px 0 rgb(0 0 0 / 0.48), 0 2px 6px 0 rgb(0 0 0 / 0.32)`; `--shadow-raise-3`: `0 8px 24px -4px rgb(0 0 0 / 0.45)`) — `TodayHero`, slide-over `Drawer` (combined with `--shadow-edge-left`), `NotificationCenterPopover`, and `RowActions` menus.
  - `elevation-4` (`--shadow-modal`): `0 24px 40px 0 rgb(16 24 40 / 0.2)` (dark: `0 16px 36px -6px rgb(0 0 0 / 0.55)`) — `Modal` dialogs and `CommandPaletteModal`.
  - `--shadow-control` / `--shadow-seg-active`: `0 1px 2px 0 rgb(16 24 40 / 0.06)` — primary buttons and active `SegmentedTabs` pill.
  - `--shadow-up-2`: `0 -2px 8px -2px rgb(15 23 42 / 0.06)` (dark: `0 -2px 8px rgb(0 0 0 / 0.32)`) — sticky `SectionCardFooter`.
- **Spacing:** `4px` base (`4, 8, 12, 16, 24, 32px`).
- **Radii:** `8px` (`rounded-lg`) controls, buttons, inputs, and segmented tracks; `12px` (`rounded-xl`) cards, docked panels, drawers, and modals; `rounded-full` status pills. Do not use `16px` (`rounded-2xl`) on new web surfaces.
- **Row heights & touch targets:**
  - Single-line table/list rows: `40px` desktop (`h-row`, `--spacing-row`) and `48px` on coarse pointers (`h-row-touch`, `--spacing-row-touch`).
  - Two-line list rows (title + facts, e.g. Dispatch list / Also waiting): `56–72px`.
  - Interactive web touch targets: at least `44px × 44px` (`max-md:min-h-11`, `[@media(pointer:coarse)]:min-h-11`, `.touch-target-web`) on phones (`<768px`) and coarse pointers. (Native Android uses `48dp` / `52dp` / `56dp`; see [mobile.md](mobile.md).)
- **Panel & drawer widths:** Docked `DetailPanel` = `25rem` (`400px`); `Drawer` = `--drawer-w` (`26rem` / `416px`) or `--drawer-w-wide` (`32rem` / `512px`), full width on phones (`<768px`).
- **Z-index stacking scale (`app.css` & workspace layers):**

  | Layer | Z-Index | Token / Class | Surfaces |
  | :--- | :---: | :--- | :--- |
  | Skip links | `70` | `z-[70]` | `Go to active SOS`, `Skip to workspace` |
  | Active SOS strip | `60` | `--z-sos` | `SosTopStrip` (always reachable above every modal, drawer, and popover) |
  | Above-modal pickers / fullscreen map | `55` | `z-[55]` / `zIndex: 55` | `DateTimePicker` popover (may open inside a modal), fullscreen `LiveTrackingMap` |
  | Modal dialogs & menus | `50` | `--z-modal` | `Modal` (Classes A/B/C, `TempPasswordDialog`, `CommandPaletteModal`, `DvirWalkaroundModal`), `UserAccountMenu` |
  | Success toast | `45` | `--z-toast` | `SuccessToast` (portaled to `body`; hidden and paused while any `[data-modal-dialog="true"]` is open) |
  | Notifications popover | `42` / `41` | `z-[42]` / `z-[41]` | `NotificationCenterPopover` panel (`42`) and mobile scrim (`41`) |
  | Overlay drawers & row menus | `40` | `--z-drawer` | `Drawer` (`HelpDrawer`, `DetailPanel` overlay/sheet, `A04` AI drawer), `RowActions` menu |
  | Mobile navigation drawer | `38` / `35` | `z-[38]` / `z-[35]` | Mobile `<840px` `WorkspaceSidebar` (`38`) and scrim (`35`) |
  | Chrome | `30` | `--z-sidebar` / `--z-header` | Desktop sidebar, sticky mobile header |
  | Table headers & selected rows | `1` | `z-[1]` | Sticky `.ui-table-sticky-head`, selected `TableRow` |
  | Map canvas | `0` | `.maplibre-map` | Isolated stacking context containing internal markers (`50–120`) and controls (`2–5`) |

- **Icons:** `lucide-react` with `vector-effect: non-scaling-stroke` (`app.css`) keeping a crisp `2px` stroke across sizes. Domain exceptions are limited to `ApplicationLogo`, the 5 custom fleet category icons (`fleet-asset-category-icon.tsx`), and MapLibre marker SVGs.
- **Motion:** `120–250ms` transitions for state changes only; global `@media (prefers-reduced-motion: reduce)` collapses animations/transitions to `0.01ms` (`LiveWorkspaceShell` also wraps with `<MotionConfig reducedMotion="user">`). No decorative loops.
- **Artwork & illustrations:** Auth split pages (`AuthShell`) render the real crane-site photograph `apps/operations/public/images/auth-hero-crane.png`; Error pages (`pages/error.tsx`) and empty states (`EmptyState`) use soft-tinted Lucide icon tiles. No illustration renders on SOS routes or while an SOS incident is active. *(The legacy `components/ui/v3-illustration.tsx` + 11 SVGs in `public/images/illustrations/` have zero production call sites; a separate layered-diorama illustration system was proposed on 2026-11-23 but is unapproved and unbuilt.)*

## Navigation

Server-built navigation (`OperationsWorkspaceViewModel::navigation()`) is permission-filtered and authoritative; UI visibility never replaces Laravel policies.

### Sidebar structure by role

| Role | Visible flat items (no heading) | Under visible `Administration` heading |
| :--- | :--- | :--- |
| **Operations Manager** | `Today` (`overview`), `Dispatch` (`dispatch`), `Assign` (`assign`), `Fleet` (`assets`), `Fuel` (`fuel`), `Reports` (`reports`), `SOS incidents` (`sos`) | — |
| **System Administrator** | `Today` (`overview`), `Dispatch` (`dispatch`), `Fleet` (`assets`), `Fuel` (`fuel`), `Archived dispatches` (`archive`), `SOS incidents` (`sos`, view-only) | `Users & access` (`users`), `AI advice` (`gpt-recommendations`), `Audit trail` (`audit`) |
| **Operator** | None — web sign-in refused; operators use the native field app | — |

- **Unified modules in the sidebar:**
  - **Fleet** (`?view=assets`) unifies vehicles (`truck`/`vehicle`) and cranes & equipment (`crane`/`mobile_crane`/`tower_crane`/`equipment`) behind `All | Vehicles | Cranes & equipment` scope tabs ([BR-AST-001](../srs/m3-fleet.md)), plus **Live tracking** (`/?view=assets&asset_view=map`).
  - **Reports** (`?view=reports`, Operations Manager only; `hidden_for: SystemAdministrator` per Open Issue D3) unifies the overview, the reports of the five modules, SOS history and `Generated files` into one hub grouped by module. System Administrators access exports from **Audit trail**.
  - **Assign** (`?view=assign`, Operations Manager only; `hidden_for: SystemAdministrator`) houses `Operators` (`M15`) and `Coverage plans` (`M19`). Administrators can still assign crew from an individual dispatch detail page.
  - **SOS incidents** (`?view=sos`) is always visible for users with `sos.view` with **no sidebar count badge** — active emergency urgency belongs exclusively to `SosTopStrip` ([FR-SOS-002](../srs/shared-services.md)).
- **Shell chrome (`LiveWorkspaceShell`, `WorkspaceSidebar`):**
  - Desktop (`>=840px`): fixed `232px` flat `#EDF0F4` (dark `#0F172A`) rail with `64px` `Alibaton / Core 2` header, `Search or jump` (`Ctrl K`) button opening `CommandPaletteModal` (`F20`, backed by permission-filtered `GET /operations/search`, [IF-UI-004](../srs/interfaces.md)), zero-gold white `.ui-sidebar-active-pill` with `3px` `--color-ink` left bar, and pinned `SidebarAccount` footer (`My account`, Light/Dark/System theme switch, `Sign out`).
  - Narrow screens (`<840px`): slide-in focus-trapped `<aside role="dialog" aria-modal="true">` drawer (`z-[38]`, scrim `z-[35]`), `Escape` dismissal, focus restoration to `#mobileMenuButton`, and `inert` on main content.
  - **Sidebar count badges:** Shown only when `count > 0` (capped at `99+`) on three items: `Dispatch` (neutral — what waits there per [FR-DSP-054](../srs/m1-dispatch.md): requests to schedule, unreplaced declines and current delays; the tooltip and accessible name give the parts: `Dispatch, 5 need you: 3 new requests, 1 crew declined, 1 delayed`), `Fleet` (neutral — dispatch-blocking assets), and `Fuel` (warning tint + dot — `submitted`/`forwarded` requests). All other items (`Today`, `Assign`, `Reports`, `Archived dispatches`, `SOS incidents`, `Users & access`, `AI advice`, `Audit trail`) are unbadged.
- **Open-canvas page header & subpage contract:** On desktop (`>=840px`), the page title, optional back/breadcrumb control (`M14`/`M04`), freshness status (shown only when stale or refreshing), at most one primary CTA, contextual Help drawer trigger (`?`, `H01`), and Notifications bell popover sit directly on `--color-canvas` with no boxed white top bar. Below `840px`, it becomes a sticky bar of at least `64px`: the subtitle takes its own row and wraps, never cut. The freshness line is out of the page flow, so a refresh moves nothing. Subpages (`M14`, `M04`) keep the originating sidebar item active (`Dispatch`), render a single `←` back control paired with an interactive `<nav aria-label="Breadcrumb">` (parent-only `Dispatch` on overview; `Dispatch / {ref} / Assign` in assign mode), and never add a third `Back to …` button. *(On `/account`, dispatch detail, and `403`, the Notifications bell is omitted; sidebar count badges remain visible via `WorkspaceBadgesQuery`.)*
- **Sticky SOS top strip (`SosTopStrip`):** Rendered on every authenticated web page via shared `sos_strip` Inertia prop whenever an unresolved SOS incident (`active`, `escalated`, or `acknowledged`) exists, mirroring `data-has-sos="true"` onto `<html>` so `<840px` mobile offsets (`--sos-strip-offset: 44px`) and fixed popovers (`DateTimePicker`) stay clear of the strip. Pins at `--z-sos: 60` (`--sos-strip-h` on `<html>`): `40px` tall on desktop while unacknowledged, collapsing to `24px` once all active incidents are acknowledged. On `<840px` it is at least `44px`: state, countdown and `+N more` take the first line and person, dispatch and unit wrap below, never cut; the strip writes its measured height to `--sos-strip-offset`. Uses **countdown-first pinned slots** (`shrink-0` state label + `shrink-0 tabular-nums` `m:ss` countdown from `3:00` or `Call contacts manually` cue + middle context that truncates on desktop only + `shrink-0` `+N more` and `Open SOS`) so the timer never clips on narrow viewports or at 200% zoom, and `finalWarningLeadId` tracks `leadIncident(incidents)`. Enters `bg-sos-final` with a white inset ring and pulsing icon (static ring under reduced motion) in the final 30s of the 180s escalation window ([BR-SOS-005](../srs/shared-services.md)). White `Open SOS` pill uses fixed `#912018` ink (`8.32:1` contrast) in both themes. Supports `Alt+S` and `Go to active SOS`, and bypasses unsaved-draft navigation guards (`isSosNavigationUrl`).

## Layout archetypes and hierarchy rules

Rather than stamping every page with a permanent `400px` right column, Web v3 matches each surface to one of seven layout archetypes while sharing tokens, focus rings, dialog classes, and `SosTopStrip` rules:

| # | Archetype | Desktop structure (`>=1024px` / `>=1280px`) | Web screens |
| :-: | :--- | :--- | :--- |
| **1** | **Command Briefing** | Priority action stream (`1fr`) + status/agenda rail (`388px` Manager / `416px` Admin) | Manager Today (`M01`), Admin Today (`A01`) |
| **2** | **Operational Triage Queue** | Table (`1fr`) + `400px` (`25rem`) docked `DetailPanel` (`Esc` closes & restores row focus; overlay `<1024px`, full sheet `<768px`) | Dispatch List/In Progress/History (`M02`/`T03`/`T04`), Incoming Work (`M03`), Assign Operators (`M15`), Fuel Requests/Logs (`M07`/`T09`), Reports → Completion records & SOS incidents (`M08`/`M09s`), Users & Access → Accounts (`A02`, `27rem` dock) |
| **3** | **Master-Detail Workbench** | Split list + multi-tab operational workspace (SOS: `~30–40%` left rail + wide detail; Fleet: wide `1fr` table + `412px` 7-tab `FleetDetailPane`) | Fleet (`M05`, `T05–T08`), SOS Incidents (`M12`/`T12`) |
| **4** | **Spatial / Temporal Canvas** | Full-bleed schedule grid, timeline, or MapLibre map + collapsible/on-demand inspector | Dispatch Schedule Day/Week/Month (`T01`/`T02`), Coverage Plans (`M19`), Live Tracking (`M16`) |
| **5** | **Full-Width Actionable Registry** | `100%`-width grouped table/ordered list with inline actions + focused Class A/B dialogs | Personnel Credentials (`A03`), SOS Contacts (`A21`), Reports → Inspections/Hours/Summaries (`M09i`/`M09h`/`M09b`/`M09f`) |
| **6** | **Investigative Table + Overlay / Modal Detail** | `100%`-width multi-column table + on-demand overlay drawer (`Drawer` / `DetailPanel overlay`) or centered detail modal (`<Modal size="lg">`) | Archived Dispatches (`A06`, overlay drawer), AI Advice (`A04`, telemetry/pending + `32rem` drawer), Audit Trail (`A05`, `<Modal size="lg">`) |
| **7** | **Dedicated Task Workspace** | Purpose-built full-page composition (2-column command/form/settings, builder + queue, or split auth/error card) | Dispatch Detail & Assign (`M14`/`M04`), Direct Dispatch (`F01`), Reports → Generated files (`M09`), Notifications (`M13`), Account (`M10`), Auth (`M00`) & Error (`M18`) |

### Declutter and hierarchy rules

- **One gold primary button per screen:** On Today, the `Next decision` hero owns the primary gold CTA while header `New dispatch` stays secondary. Whenever a docked panel owns the primary gold action, demote the page header CTA to secondary. Export, empty-state shortcuts, and secondary entry points stay secondary. `New dispatch` appears once per screen, in the header, and opens the empty booking form from every tab; on a phone it shows its label when it is 12 characters or fewer.
- **Say each action once:** When a detail header's primary action fixes the first blocker, drop the duplicate button from the blocker strip and toolbar.
- **No repeated or developer copy:** Do not repeat the page `<h1>` as a visible sub-header (use `sr-only` `<h2>` when needed), do not repeat empty filler text across every row (use `—`), and place long operational caveats inside a `<details>` disclosure.
- **Lead rows with meaning, not IDs:** Fuel requests lead with purpose and completion records lead with job title; generated codes sit underneath in small monospace text.
- **Triage tables sit in a raised card:** Wrap the filter bar and table in one `elevation-1` `SectionCard` with `overflow-clip` (never `overflow-hidden`, which breaks sticky docked panels) so short lists end cleanly on the `#EDF0F4` canvas.
- **Status and readiness are separate:** Status pills carry only real server lifecycle states ([BR-DSP-021](../srs/m1-dispatch.md)). Missing crew, overlaps, or expired permits appear as separate warning/blocker readiness chips with an icon — never invented lifecycle statuses.
- **Unrecorded is not empty or ready:** Missing telemetry, locations, or commitments render as `"Not recorded"` (`<StatusBadge status="unknown" />`, neutral slate with dashed border and hollow ring), never as `"Ready"` or proof of availability.

## Web surfaces

### Auth (`M00`) and Error pages (`M18`)

- **Auth (`pages/auth/`):** Split shell (`lg:grid-cols-[minmax(0,1fr)_432px]`) with `public/images/auth-hero-crane.png` on the left and a centered form column on the right. Covers **Sign in** (`/login`, username-first, single-announcement `id="auth-error"` `role="alert"`, flash `InlineNotice`), **Two-step challenge** (`/login/challenge`, 6-digit OTP, 45s resend cooldown, optional 30-day trusted device), **Forgot password** (`/forgot-password`), **Reset password** (`/reset-password/{token}`, pre-validated expired-link state + 12-char strict password hint), and **Email verification** (`/verify-email`).
- **Error (`pages/error.tsx`):** Production handler (`bootstrap/app.php`) renders Inertia error pages for `403`, `404`, `429`, `500`, and `503` (`419` redirects back with a warning flash). Authenticated non-operator `403` renders inside `LiveWorkspaceShell` (`No access` + `Go to Today`); all other statuses render a centered `30rem` card with soft-tinted Lucide icon tile, copyable Reference ID, and static emergency contact fallback notice on `500`/`503`.

### Today (`M01` / `A01`)

- **Operations Manager (`M01`, `/?view=overview`):**
  - Left column (`1fr`): `Next decision` hero card (`TodayHero`, `elevation-3`, `24px` title, single gold primary CTA, `Skip` cycling, available-crane strip) → quieter `Also waiting` sheet (active SOS deduplicated whenever `SosTopStrip` is active; actions needing a reason end with `…`) → collapsed-by-default `Handled today` disclosure (actor-scoped, [IF-UI-005](../srs/interfaces.md)) and read-only `View hours` HoS modal (`GET /operations/operators/{user}/current-shift`, [FR-HOS-006](../srs/m2-assignment.md)).
  - Order of the decisions ([FR-DSP-055](../srs/m1-dispatch.md)): SOS; then, one row per dispatch, anything held back or late that starts within the hour or should already have; then crew who declined, delays, what blocks a dispatch (missing crew or equipment, a unit that can't go out), double bookings, hours, jobs ready but not sent, approvals/fuel/AI suggestions, permits, fuel anomalies. Dispatch decisions come only from the server's `attention_causes` ([FR-DSP-053](../srs/m1-dispatch.md)), so Today and the Dispatch desk word a job the same way. Today reads today and tomorrow and says so; the desk's `Needs attention` list covers every date.
  - On the first load the decisions wait, up to 15 s, until today and tomorrow are both checked, so no row or button moves under the pointer. `Checking what needs you…` holds their place and already names held units and hours limits as text. A later refresh never brings it back. Several flagged refuels never share one reason.
  - Each decision is one item per dispatch and cause, titles wrap instead of being cut, and a declined crew member is named with the reason and a `Replace crew` action.
  - Right rail (`388px`): `Today's dispatches` short agenda with `"now"` marker and a last line for the next day (`Tomorrow: 9 dispatches, 7 need crew or equipment`, opens that day's schedule, with each declined crew member named), and single-bar `Readiness` card (`Fleet →` opens `/?view=assets`), which also names up to two units that can't go out and two operators who can't be assigned, each with the reason and a link to the full list.
- **System Administrator (`A01`, `/?view=overview`):**
  - Fixed-viewport desktop layout (`1fr` + `416px` rail): `DoNowList` (open SOS view-only, missing credentials, suspended accounts, AI proposals), 6-subsystem `SystemHealthPanel` (`Database`, `Cache`, `Dispatch outbox`, `Background jobs`, `Tracking service`, `Live updates`, collapsed behind `Show details` when healthy), `AiGovernancePanel`, and `RecentAuditPanel`.

### Dispatch (`M02`, `M03`, `T01–T04`, `F01`, `M14`, `M04`, `F07`)

- **Dispatch Desk (`/?view=dispatch`):** Four scope tabs (`Incoming`, `Schedule`, `In progress`, `History`) and `List | Day | Week | Month` schedule views. `@container`-responsive `DeskJobTable` and wrapping `DeskToolbar` keep filters usable beside docked panels; on a narrow list the time moves under the title instead of being cut. The header subtitle names each number in one order, only when above zero: `3 new requests · 1 crew declined · 1 delayed · 20 need crew or equipment` (the last one counts drafts and scheduled work on every date).
  - **Rows:** the status pill is the lifecycle; `Crew declined`, `SOS`, `Needs crew`, `Delayed`, `Late` (planned start or end has passed, nobody reported a delay) and `Overlap` are separate tags. The selected row has an ink edge, not the amber of a warning. A declined job is not also tagged `Needs crew`. Rows run by start time within a group; History stays newest first.
  - **Boards:** `Day` is a 07:00–18:00 timeline (24 h times) that widens when a dispatch runs outside it and opens at the current time when its day is today, `Week` a 7-day unit grid, `Month` a six-week calendar that shows a job on every day it covers. A board loads every dispatch of its period (up to 500) and says so when there are more. `Day` and `Week` have a `No unit` lane for dispatches without equipment. `Day` shows a unit's or person's current status only when its day is today. In `Month`, `+N more` opens the day's full list: focus moves in, `Escape` closes it and gives focus back. A `Week` bar wraps its words and grows with them; a one-day bar shows its most pressing word, the rest is in its tooltip and accessible name. A `Day` bar's label stays in view inside its bar, right of the name column, when the bar starts off screen. On phones (`<768px`) `Month` fits all seven days as short cells with the job count and a problem mark; a tap opens that day's list as a bottom sheet below the SOS strip.
  - **Filters never change facts:** unit and people rows and their status come from all dispatches of the period. A filter only dims a bar (dashed outline, `does not match the filter`) or, in `Month`, hides it and shows `1 of 2 jobs`.
  - **Not checked is not clear:** until the server has answered, no `Needs attention` count is shown, no job is dimmed or called ready, and `Activate` stays locked. A failed check offers `Try again`.
  - **Panel:** one gold action. `Replace crew` comes first after a decline and opens `/operations/dispatch-jobs/{id}#replace-crew`.
- **Incoming work (`M03`):** Displays read-only Core 1 request details and the non-duplicate-detection notice ([FR-DSP-001](../srs/m1-dispatch.md)), with the header's `New dispatch` opening `F01`, which names the waiting requests with a link back. An unfinished booking or time window stays in memory when the user leaves inside the app and returns with `Your unfinished booking is still here.` and `Start over`; it is never put in browser storage. On a narrow list each request is one stacked cell with source, client and date. A rental becomes a draft in one step (`Create dispatch`, locked while it is sent); a job order asks for its time window first and shows the availability hint there.
- **Direct dispatch (`F01`, `/?view=dispatch&dispatch_create=1`):** Form with the availability hint beside it (inside the form below `xl`) + sticky action bar, creating a `manual_intake` draft; `Cancel` and `Escape` ask before throwing typed text away. A refused save shows every problem at once, focuses the first, and each message goes as soon as its field is right. `Save draft` opens the schedule on the draft's day with the draft selected. `How dispatches progress` is in the Help drawer.
- **Availability hint:** says how many of each requested type are free in the chosen window (`Free then: 3 of 5 mobile cranes · 4 of 9 crane operators`), warns in words when fewer are free than needed, and states that nothing is reserved. It never blocks saving, offers `Try again` after an error, and announces the answer once.
- **Dispatch Detail (`M14`) & Assign on one page (`M04`, `/operations/dispatch-jobs/{id}`):**
  - Overview (`2/3 + 1/3`) shows 3-line readiness checks (crew, equipment, before activation per [FR-DSP-021](../srs/m1-dispatch.md)), timeline, site pin (`F19`), requirements (`F18`), and collapsed `"Suggested"` / expanded `"AI suggestion"` panel ([BR-AI-001](../srs/shared-services.md)).
  - Before activation the page has one gold action, one line with the reason it is locked, and a `More` menu (`Cancel dispatch…` opens its dialog directly). There is no separate blockers dialog. On a phone, `Activate` in the bottom bar asks for confirmation.
  - `#replace-crew` opens the right way to replace a declined person: the assign picker before activation, or a dialog that only adds a person on a running dispatch.
  - **Assign crew & equipment** switches into the `M04` picker on the same page (`#assignment-summary`, `#crew-candidates`, `#equipment-candidates`, `#dispatch-context`, `#dispatch-details` deep-link straight into assign mode). Crane and operator candidates show server eligibility reasons ([FR-ASG-002](../srs/m2-assignment.md)), distinguishing clean `Eligible` (`Can assign`), amber `Eligible · Caution` (`Can assign · Caution` for `>= 9.0h` DOLE-OSHC shift hours or credentials expiring within 30 days per [BR-ASG-001](../srs/m2-assignment.md) and [open-issues.md #B2](../srs/open-issues.md)), and `Not eligible`. Saving assignments and activating dispatch remain separate actions.
  - **Cancel (`F07`)** explains `"All crew and equipment assignments end now."` and requires break-glass confirmation when active in the field; Admin **Force-abort** uses Class C `BreakGlassDialog` ([FR-DSP-040](../srs/m1-dispatch.md)).

### Assign and Coverage Plans (`M15`, `M19`, `M20`)

- **Scope (`/?view=assign`):** Two tabs (`Operators · N`, `Coverage plans`) plus `Fleet availability →` link.
- **Operators (`M15`, [FR-DSP-051](../srs/m1-dispatch.md), [FR-ASG-006](../srs/m2-assignment.md)):** server-paged roster in four groups (`Blocked`, `Ready to assign`, `Check availability first`, `On leave or unavailable`; [BR-ASG-007](../srs/m2-assignment.md)) with search, state chips and a date, all kept in the address. A row shows state and reason, the only role left when the other is ruled out, `CredentialLine` (certificate name and validity), `Hours today` and the jobs of the chosen day; no employee number or record id. The `400px` panel (a sheet on phones) states each fact once: Readiness, Qualifications, Hours today with **All hours for {first name}** (Reports → Hours filtered to that person), Jobs that day, then **Assign to a job** ([FR-ASG-007](../srs/m2-assignment.md)). There is no separate full window (`T14`–`T16` retired).
- **Coverage plans (`M19`/`M20`, [FR-PLN-001](../srs/m1-dispatch.md), [FR-PLN-002](../srs/m1-dispatch.md), [BR-PLN-001](../srs/m1-dispatch.md)):** Week, Month, and Quarter timelines each show four intervals with a gold `"Today"` marker, striped maintenance bars (not color-only), and a Table view listing phases and allocations with dates. Includes `F15` Confirm baseline, `F16` Phase impact preview with required change reason, and `M20` `CoverageForm` weekly shift matrix.

### Unified Fleet (`M05`, `T05–T08`) and Live Tracking (`M16`)

- **Fleet (`/?view=assets`):** One row of scope tabs (`All | Vehicles | Cranes & equipment`), a `List | Map` switch and a quiet `History` link; in the list header, search and one `Filter` whose panel opens in the page flow, with removable chips and `Clear all` ([FR-FLT-004](../srs/m3-fleet.md)). Wide left table (`1fr`) + `412px` docked `FleetDetailPane` with 7 tabs (`Overview`, `Readiness`, `Inspections`, `Work orders`, `Permits`, `DVIR`, plus `Trips` when tracking is permitted). Blocker/warning strips show inline fixes ([FR-FLT-001](../srs/m3-fleet.md)). Each problem is named once: the strip names the blocking permit and its date, and the `Permits` figure points to it. Where the panel replaces the list (under `lg`), an opened unit is its own Back step.
  - **DVIR & safety actions:** `DvirWalkaroundModal` (`<Modal size="xl">`, optional 4-angle walkaround copy per [FR-DVR-002](../srs/m3-fleet.md)), 4 DVIR filter chips, post-repair work-order release stepper with Class C managerial override ([BR-AST-005](../srs/m3-fleet.md)), Class C break-glass safety lockdown (`F09`, [FR-AST-005](../srs/m3-fleet.md)), Class B document removal (`T08`), and fleet-wide history logs (`asset_view=dvir|inspections|maintenance`).
- **Live tracking (`M16`, `/?view=assets&asset_view=map`):** Reached via the Fleet `Map` switch or Command Palette (`Ctrl K`). Desktop places the MapLibre + Stadia basemap canvas on the left (`1fr`) with a collapsible `22rem` synchronized unit list on the right (Map/List toggle on phones). Freshness segments (`All | Fresh | Delayed | Stale | Offline`) and search filter map and list together; 15-second fallback polling updates positions.
  - Feed connection state stays separate from telemetry freshness; an offline tracking service displays a single notice while keeping the unit list usable.
  - Rows lead with asset ID or personnel name, equipment identity, assigned jobsite when known (context only, never proof of GPS position), freshness, and report age. Units without coordinates remain inspectable; captured and received timestamps have distinct labels, and old coordinates read as last reported locations.
  - Overlapping markers show cluster counts and an interactive chooser (even at identical coordinates); SOS priority determines cluster grouping and anchor. Secondary map toggles sit under **Map options**; map/tile/WebGL failure preserves the synchronized list alternative. Stadia Free is development-only; paid provider configuration is required for production. Do not add synthetic weather, health, utilization, or movement claims.

### Fuel (`M07`, `T09–T10`, `F08`, `F31`)

- **Surface (`/?view=fuel`):** `Requests` (default, so requests that wait for a decision come first), `Fuel logs`, and `Weekly summary` (`T10`) inside a raised `elevation-1` `SectionCard` with `400px` docked `DetailPanel` on row selection. `Requests` shows **Review flagged refuels (n)** only when some wait; it opens `Fuel logs` filtered to `Flagged, to review`, for every week.
- **Weekly summary ([FR-FUL-020](../srs/m5-fuel.md), [FR-FUL-022](../srs/m5-fuel.md), [FR-FUL-032](../srs/m5-fuel.md)):** Answers "what did we spend and burn this week, and which unit burns too much, and why?" in this order: week picker (previous, date, next, `This week`) > `Spent`, `Fuel used`, `Flagged refuels`, each with the change from the week before in words and sign > `Over expected` (unit, average and highest over, actual and expected rate, each refuel linking to its request, then `Not evaluated` units with the reason) > `More than requested` (only when there are any) > `Fuel by unit` > `Refuels logged this week`, 25 a page > closed details `Prices, sources and stations`. Every comparison comes from the server. A week with no evaluated unit says so and is never called normal. A week holds the refuels logged in it (Manila); one pumped on an earlier day also shows `Pumped …` with `(phone time)` or `(entered by office)`. When nothing is priced the spend reads `Not recorded`, and spend is not compared while either week has litres without a price. The same report is `Reports → Fuel summary`.
- **Request lifecycle & filters ([BR-FUL-010](../srs/m5-fuel.md), [FR-FUL-003](../srs/m5-fuel.md)):** Covers all 8 statuses (`submitted`, `forwarded`, `approved`, `rejected`, `verified`, `logged`, `withdrawn`, `cancelled`) plus `expired_po` and `fuel_source` (`petron_partner`, `on_site_bowser`, `other_retail`) filters.
- **One-step release & Petron POs ([BR-FUL-012](../srs/m5-fuel.md), [FR-FUL-004](../srs/m5-fuel.md)):** Reviewers holding `fuel.forward` + `fuel.approve` + `fuel.verify` execute **Approve & release** in one dialog (smart-defaulting `fuel_source` by asset mobility, issuing monotonic `FPO-YYYY-NNNN` PO numbers with 4–168h expiry and optional external PO cross-reference; a separate **Release fuel** step remains for split-role flows). Released requests expose **Print PO slip** (zero-PII mPDF) and `More` actions: **Extend expiry…**, **Reissue / change station…**, **Record refuel (office proxy)…** (Operations Manager only, [BR-FUL-023](../srs/m5-fuel.md)), and **Cancel request…**. **Reject** (`F08`) lives in `More` with server-enforced reason ([BR-FUL-013](../srs/m5-fuel.md)).
- **Receipts & variance ([BR-FUL-022](../srs/m5-fuel.md)):** Distinguishes `Bowser (not required)`, `Charge slip attached` / `Receipt attached`, `Receipt archived`, `No receipt, needs review`, and `No receipt, reviewed`, plus station-mismatch and office-proxy callouts. Variance badges surface `km/L` (road vehicles) or `L/hr` (cranes) alongside `Qty vs requested` (`>= +15%` soft anomaly banner). The capability-gated page header button `Export fuel` (`F31`) is the only export button; it opens the shared export form with the two fuel files (CSV or PDF), filled in with the week on screen on `Weekly summary`; **Prepare file** then shows the message that says when the file is ready. Past exports are under `Reports → Generated files`; users without Reports keep `Recent fuel exports` on Fuel.

### Reports Hub (`M08`, `M09*`)

- **Operations Manager only (`/?view=reports`, [FR-RPT-001](../srs/shared-services.md)):** opens on `Overview`, one line per module (headline, what needs a look, each a link to its report). `?report=` names the report; the reports are grouped by module. From `56rem` of content width the groups are one row of tabs with the reports of the open group on a second row; below that, one grouped `Report` select.
  - `Dispatch`: `Dispatch results` (`dispatch`), `Completion records` (`jobs`, `M08`, read-only with docked `400px` panel; records flagged by `job_report.meter_below_current` show a `Meter below current` badge, discrepancy warning, and read-only `Open {asset_code} in Fleet →` + `View asset weekly →` deep links with zero edit/approve/reject controls per [BR-REC-001](../srs/shared-services.md) and [BR-REC-003](../srs/shared-services.md))
  - `Assignment`: `Operators` (`operators`), `Hours` (`hours`, `M09h`, DOLE-OSHC shift history)
  - `Fleet`: `Fleet use` (`utilization`, opens first), `Inspections & maintenance` (`inspections`: `M09i` Field DVIRs, `M09w` Workshop inspections, `M09m` Maintenance)
  - `Cranes & equipment`: `Equipment use` (`utilization&scope=equipment`, with `Cranes only`; opens first), `Asset weekly` (`asset`, `M09b`)
  - `Fuel summary` (`fuel`, `M09f`, the same weekly report as Fuel → `Weekly summary`; a refuel opens on Fuel)
  - `SOS incidents` (`sos`, `M09s`, read-only history with docked panel)
  - `Generated files` (`exports`, `M09`: the files already made, with download, retry and expiry)
- **One period control:** `This week` (default), `Last week`, `This month`, `Last month` or `Own dates`, kept in the address as `from`/`to`. Lists of records also offer `All dates` (`days=all`). `Asset weekly` keeps its own week: it opens on the week of the chosen period (`All dates`: this week) and says so when the period is longer than that week.
- **One export button and one export form:** `Export report` (`New export` on `Generated files`) opens `ReportExportDialog`, filled in with the open report and its days; it shows how many rows the file would have before it is prepared, says which date the days count by, and then offers the ready file.

### SOS Incidents (`M12`/`T12`), Notifications (`M13`), and Account (`M10`)

- **SOS incidents (`/?view=sos`):** `Active` triage and web-only `History` (`All` / `Resolved` / `False alarms` with synchronized List/Map plotting 30-day trigger locations per [FR-SOS-002](../srs/shared-services.md) and [BR-SOS-008](../srs/shared-services.md)). Open incidents surface a state-aware `"What to do now"` checklist immediately below the crimson header (**Acknowledge** as Step 1) and a read-only zero-phone `Company emergency contacts (order 1 → N)` roster alongside the worker's `Call {firstName}` (`tel:`) action when stored. Operations Managers acknowledge, coordinate, and resolve via a single header `Resolve incident` (`F39` `SosResolveModal`) or mark false alarm ([BR-SOS-003](../srs/shared-services.md), [BR-SOS-006](../srs/shared-services.md)); System Administrators inspect read-only.
- **Notifications (`/?view=notifications`):** Header bell popover shows up to 6 items (`All` / `Unread`); full page (`880px` feed + `256px` aside) filters by category tabs only (`All`, `Safety`, `Dispatch`, `Fuel`, `System` — no search input) grouped under `Safety · Needs you`, `Dispatch`, `Fuel`, and `System`. Rows use calm secondary actions while `SosTopStrip` owns emergency urgency.
- **Account (`/account`, `/settings`, `?tab=profile|security|activity`):** `max-w-5xl` 2-column settings layout (`240px` left rail + multi-card content) covering Profile (modal `F21` + inline phone + 2-step Change email), Security (password update, two-step verification locked `Enforced` for Admins, trusted devices hidden for Admins), and Sign-in Activity (sessions + revoke + history).

### Administration (`A02`–`A06`, `A21`)

- **Users & access (`/?view=users`):** Keyboard-navigable `Accounts` (`A02`, `1fr` table + `27rem` docked inspector on `xl:`, `Create account` + `TempPasswordDialog`, Class B Suspend/Reset/Change role), `Personnel credentials` (`A03`, full-width compliance matrix), and `SOS contacts` (`A21`, encrypted E.164 escalation contacts ordered by `Order #` with escalation-order reorder per [FR-SOS-003](../srs/shared-services.md) and manual-escalation notice per [BR-SOS-005](../srs/shared-services.md)).
- **AI advice (`/?view=gpt-recommendations`):** Telemetry KPIs, pending recommendations, 90-day paginated history, circuit-breaker Pause (`PauseAiDialog`) / Resume, and `32rem` wide `Drawer` detail. Admin Accept is hidden (`!isAdmin`).
- **Audit trail (`/?view=audit`):** Server-filtered `@container`-responsive table (`When`, `What happened`, `Details` on phones; `Who` at `@md`, `Record` at `@lg`), zero `#DCFAE6` green pills, `<Modal size="lg">` before/after diff inspector, `"Show everything from this request"` (`request_id`) filter, and `#audit-exports-heading` (`Recent exports`) CSV/PDF queue.
- **Archived dispatches (`/?view=archive`):** Full-width table (loaded 100 sample) + `DetailPanel mode="overlay"` slide-over + Class A `StandardDialog` restore (`focusCancel`, optional reason).

## Component, overlay, and surface rules

### General component rules

- Use explicit verb–object labels (`Activate dispatch`, `Release asset`, `Approve & release`).
- Avoid nested cards; inside a card use headings, spacing, and flat dividers (`SectionCardBody flush`). Nesting a `SectionCard` logs a `console.error` in development (`components/ui/surface.tsx`).
- Loading uses skeletons; empty states explain the next useful action.
- Errors stay near the field/action, preserve entered data, and manage submit-time error summary focus (`FormErrorSummary`, `useFormErrorFocus`).
- Disabled/locked actions remain focusable (`aria-disabled="true"` via `Button locked`) and explain the unmet rule in plain language when safe to disclose. `DetailPanel` action bars use `flex-wrap items-center gap-2` with unified button heights and `h-9 w-9` (`min-h-11 min-w-11` coarse) `More` triggers so locked primary CTAs never collide with overflow controls at `1024–1440px` or 200% zoom.
- Menus and dialogs escape clipping and restore focus on close (`useFocusTrap` returns focus to the trigger, or to `main[tabindex="-1"]`, never `<body>`).
- Table rows never display inline solid-red `Delete` buttons beside `Edit`; destructive row actions live inside the WAI-ARIA APG `RowActions` (`...`) overflow menu (`components/ui/row-actions.tsx`) and open a Class B `DestructiveDialog`.
- Confirmations name the record, consequence, and approval requirement.
- **Crane type check (`CraneTypeConfirmation`, `components/personnel/crane-type-confirmation.tsx`, BR-ASG-009):** every place that saves or activates a crane operator on another crane type shows the same warning box with a labelled tick beside the save button; the button stays enabled and, without the tick, says what is missing and focuses it. A certificate that states no type gets only the grey note `Crane type not stated on certificate`.
- `DateTimePicker` closes only on `Apply`, `Cancel` or `Escape`. A time shortcut keeps the chosen date; `Cancel` and `Escape` restore the value it opened with. Its backdrop stays below the SOS strip. The chosen value and the buttons stay in view while the calendar scrolls, and the popup never covers its field or the SOS strip. The calendar is an ARIA grid (arrows, `Home`/`End`, `Page Up`/`Page Down`). An empty `End` opens on the start's date, one hour later.

### Dialog classes (`components/ui/dialog-classes.tsx`)

| Class | Component | Behavior & focus | Representative actions |
| :--- | :--- | :--- | :--- |
| **A — Standard** | `StandardDialog` | Primary gold confirm verb; optional `focusCancel` for cautious actions | Archive dispatch restore (`focusCancel`), Fuel approve/release/extend/reissue, SOS contact add/edit |
| **B — Destructive** | `DestructiveDialog` | Safe button (`Keep…` / `Stay…` / `Cancel`) autofocused on left; solid danger confirm on right | Suspend account, Reset password, Change role, Reject proposal, Pause AI advice, Remove credential, Remove document, Deactivate contact, End assignment, Discard draft, Leave without assigning, Reject/cancel fuel |
| **C — Break-glass** | `BreakGlassDialog` | Red top edge (`border-t-4 border-t-danger-solid`), impact list, required reason, typed record ID match, audit warning, safe button autofocused | Force-abort ([FR-DSP-040](../srs/m1-dispatch.md)), Safety lockdown ([FR-AST-005](../srs/m3-fleet.md)), Maintenance override release ([BR-AST-005](../srs/m3-fleet.md)), Active field cancel |
| **Non-dismissable reveal** | `TempPasswordDialog` | Blocks Escape, backdrop click, and close button until password is copied or `"I've saved it"` is checked | One-time temporary password reveal after account creation/reset |

### Overlays, stacking, and SOS non-interference

- **Docked panel vs. modal drawer:**
  - A `DetailPanel` (`components/ui/detail-panel.tsx`) docked beside its list (`>=1024px`) is non-modal (`role="region"`, no scrim, no focus trap); `Escape` closes it and returns focus to the triggering row. Below `1024px` it switches to `<Drawer width="default">`, and below `768px` to `<Drawer width="full">`.
  - Any slide-over overlay uses `<Drawer>` (`components/ui/drawer.tsx`): `role="dialog"`, `aria-modal="true"`, portaled to `document.body` at `--z-drawer` (`40`), positioned below `--sos-strip-offset`/`--sos-strip-h`, marking `#workspace-navigation` and `#workspace-content` `inert` so `SosTopStrip` remains clickable and focusable.
- **No native `dialog.showModal()`:** Native `<dialog>` `showModal()` enters the browser Top Layer and makes `SosTopStrip` inert. All web modals and drawers must use `<Modal>` (`components/ui/modal.tsx`) or `<Drawer>` instead.
- **Stacking (`hooks/use-overlay-stack.ts`):** Both `<Drawer>` and `<Modal>` portal into `document.body` and register with LIFO `useOverlayLayer`. A confirmation opened from a drawer sits above it (`--z-modal: 50 > --z-drawer: 40`); the first `Escape` closes the confirmation and the second closes the drawer. Both `<Modal>` and `<Drawer>` expose a focusable `Go to active SOS` link whenever `#sos-alert-strip` is present.
- **Overlays step aside for an SOS (`lib/sos-visit.ts`):** Once a visit to the SOS page starts, every open `<Modal>`, `<Drawer>`, date picker and shell overlay leaves the screen without a question, also while the page still loads, and focus goes to `#workspace-content`. If the visit fails, dialogs come back as they were. When the SOS page is already open, only the shell's own popups (help, search, notifications, mobile menu) close. `useScrollLock` counts the overlays that hold the page still, so it scrolls again whatever order they close in. Leaving this way closes a dialog, so a form with typed work keeps it with `useKeptDraft`: `Approve & release` does so per request in this tab and says so when it is opened again.

### Feedback after an action

- **List or form success (`SuccessToast`, `components/workspace/success-toast.tsx`):** Portaled to `document.body` inside `role="region" aria-label="Notifications"` at `--z-toast` (`45`) with `role="status"`. Top-right soft green one-line banner with Dismiss button; stays at least `5s + 60ms/word` (`10s` minimum with an action) and pauses on hover or focus (WCAG 2.2.1). Suppresses and pauses while any `[data-modal-dialog="true"]` is open so toasts never float over modal backdrops. Toast `Undo` is intentionally omitted on audited state-machine mutations ([BR-AUD-001](../srs/shared-services.md)). The updated row or status pill must also reflect the change so the toast is never the only feedback.
- **Record detail pages & exports:** Use inline status banners under the header on dispatch detail pages; keep queued export status inline inside export dialogs/surfaces without nested modals. Errors and warnings always stay inline.
- **Open shift after a replacement (`OpenShiftNotices`):** an inline, announced warning above the page content that stays until dismissed; never a toast and never over the SOS strip.

### Surface primitives (`components/ui/surface.tsx`, `table.tsx`, `stat.tsx`)

- **Two-tier tab placement:**
  - **Tier 1 (module scope tabs):** Always render `<SegmentedTabs>` directly below `<h1>` on `--color-canvas` (`16px` top/bottom margin — never beside `<h1>`, inside `FilterBar`, or inside an extra white bar). Applies consistently across `Dispatch`, `Assign`, `Fleet`, `Fuel`, `Reports`, `Notifications`, and `Users & access`.
  - **Tier 2 (in-record / sub-panel tabs):** Render underline tabs flush inside the white sheet (`border-b border-line`) for secondary views inside a detail panel or modal (`FleetDetailPane`, `OperatorDetailModal`).
- **`SectionCard` (`SectionCardHeader`, `SectionCardBody`, `SectionCardFooter`):** One per logical section on the `#EDF0F4` canvas — white surface, `1px` `--border-raised` border, `12px` radius, `elevation-1` shadow, `12px × 16px` header with `15px` semibold title, named region via `aria-labelledby`. Never nested.
- **`ContextBand`:** Full-width border-bottom white band under a page header holding record context; no radius, named region.
- **`FilterBar`:** Named `role="group"` bar (`.ui-filter-well`, flat white `--surface-1` in v3) at the top of a list card, at least `h-row` (`40px`) tall.
- **`SegmentedTabs`:** `#E2E7ED` (`--surface-inset`) rounded track with elevated white active pill (`#FFFFFF` + `#0F172A`), symmetric `px-3.5` padding, `aria-hidden` count badges, roving-tabindex arrow keys, and `>=44px` mobile/coarse targets (`min-h-11 min-w-11`).
- **`Table`:** `<Table density="compact">` sets `40px` (`h-row`) desktop / `48px` touch rows and sentence-case headers. `<Table stack>` collapses rows into labelled blocks below `760px` viewport / `600px` (`37.5rem`) container width (`label` required on every `TableCell`).
- **Metrics (`Stat` vs. `DataPair`):** Use `Stat` for a comparable set of figures; place a lone metric inline with `DataPair` or in a section header.

## Required states

Every operational surface deliberately handles: **loading**, **empty**, **validation error**, **authorization denied**, **stale/concurrent update**, **success**, **disabled/safety blocked**, and — where relevant — **offline**, **queued**, **syncing**, **conflict**, **synchronized**, **live**, **delayed**, **stale**, and **offline telemetry**.

- **Web workspace (`apps/operations/`):** Implements loading skeletons, instructional empty states, inline field validation with error-summary focus management, typed notices, stale-version refresh and 2-minute freshness indicators, explained `aria-disabled="true"` locked actions, and responsive navigation/detail layouts. Live tracking implements MapLibre map/list views with configurable Stadia basemap, visible attribution, 15-second fallback polling, and synchronized list fallback on map/tile/WebGL failure.
- **Native field client (`packages/field-mobile/`):** Implements the field shift workflow, offline SQLite outbox (`queued`, `syncing`, `failed`, `conflict`, `synchronized`), background/on-site location sharing, and 48–56dp touch-first safety controls. See [mobile.md](mobile.md).
- **Telemetry freshness thresholds (`apps/operations/app/Platform/Tracking/Models/LocationUpdate.php`):**

  | Freshness | Server rule | Semantic role | Label + icon required |
  | :--- | :--- | :--- | :--- |
  | **Fresh** | `<= 3 minutes` (`<= 180s`) | Success (green) | Yes |
  | **Delayed** | `> 3` and `< 15 minutes` (`< 900s`) | Warning (orange) | Yes |
  | **Stale** | `15–30 minutes` (`<= 1800s`) | Critical / danger (red) | Yes |
  | **Offline** | `> 30 minutes` (`> 1800s`) or client reported offline | Neutral (slate) | Yes |

## Accessibility acceptance

- Meet WCAG 2.2 AA contrast (`>= 4.5:1` text, `>= 3:1` UI components and focus indicators) in both light and dark modes.
- Provide complete keyboard flow, skip links (`Go to active SOS`, `Skip to workspace`), roving tabindex where appropriate, and neutral high-contrast visible focus (`--color-focus-ring`).
- Give all controls accessible names/descriptions and announce async results (`role="status"`, `role="alert"`).
- Support `prefers-reduced-motion: reduce`, `forced-colors: active`, print styles, and functional layouts at 200% zoom.
- Never rely on color alone for status, timelines, or map markers.
- Provide a synchronized list alternative for every map.
- Preserve and restore focus after dialogs, drawers, and popovers close.

## GPT presentation

- Label output as **AI suggestion** (or **AI advice** on the Administrator governance surface), never as an executed action ([BR-AI-001](../srs/shared-services.md)).
- Show reasons, assumptions, conflicts, source freshness, and model time.
- Separate reviewing/accepting a recommendation from activating a dispatch; `"Review & apply"` opens the normal assignment picker.
- Revalidate conflicts on the server before mutation; stale or failed suggestions state so and offer refresh rather than serving stale answers.
- Record and display the responsible human actor in audit history.

## Known implementation drift (open code debt)

Audited and remediated on 2026-12-02 against `apps/operations/`. Dark-mode CSS token parity (12 tokens + recessed `#0f172a` inset), Instrument Sans weight `700` + metric fallback, SOS top-strip `data-has-sos` wiring and `project-planning` migration off native `showModal()` onto `<Drawer>`/`<Modal>`, zero row left accent bars, neutral `--color-focus-ring` on inputs, `elevation={2}`, reduced-motion SOS halo, `Stale` danger alignment, `HelpDrawer`/sidebar/account `44px` targets, sentence-case labels, `Reports` `?asset=` deep links, `CanonicalStatusBadge` icon-first/non-live defaults, single header `Resolve incident` (`F39`), content-hugging docked panels (zero `min-h-[808px]` dead space), Two-Tier Tab Placement, and cobalt `<ActionLink>` styling were resolved in the 2026-12-02 remediation passes.

Remaining low-risk migration debt (do not add to it; fix opportunistically):

1. **Legacy surface & radius debt:** Deprecated `Panel` (`components/ui/card.tsx`) is still imported in 15 legacy files; `rounded-2xl` (`16px`) remains in `sos-response-queue.tsx`, `live-dispatch-workspace.tsx`, and `notification-center-popover.tsx`.
2. **Overlay polish:** `RowActions` does not portal out of overflow-clipped containers; `user-management-workspace-section.tsx:1402` uses a custom `27rem` tablet overlay instead of `<Drawer>`; active field Cancel (`F07`) uses a custom `<Modal>` instead of `<BreakGlassDialog>`.
3. **Duplicate triggers & unused files:** `AdminToday` includes active SOS in `DoNowList`; unused legacy files (`V3Illustration`, `DetailLayoutContainer`, `DispatchStatusTracker`, `SosHeaderBadge`, `live-workspace-sections.tsx`) have zero production call sites; `?view=approvals`/`?view=tracking` fall back to `overview` client-side; `SECTION_FILTER_PARAMS` in `workspace-navigation.ts` omits several dispatch and fleet query params.

### Visual reference credits

Structural anatomy for the 2026-12-02 Web v3 alignment (recessed dark inset/divider/pill contrast hierarchy, borderless light-mode data rows, zero-gold elevated active navigation pills, and crisp modal header/subtitle/close layout — adapted strictly into Core-2 tokens and primitives) drew inspiration from:

- Tanjim — Minimal Task Management List Dashboard (`https://x.com/Tanjim38/status/2000826468386136166`)
- componest — Responsive Expandable Issue Table Component (`https://x.com/componest/status/2112057747739172953`)
- Dilan Oktay — SaaS Subscription and Account Management Table UI (`https://x.com/DilanOktay80/status/2003911149516165308`)
- Lynel — Invite to Project Collaboration Modal (`https://x.com/LynelSkroll/status/1998324128818872559`)

## Design QA checklist

- Is the next operational decision visible without losing record context?
- Does the screen have at most one gold primary CTA and zero duplicate actions?
- Are safety blocks, break-glass confirmations, and active SOS unmistakable and never blocked by overlays?
- Does each role see only relevant navigation and authorized data?
- Are stale, offline, unrecorded, and conflict states visible before action?
- Is every status understandable without color, in both light and dark modes?
- Are touch targets `>= 44px` on web phones/coarse pointers (`>= 48dp` on Android)?

## Reusable design implementation prompt

Use this prompt when asking an implementation agent to create or refine a Core Transaction 2 web interface. For `packages/field-mobile`, point the agent at [mobile.md](mobile.md) and [mobile-lifecycle-v1.1.md](../prds/mobile-prd/mobile-lifecycle-v1.1.md) instead.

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
1. Read Docs/README.md, Docs/design/Design.md, and the relevant Docs/srs/ and
   Docs/product/ documents.
2. Inspect the affected Laravel route, policy, request/action, view model,
   React components, CSS tokens (resources/css/app.css), and focused tests.
3. Treat Docs/srs/ as authoritative for requirements and migrations/code/tests
   as current implementation evidence. Do not add to known implementation drift.

Required behavior:
- Keep Laravel authoritative for permissions, validation, state transitions,
  safety rules, optimistic concurrency, transactions, and audit behavior.
- Use Web v3 tokens (Instrument Sans, #EDF0F4 canvas, #FFFFFF sheets, neutral
  --color-focus-ring, at most one #FFBF00 gold primary CTA per screen, zero
  left accent bars on rows, sentence-case labels).
- Use standardized dialog classes (StandardDialog, DestructiveDialog,
  BreakGlassDialog, TempPasswordDialog) and <Drawer>/<Modal> — never native
  dialog.showModal() — so SosTopStrip remains reachable at --z-sos: 60.
- Handle loading, empty, validation error, authorization denied, stale/conflict,
  success, and explained aria-disabled safety-blocked states.
- Frame GPT output as an expiring, explainable AI suggestion that opens the
  normal picker and revalidates before mutation.

Accessibility and verification:
- Meet WCAG 2.2 AA in both light and dark modes (verify dark token parity).
- Preserve keyboard flow, neutral visible focus, async announcements, focus
  restoration, reduced motion, forced-colors, and 200% zoom.
- Pair status color with text and an icon/shape; keep synchronized list
  alternatives for maps; maintain >= 44px touch targets on <768px/coarse input.
- Add focused tests covering authorization, validation, state transitions,
  conflict handling, audit, and accessibility semantics, and verify them.
```
