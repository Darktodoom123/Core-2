<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Actions\GenerateGptRecommendation;
use App\Platform\Gpt\Actions\RetryGptRecommendation;
use App\Platform\Gpt\Jobs\GenerateGptRecommendationJob;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Models\GptRecommendationMetric;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Gpt\Services\OpenAiClientWrapper;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    OpenAiClientWrapper::fake();
});

afterEach(function (): void {
    OpenAiClientWrapper::resetFakes();
});

function createGptUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function createGptJob(User $creator, DispatchStatus $status = DispatchStatus::Draft): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => 'JOB-'.uniqid(),
        'client' => 'Acme Corporation',
        'title' => 'Structural Crane Support',
        'site' => 'Makati City',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(6),
        'priority' => DispatchPriority::Routine,
        'status' => $status,
        'created_by' => $creator->id,
        'version' => 1,
    ]);
}

it('allows authorized dispatcher to request GPT recommendation and queues background job', function (): void {
    Queue::fake();

    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);

    $this->actingAs($dispatcher)
        ->post('/operations/gpt-recommendations', [
            'subject_type' => (new DispatchJob)->getMorphClass(),
            'subject_id' => $job->id,
            'purpose' => 'dispatch_assignment',
        ])
        ->assertRedirect();

    $recommendation = GptRecommendation::query()->first();
    expect($recommendation)->not()->toBeNull()
        ->and($recommendation->requested_by)->toBe($dispatcher->id)
        ->and($recommendation->subject_id)->toBe($job->id)
        ->and($recommendation->purpose)->toBe('dispatch_assignment')
        ->and($recommendation->status->value)->toBe('draft');

    Queue::assertPushed(GenerateGptRecommendationJob::class);
});

it('prevents unauthorized field driver from requesting GPT recommendation', function (string $subjectType): void {
    $driver = createGptUser(RoleName::CraneOperator);
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);

    $this->actingAs($driver)
        ->post('/operations/gpt-recommendations', [
            'subject_type' => $subjectType,
            'subject_id' => $job->id,
            'purpose' => 'dispatch_assignment',
        ])
        ->assertStatus(403);
})->with([
    'model class' => [DispatchJob::class],
    'public alias' => ['dispatch_job'],
]);

it('accepts the public dispatch subject sent by the request now button', function (): void {
    Queue::fake();
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher);

    $this->actingAs($dispatcher)
        ->from('/?view=dispatch')
        ->post('/operations/gpt-recommendations', [
            'subject_type' => 'dispatch_job',
            'subject_id' => $job->id,
            'purpose' => 'dispatch_assignment',
        ])
        ->assertSessionHasNoErrors()
        ->assertRedirect('/?view=dispatch');

    expect(GptRecommendation::query()->sole()->subject_type)->toBe($job->getMorphClass());
    Queue::assertPushed(GenerateGptRecommendationJob::class, 1);
});

it('exposes stored dispatch recommendations through the public workspace subject alias', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'workspace-contract-hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ])->load(['requestedBy', 'decidedBy']);

    $viewModel = OperationsWorkspaceViewModel::gptRecommendations(collect([$recommendation]));

    expect($viewModel[0]['subject_type'])->toBe('dispatch_job');
});

it('rejects unsupported subjects without queuing a request', function (): void {
    Queue::fake();
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher);

    $this->actingAs($dispatcher)
        ->from('/?view=dispatch')
        ->post('/operations/gpt-recommendations', [
            'subject_type' => User::class,
            'subject_id' => $job->id,
            'purpose' => 'dispatch_assignment',
        ])
        ->assertSessionHasErrors(['subject_type' => 'Invalid subject model type.']);

    expect(GptRecommendation::query()->count())->toBe(0);
    Queue::assertNothingPushed();
});

it('allows authorized dispatcher to accept valid GPT recommendation and record audit log', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);

    $contextBuilder = app(BoundedContextBuilder::class);
    $context = $contextBuilder->buildForDispatchJob($job);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $context['context_hash'],
        'input_references' => [],
        'recommendation' => [
            'proposed_personnel' => [],
            'proposed_assets' => [],
        ],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/accept", ['expected_version' => $job->fresh()->version])
        ->assertRedirect();

    $recommendation->refresh();
    expect($recommendation->status->value)->toBe('accepted')
        ->and($recommendation->decided_by)->toBe($dispatcher->id)
        ->and($recommendation->decided_at)->not()->toBeNull();

    expect(AuditEvent::query()->where('action', 'gpt.recommendation_accepted')->exists())->toBeTrue();
});

it('rejects acceptance of expired GPT recommendation after 15 minutes', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'dummy_hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->subMinute(),
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/accept", ['expected_version' => $job->fresh()->version])
        ->assertSessionHasErrors('gpt');

    $recommendation->refresh();
    expect($recommendation->status->value)->toBe('expired');
});

it('rejects acceptance when dispatch context hash changes (stale revalidation)', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'outdated_hash_value',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/accept", ['expected_version' => $job->fresh()->version])
        ->assertSessionHasErrors('gpt');

    $recommendation->refresh();
    expect($recommendation->status->value)->toBe('stale');
});

it('rejects acceptance when the dispatch version changes after recommendation generation', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $context['context_hash'],
        'input_references' => [],
        'recommendation' => ['proposed_personnel' => [], 'proposed_assets' => []],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ]);

    $job->update(['version' => 2]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/accept", ['expected_version' => $job->fresh()->version])
        ->assertSessionHasErrors('gpt');

    expect($recommendation->fresh()->status->value)->toBe('stale');
});

