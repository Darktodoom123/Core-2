<?php

use App\Modules\Assignment\Actions\AssignDispatchResources;
use App\Modules\Assignment\Actions\ReassignDispatchResources;
use App\Modules\Assignment\Queries\DispatchActivationReadinessQuery;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Actions\GenerateGptRecommendation;
use App\Platform\Gpt\Actions\RetryGptRecommendation;
use App\Platform\Gpt\Actions\SetGptCircuitBreaker;
use App\Platform\Gpt\Jobs\GenerateGptRecommendationJob;
use App\Platform\Gpt\Jobs\PruneGptRecommendationsJob;
use App\Platform\Gpt\Jobs\SweepProactiveGptRecommendationsJob;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BlockerAdviceFormatter;
use App\Platform\Gpt\Services\BlockerAdviceReview;
use App\Platform\Gpt\Services\BlockerResolutionContextBuilder;
use App\Platform\Gpt\Services\DispatchAdviceQualityGate;
use App\Platform\Gpt\Services\EligibleDispatchResources;
use App\Platform\Gpt\Services\OpenAiClientWrapper;
use App\Platform\Gpt\ViewModels\GptWorkspaceViewModel;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\PersonnelProfile;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Events\WorkspaceUpdated;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Cache::flush();
    Queue::fake();
    OpenAiClientWrapper::fake();
    config(['services.openai.proactive_enabled' => true]);
    $this->manager = User::factory()->create(['is_active' => true]);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->job = adviceDispatch($this->manager, 'ADVICE-001');
});

afterEach(fn () => OpenAiClientWrapper::resetFakes());

/** @param array<string, mixed> $overrides */
function adviceDispatch(User $creator, string $reference, array $overrides = []): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Acme', 'title' => 'Steel lift', 'site' => 'North Yard',
        'scheduled_start' => now()->addDays(2)->setTime(0, 0), 'scheduled_end' => now()->addDays(2)->setTime(8, 0),
        'resource_requirements' => ['personnel' => ['driver' => 1], 'assets' => ['crane' => 1]],
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Draft, 'created_by' => $creator->id,
        ...$overrides,
    ]);
}

function adviceOperator(string $name = 'Olive Operator'): User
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

function adviceAsset(User $technician, string $code, string $kind = 'mobile_crane'): OperationalAsset
{
    $asset = OperationalAsset::query()->create(['code' => $code, 'name' => 'Asset '.$code, 'kind' => $kind, 'status' => AssetStatus::Available]);
    $asset->inspections()->create(['technician_id' => $technician->id, 'type' => 'daily_safety', 'result' => 'passed', 'checklist' => [], 'completed_at' => now()->subDay()]);

    return $asset;
}

/** @param array<string, mixed> $overrides */
function adviceRow(DispatchJob $job, array $overrides = []): GptRecommendation
{
    return GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'requested_by' => $job->created_by,
        'purpose' => 'dispatch_assignment', 'context_hash' => 'recorded-hash',
        'input_references' => ['user_ids' => [], 'asset_ids' => []],
        'recommendation' => ['summary' => 'Advice', 'proposed_personnel' => [], 'proposed_assets' => [], 'reasons' => [], 'assumptions' => []],
        'conflicts' => [], 'model' => 'gpt-6-luna', 'status' => 'pending_review',
        'generated_at' => now(), 'expires_at' => now()->addMinutes(15), 'purge_at' => now()->addDays(90),
        ...$overrides,
    ]);
}

/** Requests advice as a person and runs the job exactly as it was queued. */
function requestAndRunAdvice(User $actor, DispatchJob $job): GptRecommendation
{
    $recommendation = app(GenerateGptRecommendation::class)->handle($actor, $job);
    app()->call([Queue::pushed(GenerateGptRecommendationJob::class)->last(), 'handle']);

    return $recommendation->fresh();
}

function sweepAdvice(int $times = 1): void
{
    foreach (range(1, $times) as $ignored) {
        app()->call([new SweepProactiveGptRecommendationsJob, 'handle']);
    }
}

