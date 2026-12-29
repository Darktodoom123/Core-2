<?php

use App\Modules\Assignment\Queries\DispatchActivationReadinessQuery;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Models\GptRecommendationMetric;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\PersonnelProfile;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Queue::fake();
    $this->manager = User::factory()->create(['is_active' => true]);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->operator = pickerOperator('Olive Operator');
    $this->crane = pickerCrane($this->manager, 'MC-100');
    $this->job = pickerJob($this->manager, 'PICK-001');
});

function pickerOperator(string $name): User
{
    $user = User::factory()->create(['name' => $name, 'is_active' => true]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    PersonnelProfile::query()->create(['user_id' => $user->id, 'availability_status' => 'available']);
    foreach (['driver_license', 'operator_certification'] as $kind) {
        PersonnelCredential::query()->create([
            'user_id' => $user->id, 'kind' => $kind, 'credential_number' => $kind.'-'.$user->id,
            'credential_type' => 'Professional', 'status' => 'active',
            'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(),
        ]);
    }

    return $user;
}

function pickerCrane(User $technician, string $code, string $kind = 'mobile_crane'): OperationalAsset
{
    $asset = OperationalAsset::query()->create(['code' => $code, 'name' => 'Crane '.$code, 'kind' => $kind, 'status' => AssetStatus::Available]);
    $asset->inspections()->create(['technician_id' => $technician->id, 'type' => 'daily_safety', 'result' => 'passed', 'checklist' => [], 'completed_at' => now()->subDay()]);

    return $asset;
}

function pickerJob(User $creator, string $reference): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Acme', 'title' => 'Steel lift', 'site' => 'North Yard',
        'scheduled_start' => now()->addDays(2)->setTime(0, 0), 'scheduled_end' => now()->addDays(2)->setTime(8, 0),
        'resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['crane' => 1]],
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Draft, 'created_by' => $creator->id,
    ]);
}

/** @param array<string, mixed> $overrides */
function pickerSuggestion(DispatchJob $job, User $operator, OperationalAsset $crane, array $overrides = []): GptRecommendation
{
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);

    return GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'requested_by' => $job->created_by,
        'purpose' => 'dispatch_assignment', 'context_hash' => $context['context_hash'],
        'input_references' => $context['input_references'],
        'recommendation' => [
            'summary' => 'Use the available crane and operator.',
            'proposed_personnel' => [['user_id' => $operator->id, 'assignment_type' => 'crane_operator']],
            'proposed_assets' => [['operational_asset_id' => $crane->id, 'assignment_type' => 'crane']],
            'reasons' => [], 'assumptions' => [], 'conflicts' => [],
        ],
        'conflicts' => [], 'model' => 'gpt-6-luna', 'status' => 'pending_review',
        'generated_at' => now(), 'expires_at' => now()->addMinutes(15), 'purge_at' => now()->addDays(90),
        ...$overrides,
    ]);
}

/** @return array<string, mixed> */
function pickerPayload(DispatchJob $job, GptRecommendation $suggestion, User $operator, OperationalAsset $crane): array
{
    return [
        'personnel' => [['user_id' => $operator->id, 'assignment_type' => 'crane_operator']],
        'assets' => [['operational_asset_id' => $crane->id, 'assignment_type' => 'crane']],
        'version' => $job->fresh()->version,
        'advice_id' => $suggestion->id,
    ];
}

test('review opens the assignment picker with the suggestion selected and writes nothing', function (): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$this->job->id}?advice_id={$suggestion->id}")
        ->assertOk()
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('advice_notice', null)
            ->where('suggestion_prefill.advice_id', $suggestion->id)
            ->where('suggestion_prefill.expected_version', 1)
            ->has('suggestion_prefill.personnel', 1)
            ->where('suggestion_prefill.personnel.0.id', $this->operator->id)
            ->where('suggestion_prefill.personnel.0.eligible', true)
            ->has('suggestion_prefill.assets', 1)
            ->where('suggestion_prefill.assets.0.code', 'MC-100')
            ->where('suggestion_prefill.assets.0.assignment_type', 'crane')
            ->missing('suggestion_prefill.unavailable'));

    expect($suggestion->fresh()->status->value)->toBe('pending_review')
        ->and($this->job->assetAssignments()->count())->toBe(0)
        ->and($this->job->personnelAssignments()->count())->toBe(0);
});

