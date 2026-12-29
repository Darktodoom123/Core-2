# Office dispatch workspace

Implemented Web v3 behavior, last reviewed 2026-12-22.

Core 1 owns project management. Core 2 schedules dispatch jobs, assigns eligible
people and assets, coordinates operational coverage, and follows field execution.
Creating a local coverage record does not create or synchronize a Core 1 project.

## Daily workflow

1. **Incoming:** job orders (Core 1 Job Order Registration) and delivery
   rentals (Core 1 Rental Management) wait in a server-paginated list, sorted
   emergencies first, then by requested date, and filterable by type. Opening
   one shows its Core 1 details read-only and the fleet unit it needs with an
   operator. Core-2 does not auto-detect manual-draft duplicates; the manager
   compares against Schedule (`FR-DSP-001`). **Create dispatch** → **Create
   draft dispatch** assigns the reference on the server (`DSP-SRV-…` for job
   orders, `REN-DSP-{id}` for rentals), sends times with the browser's offset,
   and opens **Schedule** on that day with the new dispatch selected. **New
   direct dispatch** in the header opens the full-page direct dispatch flow
   (`source_type = manual`, **Save draft**) with unsaved-draft exit protection.
   Core 1 is not connected yet; `Core1IncomingWorkSeeder` supplies sample
   orders for real fleet units until it is (no in-app order simulator). Use the
   **Include already dispatched** toggle to revisit requests already in
   `dispatching` without inflating the unhandled Incoming badge count; from an
   existing Dispatch Detail page, **Create another dispatch…** creates follow-up
   dispatches from the same request ([FR-DSP-004](../srs/m1-dispatch.md)).
   Incoming rental rows and linked dispatch detail pages also expose office
   checkout, return, and cancel controls (`RentalCommercialControlBox`,
   [FR-RNT-001](../srs/shared-services.md)).
2. **Schedule:** the default view starts today. The date shows in words
   ("Today, Wed 7 Oct") with previous/next buttons and a native date picker,
   paired with the `List | Day | Week | Month` segmented display switch on
   desktop (phones get the stacked list only). The **Schedule** table shows
   `Status`, `Dispatch`, and `When` (`In progress` shows `Status`, `Dispatch`,
   `Crew & unit`, `Last event`; `History` shows `Outcome`, `Dispatch`,
   `Client & unit`, `Closed`). Selecting a row opens a docked detail panel
   beside it with the work window, site, readiness summary, and **Open
   dispatch** (which opens the full `M14` Dispatch Detail page). Nothing is
   open until a row is selected. An empty list says why: no filter match (with
   **Clear filters**) or nothing on that day (with **Review incoming work** and
   **Go to today**).
3. **In progress:** follow active dispatches (`dispatched` through `working`),
   narrowed by stage chips, and open their **Field execution** details.
4. **History:** search all permitted terminal dispatches (`completed` or
   `cancelled`), filter by outcome, and page through their recorded outcomes.

Incoming, Schedule, In progress, and History use server pagination with 25
records per page. Search, source, view, and schedule interval apply before
pagination. Totals and page coverage are shown; the calendar displays the current
page and warns when the selected period has additional pages. Changing a search
filter resets the page. Search failures show **Retry** and identify the fallback
as a limited workspace snapshot.

In the list, “Needs attention” covers every permitted open dispatch on any date:
it is the same number as the page header, and choosing it lists exactly those
dispatches. On the calendar it covers, and names, the period on show. “Needs
assignment” covers the current search, source, view, and schedule period. Attention filtering runs against the
complete server result set and covers any pending reassignment approvals,
rejected assignments, unassigned preparation jobs, assignment overlaps,
unavailable assigned assets, and visible dispatch advisories. It summarizes
recorded issues and is not a readiness decision; the detail workflow and server
activation check remain authoritative. “Needs assignment” is available in
Schedule, where it includes drafts and preparation jobs missing either people
or assets.

**Coverage plans** (operating phases, equipment reservations, crew coverage, and
linked shifts) and the full-page **Operators** roster live under **Assign**
(`/?view=assign`, **Operators** and **Coverage plans** tabs). Its
Week/Month/Quarter timeline is distinct from the daily dispatch calendar. See
[operational coverage](dispatch-project-planning.md).

A secondary **People & assets** reference drawer (`DispatchResources`) also
remains available from the desk when toggled, defaulting to the selected job's
date and surfacing recorded availability, fleet readiness, and commitments found
in currently loaded dispatches. Missing commitments are explicitly not treated
as proof of availability. Asset rows distinguish a maintenance block, missing or
failed workshop inspection clearance, and a non-dispatchable operational status.
The selected dispatch's readiness lines show its saved crew and saved equipment
separately. An Available asset awaiting its first workshop inspection can be
selected for planning, with that inspection shown as an activation constraint.
Activation requires a completed passing workshop inspection (`BR-AST-007`). A
clean DVIR cannot replace workshop clearance; a later failed inspection or
defective DVIR removes it. The Operator performs the assigned job's signed
pre-trip DVIR after activation, before advancing to `en_route` (`BR-DVR-001`).
Releasing maintenance retains its separate post-repair verification rule
(`BR-AST-005`).

