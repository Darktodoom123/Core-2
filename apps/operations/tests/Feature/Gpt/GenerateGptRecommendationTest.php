<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Jobs\GenerateGptRecommendationJob;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Gpt\Services\OpenAiClientWrapper;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\PersonnelProfile;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Contracts\Queue\Job as QueueJob;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    OpenAiClientWrapper::fake();
});

afterEach(function (): void {
    OpenAiClientWrapper::resetFakes();
});

function gptUser(RoleName $role): User
{
    $user = User::factory()->create(['is_active' => true]);
    $user->syncRoles([$role->value]);

    return $user;
}

function gptDispatchJob(User $creator): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'JOB-GPT-001',
        'client' => 'Acme Crane Operations',
        'title' => 'Lift operation at North Yard (Contact: john.doe@example.com / 555-019-2831)',
        'site' => 'North Yard, Pier 4',
        'site_notes' => 'Location: 14.5995, 120.9842. Secret Key: ABC123XYZ',
        'scheduled_start' => now()->addDays(2)->setHour(8)->setMinute(0),
        'scheduled_end' => now()->addDays(2)->setHour(16)->setMinute(0),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $creator->id,
    ]);
}

function gptEligibleOperator(string $name): User
{
    $user = gptUser(RoleName::CraneOperator);
    $user->update(['name' => $name]);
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

function gptEligibleAsset(User $technician, string $code, string $kind): OperationalAsset
{
    $asset = OperationalAsset::query()->create(['code' => $code, 'name' => 'Asset '.$code, 'kind' => $kind, 'status' => AssetStatus::Available]);
    $asset->inspections()->create(['technician_id' => $technician->id, 'type' => 'daily_safety', 'result' => 'passed', 'checklist' => [], 'completed_at' => now()->subDay()]);

    return $asset;
}

/** Runs the worker on a new draft and returns the stored outcome. */
function runGptDraft(User $requester, DispatchJob $job): GptRecommendation
{
    $draft = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'requested_by' => $requester->id,
        'purpose' => 'dispatch_assignment', 'context_hash' => 'draft-hash',
        'input_references' => ['user_ids' => [], 'asset_ids' => []],
        'recommendation' => [], 'model' => 'gpt-6-luna', 'status' => 'draft',
    ]);
    app()->call([new GenerateGptRecommendationJob($draft->id), 'handle']);

    return $draft->fresh();
}

test('authorized dispatcher can initiate async gpt recommendation request', function (): void {
    Queue::fake();

    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);

    $response = $this->actingAs($dispatcher)->post('/operations/gpt-recommendations', [
        'subject_type' => (new DispatchJob)->getMorphClass(),
        'subject_id' => $job->id,
        'purpose' => 'dispatch_assignment',
    ]);

    $response->assertRedirect();
    $response->assertSessionHas('flash.tone', 'success')
        ->assertSessionHas('flash.message');

    $this->assertDatabaseHas('gpt_recommendations', [
        'subject_type' => (new DispatchJob)->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'status' => 'draft',
        'model' => 'gpt-6-luna',
    ]);

    Queue::assertPushed(GenerateGptRecommendationJob::class);
});

test('bounded AI context presents the scheduled window in Philippine local time', function (): void {
    $manager = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($manager);
    $job->update([
        'scheduled_start' => '2026-09-30 08:00:00',
        'scheduled_end' => '2026-09-30 12:00:00',
    ]);

    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job)['context']['job'];

    expect($context['schedule_timezone'])->toBe('Asia/Manila')
        ->and($context['scheduled_start'])->toBe('2026-09-30T16:00:00+08:00')
        ->and($context['scheduled_end'])->toBe('2026-09-30T20:00:00+08:00');
});

