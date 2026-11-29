<?php

use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus as Offer;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPlanVersionStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchPlanVersion;
use App\Platform\Identity\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

function guardOffer(Offer $status): DispatchAssignmentOffer
{
    $creator = User::factory()->create();
    $job = DispatchJob::query()->create([
        'reference' => 'OFFER-GUARD-'.uniqid(),
        'client' => 'Client',
        'title' => 'Offer guard',
        'site' => 'Site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(3),
        'created_by' => $creator->id,
        'version' => 1,
    ]);
    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'correlation_id' => (string) fake()->uuid(),
        'source_system' => 'operations',
        'source_type' => 'legacy_dispatch_job',
        'source_id' => $job->id,
        'source_reference' => $job->reference,
        'legacy_dispatch_job_id' => $job->id,
        'created_by' => $creator->id,
    ]);
    $attempt = DispatchExecutionAttempt::query()->create([
        'handoff_id' => $handoff->id,
        'workspace_key' => 'operations',
        'correlation_id' => (string) fake()->uuid(),
        'attempt_number' => 1,
        'legacy_dispatch_job_id' => $job->id,
        'status' => DispatchAttemptStatus::Draft,
        'version' => 1,
        'created_by' => $creator->id,
    ]);
    $plan = DispatchPlanVersion::query()->create([
        'attempt_id' => $attempt->id,
        'workspace_key' => 'operations',
        'version' => 1,
        'status' => DispatchPlanVersionStatus::Approved,
        'snapshot' => [],
        'content_hash' => hash('sha256', '[]'),
        'created_by' => $creator->id,
    ]);

    return DispatchAssignmentOffer::query()->create([
        'attempt_id' => $attempt->id,
        'plan_version_id' => $plan->id,
        'workspace_key' => 'operations',
        'user_id' => User::factory()->create()->id,
        'assignment_type' => 'driver',
        'is_mandatory' => true,
        'status' => $status,
        'created_by' => $creator->id,
    ]);
}

it('follows the offer lifecycle', function (Offer $from, Offer $to, bool $allowed): void {
    expect($from->canTransitionTo($to))->toBe($allowed);
})->with([
    'proposed is sent' => [Offer::Proposed, Offer::Offered, true],
    'proposed is withdrawn' => [Offer::Proposed, Offer::Withdrawn, true],
    'offered is accepted' => [Offer::Offered, Offer::Accepted, true],
    'offered is rejected' => [Offer::Offered, Offer::Rejected, true],
    'offered expires' => [Offer::Offered, Offer::Expired, true],
    'accepted ends' => [Offer::Accepted, Offer::Ended, true],
    'accepted is withdrawn' => [Offer::Accepted, Offer::Withdrawn, true],
    // A proposal was never sent, so nobody could have answered it.
    'proposed is accepted' => [Offer::Proposed, Offer::Accepted, false],
    'proposed is rejected' => [Offer::Proposed, Offer::Rejected, false],
    'proposed ends' => [Offer::Proposed, Offer::Ended, false],
    'accepted is rejected' => [Offer::Accepted, Offer::Rejected, false],
    'rejected is accepted' => [Offer::Rejected, Offer::Accepted, false],
    'ended is accepted' => [Offer::Ended, Offer::Accepted, false],
]);

it('has no way out of a closed offer', function (): void {
    foreach (Offer::cases() as $status) {
        expect($status->allowedTransitions() === [])->toBe($status->terminal());
    }
});

it('rejects a move outside the table and leaves the offer unchanged', function (): void {
    $offer = guardOffer(Offer::Rejected);

    expect(fn () => $offer->transitionTo(Offer::Accepted, ['accepted_at' => now()]))
        ->toThrow(ValidationException::class);

    expect($offer->fresh()->status)->toBe(Offer::Rejected)
        ->and($offer->fresh()->accepted_at)->toBeNull();
});

it('ends an accepted offer and withdraws one not yet accepted when releasing', function (): void {
    $actor = User::factory()->create();
    $accepted = guardOffer(Offer::Accepted);
    $offered = guardOffer(Offer::Offered);

    $accepted->release($actor->id, 'Off the roster.', now());
    $offered->release($actor->id, 'Off the roster.', now());

    expect($accepted->fresh()->status)->toBe(Offer::Ended)
        ->and($accepted->fresh()->ended_at)->not->toBeNull()
        ->and($offered->fresh()->status)->toBe(Offer::Withdrawn)
        ->and($offered->fresh()->withdrawn_at)->not->toBeNull()
        ->and($offered->fresh()->ended_at)->not->toBeNull();
});

it('leaves a closed offer as it is when releasing', function (): void {
    $rejected = guardOffer(Offer::Rejected);

    $rejected->release(User::factory()->create()->id, 'Off the roster.', now());

    expect($rejected->fresh()->status)->toBe(Offer::Rejected)
        ->and($rejected->fresh()->ended_at)->toBeNull();
});