test('review keeps only the resources left ticked and ignores ids that were not proposed', function (): void {
    $other = pickerOperator('Not Proposed');
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$this->job->id}?advice_id={$suggestion->id}&advice_personnel[]={$other->id}&advice_none[]=assets")
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('suggestion_prefill.personnel', [])
            ->where('suggestion_prefill.assets', []));
});

test('review shows a notice instead of a prefill when the suggestion is not usable', function (string $condition): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);
    $job = $this->job;
    match ($condition) {
        'expired' => $suggestion->update(['expires_at' => now()->subMinute()]),
        'decided' => $suggestion->update(['status' => 'rejected']),
        'changed' => $this->job->update(['requirements' => ['Longer boom']]),
        'resource no longer eligible' => $this->crane->update(['status' => AssetStatus::UnderMaintenance]),
        'other dispatch' => $job = pickerJob($this->manager, 'PICK-OTHER'),
    };

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$job->id}?advice_id={$suggestion->id}")
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('suggestion_prefill', null)
            ->where('advice_notice', fn (?string $notice): bool => is_string($notice) && $notice !== ''));
})->with(['expired', 'decided', 'changed', 'resource no longer eligible', 'other dispatch']);

test('saving a reviewed suggestion uses the normal assignment path and records acceptance', function (): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);

    $this->actingAs($this->manager)
        ->post("/operations/dispatch-jobs/{$this->job->id}/assignments", pickerPayload($this->job, $suggestion, $this->operator, $this->crane))
        ->assertSessionHasNoErrors()
        ->assertRedirect("/operations/dispatch-jobs/{$this->job->id}");

    $job = $this->job->fresh(['personnelAssignments.user', 'assetAssignments.asset']);
    $audit = AuditEvent::query()->where('action', 'gpt.recommendation_accepted')->sole();
    expect($suggestion->fresh()->status->value)->toBe('accepted')
        ->and($suggestion->fresh()->decided_by)->toBe($this->manager->id)
        ->and($job->version)->toBe(2)
        ->and($job->status)->toBe(DispatchStatus::Draft)
        ->and($audit->after['assigned_user_ids'])->toBe([$this->operator->id])
        ->and($audit->after['assigned_asset_ids'])->toBe([$this->crane->id])
        ->and(AuditEvent::query()->where('action', 'dispatch.resources_assigned')->count())->toBe(1)
        ->and(GptRecommendationMetric::query()->where('event', 'adopted')->count())->toBe(1)
        ->and(collect(app(DispatchActivationReadinessQuery::class)->make($job)['blockers'] ?? [])->flatten()->filter(
            fn (mixed $text): bool => is_string($text) && str_contains($text, 'Requires 1'),
        )->all())->toBe([]);
});

test('a save that keeps none of the suggestion is a manual save and marks the suggestion stale', function (): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);
    $other = pickerOperator('Different Operator');
    $suggestion->update(['context_hash' => app(BoundedContextBuilder::class)->buildForDispatchJob($this->job)['context_hash']]);

    $this->actingAs($this->manager)
        ->post("/operations/dispatch-jobs/{$this->job->id}/assignments", [
            'personnel' => [['user_id' => $other->id, 'assignment_type' => 'crane_operator']],
            'version' => 1, 'advice_id' => $suggestion->id,
        ])->assertSessionHasNoErrors();

    expect($suggestion->fresh()->status->value)->toBe('stale')
        ->and($this->job->personnelAssignments()->sole()->user_id)->toBe($other->id)
        ->and(AuditEvent::query()->where('action', 'gpt.recommendation_accepted')->count())->toBe(0);
});

