<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Models\DvirInspectionPhoto;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

/**
 * @return array{0: User, 1: string, 2: OperationalAsset}
 */
function assignedOperatorForDvir(string $assetCode = 'ALB-CRN-050'): array
{
    /** @var User $operator */
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->firstOrCreate(
        ['code' => $assetCode],
        ['name' => '50T Tadano All-Terrain Crane', 'kind' => 'crane', 'status' => AssetStatus::Available->value],
    );

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $token = $operator->createToken('Mobile Token')->plainTextToken;

    return [$operator, $token, $asset];
}

function validDvirPngBytes(): string
{
    return base64_decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        true,
    ) ?: '';
}

function validDvirPngBase64(?string $bytes = null): string
{
    return 'data:image/png;base64,'.base64_encode($bytes ?? validDvirPngBytes());
}

function dvirPayload(array $overrides = []): array
{
    return array_merge([
        'inspection_type' => 'pre_trip',
        'asset_code' => 'ALB-CRN-050',
        'asset_name' => '50T Tadano All-Terrain Crane',
        'starting_odometer_km' => 42150,
        'engine_hours' => 1842.5,
        'has_defects' => false,
        'signature_captured' => true,
        'remarks' => 'Pre-trip walkaround completed. Safe to operate.',
        'checks' => [
            [
                'id' => 'check-brakes',
                'category' => 'brakes_suspension',
                'label' => 'Service brake response',
                'status' => 'good',
            ],
        ],
    ], $overrides);
}

it('requires authentication to access dvir inspections', function (): void {
    $this->getJson('/api/v1/dvir/inspections')->assertUnauthorized();
    $this->postJson('/api/v1/dvir/inspections', dvirPayload())->assertUnauthorized();
});

it('rejects inactive users', function (): void {
    /** @var User $user */
    $user = User::factory()->create(['is_active' => false]);
    $token = $user->createToken('Mobile Token')->plainTextToken;

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload())
        ->assertForbidden();
});

it('requires an activated assignment for a job-linked pre-trip DVIR', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $operatorToken = $operator->createToken('Mobile Token')->plainTextToken;
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-DVIR-JOB', 'name' => 'Job crane', 'kind' => 'crane', 'status' => 'available',
    ]);
    $otherAsset = OperationalAsset::query()->create([
        'code' => 'CRN-DVIR-OTHER', 'name' => 'Other crane', 'kind' => 'crane', 'status' => 'available',
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DVIR-JOB-001', 'client' => 'Client', 'title' => 'Lift', 'site' => 'Site',
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Draft,
        'created_by' => $operator->id, 'version' => 1,
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $operator->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $operator->id,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id, 'assignment_type' => 'crane', 'assigned_by' => $operator->id,
    ]);
    $payload = dvirPayload([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $asset->id,
    ]);

    $this->withToken($operatorToken)->postJson('/api/v1/dvir/inspections', $payload)
        ->assertUnprocessable()->assertJsonValidationErrors(['dispatch_job_id']);

    $job->update(['status' => DispatchStatus::Dispatched]);
    $this->withToken($operatorToken)->postJson('/api/v1/dvir/inspections', [
        ...$payload, 'completed_at' => now()->subHour()->toIso8601String(),
    ])->assertUnprocessable()->assertJsonValidationErrors(['completed_at']);
    $this->withToken($operatorToken)->postJson('/api/v1/dvir/inspections', [
        ...$payload, 'operational_asset_id' => $otherAsset->id,
    ])->assertForbidden();
    $this->withToken($operatorToken)->postJson('/api/v1/dvir/inspections', $payload)
        ->assertCreated()->assertJsonPath('data.dispatch_job_id', $job->id)
        ->assertJsonPath('data.operational_asset_id', $asset->id);
});

it('rejects a job-linked pre-trip DVIR from a worker outside the dispatch', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $outsider = User::factory()->create(['is_active' => true]);
    $outsider->syncRoles([RoleName::CraneOperator->value]);
    $token = $outsider->createToken('Mobile Token')->plainTextToken;
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-OTHER-WORKER', 'name' => 'Crane', 'kind' => 'crane', 'status' => 'available',
    ]);
    $job = DispatchJob::query()->create([
        'reference' => 'DVIR-OTHER-WORKER', 'client' => 'Client', 'title' => 'Lift', 'site' => 'Site',
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Dispatched,
        'created_by' => $manager->id, 'version' => 1,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id, 'assignment_type' => 'crane', 'assigned_by' => $manager->id,
    ]);

    $this->withToken($token)->postJson('/api/v1/dvir/inspections', dvirPayload([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $asset->id,
    ]))->assertForbidden();
});

