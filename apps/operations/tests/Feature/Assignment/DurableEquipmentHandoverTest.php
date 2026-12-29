<?php

use App\Modules\Assignment\Actions\ClaimEquipmentHandover;
use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Idempotency\Models\CommandLog;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

/**
 * @return array{outgoing: User, relief: User, asset: OperationalAsset, job: DispatchJob}
 */
function durableHandoverFixture(): array
{
    /** @var User $outgoing */
    $outgoing = User::factory()->create(['is_active' => true, 'name' => 'Outgoing Operator']);
    $outgoing->syncRoles([RoleName::CraneOperator->value]);

    /** @var User $relief */
    $relief = User::factory()->create(['is_active' => true, 'name' => 'Relief Operator']);
    $relief->syncRoles([RoleName::CraneOperator->value]);
    $relief->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-DUR-'.$relief->id,
        'credential_type' => 'TESDA',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    /** @var OperationalAsset $asset */
    $asset = OperationalAsset::query()->create([
        'code' => 'DUR-CRN-01',
        'name' => '80T Durable Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    /** @var DispatchJob $job */
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-DUR-'.Str::upper(Str::random(5)),
        'client' => 'Durable Construction Corp',
        'title' => 'Heavy girder hoist',
        'site' => 'North Pier 2',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'version' => 1,
        'created_by' => $outgoing->id,
    ]);

    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $outgoing->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $outgoing->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $outgoing->id,
    ]);

    return [
        'outgoing' => $outgoing,
        'relief' => $relief,
        'asset' => $asset,
        'job' => $job,
    ];
}

it('persists initiated handover durably without storing plaintext PIN or token in the database', function (): void {
    $fixture = durableHandoverFixture();
    $outgoing = $fixture['outgoing'];
    $relief = $fixture['relief'];
    $job = $fixture['job'];

    $response = $this->withToken($outgoing->createToken('out')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate", [
            'relief_user_id' => $relief->id,
            'remarks' => 'Hydraulics verified before shift swap.',
        ])
        ->assertOk();

    $pin = (string) $response->json('data.pin');
    $token = (string) $response->json('data.handover_token');

    /** @var EquipmentHandover|null $record */
    $record = EquipmentHandover::query()->where('dispatch_job_id', $job->id)->first();
    expect($record)->not->toBeNull();
    assert($record instanceof EquipmentHandover);

    $expectedTokenHash = ClaimEquipmentHandover::hashToken($token);
    $expectedPinHash = ClaimEquipmentHandover::hashPin($pin, $job->id, $expectedTokenHash);

    expect($record->outgoing_user_id)->toBe($outgoing->id)
        ->and($record->relief_user_id)->toBe($relief->id)
        ->and($record->asset_code)->toBe('DUR-CRN-01')
        ->and($record->handover_token_hash)->toBe($expectedTokenHash)
        ->and($record->pin_hash)->toBe($expectedPinHash)
        ->and($record->wrong_pin_attempts)->toBe(0)
        ->and($record->claimed_at)->toBeNull()
        ->and($record->cancelled_at)->toBeNull()
        ->and($record->payload)->not->toHaveKey('pin')
        ->and($record->payload)->not->toHaveKey('handover_token')
        ->and($record->toArray())->not->toHaveKey('handover_token_hash')
        ->and($record->toArray())->not->toHaveKey('pin_hash');

    // Verify raw database row contains neither plaintext token nor plaintext PIN in payload JSON
    $rawRow = DB::table('equipment_handovers')->where('id', $record->id)->first();
    $rawPayload = (string) ($rawRow->payload ?? '');
    expect($rawPayload)->not->toContain($token)
        ->and((string) $rawRow->handover_token_hash)->not->toBe($token)
        ->and((string) $rawRow->pin_hash)->not->toBe($pin);
});