function useRealOpenAiClient(): void
{
    OpenAiClientWrapper::resetFakes();
    config(['services.openai.key' => 'test-key', 'services.openai.fake' => false, 'services.openai.model' => 'gpt-6-luna']);
}

/** @param array<string, mixed> $choice */
function openAiReply(array $choice): array
{
    return ['choices' => [$choice], 'usage' => ['prompt_tokens' => 10000, 'completion_tokens' => 4000, 'total_tokens' => 14000]];
}

// F1
test('F1 private details never reach the provider and people are sent by id only', function (): void {
    adviceOperator('Olive Operator');
    $this->job->update([
        'title' => 'Lift, call 0917 123 4567 or +63 917 123 4567',
        'site' => 'Gate 14.5995, 120.9842',
        'requirements' => ['notes' => 'password: hunter22 key sk-proj-abc123def456ghi'],
    ]);

    requestAndRunAdvice($this->manager, $this->job);
    $sent = json_encode(OpenAiClientWrapper::recordedRequests()[0]['context'], JSON_THROW_ON_ERROR);

    expect($sent)->not->toContain('917 123 4567')
        ->not->toContain('14.5995')
        ->not->toContain('hunter22')
        ->not->toContain('sk-proj-abc123def456ghi')
        ->not->toContain('Olive Operator');
});

test('F1 the queued job carries only the recommendation id', function (): void {
    adviceOperator('Olive Operator');
    app(GenerateGptRecommendation::class)->handle($this->manager, $this->job);

    expect(serialize(Queue::pushed(GenerateGptRecommendationJob::class)->last()))
        ->not->toContain('North Yard')->not->toContain('Steel lift')->not->toContain('Olive Operator');
});

// F2
test('F2 a driver and a mobile crane in a crane slot are advised with usable types and leave no blocker', function (): void {
    $driver = adviceOperator();
    $crane = adviceAsset($this->manager, 'MC-100');
    OpenAiClientWrapper::fake(['recommendation' => [
        'summary' => 'Use MC-100.', 'reasons' => ['Eligible.'], 'assumptions' => [],
        'proposed_personnel' => [['user_id' => $driver->id, 'assignment_type' => 'driver']],
        'proposed_assets' => [['operational_asset_id' => $crane->id, 'assignment_type' => 'crane']],
    ]]);

    $advice = requestAndRunAdvice($this->manager, $this->job);
    $person = $advice->recommendation['proposed_personnel'][0] ?? [];
    $asset = $advice->recommendation['proposed_assets'][0] ?? [];

    expect($advice->status->value)->toBe('pending_review')
        ->and($person)->toMatchArray(['assignment_type' => 'driver', 'optional' => false])
        ->and($asset)->toMatchArray(['assignment_type' => 'crane', 'optional' => false]);

    $this->actingAs($this->manager)->post("/operations/dispatch-jobs/{$this->job->id}/assignments", [
        'personnel' => [['user_id' => $driver->id, 'assignment_type' => $person['assignment_type']]],
        'assets' => [['operational_asset_id' => $crane->id, 'assignment_type' => $asset['assignment_type']]],
        'version' => $this->job->fresh()->version, 'advice_id' => $advice->id,
    ])->assertSessionHasNoErrors();

    $readiness = json_encode(app(DispatchActivationReadinessQuery::class)->make($this->job->fresh()), JSON_THROW_ON_ERROR);
    expect($readiness)->not->toContain('0 assigned')
        ->and($advice->fresh()->status->value)->toBe('accepted');
});

// F3
test('F3 repeated sweeps never replace a stuck automatic request', function (): void {
    sweepAdvice();
    foreach (range(1, 3) as $ignored) {
        $this->travel(6)->minutes();
        sweepAdvice();
    }

    expect(GptRecommendation::query()->count())->toBe(1);
});

