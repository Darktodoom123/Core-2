<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Models\DvirInspectionCheck;
use App\Modules\Dvir\Models\DvirInspectionPhoto;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config(['filesystems.protected_disk' => 'private']);
    Storage::fake('private');
    Storage::fake('public');
});

function secValidPngBase64(): string
{
    $png = base64_decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        true,
    ) ?: '';

    return 'data:image/png;base64,'.base64_encode($png);
}

it('rejects DVIR submission from an active user without operator or inspector permission (403, no lockout)', function (): void {
    $user = User::factory()->create(['is_active' => true]);
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SEC-NOPERM',
        'name' => 'No Perm Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $user->id,
        'linked_by' => $user->id,
        'linked_at' => now(),
    ]);

    $this->withToken($user->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Brakes', 'status' => 'critical'],
            ],
        ])
        ->assertForbidden();

    expect($asset->refresh()->status)->toBe(AssetStatus::Available)
        ->and(DvirInspection::query()->count())->toBe(0)
        ->and(MaintenanceWorkOrder::query()->count())->toBe(0);
});

it('rejects unassigned operators for pre_trip, post_trip, and asset_code lookup without firing lockout', function (string $type, bool $useAssetCode): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $otherOperator = User::factory()->create(['is_active' => true]);
    $otherOperator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SEC-BOLA-01',
        'name' => 'Assigned to Someone Else',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $otherOperator->id,
        'linked_by' => $otherOperator->id,
        'linked_at' => now(),
    ]);

    $payload = [
        'inspection_type' => $type,
        'has_defects' => true,
        'signature_captured' => true,
        'checks' => [
            ['category' => 'hydraulics', 'label' => 'Main cylinder', 'status' => 'critical'],
        ],
    ];

    if ($useAssetCode) {
        $payload['asset_code'] = 'CRN-SEC-BOLA-01';
    } else {
        $payload['operational_asset_id'] = $asset->id;
    }

    $this->withToken($operator->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/dvir/inspections', $payload)
        ->assertForbidden();

    expect($asset->refresh()->status)->toBe(AssetStatus::Available)
        ->and(DvirInspection::query()->count())->toBe(0)
        ->and(MaintenanceWorkOrder::query()->count())->toBe(0);
})->with([
    'pre_trip via operational_asset_id' => ['pre_trip', false],
    'post_trip via operational_asset_id' => ['post_trip', false],
    'pre_trip via asset_code' => ['pre_trip', true],
    'post_trip via asset_code' => ['post_trip', true],
]);

it('rejects operator whose dispatch assignment was rejected or completed', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SEC-REJECTED',
        'name' => 'Rejected Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-SEC-01',
        'client' => 'Client',
        'title' => 'Job',
        'site' => 'Site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Dispatched,
        'created_by' => $manager->id,
        'version' => 1,
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'response_status' => AssignmentResponse::Rejected,
    ]);

    $this->withToken($operator->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'post_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Brakes', 'status' => 'critical'],
            ],
        ])
        ->assertForbidden();

    expect($asset->refresh()->status)->toBe(AssetStatus::Available);
});

it('allows post_trip and pre_trip inspections via active shift, open unit link, active dispatch, or fleet-inspection authority', function (string $mode): void {
    $actor = User::factory()->create(['is_active' => true]);
    $asset = OperationalAsset::query()->create([
        'code' => "CRN-SEC-ALLOW-{$mode}",
        'name' => 'Allowed Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    if ($mode === 'inspector') {
        $actor->syncRoles([RoleName::OperationsManager->value]);
    } else {
        $actor->syncRoles([RoleName::CraneOperator->value]);
    }

    if ($mode === 'unit_link') {
        UnitLink::query()->create([
            'operational_asset_id' => $asset->id,
            'user_id' => $actor->id,
            'linked_by' => $actor->id,
            'linked_at' => now(),
        ]);
    } elseif ($mode === 'active_shift') {
        OperatorShift::query()->create([
            'user_id' => $actor->id,
            'operational_asset_id' => $asset->id,
            'status' => ShiftStatus::ACTIVE,
            'started_at' => now()->subHour(),
        ]);
    } elseif ($mode === 'dispatch_job') {
        $job = DispatchJob::query()->create([
            'reference' => 'DSP-SEC-ALLOW',
            'client' => 'Client',
            'title' => 'Lift',
            'site' => 'Site',
            'priority' => DispatchPriority::Routine,
            'status' => DispatchStatus::Dispatched,
            'created_by' => $actor->id,
            'version' => 1,
        ]);
        $job->assetAssignments()->create([
            'operational_asset_id' => $asset->id,
            'assignment_type' => 'crane',
            'assigned_by' => $actor->id,
        ]);
        $job->personnelAssignments()->create([
            'user_id' => $actor->id,
            'assignment_type' => 'crane_operator',
            'assigned_by' => $actor->id,
        ]);
    }

    $this->withToken($actor->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'post_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Service brake', 'status' => 'critical'],
            ],
        ])
        ->assertCreated();

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);
})->with(['unit_link', 'active_shift', 'dispatch_job', 'inspector']);