it('completes handover by unit and by token even after Cache::flush()', function (): void {
    // 1. Claim by unit after Cache::flush()
    $fixtureA = durableHandoverFixture();
    $initA = $this->withToken($fixtureA['outgoing']->createToken('out-a')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$fixtureA['job']->id}/handover/initiate")
        ->assertOk();
    $pinA = (string) $initA->json('data.pin');

    Cache::flush();
    app('auth')->forgetGuards();

    $this->withToken($fixtureA['relief']->createToken('in-a')->plainTextToken)
        ->postJson('/api/v1/equipment-handovers/claim', [
            'asset_code' => 'dur-crn-01',
            'pin' => $pinA,
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'transferred')
        ->assertJsonPath('data.active_operator_id', $fixtureA['relief']->id);

    $claimedA = EquipmentHandover::query()->where('dispatch_job_id', $fixtureA['job']->id)->firstOrFail();
    expect($claimedA->claimed_at)->not->toBeNull()
        ->and($claimedA->claimed_by)->toBe($fixtureA['relief']->id);

    // 2. Claim by job + token after Cache::flush()
    /** @var OperationalAsset $assetB */
    $assetB = OperationalAsset::query()->create([
        'code' => 'DUR-CRN-02',
        'name' => '60T Crane B',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    /** @var DispatchJob $jobB */
    $jobB = DispatchJob::query()->create([
        'reference' => 'DSP-DUR-TOK',
        'client' => 'Durable Corp',
        'title' => 'Token transfer',
        'site' => 'Pier 5',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'version' => 1,
        'created_by' => $fixtureA['outgoing']->id,
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $jobB->id,
        'user_id' => $fixtureA['outgoing']->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $fixtureA['outgoing']->id,
        'response_status' => AssignmentResponse::Accepted,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $jobB->id,
        'operational_asset_id' => $assetB->id,
        'assignment_type' => 'crane',
        'assigned_by' => $fixtureA['outgoing']->id,
    ]);

    app('auth')->forgetGuards();
    $initB = $this->withToken($fixtureA['outgoing']->createToken('out-b')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$jobB->id}/handover/initiate")
        ->assertOk();
    $tokenB = (string) $initB->json('data.handover_token');

    Cache::flush();
    app('auth')->forgetGuards();

    /** @var User $reliefB */
    $reliefB = User::factory()->create(['is_active' => true, 'name' => 'Relief Operator B']);
    $reliefB->syncRoles([RoleName::CraneOperator->value]);
    $reliefB->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-DUR-B-'.$reliefB->id,
        'credential_type' => 'TESDA',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    $this->withToken($reliefB->createToken('in-b')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$jobB->id}/handover/claim", [
            'handover_token' => $tokenB,
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'transferred')
        ->assertJsonPath('data.active_operator_id', $reliefB->id);

    $claimedB = EquipmentHandover::query()->where('dispatch_job_id', $jobB->id)->firstOrFail();
    expect($claimedB->claimed_at)->not->toBeNull()
        ->and($claimedB->claimed_by)->toBe($reliefB->id);
});

it('locks the execution attempt before the job on every way to claim a handover', function (string $way): void {
    $fixture = durableHandoverFixture();
    $init = $this->withToken($fixture['outgoing']->createToken('out')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$fixture['job']->id}/handover/initiate")
        ->assertOk();
    $pin = (string) $init->json('data.pin');
    $claim = app(ClaimEquipmentHandover::class);

    DB::enableQueryLog();
    match ($way) {
        'unit' => $claim->byUnit($fixture['relief'], 'DUR-CRN-01', $pin),
        'pin' => $claim->byJob($fixture['relief'], $fixture['job'], null, $pin),
        'token' => $claim->byJob($fixture['relief'], $fixture['job'], (string) $init->json('data.handover_token'), null),
    };

    $tables = collect(DB::getQueryLog())->pluck('query')
        ->map(static fn (string $sql): ?string => preg_match('/^select .*? from "(dispatch_handoffs|dispatch_execution_attempts|dispatch_jobs)"/', $sql, $match) === 1 ? $match[1] : null)
        ->filter()->unique()->values()->all();

    expect($tables)->toBe(['dispatch_handoffs', 'dispatch_execution_attempts', 'dispatch_jobs']);
})->with(['unit', 'pin', 'token']);

it('persists wrong PIN attempts and permanently cancels handover after MAX_WRONG_PINS across Cache::flush()', function (): void {
    $fixture = durableHandoverFixture();
    $outgoing = $fixture['outgoing'];
    $relief = $fixture['relief'];
    $job = $fixture['job'];

    $init = $this->withToken($outgoing->createToken('out')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate")
        ->assertOk();

    $realPin = (string) $init->json('data.pin');
    $realToken = (string) $init->json('data.handover_token');
    $wrongPin = $realPin === '0000' ? '9999' : '0000';

    app('auth')->forgetGuards();
    $reliefToken = $relief->createToken('relief')->plainTextToken;

    foreach (range(1, ClaimEquipmentHandover::MAX_WRONG_PINS - 1) as $attempt) {
        Cache::flush();

        $this->withToken($reliefToken)
            ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $wrongPin])
            ->assertUnprocessable()
            ->assertJsonPath('message', 'That PIN is not right for this unit.');

        $record = EquipmentHandover::query()->where('dispatch_job_id', $job->id)->firstOrFail();
        expect($record->wrong_pin_attempts)->toBe($attempt)
            ->and($record->cancelled_at)->toBeNull();
    }

    Cache::flush();

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $wrongPin])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'Too many wrong PINs. The handover was cancelled; ask the outgoing operator to start a new one.');

    $cancelled = EquipmentHandover::query()->where('dispatch_job_id', $job->id)->firstOrFail();
    expect($cancelled->wrong_pin_attempts)->toBe(ClaimEquipmentHandover::MAX_WRONG_PINS)
        ->and($cancelled->cancelled_at)->not->toBeNull();

    // Even after Cache::flush(), neither the real PIN nor the real token can claim the cancelled handover.
    Cache::flush();

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $realPin])
        ->assertUnprocessable();

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['handover_token' => $realToken])
        ->assertUnprocessable();

    $this->withToken($reliefToken)
        ->postJson('/api/v1/equipment-handovers/claim', ['asset_code' => 'DUR-CRN-01', 'pin' => $realPin])
        ->assertUnprocessable();
});