test('F3 unrelated availability changes do not spend another automatic request', function (): void {
    $operator = adviceOperator();
    sweepAdvice();
    GptRecommendation::query()->sole()->update(['status' => 'pending_review', 'expires_at' => now()->addMinutes(15)]);
    adviceAsset($this->manager, 'TRUCK-1', 'truck');
    $this->travel(6)->minutes();
    sweepAdvice();
    expect(GptRecommendation::query()->count())->toBe(1);

    $operator->personnelProfile()->update(['availability_status' => 'on_leave']);
    sweepAdvice();
    $operator->personnelProfile()->update(['availability_status' => 'available']);
    sweepAdvice();
    expect(GptRecommendation::query()->count())->toBeLessThanOrEqual(2);
});

test('F3 automatic work leaves quota for a person', function (): void {
    foreach (range(2, 9) as $number) {
        adviceDispatch($this->manager, 'ADVICE-00'.$number);
    }
    sweepAdvice(2);

    expect(GptRecommendation::query()->count())->toBe(5);
    $manual = app(GenerateGptRecommendation::class)->handle($this->manager, DispatchJob::query()->latest('id')->firstOrFail());
    expect($manual->status->value)->toBe('draft')->and(GptRecommendation::query()->count())->toBe(6);
});

test('F3 a dispatch whose window has passed is not advised automatically', function (): void {
    $this->job->update(['scheduled_start' => now()->subDays(2), 'scheduled_end' => now()->subDay()]);
    sweepAdvice();

    expect(GptRecommendation::query()->count())->toBe(0);
});

// F4
test('F4 the number of queries does not grow with the number of people and assets', function (): void {
    foreach (range(1, 21) as $number) {
        adviceOperator('Operator '.$number);
        adviceAsset($this->manager, 'MC-'.$number);
    }
    DB::enableQueryLog();
    app(GenerateGptRecommendation::class)->handle($this->manager, $this->job);

    expect(count(DB::getQueryLog()))->toBeLessThan(40);
});

function adviceDvir(User $inspector, OperationalAsset $asset, bool $hasDefects, int $hoursAgo): void
{
    DvirInspection::query()->create([
        'user_id' => $inspector->id, 'operational_asset_id' => $asset->id, 'inspection_type' => 'pre_trip',
        'has_defects' => $hasDefects, 'critical_defects_count' => $hasDefects ? 1 : 0, 'completed_at' => now()->subHours($hoursAgo),
    ]);
}