it('stores a completed dvir inspection with its checks', function (): void {
    [$operator, $token] = assignedOperatorForDvir();

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'checks' => [
                [
                    'category' => 'brakes_suspension',
                    'label' => 'Service brake response',
                    'status' => 'good',
                ],
                [
                    'id' => 'defect-outrigger-1',
                    'category' => 'mobile_crane_outriggers',
                    'label' => 'Left rear outrigger pad cracked',
                    'status' => 'critical',
                    'notes' => 'Do not operate until replaced.',
                ],
                [
                    'category' => 'in_cab_controls',
                    'label' => 'Load moment indicator warning',
                    'status' => 'attention',
                ],
            ],
        ]));

    $response->assertCreated()
        ->assertJsonPath('data.type', 'pre_trip')
        ->assertJsonPath('data.asset_code', 'ALB-CRN-050')
        ->assertJsonPath('data.inspector_name', $operator->name)
        ->assertJsonPath('data.has_defects', true)
        ->assertJsonPath('data.critical_defects_count', 1)
        ->assertJsonCount(3, 'data.checks');

    $this->assertDatabaseHas('dvir_inspections', [
        'user_id' => $operator->id,
        'inspection_type' => 'pre_trip',
        'asset_code' => 'ALB-CRN-050',
        'has_defects' => true,
        'critical_defects_count' => 1,
        'signature_captured' => true,
    ]);

    $this->assertDatabaseHas('dvir_inspection_checks', [
        'external_id' => 'defect-outrigger-1',
        'category' => 'mobile_crane_outriggers',
        'status' => 'critical',
        'sort_order' => 1,
    ]);
});

it('snapshots asset identifiers from the operational asset record', function (): void {
    [$operator, $token, $asset] = assignedOperatorForDvir('CRN-SNAPSHOT-01');
    $asset->update(['name' => '80T Grove Crane']);

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'operational_asset_id' => $asset->id,
            'asset_code' => 'SPOOFED-CODE',
        ]));

    $response->assertCreated()
        ->assertJsonPath('data.operational_asset_id', $asset->id)
        ->assertJsonPath('data.asset_code', 'CRN-SNAPSHOT-01')
        ->assertJsonPath('data.asset_name', '80T Grove Crane');
});

it('requires an asset code when no operational asset is provided', function (): void {
    [$operator, $token] = assignedOperatorForDvir();

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload(['asset_code' => null]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['asset_code']);
});

it('validates inspection type and check statuses', function (): void {
    [$operator, $token] = assignedOperatorForDvir();

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload(['inspection_type' => 'annual_audit']))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['inspection_type']);

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'checks' => [
                [
                    'category' => 'brakes_suspension',
                    'label' => 'Service brake response',
                    'status' => 'totally_fine',
                ],
            ],
        ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['checks.0.status']);
});

it('lists only the authenticated operator dvir history newest first', function (): void {
    /** @var User $operator */
    $operator = User::factory()->create(['is_active' => true]);
    /** @var User $other */
    $other = User::factory()->create(['is_active' => true]);

    DvirInspection::query()->create([
        'user_id' => $operator->id,
        'inspection_type' => 'pre_trip',
        'asset_code' => 'ALB-CRN-050',
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now()->subDays(2),
    ]);

    DvirInspection::query()->create([
        'user_id' => $operator->id,
        'inspection_type' => 'post_trip',
        'asset_code' => 'ALB-CRN-050',
        'has_defects' => true,
        'critical_defects_count' => 1,
        'signature_captured' => true,
        'completed_at' => now()->subHours(3),
    ]);

    DvirInspection::query()->create([
        'user_id' => $other->id,
        'inspection_type' => 'pre_trip',
        'asset_code' => 'OTHER-CRN-001',
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now()->subHour(),
    ]);

    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $response = $this->withToken($token)
        ->getJson('/api/v1/dvir/inspections')
        ->assertOk()
        ->assertJsonCount(2, 'data.inspections')
        ->assertJsonPath('data.inspections.0.type', 'post_trip')
        ->assertJsonPath('data.inspections.1.type', 'pre_trip');

    expect(collect($response->json('data.inspections'))->pluck('asset_code')->all())
        ->not->toContain('OTHER-CRN-001');
});