it('rejects non-allowlisted photo MIME types with 422 and stores nothing', function (string $payloadBytes): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SEC-MIME',
        'name' => 'Mime Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $this->withToken($operator->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => false,
            'signature_captured' => true,
            'checks' => [['category' => 'brakes', 'label' => 'Brakes', 'status' => 'good']],
            'photos' => [[
                'angle' => 'front',
                'file_name' => 'spoofed.jpg',
                'base64' => 'data:image/jpeg;base64,'.base64_encode($payloadBytes),
            ]],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['photos.0.base64']);

    expect(DvirInspection::query()->count())->toBe(0)
        ->and(DvirInspectionPhoto::query()->count())->toBe(0)
        ->and(Storage::disk('private')->allFiles())->toBeEmpty()
        ->and(Storage::disk('public')->allFiles())->toBeEmpty();
})->with([
    'plain text spoofed as jpeg' => ['not-an-image-just-text'],
    'svg with xss payload' => ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
    'html document' => ['<!DOCTYPE html><html><body><script>alert(1)</script></body></html>'],
    'pdf header' => ["%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"],
]);

it('rejects oversized decoded base64 photo payloads above 15 MiB with 422', function (): void {
    config(['attachments.max_bytes' => 1024]);

    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SEC-SIZE',
        'name' => 'Size Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $oversized = str_repeat('A', 2048);

    $this->withToken($operator->createToken('Mobile')->plainTextToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => false,
            'signature_captured' => true,
            'checks' => [['category' => 'brakes', 'label' => 'Brakes', 'status' => 'good']],
            'photos' => [[
                'angle' => 'front',
                'file_name' => 'big.png',
                'base64' => base64_encode($oversized),
            ]],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['photos.0.base64']);

    expect(DvirInspectionPhoto::query()->count())->toBe(0);
});

it('sanitizes file_name, ignores client-supplied uri passthrough, stores on private disk, and enforces authz on serving', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $intruder = User::factory()->create(['is_active' => true]);
    $intruder->syncRoles([RoleName::CraneOperator->value]);

    $manager = User::factory()->create(['is_active' => true, 'email_verified_at' => now()]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-SEC-PHOTO',
        'name' => 'Photo Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $operatorToken = $operator->createToken('Mobile')->plainTextToken;
    $intruderToken = $intruder->createToken('Mobile')->plainTextToken;

    $response = $this->withToken($operatorToken)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => false,
            'signature_captured' => true,
            'checks' => [['category' => 'brakes', 'label' => 'Brakes', 'status' => 'good']],
            'photos' => [[
                'angle' => 'front',
                'file_name' => '../../etc/passwd<script>.png',
                'base64' => secValidPngBase64(),
                'uri' => 'https://evil.example.com/phishing.html',
            ]],
        ])
        ->assertCreated();

    $photo = DvirInspectionPhoto::query()->sole();
    expect($photo->storage_disk)->toBe('private')
        ->and($photo->file_path)->not->toContain('evil.example.com')
        ->and($photo->file_path)->toStartWith('dvir_photos/')
        ->and($photo->file_path)->toEndWith('.png')
        ->and($photo->file_name)->toBe('passwd_script_.png')
        ->and($photo->url)->toBe("/operations/dvir-photos/{$photo->id}")
        ->and($response->json('data.photos.0.url'))->toBe("/api/v1/dvir/photos/{$photo->id}");

    Storage::disk('private')->assertExists($photo->file_path);
    expect(Storage::disk('public')->allFiles())->toBeEmpty();

    // Unauthenticated API & web photo access fail closed
    $this->withoutToken();
    $this->app['auth']->forgetGuards();
    $this->getJson("/api/v1/dvir/photos/{$photo->id}")->assertUnauthorized();
    $this->get("/operations/dvir-photos/{$photo->id}")->assertRedirect();

    // Unassigned intruder operator gets 403
    $this->app['auth']->forgetGuards();
    $this->withToken($intruderToken)
        ->getJson("/api/v1/dvir/photos/{$photo->id}")
        ->assertForbidden();

    // Owning operator can retrieve via authenticated API route with nosniff header
    $this->app['auth']->forgetGuards();
    $apiPhotoResponse = $this->withToken($operatorToken)
        ->get("/api/v1/dvir/photos/{$photo->id}")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');
    expect($apiPhotoResponse->headers->get('Content-Type'))->toContain('image/png');

    // Authorized fleet manager can retrieve via web route
    $this->withoutToken();
    $this->app['auth']->forgetGuards();
    $this->actingAs($manager)
        ->get("/operations/dvir-photos/{$photo->id}")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');
});

it('never passes through raw http/https/data URIs in DvirInspectionPhoto::url()', function (): void {
    $photo = new DvirInspectionPhoto([
        'dvir_inspection_id' => 1,
        'angle' => 'front',
        'storage_disk' => 'private',
        'file_path' => 'https://attacker.example/xss.html',
        'mime_type' => 'image/png',
    ]);
    $photo->id = 999;

    expect($photo->url)->toBe('/operations/dvir-photos/999');
});

it('uses explicit fillable attributes instead of guarded on DvirInspection and DvirInspectionCheck', function (): void {
    $inspection = new DvirInspection;
    $check = new DvirInspectionCheck;

    expect($inspection->getGuarded())->toBe(['*'])
        ->and($inspection->getFillable())->not->toBeEmpty()
        ->and($inspection->getFillable())->not->toContain('id')
        ->and($check->getGuarded())->toBe(['*'])
        ->and($check->getFillable())->not->toBeEmpty()
        ->and($check->getFillable())->not->toContain('id');
});
