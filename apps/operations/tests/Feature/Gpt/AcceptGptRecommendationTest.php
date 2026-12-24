<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Actions\GenerateGptRecommendation;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

// Accept records that advice without people or equipment was read. Suggestions
// with resources go through the assignment picker: see SuggestionPickerTest.
uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->dispatcher = User::factory()->create(['is_active' => true]);
    $this->dispatcher->syncRoles([RoleName::OperationsManager->value]);
    $this->job = DispatchJob::query()->create([
        'reference' => 'JOB-ACC-001', 'client' => 'Test Client', 'title' => 'Freight Transport', 'site' => 'Main Yard',
        'scheduled_start' => now()->addDays(2)->setTime(8, 0), 'scheduled_end' => now()->addDays(2)->setTime(16, 0),
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Draft, 'created_by' => $this->dispatcher->id,
    ]);
});

/** @param array<string, mixed> $overrides */
function advisoryOnlySuggestion(DispatchJob $job, array $overrides = []): GptRecommendation
{
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);

    return GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'requested_by' => $job->created_by,
        'purpose' => 'dispatch_assignment', 'context_hash' => $context['context_hash'],
        'input_references' => $context['input_references'],
        'recommendation' => [
            'summary' => 'No eligible resources were found.', 'proposed_personnel' => [], 'proposed_assets' => [],
            'reasons' => [], 'assumptions' => [], 'conflicts' => [],
        ],
        'model' => 'gpt-6-luna', 'status' => 'pending_review', 'expires_at' => now()->addMinutes(10),
        ...$overrides,
    ]);
}

test('a manager can acknowledge advice without changing the dispatch', function (): void {
    $suggestion = advisoryOnlySuggestion($this->job);

    $this->actingAs($this->dispatcher)
        ->post("/operations/gpt-recommendations/{$suggestion->id}/accept", ['expected_version' => 1])
        ->assertSessionHasNoErrors()
        ->assertSessionHas('flash.tone', 'success');

    expect($suggestion->fresh()->status->value)->toBe('accepted')
        ->and($suggestion->fresh()->decided_by)->toBe($this->dispatcher->id)
        ->and($this->job->fresh()->version)->toBe(1)
        ->and(AuditEvent::query()->where('action', 'gpt.recommendation_accepted')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'dispatch.resources_assigned')->count())->toBe(0);
});

test('expired and outdated advice cannot be accepted', function (string $condition, string $status): void {
    $suggestion = advisoryOnlySuggestion($this->job, $condition === 'expired'
        ? ['expires_at' => now()->subMinute()]
        : ['context_hash' => 'old-hash-value']);

    $this->actingAs($this->dispatcher)
        ->post("/operations/gpt-recommendations/{$suggestion->id}/accept", ['expected_version' => 1])
        ->assertSessionHasErrors('gpt');

    expect($suggestion->fresh()->status->value)->toBe($status);
})->with([['expired', 'expired'], ['outdated', 'stale']]);

test('accept needs the dispatch version that was on screen', function (array $payload): void {
    $suggestion = advisoryOnlySuggestion($this->job);

    $this->actingAs($this->dispatcher)
        ->post("/operations/gpt-recommendations/{$suggestion->id}/accept", $payload)
        ->assertSessionHasErrors('expected_version');

    expect($suggestion->fresh()->status->value)->toBe('pending_review');
})->with([[[]], [['expected_version' => 7]]]);

test('accept is refused once the dispatch is finished', function (DispatchStatus $status): void {
    $this->job->forceFill(['status' => $status])->saveQuietly();
    $suggestion = advisoryOnlySuggestion($this->job);

    $this->actingAs($this->dispatcher)
        ->post("/operations/gpt-recommendations/{$suggestion->id}/accept", ['expected_version' => 1])
        ->assertSessionHasErrors('gpt');

    expect($suggestion->fresh()->status->value)->toBe('pending_review');
})->with([DispatchStatus::Completed, DispatchStatus::Cancelled]);

test('accept needs permission to assign resources', function (): void {
    $suggestion = advisoryOnlySuggestion($this->job);
    $reader = User::factory()->create(['is_active' => true]);
    $reader->syncRoles([Role::create(['name' => 'gpt_reader'])]);
    $reader->givePermissionTo([PermissionName::GptUseDispatch->value, PermissionName::DispatchViewAll->value]);

    $this->actingAs($reader)
        ->post("/operations/gpt-recommendations/{$suggestion->id}/accept", ['expected_version' => 1])
        ->assertForbidden();

    expect($suggestion->fresh()->status->value)->toBe('pending_review');
});

test('a status change makes earlier advice outdated', function (): void {
    $before = app(BoundedContextBuilder::class)->buildForDispatchJob($this->job);
    $this->job->forceFill(['status' => DispatchStatus::Scheduled])->saveQuietly();

    expect(app(BoundedContextBuilder::class)->buildForDispatchJob($this->job)['context_hash'])->not->toBe($before['context_hash']);
});

test('advice is not requested for a finished dispatch', function (DispatchStatus $status): void {
    Queue::fake();
    $this->job->forceFill(['status' => $status])->saveQuietly();

    expect(fn () => app(GenerateGptRecommendation::class)->handle($this->dispatcher, $this->job))->toThrow(ValidationException::class);
    expect(GptRecommendation::query()->count())->toBe(0);
    Queue::assertNothingPushed();
})->with([DispatchStatus::Completed, DispatchStatus::Cancelled]);