Each selected non-terminal dispatch also has **AI assistance**, collapsed
behind a button in the detail panel. Completed and
cancelled records show historical resources and recorded outcome evidence without
assignment or AI request controls. With
`OPENAI_BLOCKER_RESOLUTION_ENABLED=true`, it addresses one actionable resource
blocker at a time. For a job with a typed resource plan, it selects the first
incomplete crew role or equipment type after checking existing assignments,
then vets up to three eligible options. When there are two or three options,
OpenAI GPT-6 Luna ranks them and selects which verified fact to emphasize. The
server renders each reason from that fact. With zero or one eligible option,
the server supplies the guidance directly, without a model call or AI quota use;
the card labels this as a recorded eligibility check. **Review option** opens the
existing assignment or reassignment picker with that candidate selected. The
Operations Manager confirms the change there, and the normal authorization,
version, eligibility, conflict, and safety checks still govern saving (no
pre-activation approval gate applies to any priority per `BR-DSP-032`). Advice
expires after 15 minutes or when its dispatch context changes. If no eligible
option exists, the card gives manual guidance without a model call. Project
shifts guide authorized planners to **Fill coverage** in **Assign → Coverage
plans**. Permits and safety blockers remain in the readiness workflow; AI advice
never clears them.
The blocker card shows the check time and validity window, consistent recorded
availability/credential or asset-readiness and schedule facts, and a named
review action for each option. Governance history links appear only for roles
that can open that section. The dispatch header shows a compact result state.
While the new flow is disabled, the existing `dispatch_assignment` advisory
remains the on-request workspace experience. Its AI-generated explanations
require human verification. The server rejects suggestions with clock times
outside the job's local scheduled window, hydrates proposed resource facts
from vetted candidates, and marks resources beyond recorded typed quantities
as optional and unselected. The manager may select them deliberately. Prior
recommendations stay available in governance history. The server-vetted
blocker flow is disabled by default until a controlled rollout.
Expired or stale proposals are hidden from the job card and require refresh;
manual assignment remains available. If selected resources leave typed crew or
equipment requirements unmet, the confirmation dialog names those remaining
requirements and states that saving the partial assignment does not make the
dispatch ready to activate.

Active and `completed` dispatches opened through **Monitor field execution**
use an execution-focused view for office users ([FR-DSP-032](../srs/m1-dispatch.md)).
It leads with the recorded dispatch status, status milestones when their audit
events exist, recent field reports, authorized shared location evidence, and
current assigned resources (plus rental handover and commercial controls in
`RentalCommercialControlBox` when applicable). It distinguishes planned
coordinates from a last shared location and device capture time from the time
received by operations. Missing or permission-limited evidence is shown
explicitly; status never implies arrival, completion, telemetry freshness,
inspection clearance, or an ETA. Resource reassignment and lifecycle/admin
controls remain available through their existing authorization boundaries,
while preparation and activation controls are omitted for active work.

## Preparation and safeguards

The detail workflow leads with saved readiness, missing saved assignments and
actionable blockers; additional blockers remain available through a counted
disclosure. Unsaved choices are explicitly distinguished from saved readiness.
Candidate groups use compact empty states and hide unrelated types when filtered.
The existing detail workflow (`M14` overview → **Assign crew & equipment** `M04`)
reviews schedule and requirements, selects resources, and checks readiness
before direct activation across all priorities (`BR-DSP-032`). Server
authorization, eligibility, conflicts, safety, optimistic versions, and audit
behavior remain authoritative. The desk summarizes recorded issues; it does not
bypass checks.
The site weather panel requests Open-Meteo conditions only for pinned site
coordinates. Missing coordinates and provider failures display an unavailable
state. Weather observations do not assert ground bearing, lightning distance,
or lift clearance; site measurements and operational procedure govern those
decisions.
The preparation Resources step and the assigned-resource summary expose an
**Assign crew & equipment** entry point when the existing capability allows it.
Non-project jobs also expose **Change date and time** on Dispatch Detail
(`PATCH /operations/dispatch-jobs/{dispatchJob}/reschedule`,
[FR-DSP-011](../srs/m1-dispatch.md)). The
picker keeps People and Equipment in one staged review, with server-backed
search and pagination, eligibility evidence, assigned-resource protection, a
persistent selection summary, and a primary action labelled **Save assignments**. Reassignment uses the same picker with one compatible candidate,
keeps the current assignment visible, and leaves **End** as a separate action.

Direct manual intake records minimum crew counts by role and equipment counts
by type separately from the free-text job brief. A draft may be saved with an
incomplete minimum plan, but activation is blocked until at least one crew
role and one equipment type are recorded and active assignments satisfy every
count. The Operations Manager can revise the plan on a draft or scheduled
dispatch; the change uses the job version and does not open an approval. Older manual jobs without a typed plan also show
a blocker and can be completed from the preparation view. Upstream service and
rental handoffs retain their source-specific requirements until their own
typed mapping is defined.

Returning from detail preserves desk date, filters and selected job. Linked
coverage dispatches retain their phase context, including after mutations.
On phones, selecting a job reveals its details with a Back to results action.
Returning restores the originating row focus and list scroll position, including
after a separate detail-page visit when session storage is available.

Field operators retain the assigned-work interface. The previous office surface
is available with `dispatch_workspace=classic` for compatibility.

## Current limits

The initial workspace snapshot still loads at most 100 jobs, prioritizing active
and preparation work. The paginated desk search removes that limit for finding
and browsing jobs.
People & assets commitments combine the initial snapshot and the current search
page and do not
include Core 1 reservations unless they exist in Core 2's records. Core 1
synchronization is not implemented by this interface rebuild.

## Verification

Focused Playwright browser journeys (`apps/operations/tests/Browser/`), React
unit tests (`npm run test:unit`), and Pest feature suites
(`composer test:operations`) cover the dispatch desk, assignment picker,
readiness blockers, and AI advisory boundaries. See [Design.md](../design/Design.md)
and the [SRS](../srs/m1-dispatch.md) for the authoritative design and
requirement contracts.
