<?php

use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function clearPendingCrewChangesMigration(): Migration
{
    return require database_path('migrations/2026_10_08_100000_clear_pending_shift_crew_changes.php');
}

function pendingCrewShift(User $requester, ?array $pendingRoster, string $suffix): ProjectShift
{
    $plan = ProjectPlan::query()->firstOrCreate(['source_reference' => 'CORE1-PEND-1'], [
        'name' => 'Pending crew plan', 'client' => 'Client', 'site' => 'Site', 'created_by' => $requester->id,
    ]);
    $phase = $plan->phases()->firstOrCreate(['name' => 'Operations'], [
        'kind' => 'operations', 'starts_at' => now()->addDay(), 'ends_at' => now()->addDays(10), 'coverage' => ['crane_operator' => 1, 'driver' => 0],
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'PEND-SHIFT-'.$suffix, 'client' => 'Client', 'title' => 'Shift', 'site' => 'Site',
        'scheduled_start' => now()->addDays(2), 'scheduled_end' => now()->addDays(2)->addHours(8),
        'priority' => 'routine', 'status' => 'draft', 'version' => 1, 'created_by' => $requester->id,
    ]);

    return $phase->shifts()->create([
        'dispatch_job_id' => $job->id, 'pending_roster' => $pendingRoster,
        'requested_by' => $pendingRoster === null ? null : $requester->id,
        'reason' => $pendingRoster === null ? null : 'Operator relief', 'version' => 3,
    ]);
}

it('clears crew changes still waiting for approval and audits each one with what was dropped', function () {
    $requester = User::factory()->create();
    $roster = [['user_id' => $requester->id, 'assignment_type' => 'crane_operator']];
    $pending = pendingCrewShift($requester, $roster, 'A');
    $settled = pendingCrewShift($requester, null, 'B');

    clearPendingCrewChangesMigration()->up();

    $event = AuditEvent::query()->where('action', 'project_shift.pending_change_cleared_on_retirement')->sole();
    expect($pending->refresh()->pending_roster)->toBeNull()
        ->and($pending->requested_by)->toBeNull()
        ->and($pending->version)->toBe(4)
        ->and($settled->refresh()->version)->toBe(3)
        ->and((string) $event->subject_id)->toBe((string) $pending->id)
        ->and($event->before)->toBe(['pending_roster' => $roster, 'requested_by' => $requester->id, 'reason' => 'Operator relief'])
        ->and($event->after)->toBe(['pending_roster' => null])
        ->and($event->actor_id)->toBeNull();
});

it('does nothing on a second run', function () {
    $requester = User::factory()->create();
    pendingCrewShift($requester, [['user_id' => $requester->id, 'assignment_type' => 'crane_operator']], 'C');

    clearPendingCrewChangesMigration()->up();
    clearPendingCrewChangesMigration()->up();

    expect(AuditEvent::query()->where('action', 'project_shift.pending_change_cleared_on_retirement')->count())->toBe(1);
});
