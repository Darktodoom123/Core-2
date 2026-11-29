<?php

use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchIdempotencyKey;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

it('adds the canonical foundation without removing legacy tables or target-forbidden lifecycle values', function (): void {
    foreach ([
        'dispatch_handoffs',
        'dispatch_execution_attempts',
        'dispatch_plan_versions',
        'dispatch_plan_approvals',
        'dispatch_assignment_offers',
        'dispatch_idempotency_keys',
        'dispatch_audit_lineage',
    ] as $table) {
        expect(Schema::hasTable($table))->toBeTrue("Missing {$table}.");
    }

    expect(Schema::hasTable('dispatch_reconciliation_runs'))->toBeFalse()
        ->and(Schema::hasTable('dispatch_reconciliation_findings'))->toBeFalse();

    expect(Schema::hasColumn('dispatch_handoffs', 'workspace_key'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_handoffs', 'source_reference'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_execution_attempts', 'handoff_id'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_execution_attempts', 'replaces_attempt_id'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_execution_attempts', 'version'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_execution_attempts', 'designated_lead_offer_id'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_plan_versions', 'content_hash'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_assignment_offers', 'response_deadline'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_idempotency_keys', 'owner_type'))->toBeTrue()
        ->and(Schema::hasColumn('dispatch_audit_lineage', 'audit_event_id'))->toBeTrue();

    expect(DispatchAttemptStatus::cases())->not->toContain(DispatchAttemptStatus::tryFrom('accepted'))
        ->and(DispatchPlanVersionStatus::cases())->not->toContain(DispatchPlanVersionStatus::tryFrom('on_hold'))
        ->and(DispatchAssignmentOfferStatus::Accepted->value)->toBe('accepted');

    expect(Schema::hasTable('dispatch_jobs'))->toBeTrue()
        ->and(Schema::hasTable('command_logs'))->toBeTrue();
});

it('enforces canonical ownership, attempt cardinality, and protected legacy lineage', function (): void {
    $actor = User::factory()->create();
    $job = DispatchJob::query()->create([
        'reference' => 'V2-CONSTRAINT-1',
        'client' => 'Constraint Customer',
        'title' => 'Constraint dispatch',
        'site' => 'Constraint site',
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(2),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $actor->id,
    ]);
    $handoff = DispatchHandoff::query()->create([
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => 'V2-CONSTRAINT-1',
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $actor->id,
        'compatibility_state' => 'legacy_only',
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'attempt_number' => 1,
        'status' => DispatchAttemptStatus::Draft,
        'version' => 1,
        'created_by' => $actor->id,
    ]);

    expect(fn (): DispatchExecutionAttempt => DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'attempt_number' => 1,
        'status' => DispatchAttemptStatus::Draft,
        'version' => 1,
        'created_by' => $actor->id,
    ]))->toThrow(QueryException::class);

    $key = DispatchIdempotencyKey::query()->create([
        'owner_type' => User::class,
        'owner_id' => $actor->id,
        'idempotency_key' => 'constraint-key',
        'action_name' => 'dispatch.test',
        'attempt_id' => $attempt->id,
    ]);

    expect(fn (): DispatchIdempotencyKey => DispatchIdempotencyKey::query()->create([
        'owner_type' => User::class,
        'owner_id' => $actor->id,
        'idempotency_key' => $key->idempotency_key,
        'action_name' => 'dispatch.test',
        'attempt_id' => $attempt->id,
    ]))->toThrow(QueryException::class);

    expect(fn (): bool => (bool) $handoff->delete())
        ->toThrow(QueryException::class);
});