it('rejects expired handovers and prevents replaying already-claimed or superseded handovers', function (): void {
    $fixture = durableHandoverFixture();
    $outgoing = $fixture['outgoing'];
    $relief = $fixture['relief'];
    $job = $fixture['job'];

    $outToken = $outgoing->createToken('out')->plainTextToken;
    $reliefToken = $relief->createToken('relief')->plainTextToken;

    // 1. Superseding: initiating a second handover cancels the first
    $first = $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate")
        ->assertOk();
    $firstToken = (string) $first->json('data.handover_token');
    $firstRecord = EquipmentHandover::query()->where('dispatch_job_id', $job->id)->latest('id')->firstOrFail();

    $second = $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate")
        ->assertOk();
    $secondPin = (string) $second->json('data.pin');
    $secondToken = (string) $second->json('data.handover_token');
    $secondRecord = EquipmentHandover::query()->where('dispatch_job_id', $job->id)->latest('id')->firstOrFail();

    expect($firstRecord->fresh()->cancelled_at)->not->toBeNull()
        ->and($secondRecord->id)->not->toBe($firstRecord->id);

    app('auth')->forgetGuards();
    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['handover_token' => $firstToken])
        ->assertUnprocessable();

    // 2. Expired handover fails with 422 on both job and unit endpoints
    $secondRecord->update(['expires_at' => now()->subSecond()]);

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $secondPin])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'Handover session expired or invalid for this equipment.');

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['handover_token' => $secondToken])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'Handover session expired or invalid for this equipment.');

    $this->withToken($reliefToken)
        ->postJson('/api/v1/equipment-handovers/claim', ['asset_code' => 'DUR-CRN-01', 'pin' => $secondPin])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'No handover is waiting for this unit. Ask the outgoing operator to start one.');

    // 3. Re-activate expiry, claim once, and verify replay is blocked across all endpoints
    $secondRecord->update(['expires_at' => now()->addMinutes(10)]);

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $secondPin])
        ->assertOk();

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['pin' => $secondPin])
        ->assertUnprocessable();

    $this->withToken($reliefToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/claim", ['handover_token' => $secondToken])
        ->assertUnprocessable();

    $this->withToken($reliefToken)
        ->postJson('/api/v1/equipment-handovers/claim', ['asset_code' => 'DUR-CRN-01', 'pin' => $secondPin])
        ->assertUnprocessable();
});