it('filters history by operational asset and days window', function (): void {
    /** @var User $operator */
    $operator = User::factory()->create(['is_active' => true]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $crane = OperationalAsset::query()->create([
        'code' => 'CRN-FILTER-01',
        'name' => 'Filtered Crane',
        'kind' => 'crane',
        'status' => 'available',
    ]);

    DvirInspection::query()->create([
        'user_id' => $operator->id,
        'inspection_type' => 'pre_trip',
        'operational_asset_id' => $crane->id,
        'asset_code' => $crane->code,
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now()->subDays(1),
    ]);

    DvirInspection::query()->create([
        'user_id' => $operator->id,
        'inspection_type' => 'pre_trip',
        'asset_code' => 'ALB-CRN-050',
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now()->subDays(1),
    ]);

    DvirInspection::query()->create([
        'user_id' => $operator->id,
        'inspection_type' => 'pre_trip',
        'operational_asset_id' => $crane->id,
        'asset_code' => $crane->code,
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now()->subDays(90),
    ]);

    $this->withToken($token)
        ->getJson("/api/v1/dvir/inspections?operational_asset_id={$crane->id}&days=30")
        ->assertOk()
        ->assertJsonCount(1, 'data.inspections')
        ->assertJsonPath('data.inspections.0.asset_code', 'CRN-FILTER-01');
});

it('shows an inspection to its owner', function (): void {
    /** @var User $owner */
    $owner = User::factory()->create(['is_active' => true]);

    $record = DvirInspection::query()->create([
        'user_id' => $owner->id,
        'inspection_type' => 'post_trip',
        'asset_code' => 'ALB-CRN-050',
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now(),
    ]);

    $ownerToken = $owner->createToken('Mobile Token')->plainTextToken;

    $this->withToken($ownerToken)
        ->getJson("/api/v1/dvir/inspections/{$record->id}")
        ->assertOk()
        ->assertJsonPath('data.internal_id', $record->id)
        ->assertJsonPath('data.type', 'post_trip');
});

it('hides another operator inspection from the show endpoint', function (): void {
    /** @var User $owner */
    $owner = User::factory()->create(['is_active' => true]);
    /** @var User $intruder */
    $intruder = User::factory()->create(['is_active' => true]);

    $record = DvirInspection::query()->create([
        'user_id' => $owner->id,
        'inspection_type' => 'post_trip',
        'asset_code' => 'ALB-CRN-050',
        'has_defects' => false,
        'signature_captured' => true,
        'completed_at' => now(),
    ]);

    $intruderToken = $intruder->createToken('Mobile Token')->plainTextToken;

    $this->withToken($intruderToken)
        ->getJson("/api/v1/dvir/inspections/{$record->id}")
        ->assertNotFound();
});

it('stores a dvir inspection with walkaround photos and verifies database and storage', function (): void {
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');

    [$operator, $token] = assignedOperatorForDvir();

    $sampleBase64 = validDvirPngBase64();

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'photos' => [
                [
                    'angle' => 'front',
                    'file_name' => 'front_photo.png',
                    'file_size' => 1024,
                    'base64' => $sampleBase64,
                ],
                [
                    'angle' => 'back',
                    'file_name' => 'back_photo.png',
                    'file_size' => 2048,
                    'base64' => $sampleBase64,
                ],
                [
                    'angle' => 'driver_side',
                    'file_name' => 'driver_photo.png',
                    'file_size' => 1500,
                    'base64' => $sampleBase64,
                ],
                [
                    'angle' => 'passenger_side',
                    'file_name' => 'passenger_photo.png',
                    'file_size' => 1600,
                    'base64' => $sampleBase64,
                ],
            ],
        ]));

    $response->assertCreated()
        ->assertJsonCount(4, 'data.photos')
        ->assertJsonPath('data.photos.0.angle', 'front')
        ->assertJsonPath('data.photos.1.angle', 'back');

    $this->assertDatabaseCount('dvir_inspection_photos', 4);
    $this->assertDatabaseHas('dvir_inspection_photos', [
        'angle' => 'front',
        'file_name' => 'front_photo.png',
        'storage_disk' => 'private',
    ]);

    $inspectionId = $response->json('data.internal_id');

    $this->withToken($token)
        ->getJson("/api/v1/dvir/inspections/{$inspectionId}")
        ->assertOk()
        ->assertJsonCount(4, 'data.photos')
        ->assertJsonPath('data.photos.0.angle', 'front');
});

it('replays the original dvir result for an identical command after response loss', function (): void {
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');

    [$operator, $token] = assignedOperatorForDvir();
    $commandId = (string) Str::uuid();
    $payload = dvirPayload([
        'photos' => [[
            'angle' => 'front',
            'file_name' => 'front.png',
            'file_size' => 68,
            'base64' => validDvirPngBase64(),
            'uri' => 'file:///device/attachments/original-front.png',
        ]],
    ]);

    $first = $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/dvir/inspections', $payload)
        ->assertCreated();

    $second = $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/dvir/inspections', $payload)
        ->assertCreated();

    $second->assertJson($first->json());
    $this->assertDatabaseCount('dvir_inspections', 1);
    $this->assertDatabaseCount('dvir_inspection_photos', 1);
    $this->assertDatabaseCount('command_logs', 1);
});