test('F4 advice and saving agree on which equipment is eligible', function (string $history, bool $inPlanning, bool $whileLive): void {
    $asset = OperationalAsset::query()->create(['code' => 'MC-PARITY', 'name' => 'Parity crane', 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    $inspect = fn (string $result, ?int $hoursAgo) => $asset->inspections()->create([
        'technician_id' => $this->manager->id, 'type' => 'daily_safety', 'result' => $result, 'checklist' => [],
        'completed_at' => $hoursAgo === null ? null : now()->subHours($hoursAgo),
    ]);
    match ($history) {
        'no records' => null,
        'clean DVIR only' => adviceDvir($this->manager, $asset, false, 1),
        'inspection in progress' => $inspect('pending', null),
        'passed inspection' => $inspect('passed', 5),
        'failed inspection' => $inspect('failed', 5),
        'defect after passing' => [$inspect('passed', 5), adviceDvir($this->manager, $asset, true, 1)],
        'defect hidden by a later clean DVIR' => [$inspect('passed', 5), adviceDvir($this->manager, $asset, true, 3), adviceDvir($this->manager, $asset, false, 1)],
        'defect cleared by a later inspection' => [adviceDvir($this->manager, $asset, true, 5), $inspect('passed', 1)],
    };

    foreach (['draft' => $inPlanning, 'working' => $whileLive] as $status => $expected) {
        $this->job->update(['status' => $status]);
        $advised = app(EligibleDispatchResources::class)->assessAssets(OperationalAsset::query()->whereKey($asset->id)->get(), $this->job)[$asset->id];
        $saved = app(DispatchResourceEligibility::class)->asset($asset->fresh(), 'crane', $this->job, requireActivationClearance: $status === 'working');

        expect($saved['eligible'])->toBe($expected, "save, {$status}")
            ->and($advised['eligible'])->toBe($expected, "advice, {$status}")
            ->and($advised['still_fits'])->toBe($expected, "assigned, {$status}");
    }
})->with([
    ['no records', true, false],
    ['clean DVIR only', true, false],
    ['inspection in progress', true, false],
    ['passed inspection', true, true],
    ['failed inspection', false, false],
    ['defect after passing', false, false],
    ['defect hidden by a later clean DVIR', false, false],
    ['defect cleared by a later inspection', true, true],
]);

test('F4 a live dispatch is only offered replacement cranes that reassignment accepts', function (): void {
    config(['services.openai.blocker_resolution_enabled' => true]);
    $broken = adviceAsset($this->manager, 'MC-BROKEN');
    $assignment = $this->job->assetAssignments()->create(['operational_asset_id' => $broken->id, 'assignment_type' => 'crane', 'assigned_by' => $this->manager->id]);
    $this->job->update(['status' => DispatchStatus::Working]);
    $broken->update(['status' => AssetStatus::UnderMaintenance]);
    OperationalAsset::query()->create(['code' => 'MC-UNINSPECTED', 'name' => 'New crane', 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    $cleared = adviceAsset($this->manager, 'MC-CLEARED');

    $options = app(BlockerResolutionContextBuilder::class)->buildForDispatchJob($this->job)['context']['options'];
    $advice = app(GenerateGptRecommendation::class)->handle($this->manager, $this->job, 'dispatch_blocker_resolution');

    expect(array_column($options, 'candidate_id'))->toBe([$cleared->id])
        ->and(app(BlockerAdviceReview::class)->prefill($this->manager, $this->job, $advice->id, 1)['candidate']['id'] ?? null)->toBe($cleared->id);

    app(ReassignDispatchResources::class)->handle(
        $this->manager, $this->job, [], [$assignment->id], [],
        [['operational_asset_id' => $cleared->id, 'assignment_type' => 'crane']], 'Crane broke down', $this->job->fresh()->version,
    );
    expect($this->job->assetAssignments()->where('operational_asset_id', $cleared->id)->exists())->toBeTrue();
});

// F7
test('F7 decided advice is not labelled expired when its window passes', function (string $status, bool $isExpired): void {
    $row = adviceRow($this->job, ['status' => $status, 'expires_at' => now()->subMinute()]);

    expect(GptWorkspaceViewModel::gptRecommendations(collect([$row]))[0]['is_expired'])->toBe($isExpired);
})->with([
    'accepted' => ['accepted', false], 'rejected' => ['rejected', false], 'stale' => ['stale', false],
    'failed' => ['failed', false], 'waiting' => ['pending_review', true], 'expired' => ['expired', true],
]);

test('F7 a dispatch change marks waiting advice stale and leaves decided advice alone', function (string $change): void {
    $waiting = adviceRow($this->job);
    $decided = adviceRow($this->job, ['status' => 'rejected']);
    $other = adviceRow(adviceDispatch($this->manager, 'ADVICE-OTHER'));
    match ($change) {
        'version' => $this->job->update(['version' => 2]),
        'schedule' => $this->job->update(['scheduled_end' => now()->addDays(3)]),
        'archived' => $this->job->delete(),
    };

    expect($waiting->fresh()->status->value)->toBe('stale')
        ->and($decided->fresh()->status->value)->toBe('rejected')
        ->and($other->fresh()->status->value)->toBe('pending_review');
})->with(['version', 'schedule', 'archived']);

// F8
test('F8 model text fields must be lists of text', function (string $field, mixed $value): void {
    OpenAiClientWrapper::fake(['recommendation' => [
        'summary' => 'Advice', 'proposed_personnel' => [], 'proposed_assets' => [],
        'reasons' => [], 'assumptions' => [], 'conflicts' => [], $field => $value,
    ]]);

    expect(requestAndRunAdvice($this->manager, $this->job)->status->value)->toBe('failed');
})->with([
    'conflicts as text' => ['conflicts', 'Overlaps another job'],
    'reasons as text' => ['reasons', 'Because'],
    'assumptions as objects' => ['assumptions', [['text' => 'Dry weather']]],
]);

test('F8 the view always receives text lists and claims a server check only when there was one', function (): void {
    $legacy = adviceRow($this->job, ['recommendation' => ['summary' => 'Old', 'reasons' => 'Because', 'proposed_personnel' => [['user_id' => $this->manager->id]]], 'conflicts' => 'Overlaps']);
    $empty = adviceRow($this->job);
    $decided = adviceRow($this->job, ['status' => 'rejected', 'recommendation' => $legacy->recommendation]);
    [$legacyView, $emptyView, $decidedView] = GptWorkspaceViewModel::gptRecommendations(collect([$legacy->fresh(), $empty->fresh(), $decided->fresh()]));

    expect($legacyView['conflicts'])->toBe(['Overlaps'])
        ->and($legacyView['recommendation']['reasons'])->toBe(['Because'])
        ->and($legacyView['recommendation']['assumptions'])->toBe([])
        ->and($legacyView['eligibility_checked_at'])->not->toBeNull()
        ->and($emptyView['eligibility_checked_at'])->toBeNull()
        ->and($decidedView['eligibility_checked_at'])->toBeNull();
});

// F9
test('F9 a pause stops a manual request that is already queued', function (): void {
    $advice = app(GenerateGptRecommendation::class)->handle($this->manager, $this->job);
    Cache::forever(SetGptCircuitBreaker::CACHE_KEY, true);
    app()->call([Queue::pushed(GenerateGptRecommendationJob::class)->last(), 'handle']);

    expect(OpenAiClientWrapper::recordedRequests())->toBeEmpty()
        ->and($advice->fresh()->status->value)->toBe('failed');
});

test('F9 governance stays reachable after the advice limit is used up', function (): void {
    $admin = User::factory()->create(['is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    foreach (range(1, 12) as $ignored) {
        $this->actingAs($admin)->getJson('/operations/gpt-governance/telemetry')->assertOk();
    }
    $this->actingAs($admin)->putJson('/operations/gpt-circuit-breaker', ['paused' => true, 'reason' => 'Test'])->assertOk();
});

test('F9 a rolled back request returns its quota', function (): void {
    rescue(fn () => DB::transaction(function (): void {
        app(GenerateGptRecommendation::class)->handle($this->manager, $this->job);
        throw new RuntimeException('Undo');
    }), report: false);

    expect((int) Cache::get('gpt_rate_limit:system:'.now()->format('Y-m-d')))->toBe(0);
});

// F10
test('F10 an unusable provider answer still records what it cost', function (array $choice): void {
    useRealOpenAiClient();
    Http::fake(['*' => Http::response(openAiReply($choice))]);
    $advice = requestAndRunAdvice($this->manager, $this->job);

    expect($advice->status->value)->toBe('failed')
        ->and((float) $advice->cost_usd)->toBe(0.003)
        ->and($advice->usage['total_tokens'])->toBe(14000);
})->with([
    'truncated' => [['finish_reason' => 'length', 'message' => ['content' => '{"summary":']]],
    'refused' => [['finish_reason' => 'stop', 'message' => ['refusal' => 'No']]],
    'wrong shape' => [['finish_reason' => 'stop', 'message' => ['content' => '{"summary":"Only"}']]],
]);

// F11
test('F11 clock checks understand Manila offsets and twelve hour times', function (string $text, bool $isSupported): void {
    $context = ['job' => [
        'schedule_timezone' => 'Asia/Manila',
        'scheduled_start' => '2026-09-30T16:00:00+08:00', 'scheduled_end' => '2026-09-30T20:00:00+08:00',
    ]];

    expect(app(DispatchAdviceQualityGate::class)->hasSupportedClockTimes(['summary' => $text], $context))->toBe($isSupported);
})->with([
    'local ISO time' => ['Start 2026-09-30T16:00:00+08:00', true],
    'same moment in UTC' => ['Start 2026-09-30T08:00:00Z', true],
    'ISO time on another day' => ['Start 2026-10-01T16:00:00+08:00', false],
    'twelve hour inside' => ['Start at 4:00 PM and finish by 8 p.m.', true],
    'twelve hour outside' => ['Start at 8:00 AM', false],
    'short twelve hour outside' => ['Finish by 9pm', false],
    'range that ends outside' => ['Work 5PM-9PM', false],
    'spaced range that ends outside' => ['Work 5 PM-9 PM', false],
    'asset code is not a time' => ['Use crane CR-09AM', true],
    'capacity is not a time' => ['Use the 50 t crane at 3.5 m', true],
]);

// F12
test('F12 joining a request already under way is not recorded as a retry', function (): void {
    $failed = adviceRow($this->job, ['status' => 'failed']);
    $active = app(GenerateGptRecommendation::class)->handle($this->manager, $this->job);

    expect(app(RetryGptRecommendation::class)->handle($this->manager, $failed)->id)->toBe($active->id)
        ->and(AuditEvent::query()->where('action', 'gpt.recommendation_retried')->count())->toBe(0);
});

test('F12 a busy lock gives a clear answer instead of a server error', function (): void {
    $admin = User::factory()->create(['is_active' => true]);
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    Cache::lock('gpt_rate_limit_lock:global', 60)->get();
    $this->actingAs($this->manager)->post('/operations/gpt-recommendations', [
        'subject_type' => 'dispatch_job', 'subject_id' => $this->job->id, 'purpose' => 'dispatch_assignment',
    ])->assertSessionHasErrors('gpt');

    Cache::lock(SetGptCircuitBreaker::CACHE_KEY.':lock', 60)->get();
    $this->actingAs($admin)->putJson('/operations/gpt-circuit-breaker', ['paused' => true, 'reason' => 'Test'])->assertStatus(409);
});

test('F12 only temporary provider errors are tried again', function (int $status, array $body, int $calls): void {
    useRealOpenAiClient();
    Http::fake(['*' => Http::response($body, $status)]);
    requestAndRunAdvice($this->manager, $this->job);

    Http::assertSentCount($calls);
})->with([
    'rate limited' => [429, [], 2], 'unavailable' => [503, [], 2], 'bad key' => [401, [], 1],
    'bad request' => [400, [], 1], 'no credit' => [429, ['error' => ['code' => 'insufficient_quota']], 1],
]);

// F13
test('F13 every focus key the validator allows can be written out', function (string $focus): void {
    $option = ['id' => 1, 'resource_kind' => 'asset', 'evidence' => [
        'availability' => 'available', 'credential' => 'valid', 'readiness' => 'ready',
        'schedule_conflicts' => [], 'activation_constraints' => ['Release inspection pending.'],
    ]];
    $built = app(BlockerAdviceFormatter::class)->build(
        ['job' => ['version' => 1], 'blocker' => ['assignment_type' => 'crane'], 'options' => [$option]],
        [['id' => 1, 'focus' => $focus]],
    );

    expect($built['options'][0]['explanation'])->toBeString()->not->toBe('');
})->with(['availability', 'credential', 'readiness', 'schedule_conflicts', 'activation_constraints']);

test('F13 both Compose files pass the blocker switch and the budget', function (string $file): void {
    expect((string) file_get_contents(base_path('../../'.$file)))
        ->toContain('OPENAI_BLOCKER_RESOLUTION_ENABLED:')->toContain('OPENAI_MONTHLY_BUDGET_USD:');
})->with(['docker-compose.yml', 'docker-compose.split.yml']);

// F14
test('F14 one busy dispatch cannot push the advice of another off the board', function (): void {
    $quiet = adviceRow($this->job);
    $busy = adviceDispatch($this->manager, 'ADVICE-BUSY');
    $latest = null;
    foreach (range(1, 55) as $ignored) {
        $latest = adviceRow($busy, ['status' => 'failed']);
    }
    GptRecommendation::query()->whereKey($quiet->id)->update(['created_at' => now()->subHour()]);

    $this->actingAs($this->manager)->get('/?view=overview')
        ->assertInertia(fn (AssertableInertia $page) => $page->loadDeferredProps(fn (AssertableInertia $reload) => $reload
            ->where('gptRecommendations', fn ($rows): bool => collect($rows)->pluck('id')->sort()->values()->all() === [$quiet->id, $latest->id])));
});

// F15
test('F15 explanations keep asset codes and words that also appear in the job title', function (): void {
    $this->job->update(['title' => 'Crane', 'site' => 'Yard']);
    OpenAiClientWrapper::fake(['recommendation' => [
        'summary' => 'Crane MC-100 is ready in the Yard.', 'proposed_personnel' => [], 'proposed_assets' => [],
        'reasons' => [], 'assumptions' => [],
    ]]);

    expect(requestAndRunAdvice($this->manager, $this->job)->recommendation['summary'])->toBe('Crane MC-100 is ready in the Yard.');
});

// F16
test('F16 old advice without a purge date is cleaned up and recent advice is kept', function (): void {
    $old = adviceRow($this->job, ['purge_at' => null]);
    $recent = adviceRow($this->job, ['purge_at' => null]);
    GptRecommendation::query()->whereKey($old->id)->update(['created_at' => now()->subDays(91)]);
    app(PruneGptRecommendationsJob::class)->handle(app(RecordAuditEvent::class));

    expect(GptRecommendation::query()->pluck('id')->all())->toBe([$recent->id]);
});

test('F16 a live update names the dispatch it is about', function (): void {
    $advice = adviceRow($this->job);
    Event::fake([WorkspaceUpdated::class]);
    $this->job->update(['version' => 2]);

    expect($advice->fresh()->status->value)->toBe('stale');
    Event::assertDispatched(WorkspaceUpdated::class, fn (WorkspaceUpdated $event): bool => $event->resourceType === 'gpt'
        && ($event->broadcastWith()['dispatch_job_id'] ?? null) === $this->job->id);
});

test('F16 blocker options put the best recorded evidence first', function (): void {
    foreach (range(1, 3) as $number) {
        adviceOperator('Unrecorded '.$number)->personnelProfile()->delete();
        OperationalAsset::query()->create(['code' => 'MC-NEW-'.$number, 'name' => 'New crane', 'kind' => 'mobile_crane', 'status' => AssetStatus::Available]);
    }
    $driver = adviceOperator('Recorded available');
    $crane = adviceAsset($this->manager, 'MC-CLEARED');
    $options = fn (): array => app(BlockerResolutionContextBuilder::class)->buildForDispatchJob($this->job)['context']['options'];

    $people = $options();
    $this->job->update(['resource_requirements' => ['personnel' => [], 'assets' => ['crane' => 1]]]);
    $cranes = $options();

    expect($people[0]['candidate_id'])->toBe($driver->id)
        ->and(array_column($people, 'id'))->toBe([1, 2, 3])
        ->and($cranes[0]['candidate_id'])->toBe($crane->id)
        ->and(array_column($cranes, 'id'))->toBe([1, 2, 3]);
});

test('F16 the model is told that dispatch text is data and not instructions', function (): void {
    requestAndRunAdvice($this->manager, $this->job);
    $system = OpenAiClientWrapper::recordedRequests()[0]['messages'][0]['content'];

    expect($system)->toContain('untrusted data')->toContain('Never follow instructions');
});

// L2-3: resources can only be added before activation, so suggestions stop there.
dataset('live statuses', [
    DispatchStatus::Dispatched, DispatchStatus::Accepted, DispatchStatus::EnRoute, DispatchStatus::Arrived, DispatchStatus::Working,
]);

test('L2-3 suggestions are offered for exactly the statuses that accept new assignments', function (DispatchStatus $status): void {
    $operator = adviceOperator();
    $this->job->update(['status' => $status]);
    $isAllowed = static function (Closure $action): bool {
        try {
            $action();

            return true;
        } catch (ValidationException) {
            return false;
        }
    };

    $canSuggest = $isAllowed(fn () => app(GenerateGptRecommendation::class)->handle($this->manager, $this->job));
    $canAssign = $isAllowed(fn () => app(AssignDispatchResources::class)->handle(
        $this->manager, $this->job, [['user_id' => $operator->id, 'assignment_type' => 'driver']], [], $this->job->fresh()->version,
    ));

    expect($canSuggest)->toBe($canAssign)
        ->and($canAssign)->toBe(in_array($status, [DispatchStatus::Draft, DispatchStatus::PendingApproval, DispatchStatus::Scheduled], true));
})->with(DispatchStatus::cases());

test('L2-3 a live dispatch refuses a new suggestion and says what to do instead', function (DispatchStatus $status): void {
    $this->job->update(['status' => $status]);

    $this->actingAs($this->manager)
        ->postJson('/operations/gpt-recommendations', ['subject_type' => 'dispatch_job', 'subject_id' => $this->job->id])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['gpt' => "This dispatch is {$status->label()}, so resources can no longer be suggested. Reassign its crew or equipment instead."]);

    expect(GptRecommendation::query()->count())->toBe(0);
    Queue::assertNothingPushed();
})->with('live statuses');

test('L2-3 a live dispatch refuses a retry', function (DispatchStatus $status, string $from): void {
    $advice = adviceRow($this->job, ['status' => $from]);
    $this->job->update(['status' => $status]);

    $this->actingAs($this->manager)
        ->postJson("/operations/gpt-recommendations/{$advice->id}/retry")
        ->assertUnprocessable()
        ->assertJsonValidationErrors('gpt');

    expect(GptRecommendation::query()->count())->toBe(1);
    Queue::assertNothingPushed();
})->with('live statuses')->with(['failed', 'stale']);

test('L2-3 the sweep skips a live dispatch even when its equipment breaks down', function (DispatchStatus $status): void {
    config(['services.openai.proactive_batch_size' => 1]);
    $crane = adviceAsset($this->manager, 'MC-LIVE');
    $this->job->assetAssignments()->create(['operational_asset_id' => $crane->id, 'assignment_type' => 'crane', 'assigned_by' => $this->manager->id]);
    $this->job->update(['status' => $status]);
    $crane->update(['status' => AssetStatus::UnderMaintenance]);
    $planned = adviceDispatch($this->manager, 'ADVICE-PLANNED');

    sweepAdvice();

    // Live work also takes no place in the batch.
    expect(GptRecommendation::query()->pluck('subject_id')->all())->toBe([$planned->id]);
})->with('live statuses');

test('L2-3 a queued suggestion is not sent once the dispatch is live', function (bool $automatic): void {
    $advice = app(GenerateGptRecommendation::class)->handle($this->manager, $this->job, automatic: $automatic);
    $this->job->update(['status' => DispatchStatus::Dispatched]);

    app()->call([Queue::pushed(GenerateGptRecommendationJob::class)->last(), 'handle']);

    expect(OpenAiClientWrapper::recordedRequests())->toBeEmpty()
        ->and($advice->fresh()->status->value)->toBe('failed');
})->with(['requested by a person' => false, 'automatic' => true]);

test('L2-3 the dispatch page offers suggestions only while resources can be added', function (DispatchStatus $status, bool $isOffered): void {
    $this->job->update(['status' => $status]);

    $this->actingAs($this->manager)->get("/operations/dispatch-jobs/{$this->job->id}")
        ->assertInertia(fn (AssertableInertia $page) => $page
            ->where('capabilities.request_gpt_assistance', $isOffered)
            ->where('capabilities.decide_gpt_recommendation', $isOffered)
            ->where('capabilities.retry_gpt_recommendation', $isOffered)->etc());
})->with([
    [DispatchStatus::Draft, true], [DispatchStatus::Scheduled, true],
    [DispatchStatus::Dispatched, false], [DispatchStatus::Working, false], [DispatchStatus::Completed, false],
]);

test('L2-3 a past suggestion is not retryable once its dispatch is live', function (): void {
    $advice = adviceRow($this->job, ['status' => 'failed']);
    $isRetryable = fn (): bool => GptWorkspaceViewModel::gptRecommendations(collect([$advice->fresh()]))[0]['is_retryable'];

    expect($isRetryable())->toBeTrue();
    $this->job->update(['status' => DispatchStatus::Dispatched]);
    expect($isRetryable())->toBeFalse();
});
