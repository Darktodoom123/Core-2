# Operational resource coverage

Last reviewed: 2026-12-22.

Implemented under **Assign → Coverage plans** (`/?view=assign`, **Coverage plans** tab). The
daily dispatch desk (**Dispatch**) provides Incoming, Schedule, In progress, and History.
Coverage links operating phases to ordinary dispatch jobs, keeping their existing
safety, acceptance, activation, cancellation, and reopening workflows. The legacy
Project plans URL remains compatible. See [the office workflow](dispatch-workspace.md).

## Ownership and current integration

Core 1 remains the project owner. A Core 2 plan records the Core 1 project reference, client, and site for operational planning; creating this record does not create or update a Core 1 commercial project.

Workforce Management owns corporate rosters, rotations, and leave. Core 2 assigns eligible personnel to shifts using currently recorded account status, personnel availability, qualifications, and dispatch commitments. The upstream roster synchronization described in [the workforce boundary](../srs/interfaces.md) and [integration contract](../architecture/hr-workforce-integration.md) is not implemented by this feature. Crew candidates are Operators from the application's user-linked personnel model.

## Coordinator workflow

1. Open **Assign → Coverage plans** (`/?view=assign`) and add a local coverage record with the source project reference; saving redirects directly to `/?view=assign&assign_tab=coverage&project={id}`.
2. Add phases with dates and required operators and drivers per shift. Expand a project on the Week, Month, or Quarter timeline and select a phase.
3. Reserve equipment for the phase and record maintenance windows. The asset may remain on site across many shifts. Editing an allocation, including the optional drag shortcut, requires reviewing the affected dispatches, conflicts, and the effect on the baseline before saving. Unused allocations, phases, or plans can be deleted ([FR-PLN-006](../srs/m1-dispatch.md)).
4. Select **Confirm baseline**. The manager confirms it themselves; no second person is needed. Confirming re-checks every reservation under asset locks and records who confirmed it and when. Baselines can be reconfirmed while active shifts exist.
5. Generate up to seven daily shifts at a time, each no longer than 24 hours. Repeat for another shift pattern or week. Each shift links to its own existing dispatch job.
6. Select **Fill coverage**. Required roles appear above selected crew and eligible personnel. Search and inspect recorded commitments, select replacements, give a reason, and review before saving. Draft shift rosters assign via `DispatchAssign` (and V2 assignment offers may be issued in `Offered` state). Partial coverage remains visible and prevents activation.
7. Open a linked dispatch to execute the existing workflow, or use **Swap unit** on an active shift ([FR-PLN-007](../srs/m1-dispatch.md)) to replace a unit without resetting the confirmed baseline. **Return to resource coverage** restores the coverage record, selected phase, scale, and timeline date range.

## Confirmation and readiness

- Phase or allocation changes return the entire project baseline to draft. Confirming it again and reconfirming crews are required before affected shifts can dispatch. Changes to a phase used by an active shift are rejected.
- Every crew change needs a reason and is checked again for availability, qualifications, overlaps, and role coverage before it saves. Changes within 24 hours of the start, or on an already active shift, also apply at once; they need the `assignments.approve` permission and the reason is audited (`project_shift.locked_change_applied`). An active shift cannot be left with an incomplete crew.
- Activation requires the confirmed baseline, crew confirmed against that baseline, complete coverage, asset reservation for the full shift, no intersecting maintenance, and the existing dispatch safety checks. The canonical dispatch attempt must match the confirmed project shift schedule and resources.
- Maintenance stays visible as an unavailable period and blocks affected shifts. Resolve those shifts through the existing dispatch workflow; recording maintenance does not silently cancel work.
- Cancellation releases operational assignments. Reopening retains the project link and requires coverage reconfirmation. Archived shifts remain readable history.

All mutations validate permissions and input on the server, use expected versions to reject stale changes, and record audit events. Reservation writes and baseline confirmation acquire asset locks. Planning reservations participate in the shared availability checks used by other operational work.

The list is paginated at ten projects; candidate search at 25 people. A plan supports at most 32 phases and 1,000 linked shifts. These limits bound planning payloads and write batches. Timeline scales show four intervals: weekly boundaries, calendar months, or calendar quarters; labels and grid lines use the same dates.

## Installation and acceptance data

Apply the normal Laravel migrations to the intended environment before opening Resource coverage:

```powershell
php artisan migrate
```

The migration creates four planning tables. PostgreSQL tables enable row-level security and revoke public API roles' table and sequence privileges; application access remains through Laravel authorization. PostgreSQL-specific privilege statements require validation in the deployment environment.

`ProjectPlanningDemoSeeder` is opt-in, restricted to local/testing, and is not part of `DatabaseSeeder`. Use a disposable database, not operational records. This example prepares an isolated local SQLite preview without editing `.env`:

```powershell
$env:APP_ENV = 'local'
$env:DB_CONNECTION = 'sqlite'
$env:DB_DATABASE = Join-Path (Get-Location) 'storage/app/planning-preview.sqlite'
$env:CACHE_STORE = 'array'
$env:BROADCAST_CONNECTION = 'log'
if (-not (Test-Path -LiteralPath $env:DB_DATABASE)) {
    New-Item -ItemType File -Path $env:DB_DATABASE | Out-Null
}
php artisan migrate --force
php artisan db:seed --class='Database\Seeders\Development\ProjectPlanningDemoSeeder'
php artisan serve --host=127.0.0.1 --port=8001
```

Demo username: `demo.planner`. The seeder assigns synthetic local-only credentials and is idempotent once its demo project exists.

The scenario starts seven days after seeding: one crane reserved for 90 days, two rotating crews across the first seven days, one full maintenance day, and one operator vacancy. As the coordinator, locate the vacancy, assign Sam Cruz, review the change, confirm, open the linked dispatch, and return to the same phase. The maintenance shifts remain flagged. Edit a phase to see the baseline return to draft, then confirm it again.

## Verification

Focused backend coverage is in `tests/Feature/Operations/ProjectPlanningTest.php`, alongside regression coverage in `DispatchV2CommandLayerTest.php` and `DispatchWorkflowTest.php`. React tests in `tests/React/Components/ProjectPlanning.test.tsx` cover first-phase creation, preserved editor state and expected versions, allocation preview invalidation, actionable maintenance/coverage gaps, stale candidate prevention on role switches, confirming a baseline, and saving a locked-shift crew change. Plans and crew changes still waiting for approval when this changed were handled by migration `2026_10_08_100000_clear_pending_shift_crew_changes` (pending crew changes cleared and audited); plans left at `pending` or `rejected` show as **Not confirmed** and are confirmed directly.

The acceptance browser walkthrough uses the isolated SQLite database. It does not validate live Core 1/WFM integration or deploy the schema to the configured operational PostgreSQL database.