test('an expired or foreign suggestion never blocks or claims a manual save', function (string $condition, string $expected): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);
    match ($condition) {
        'expired' => $suggestion->update(['expires_at' => now()->subMinute()]),
        'changed' => $suggestion->update(['context_hash' => 'older']),
        'rejected' => $suggestion->update(['status' => 'rejected']),
        'foreign' => $suggestion->update(['subject_id' => pickerJob($this->manager, 'PICK-FOREIGN')->id]),
    };

    $this->actingAs($this->manager)
        ->post("/operations/dispatch-jobs/{$this->job->id}/assignments", pickerPayload($this->job, $suggestion, $this->operator, $this->crane))
        ->assertSessionHasNoErrors();

    expect($suggestion->fresh()->status->value)->toBe($expected)
        ->and($this->job->personnelAssignments()->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'gpt.recommendation_accepted')->count())->toBe(0);
})->with([
    'expired' => ['expired', 'expired'],
    'changed' => ['changed', 'stale'],
    'rejected' => ['rejected', 'rejected'],
    'foreign' => ['foreign', 'pending_review'],
]);

test('a refused save changes nothing and leaves the suggestion open', function (string $condition, string $errorKey): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);
    $payload = pickerPayload($this->job, $suggestion, $this->operator, $this->crane);
    match ($condition) {
        'old version' => $payload['version'] = 99,
        'no version' => $payload = array_diff_key($payload, ['version' => true]),
        'ineligible' => $this->operator->personnelProfile()->update(['availability_status' => 'on_leave']),
    };

    $this->actingAs($this->manager)
        ->post("/operations/dispatch-jobs/{$this->job->id}/assignments", $payload)
        ->assertSessionHasErrors($errorKey);

    expect($suggestion->fresh()->status->value)->toBe('pending_review')
        ->and($this->job->fresh()->version)->toBe(1)
        ->and($this->job->personnelAssignments()->count())->toBe(0);
})->with([
    'old version' => ['old version', 'version'],
    'no version' => ['no version', 'version'],
    'ineligible' => ['ineligible', 'personnel'],
]);

test('accept never assigns proposed resources', function (): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);

    $this->actingAs($this->manager)
        ->post("/operations/gpt-recommendations/{$suggestion->id}/accept", ['expected_version' => 1])
        ->assertSessionHasErrors(['gpt' => 'Review this suggestion in the assignment picker.']);

    expect($suggestion->fresh()->status->value)->toBe('pending_review')
        ->and($this->job->personnelAssignments()->count())->toBe(0)
        ->and($this->job->assetAssignments()->count())->toBe(0);
});

test('review of a dispatch that cannot take new assignments says so', function (): void {
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);
    $this->job->update(['status' => DispatchStatus::Working]);

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$this->job->id}?advice_id={$suggestion->id}")
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('suggestion_prefill', null)
            ->where('advice_notice', 'Resources cannot be added to this dispatch from a suggestion now. Review its current assignments instead.'));
});

test('a suggested person whose certificate names other cranes is shown with a warning and saved only with a tick', function (): void {
    $this->operator->personnelCredentials()->where('kind', 'operator_certification')->update(['credential_type' => 'Tower crane operation']);
    $suggestion = pickerSuggestion($this->job, $this->operator, $this->crane);
    $payload = pickerPayload($this->job, $suggestion, $this->operator, $this->crane);
    $url = "/operations/dispatch-jobs/{$this->job->id}";

    $this->actingAs($this->manager)->get("{$url}?advice_id={$suggestion->id}")
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('suggestion_prefill.personnel.0.eligible', true)
            ->where('suggestion_prefill.personnel.0.crane_certificate', ['status' => 'mismatch', 'types' => ['tower_cranes'], 'names' => ['Tower crane operation']])
            ->where('suggestion_prefill.personnel.0.warnings.0.code', 'crane_type_mismatch')
            ->where('suggestion_prefill.assets.0.crane_type', 'mobile_cranes'));

    $this->post("{$url}/assignments", $payload)->assertSessionHasErrors("crane_type_confirmations.{$this->operator->id}.mobile_cranes");
    expect($suggestion->fresh()->status->value)->toBe('pending_review')
        ->and($this->job->personnelAssignments()->count())->toBe(0);

    $this->post("{$url}/assignments", [...$payload, 'crane_type_confirmations' => [['user_id' => $this->operator->id, 'crane_type' => 'mobile_cranes']]])->assertSessionHasNoErrors();
    expect($suggestion->fresh()->status->value)->toBe('accepted')
        ->and(AuditEvent::query()->where('action', 'dispatch.crane_type_confirmed')->count())->toBe(1);
});