it('executes UnitLink idempotent store and release atomically under wrapInTransaction', function (): void {
    $fixture = durableHandoverFixture();
    $operator = $fixture['outgoing'];
    $asset = $fixture['asset'];
    $job = $fixture['job'];

    $token = $operator->createToken('phone')->plainTextToken;
    $linkCommandId = (string) Str::uuid();

    $first = $this->withToken($token)
        ->withHeader('X-Command-Id', $linkCommandId)
        ->postJson('/api/v1/unit-link', [
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
        ])
        ->assertCreated();

    $replay = $this->withToken($token)
        ->withHeader('X-Command-Id', $linkCommandId)
        ->postJson('/api/v1/unit-link', [
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
        ])
        ->assertCreated();

    expect($replay->json('data.id'))->toBe($first->json('data.id'))
        ->and(UnitLink::query()->count())->toBe(1)
        ->and(CommandLog::query()->where('command_id', $linkCommandId)->where('status', 'completed')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'fleet.unit_linked')->count())->toBe(1);

    // Failed command under transaction rolls back cleanly without persisting a completed CommandLog
    $failedCommandId = (string) Str::uuid();
    $unassignedAsset = OperationalAsset::query()->create([
        'code' => 'DUR-CRN-99',
        'name' => 'Unassigned Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $this->withToken($token)
        ->withHeader('X-Command-Id', $failedCommandId)
        ->postJson('/api/v1/unit-link', [
            'operational_asset_id' => $unassignedAsset->id,
        ])
        ->assertUnprocessable();

    expect(CommandLog::query()->where('command_id', $failedCommandId)->exists())->toBeFalse();

    // Idempotent release commits CommandLog and release atomically
    $releaseCommandId = (string) Str::uuid();
    $firstRelease = $this->withToken($token)
        ->withHeader('X-Command-Id', $releaseCommandId)
        ->postJson('/api/v1/unit-link/release')
        ->assertOk()
        ->assertJsonPath('data.release_reason', 'released');

    $replayRelease = $this->withToken($token)
        ->withHeader('X-Command-Id', $releaseCommandId)
        ->postJson('/api/v1/unit-link/release')
        ->assertOk()
        ->assertJsonPath('data.release_reason', 'released');

    expect($replayRelease->json('data.id'))->toBe($firstRelease->json('data.id'))
        ->and(CommandLog::query()->where('command_id', $releaseCommandId)->where('status', 'completed')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'fleet.unit_released')->count())->toBe(1);
});

it('releases both the asset link and the relief operator prior link atomically via single ascending lock during handover', function (): void {
    $fixture = durableHandoverFixture();
    $outgoing = $fixture['outgoing'];
    $relief = $fixture['relief'];
    $asset = $fixture['asset'];
    $job = $fixture['job'];

    $priorReliefAsset = OperationalAsset::query()->create([
        'code' => 'DUR-PRIOR-01',
        'name' => 'Prior Relief Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    // Give the relief operator an earlier unit_links ID than the outgoing operator's link
    // so descending lock order would have been triggered by separate forAsset() / forUser() calls.
    $reliefOldLink = UnitLink::query()->create([
        'operational_asset_id' => $priorReliefAsset->id,
        'user_id' => $relief->id,
        'dispatch_job_id' => null,
        'linked_at' => now()->subMinutes(10),
    ]);
    $outgoingOldLink = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $outgoing->id,
        'dispatch_job_id' => $job->id,
        'linked_at' => now()->subMinutes(5),
    ]);

    $outToken = $outgoing->createToken('out-phone')->plainTextToken;
    $reliefToken = $relief->createToken('relief-phone')->plainTextToken;

    $init = $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate")
        ->assertOk();

    app('auth')->forgetGuards();

    $this->withToken($reliefToken)
        ->postJson('/api/v1/equipment-handovers/claim', [
            'asset_code' => 'DUR-CRN-01',
            'pin' => (string) $init->json('data.pin'),
        ])
        ->assertOk()
        ->assertJsonPath('data.status', 'transferred');

    expect($reliefOldLink->fresh()->released_at)->not->toBeNull()
        ->and($reliefOldLink->fresh()->release_reason?->value)->toBe('handover')
        ->and($outgoingOldLink->fresh()->released_at)->not->toBeNull()
        ->and($outgoingOldLink->fresh()->release_reason?->value)->toBe('handover')
        ->and(UnitLink::query()->open()->where('operational_asset_id', $asset->id)->where('user_id', $relief->id)->exists())->toBeTrue();
});

it('replays a recorded UnitLink 201 response even after the linked asset is soft-deleted', function (): void {
    $fixture = durableHandoverFixture();
    $operator = $fixture['outgoing'];
    $asset = $fixture['asset'];
    $job = $fixture['job'];

    $token = $operator->createToken('phone')->plainTextToken;
    $commandId = (string) Str::uuid();

    $first = $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson('/api/v1/unit-link', [
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
        ])
        ->assertCreated();

    $asset->delete();

    $replay = $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson('/api/v1/unit-link', [
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
        ])
        ->assertCreated();

    expect($replay->json('data.id'))->toBe($first->json('data.id'));
});

