<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

function guardJob(DispatchStatus $status): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'GUARD-'.uniqid(),
        'client' => 'Client',
        'title' => 'Status guard',
        'site' => 'Site',
        'priority' => DispatchPriority::Routine,
        'status' => $status,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(3),
        'created_by' => User::factory()->create()->id,
        'version' => 1,
    ]);
}

it('follows the SRS dispatch lifecycle', function (DispatchStatus $from, DispatchStatus $to, bool $allowed): void {
    expect($from->canTransitionTo($to))->toBe($allowed);
})->with([
    // Docs/srs/m1-dispatch.md §1.3
    'draft to scheduled' => [DispatchStatus::Draft, DispatchStatus::Scheduled, true],
    'draft activates' => [DispatchStatus::Draft, DispatchStatus::Dispatched, true],
    'scheduled activates' => [DispatchStatus::Scheduled, DispatchStatus::Dispatched, true],
    'legacy pending_approval activates' => [DispatchStatus::PendingApproval, DispatchStatus::Dispatched, true],
    'dispatched to en_route' => [DispatchStatus::Dispatched, DispatchStatus::EnRoute, true],
    'legacy accepted to en_route' => [DispatchStatus::Accepted, DispatchStatus::EnRoute, true],
    'working to completed' => [DispatchStatus::Working, DispatchStatus::Completed, true],
    'cancelled reopens to draft' => [DispatchStatus::Cancelled, DispatchStatus::Draft, true],
    // BR-DSP-041: accepting is recorded on the assignment, not the job.
    'dispatched to accepted' => [DispatchStatus::Dispatched, DispatchStatus::Accepted, false],
    // BR-DSP-021: pending_approval is legacy only; nothing enters it.
    'draft to pending_approval' => [DispatchStatus::Draft, DispatchStatus::PendingApproval, false],
    'pending_approval back to draft' => [DispatchStatus::PendingApproval, DispatchStatus::Draft, false],
    'scheduled back to draft' => [DispatchStatus::Scheduled, DispatchStatus::Draft, false],
    'dispatched skips to arrived' => [DispatchStatus::Dispatched, DispatchStatus::Arrived, false],
    'cancelled reopens straight to dispatched' => [DispatchStatus::Cancelled, DispatchStatus::Dispatched, false],
    'completed reopens' => [DispatchStatus::Completed, DispatchStatus::Draft, false],
]);

it('lets every non-terminal status be cancelled and nothing leave completed', function (): void {
    foreach (DispatchStatus::cases() as $status) {
        expect($status->canTransitionTo(DispatchStatus::Cancelled))->toBe(! $status->isTerminal());
    }

    expect(DispatchStatus::Completed->allowedTransitions())->toBe([]);
});

it('applies an allowed move together with the extra columns', function (): void {
    $job = guardJob(DispatchStatus::Draft);

    $job->transitionTo(DispatchStatus::Dispatched, ['version' => 2]);

    $fresh = $job->fresh();
    expect($fresh->status)->toBe(DispatchStatus::Dispatched)
        ->and($fresh->version)->toBe(2)
        ->and($fresh->activated_at)->not->toBeNull();
});

it('rejects a move outside the table and leaves the job unchanged', function (): void {
    $job = guardJob(DispatchStatus::Draft);

    expect(fn () => $job->transitionTo(DispatchStatus::Completed, ['version' => 2]))
        ->toThrow(ValidationException::class);

    $fresh = $job->fresh();
    expect($fresh->status)->toBe(DispatchStatus::Draft)
        ->and($fresh->version)->toBe(1)
        ->and($fresh->completed_at)->toBeNull();
});