it('rejects changed attachment content or local reference under the same command id', function (): void {
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');

    [$operator, $token] = assignedOperatorForDvir();
    $commandId = (string) Str::uuid();
    $basePayload = dvirPayload([
        'photos' => [[
            'angle' => 'front',
            'file_name' => 'front.png',
            'file_size' => 68,
            'base64' => validDvirPngBase64(),
            'uri' => 'file:///device/attachments/original-front.png',
        ]],
    ]);

    $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/dvir/inspections', $basePayload)
        ->assertCreated();

    $changedContent = $basePayload;
    $changedContent['photos'][0]['base64'] = validDvirPngBase64(validDvirPngBytes().'extra');

    $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/dvir/inspections', $changedContent)
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['command_id']);

    $changedReference = $basePayload;
    $changedReference['photos'][0]['uri'] = 'file:///device/attachments/restored-front.png';

    $this->withToken($token)
        ->withHeader('Idempotency-Key', $commandId)
        ->postJson('/api/v1/dvir/inspections', $changedReference)
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['command_id']);

    $this->assertDatabaseCount('dvir_inspections', 1);
    $this->assertDatabaseCount('dvir_inspection_photos', 1);
    $this->assertDatabaseCount('command_logs', 1);
});

it('supports storing dvir inspection photos to configured private cloud storage disk', function (): void {
    config([
        'filesystems.protected_disk' => 'r2-private',
        'filesystems.disks.r2-private.key' => 'test-key',
        'filesystems.disks.r2-private.secret' => 'test-secret',
        'filesystems.disks.r2-private.bucket' => 'private-bucket',
    ]);
    Storage::fake('r2-private');

    [$operator, $token] = assignedOperatorForDvir();

    $pngBytes = validDvirPngBytes();
    $sampleBase64 = validDvirPngBase64($pngBytes);

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'photos' => [
                [
                    'angle' => 'front',
                    'file_name' => 'cloud_front.png',
                    'file_size' => 1024,
                    'base64' => $sampleBase64,
                ],
            ],
        ]));

    $response->assertCreated()
        ->assertJsonCount(1, 'data.photos')
        ->assertJsonPath('data.photos.0.storage_disk', 'r2-private');

    $photoRecord = DvirInspectionPhoto::query()->where('angle', 'front')->latest('id')->firstOrFail();
    expect($photoRecord->storage_disk)->toBe('r2-private');
    expect($photoRecord->sha256_checksum)->toBe(hash('sha256', $pngBytes));
    Storage::disk('r2-private')->assertExists($photoRecord->file_path);
});

it('gracefully falls back to private disk when r2-private disk is unconfigured', function (): void {
    config([
        'filesystems.protected_disk' => 'r2-private',
        'filesystems.disks.r2-private.key' => null,
        'filesystems.disks.r2-private.secret' => null,
        'filesystems.disks.r2-private.bucket' => null,
    ]);
    Storage::fake('private');

    [$operator, $token] = assignedOperatorForDvir();

    $sampleBase64 = validDvirPngBase64();

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'photos' => [
                [
                    'angle' => 'front',
                    'file_name' => 'fallback_front.png',
                    'file_size' => 1024,
                    'base64' => $sampleBase64,
                ],
            ],
        ]));

    $response->assertCreated()
        ->assertJsonCount(1, 'data.photos')
        ->assertJsonPath('data.photos.0.storage_disk', 'private');

    $photoRecord = DvirInspectionPhoto::query()->where('angle', 'front')->latest('id')->firstOrFail();
    expect($photoRecord->storage_disk)->toBe('private');
    Storage::disk('private')->assertExists($photoRecord->file_path);
});

it('accepts a cab / dashboard photo and defect close-ups alongside the walkaround', function (): void {
    Storage::fake('private');
    config(['filesystems.protected_disk' => 'private']);

    [$operator, $token] = assignedOperatorForDvir();
    $photo = fn (string $angle): array => [
        'angle' => $angle,
        'file_name' => "{$angle}.png",
        'file_size' => 68,
        'base64' => validDvirPngBase64(),
    ];

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'has_defects' => true,
            'photos' => [
                $photo('front'),
                $photo('back'),
                $photo('driver_side'),
                $photo('passenger_side'),
                $photo('cab'),
                $photo('defect'),
            ],
        ]))
        ->assertCreated()
        ->assertJsonCount(6, 'data.photos');

    $this->assertDatabaseHas('dvir_inspection_photos', ['angle' => 'cab']);
    $this->assertDatabaseHas('dvir_inspection_photos', ['angle' => 'defect']);
});

it('still rejects photo angles it does not know', function (): void {
    [$operator, $token] = assignedOperatorForDvir();

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', dvirPayload([
            'photos' => [['angle' => 'roof', 'base64' => validDvirPngBase64()]],
        ]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['photos.0.angle']);
});