it('enforces multi-asset selection, lockout, job state, credential, HoS cap, and pending PIN cancellation', function (): void {
    $fixture = durableHandoverFixture();
    $outgoing = $fixture['outgoing'];
    $relief = $fixture['relief'];
    $asset = $fixture['asset'];
    $job = $fixture['job'];
    $outToken = $outgoing->createToken('out-hard')->plainTextToken;
    $reliefToken = $relief->createToken('relief-hard')->plainTextToken;

    // Second asset on the job makes bare initiate ambiguous (422) until specified.
    $secondAsset = OperationalAsset::query()->create([
        'code' => 'DUR-CRN-02',
        'name' => 'Second Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $secondAsset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $outgoing->id,
    ]);

    $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate")
        ->assertUnprocessable();

    $init = $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate", [
            'operational_asset_id' => $asset->id,
        ])
        ->assertOk()
        ->assertJsonPath('data.asset_code', 'DUR-CRN-01');
    $pin = (string) $init->json('data.pin');

    // Relief without valid operator certification is rejected (422).
    $unqualified = User::factory()->create(['is_active' => true]);
    $unqualified->syncRoles([RoleName::CraneOperator->value]);
    app('auth')->forgetGuards();
    $this->withToken($unqualified->createToken('unqual')->plainTextToken)
        ->postJson('/api/v1/equipment-handovers/claim', ['asset_code' => 'DUR-CRN-01', 'pin' => $pin])
        ->assertUnprocessable();

    // Relief at DOLE 10h HoS limit is rejected (422).
    OperatorShift::query()->create([
        'user_id' => $relief->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(10),
        'operating_minutes' => 600,
        'driving_minutes' => 0,
        'standby_minutes' => 0,
        'break_minutes' => 0,
    ]);
    app('auth')->forgetGuards();
    $this->withToken($reliefToken)
        ->postJson('/api/v1/equipment-handovers/claim', ['asset_code' => 'DUR-CRN-01', 'pin' => $pin])
        ->assertUnprocessable();

    // Safety lockout cancels pending handovers for that asset.
    EquipmentHandover::cancelPendingForAsset($asset->code);
    $handover = EquipmentHandover::query()->where('dispatch_job_id', $job->id)->latest('id')->firstOrFail();
    expect($handover->cancelled_at)->not->toBeNull();

    // Completed job rejects handover initiation (422).
    $job->update(['status' => DispatchStatus::Completed]);
    app('auth')->forgetGuards();
    $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate", [
            'operational_asset_id' => $asset->id,
        ])
        ->assertUnprocessable();

    // Locked-out asset rejects handover initiation (422).
    $job->update(['status' => DispatchStatus::Working]);
    $secondAsset->update(['status' => AssetStatus::UnderMaintenance]);
    app('auth')->forgetGuards();
    $this->withToken($outToken)
        ->postJson("/api/v1/dispatch-jobs/{$job->id}/handover/initiate", [
            'operational_asset_id' => $secondAsset->id,
        ])
        ->assertUnprocessable();
});

it('hands a crane to someone whose certificate names another one with the same answer, and tells the office', function (string $certificate, int $events): void {
    $fixture = durableHandoverFixture();
    $fixture['relief']->personnelCredentials()->update(['credential_type' => $certificate]);
    $pin = (string) $this->withToken($fixture['outgoing']->createToken('out')->plainTextToken)
        ->postJson("/api/v1/dispatch-jobs/{$fixture['job']->id}/handover/initiate")->assertOk()->json('data.pin');
    app('auth')->forgetGuards();

    $claim = $this->withToken($fixture['relief']->createToken('in')->plainTextToken)
        ->postJson('/api/v1/equipment-handovers/claim', ['asset_code' => 'DUR-CRN-01', 'pin' => $pin])->assertOk();

    expect($claim->json('data'))->toBe([
        'dispatch_job_id' => $fixture['job']->id, 'asset_code' => 'DUR-CRN-01', 'status' => 'transferred',
        'previous_operator_id' => $fixture['outgoing']->id, 'active_operator_id' => $fixture['relief']->id, 'active_operator_name' => 'Relief Operator',
    ]);
    $audit = AuditEvent::query()->where('action', 'dispatch.crane_type_unconfirmed')->get();
    expect($audit)->toHaveCount($events);
    if ($events === 1) {
        expect($audit[0]->after)->toMatchArray(['user_id' => $fixture['relief']->id, 'path' => 'handover', 'job_crane_types' => ['mobile_cranes'], 'asset_codes' => ['DUR-CRN-01']]);
    }
})->with([['Tower crane', 1], ['Mobile crane', 0], ['TESDA', 0]]);