test('extra AI crew is marked optional and unverified clock advice is rejected', function (): void {
    $manager = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($manager);
    $job->update(['resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['crane' => 1]]]);
    [$first, $second] = [gptEligibleOperator('Operator One'), gptEligibleOperator('Operator Two')];
    $crane = gptEligibleAsset($manager, 'CR-201', 'crane');
    $payload = [
        'summary' => 'Use the selected resources during the planned window.',
        'proposed_personnel' => [['user_id' => $first->id, 'assignment_type' => 'crane_operator'], ['user_id' => $second->id, 'assignment_type' => 'crane_operator']],
        'proposed_assets' => [['operational_asset_id' => $crane->id]],
        'reasons' => ['Candidates are available.'],
        'assumptions' => ['Confirm site readiness.'],
    ];

    OpenAiClientWrapper::fake(['recommendation' => $payload]);
    $valid = runGptDraft($manager, $job);
    expect($valid->status->value)->toBe('pending_review')
        ->and($valid->recommendation['proposed_personnel'][0]['optional'])->toBeFalse()
        ->and($valid->recommendation['proposed_personnel'][1]['optional'])->toBeTrue()
        ->and($valid->recommendation['proposed_assets'][0]['optional'])->toBeFalse();

    OpenAiClientWrapper::fake(['recommendation' => [...$payload, 'summary' => 'Start at 05:00.']]);
    expect(runGptDraft($manager, $job)->status->value)->toBe('failed');
});

test('unauthorized user cannot request gpt recommendation', function (): void {
    $driver = gptUser(RoleName::CraneOperator);
    $job = gptDispatchJob($driver);

    $response = $this->actingAs($driver)->post('/operations/gpt-recommendations', [
        'subject_type' => (new DispatchJob)->getMorphClass(),
        'subject_id' => $job->id,
        'purpose' => 'dispatch_assignment',
    ]);

    $response->assertForbidden();
});

test('async job processes context redaction and generates structured recommendation via fake client', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => (new DispatchJob)->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'dummy-hash',
        'input_references' => ['user_ids' => [], 'asset_ids' => []],
        'recommendation' => [],
        'model' => 'gpt-5-mini',
        'status' => 'draft',
        'prompt_summary' => 'Dispatch test prompt',
    ]);

    $jobHandler = new GenerateGptRecommendationJob($recommendation->id);
    $jobHandler->handle(app(OpenAiClientWrapper::class), app(RecordAuditEvent::class));

    $recommendation->refresh();

    expect($recommendation->status->value)->toBe('pending_review')
        ->and($recommendation->expires_at)->not->toBeNull()
        ->and($recommendation->expires_at->isFuture())->toBeTrue()
        ->and($recommendation->cost_usd)->toBeGreaterThan(0)
        ->and($recommendation->recommendation)->toHaveKey('summary')
        ->and($recommendation->recommendation)->toHaveKey('proposed_personnel')
        ->and($recommendation->recommendation)->toHaveKey('proposed_assets')
        ->and(OpenAiClientWrapper::recordedRequests()[0]['model'])->toBe('gpt-5-mini');

    $this->assertDatabaseHas('audit_events', [
        'action' => 'gpt.recommendation_generated',
        'actor_id' => $dispatcher->id,
    ]);
});

test('failed recommendation retains reported token usage and cost for governance telemetry', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);
    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'failure-cost-hash',
        'input_references' => ['user_ids' => [], 'asset_ids' => []],
        'recommendation' => [],
        'model' => 'gpt-6-luna',
        'status' => 'draft',
    ]);

    OpenAiClientWrapper::fake([
        'success' => false,
        'usage' => ['prompt_tokens' => 1000, 'completion_tokens' => 400, 'total_tokens' => 1400],
        'cost_usd' => 0.0003,
        'error_message' => 'The estimated GPT cost exceeds the configured ceiling.',
    ]);

    (new GenerateGptRecommendationJob($recommendation->id))->handle(
        app(OpenAiClientWrapper::class),
        app(RecordAuditEvent::class),
    );

    $recommendation->refresh();
    expect($recommendation->status->value)->toBe('failed')
        ->and($recommendation->usage['total_tokens'])->toBe(1400)
        ->and((float) $recommendation->cost_usd)->toBe(0.0003);

    $this->assertDatabaseHas('gpt_recommendation_metrics', [
        'recommendation_id' => $recommendation->id,
        'event' => 'failed',
        'total_tokens' => 1400,
        'cost_usd' => 0.0003,
    ]);
});

test('worker rejects ineligible or unknown proposed resources before review', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);
    $eligible = gptEligibleOperator('Available Operator');
    $ineligible = gptEligibleOperator('Operator On Leave');
    $ineligible->personnelProfile()->update(['availability_status' => 'on_leave']);

    foreach ([
        ['proposed_personnel' => [['user_id' => $ineligible->id]], 'proposed_assets' => []],
        ['proposed_personnel' => [], 'proposed_assets' => [['operational_asset_id' => 999]]],
        ['proposed_personnel' => [['user_id' => $eligible->id], ['user_id' => $eligible->id]], 'proposed_assets' => []],
    ] as $proposal) {
        OpenAiClientWrapper::fake([
            'recommendation' => [...$proposal, 'summary' => 'Invalid proposal', 'reasons' => [], 'assumptions' => []],
            'cost_usd' => 0.0003,
        ]);
        $recommendation = runGptDraft($dispatcher, $job);

        expect($recommendation->status->value)->toBe('failed')
            ->and($recommendation->recommendation)->toBe([])
            ->and((float) $recommendation->cost_usd)->toBe(0.0003);
    }
});