it('allows human actor to reject GPT recommendation with optional reason', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'some_hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/reject", [
            'reason' => 'Resource requested off shift',
        ])
        ->assertRedirect();

    $recommendation->refresh();
    expect($recommendation->status->value)->toBe('rejected')
        ->and($recommendation->decided_by)->toBe($dispatcher->id)
        ->and($recommendation->response_summary)->toBe('Resource requested off shift');

    expect(AuditEvent::query()->where('action', 'gpt.recommendation_rejected')->exists())->toBeTrue();
});

it('increments the GPT user and system counters exactly once per request', function (): void {
    Queue::fake();
    Cache::flush();
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher);

    app(GenerateGptRecommendation::class)->handle(
        $dispatcher,
        $job,
    );

    $userKey = 'gpt_rate_limit:user:'.$dispatcher->id.':'.now()->format('Y-m-d-H');
    $systemKey = 'gpt_rate_limit:system:'.now()->format('Y-m-d');

    expect(Cache::get($userKey))->toBe(1)
        ->and(Cache::get($systemKey))->toBe(1);
});

it('prevents a second terminal GPT decision', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $context['context_hash'],
        'input_references' => [],
        'recommendation' => ['proposed_personnel' => [], 'proposed_assets' => []],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/reject")
        ->assertRedirect();

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/accept", ['expected_version' => $job->fresh()->version])
        ->assertSessionHasErrors('gpt');

    expect($recommendation->fresh()->status->value)->toBe('rejected');
});

it('retries a terminal recommendation by creating a fresh recommendation and preserving the original', function (): void {
    Queue::fake();

    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $original = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'old-hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'failed',
        'error_message' => 'GPT generation failed. Please retry.',
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$original->id}/retry")
        ->assertRedirect()
        ->assertSessionHas('flash.tone', 'success')
        ->assertSessionHas('flash.message');

    $original->refresh();
    $newRecommendation = GptRecommendation::query()
        ->where('id', '!=', $original->id)
        ->latest('id')
        ->firstOrFail();

    expect($original->status->value)->toBe('failed')
        ->and($newRecommendation->status->value)->toBe('draft')
        ->and($newRecommendation->context_hash)->not->toBe('old-hash')
        ->and($newRecommendation->id)->not->toBe($original->id);

    expect(AuditEvent::query()->where('action', 'gpt.recommendation_retried')->exists())->toBeTrue();
    Queue::assertPushed(GenerateGptRecommendationJob::class);
});

it('denies retry when the actor cannot view the recommendation subject', function (): void {
    Queue::fake();
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $driver = createGptUser(RoleName::CraneOperator);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'old-hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'stale',
    ]);

    $this->actingAs($driver)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/retry")
        ->assertForbidden();

    expect(GptRecommendation::query()->count())->toBe(1);
});

it('does not retry an accepted recommendation', function (): void {
    Queue::fake();
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'accepted-hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'accepted',
    ]);

    $this->actingAs($dispatcher)
        ->post("/operations/gpt-recommendations/{$recommendation->id}/retry")
        ->assertForbidden();
});

it('deduplicates repeated GPT retries and records only safe retry metrics', function (): void {
    Queue::fake();
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $original = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'old-hash',
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'failed',
    ]);

    $first = app(RetryGptRecommendation::class)->handle($dispatcher, $original);
    $second = app(RetryGptRecommendation::class)->handle($dispatcher, $original->fresh());

    expect($first->id)->toBe($second->id)
        ->and($first->retry_of_id)->toBe($original->id)
        ->and(GptRecommendation::query()->count())->toBe(2)
        ->and(GptRecommendationMetric::query()->where('event', 'retried')->count())->toBe(1)
        ->and(GptRecommendationMetric::query()->whereNotNull('recommendation_id')->pluck('event')->all())->toBe(['retried']);

    Queue::assertPushed(GenerateGptRecommendationJob::class, 1);
});

it('records bounded generation metrics without provider context', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);
    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $context['context_hash'],
        'input_references' => $context['input_references'],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'draft',
    ]);

    (new GenerateGptRecommendationJob($recommendation->id))->handle(
        app(OpenAiClientWrapper::class),
        app(RecordAuditEvent::class),
    );

    $metric = GptRecommendationMetric::query()->sole();
    expect($metric->event)->toBe('generated')
        ->and($metric->status)->toBe('pending_review')
        ->and($metric->total_tokens)->toBeGreaterThan(0)
        ->and($metric->purge_at->isBetween(now()->addDays(89), now()->addDays(91)))->toBeTrue();
});

it('does not resurrect a recommendation rejected while its generation job is processing', function (): void {
    $dispatcher = createGptUser(RoleName::OperationsManager);
    $job = createGptJob($dispatcher, DispatchStatus::Draft);
    $context = app(BoundedContextBuilder::class)->buildForDispatchJob($job);

    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $dispatcher->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $context['context_hash'],
        'input_references' => [],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-5-mini',
        'status' => 'draft',
    ]);

    OpenAiClientWrapper::fake(function () use ($recommendation): array {
        $recommendation->update(['status' => 'rejected']);

        return [
            'summary' => 'A recommendation that arrived too late.',
            'proposed_personnel' => [],
            'proposed_assets' => [],
            'reasons' => [],
            'assumptions' => [],
            'conflicts' => [],
        ];
    });

    (new GenerateGptRecommendationJob($recommendation->id))->handle(
        app(OpenAiClientWrapper::class),
        app(RecordAuditEvent::class),
    );

    expect($recommendation->fresh()->status->value)->toBe('rejected');
    OpenAiClientWrapper::resetFakes();
});