test('provider output is redacted before recommendation persistence', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);

    OpenAiClientWrapper::fake([
        'recommendation' => [
            'summary' => 'Use CR-201 at North Yard, Pier 4; contact jane@example.com 555-019-2831 or 0917 123 4567.',
            'proposed_personnel' => [],
            'proposed_assets' => [],
            'reasons' => ['Coordinates 14.5995, 120.9842 and token sk-live-secret-value.'],
            'assumptions' => ['Provider raw response should never be stored.'],
        ],
    ]);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $context['context_hash'],
        'input_references' => $context['input_references'],
        'recommendation' => [],
        'model' => 'gpt-5-mini',
        'status' => 'draft',
    ]);

    (new GenerateGptRecommendationJob($recommendation->id))->handle(
        app(OpenAiClientWrapper::class),
        app(RecordAuditEvent::class),
    );

    $recommendation->refresh();
    $serialized = json_encode($recommendation->recommendation, JSON_THROW_ON_ERROR);

    expect($serialized)
        // Ordinary words stay readable: only contact details, secrets and locations go.
        ->toContain('CR-201 at North Yard, Pier 4')
        ->not->toContain('0917 123 4567')
        ->not->toContain('jane@example.com')
        ->not->toContain('555-019-2831')
        ->not->toContain('14.5995, 120.9842')
        ->not->toContain('sk-live-secret-value');
});

test('saved names codes and capacities come from Core 2 records, never from the model', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);
    $driver = gptEligibleOperator('Candidate Driver Bob');
    $crane = gptEligibleAsset($dispatcher, 'CR-088', 'mobile_crane');
    $crane->update(['name' => 'Grove GMK 5150', 'rated_capacity' => 150, 'capacity_unit' => 't']);

    OpenAiClientWrapper::fake([
        'recommendation' => [
            'summary' => 'Recommend candidate personnel and asset.',
            'proposed_personnel' => [
                ['user_id' => $driver->id, 'name' => 'Wrong person', 'role' => 'administrator', 'assignment_type' => 'driver'],
            ],
            'proposed_assets' => [
                ['operational_asset_id' => $crane->id, 'name' => 'Wrong asset', 'asset_code' => 'WRONG', 'capacity' => '1 t', 'assignment_type' => 'truck'],
            ],
            'reasons' => ['Matches criteria.'],
            'assumptions' => ['Normal conditions.'],
        ],
    ]);

    $payload = runGptDraft($dispatcher, $job)->recommendation;

    expect($payload['proposed_personnel'][0])->toMatchArray(['name' => 'Candidate Driver Bob', 'role' => 'crane_operator', 'assignment_type' => 'driver'])
        ->and($payload['proposed_assets'][0])->toMatchArray(['name' => 'Grove GMK 5150', 'asset_code' => 'CR-088', 'capacity' => '150 t'])
        ->and($payload['proposed_assets'][0]['assignment_type'])->toBeIn(['crane', 'mobile_crane']);
});

test('attempt 2 reclaims a processing recommendation row and transitions to pending review', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);
    $stuckAt = now()->subMinutes(5);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'reclaim-hash',
        'input_references' => ['user_ids' => [], 'asset_ids' => []],
        'recommendation' => [],
        'model' => 'gpt-6-luna',
        'status' => 'processing',
    ]);
    $recommendation->forceFill(['updated_at' => $stuckAt])->saveQuietly();

    $queueJob = Mockery::mock(QueueJob::class);
    $queueJob->shouldReceive('attempts')->andReturn(2);

    $jobHandler = new GenerateGptRecommendationJob($recommendation->id);
    $jobHandler->setJob($queueJob);
    $jobHandler->handle(app(OpenAiClientWrapper::class), app(RecordAuditEvent::class));

    $recommendation->refresh();
    expect($recommendation->status->value)->toBe('pending_review')
        ->and($recommendation->updated_at->gt($stuckAt))->toBeTrue();
});

test('terminal exception after claiming recommendation transitions processing row to failed', function (): void {
    $dispatcher = gptUser(RoleName::OperationsManager);
    $job = gptDispatchJob($dispatcher);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'terminal-exception-hash',
        'input_references' => ['user_ids' => [], 'asset_ids' => []],
        'recommendation' => [],
        'model' => 'gpt-6-luna',
        'status' => 'processing',
    ]);

    OpenAiClientWrapper::fake(static fn (): never => throw new RuntimeException('Unexpected SDK failure'));

    $queueJob = Mockery::mock(QueueJob::class);
    $queueJob->shouldReceive('attempts')->andReturn(2);

    $jobHandler = new GenerateGptRecommendationJob($recommendation->id);
    $jobHandler->setJob($queueJob);

    expect(fn () => $jobHandler->handle(app(OpenAiClientWrapper::class), app(RecordAuditEvent::class)))
        ->toThrow(RuntimeException::class, 'Unexpected SDK failure');

    expect($recommendation->fresh()->status->value)->toBe('failed');
});
