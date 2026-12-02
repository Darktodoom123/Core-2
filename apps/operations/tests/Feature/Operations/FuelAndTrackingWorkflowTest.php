<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Actions\TransitionFuelRequest;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);
beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function fieldUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

it('enforces the submitted forwarded approved verified logged fuel workflow end-to-end with audit history', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $dispatcher = fieldUser(RoleName::OperationsManager);
    $manager = fieldUser(RoleName::OperationsManager);
    $verifier = fieldUser(RoleName::OperationsManager);

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-FUEL-001',
        'client' => 'Test Client',
        'title' => 'Test Dispatch Job',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $driver->id,
        'version' => 1,
    ]);
    $asset = OperationalAsset::query()->create([
        'code' => 'TRK-FUEL-001',
        'name' => 'Fuel Test Truck',
        'kind' => 'truck',
        'subtype' => 'flatbed',
        'status' => AssetStatus::ReadyForService,
    ]);

    // 1. Operator submits from the field app with optional dispatch and asset linkage
    $fuel = submitFieldFuelRequest($driver, [
        'quantity_litres' => 120,
        'fuel_type' => 'diesel',
        'purpose' => 'Assigned haul',
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
    ]);
    expect($fuel->status)->toBe(FuelRequestStatus::Submitted)
        ->and((float) $fuel->quantity_litres)->toBe(120.00)
        ->and($fuel->dispatch_job_id)->toBe($job->id)
        ->and($fuel->operational_asset_id)->toBe($asset->id);

    expect(AuditEvent::query()->where('action', 'fuel.requested')->exists())->toBeTrue();

    // 2. Forward request
    $this->actingAs($dispatcher, 'web')
        ->post("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'forwarded'])
        ->assertRedirect('/');

    $fuel->refresh();
    expect($fuel->status)->toBe(FuelRequestStatus::Forwarded)
        ->and($fuel->reviewed_by)->toBe($dispatcher->id)
        ->and($fuel->reviewed_at)->not()->toBeNull();

    // 3. Approve request with decision reason
    $this->actingAs($manager, 'web')
        ->post("/operations/fuel-requests/{$fuel->id}/status", [
            'status' => 'approved',
            'reason' => 'Approved for long distance haul',
        ])
        ->assertRedirect('/');

    $fuel->refresh();
    expect($fuel->status)->toBe(FuelRequestStatus::Approved)
        ->and($fuel->approved_by)->toBe($manager->id)
        ->and($fuel->approved_at)->not()->toBeNull()
        ->and($fuel->decision_reason)->toBe('Approved for long distance haul');

    // 4. Verify request
    $this->actingAs($verifier, 'web')
        ->post("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'verified'])
        ->assertRedirect('/');

    $fuel->refresh();
    expect($fuel->status)->toBe(FuelRequestStatus::Verified)
        ->and($fuel->verified_by)->toBe($verifier->id)
        ->and($fuel->verified_at)->not()->toBeNull();

    // 5. Final logging by the operator in the field app
    actingAsFieldApp($driver)
        ->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
            'no_receipt_reason' => 'on_site_bowser',
            'quantity_litres' => 120,
            'odometer_km' => 45000,
            'hour_meter' => 1250.5,
            'price_per_litre' => 1.75,
            'total_cost' => 210.00,
            'fuel_station' => 'Shell Highway 1',
            'remarks' => 'Filled tank completely',
        ])
        ->assertCreated();

    $fuel->refresh();
    expect($fuel->status)->toBe(FuelRequestStatus::Logged);

    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect($log->recorded_by)->toBe($driver->id)
        ->and((float) $log->quantity_litres)->toBe(120.00)
        ->and($log->odometer_km)->toBe(45000)
        ->and((float) $log->hour_meter)->toBe(1250.5)
        ->and((float) $log->price_per_litre)->toBe(1.75)
        ->and((float) $log->total_cost)->toBe(210.00)
        ->and($log->fuel_station)->toBe('Shell Highway 1')
        ->and($log->remarks)->toBe('Filled tank completely');

    expect(AuditEvent::query()->where('action', 'fuel.status_updated')->count())->toBeGreaterThanOrEqual(4);
});

it('allows an operations manager to forward a fuel request as fallback', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $manager = fieldUser(RoleName::OperationsManager);
    $otherManager = fieldUser(RoleName::OperationsManager);

    $id = submitFieldFuelRequest($driver, [
        'quantity_litres' => 120,
        'fuel_type' => 'diesel',
        'purpose' => 'Urgent generator refueling',
    ])->id;

    // Manager forwards the request
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])
        ->assertRedirect('/');

    $fuel = FuelRequest::findOrFail($id);
    expect($fuel->status)->toBe(FuelRequestStatus::Forwarded)
        ->and($fuel->reviewed_by)->toBe($manager->id);

    // Another manager approves it
    $this->actingAs($otherManager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])
        ->assertRedirect('/');

    expect(FuelRequest::findOrFail($id)->status)->toBe(FuelRequestStatus::Approved);
});

it('handles rejection path with a decision reason', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $dispatcher = fieldUser(RoleName::OperationsManager);
    $manager = fieldUser(RoleName::OperationsManager);

    $id = submitFieldFuelRequest($driver, [
        'quantity_litres' => 500,
        'fuel_type' => 'diesel',
        'purpose' => 'Excessive fuel request',
    ])->id;

    $this->actingAs($dispatcher, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])->assertRedirect('/');

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", [
        'status' => 'rejected',
        'reason' => 'Exceeds standard allocation for route.',
    ])->assertRedirect('/');

    $fuel = FuelRequest::findOrFail($id);
    expect($fuel->status)->toBe(FuelRequestStatus::Rejected)
        ->and($fuel->approved_by)->toBe($manager->id)
        ->and($fuel->decision_reason)->toBe('Exceeds standard allocation for route.');

    // Attempting further transition on rejected request fails
    $verifier = fieldUser(RoleName::OperationsManager);
    $this->actingAs($verifier, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])
        ->assertSessionHasErrors('status');
});

it('prevents self-approval of fuel requests', function () {
    // User holding both Driver and OperationsManager roles
    $manager = fieldUser(RoleName::OperationsManager);
    $manager->assignRole(RoleName::CraneOperator->value);
    $otherManager = fieldUser(RoleName::OperationsManager);
    $dispatcher = fieldUser(RoleName::OperationsManager);

    // Manager submits request as requester
    $id = submitFieldFuelRequest($manager, [
        'quantity_litres' => 80,
        'fuel_type' => 'diesel',
        'purpose' => 'Self-requested fuel',
    ])->id;

    $this->actingAs($dispatcher, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])->assertRedirect('/');

    // Requester manager attempts to approve own request -> forbidden
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])->assertForbidden();

    // Requester manager attempts to reject own request -> forbidden
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'rejected'])->assertForbidden();

    // Independent manager approves -> allowed
    $this->actingAs($otherManager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])->assertRedirect('/');
    expect(FuelRequest::findOrFail($id)->status)->toBe(FuelRequestStatus::Approved);

    // BR-FUL-014: Requester manager attempts to verify own approved request -> forbidden
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])->assertForbidden();
    expect($manager->can('verify', FuelRequest::findOrFail($id)))->toBeFalse();
    expect(FuelRequest::findOrFail($id)->status)->toBe(FuelRequestStatus::Approved);

    // Independent manager verifies -> allowed
    $this->actingAs($otherManager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])->assertRedirect('/');
    expect(FuelRequest::findOrFail($id)->status)->toBe(FuelRequestStatus::Verified);
});

it('blocks cross-operator fuel logging IDOR via web status transition and API while preserving decision reason', function () {
    Storage::fake('private');

    $owner = fieldUser(RoleName::CraneOperator);
    $otherOperator = fieldUser(RoleName::CraneOperator);
    $otherOperator->givePermissionTo('fuel.record');
    $manager = fieldUser(RoleName::OperationsManager);
    $manager->givePermissionTo('fuel.record');

    $fuel = submitFieldFuelRequest($owner, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Cross-operator IDOR guard test',
    ]);

    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'forwarded'])->assertRedirect('/');
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", [
        'status' => 'approved',
        'reason' => 'Approved for NLEX delivery',
    ])->assertRedirect('/');
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'verified'])->assertRedirect('/');

    // decision_reason must survive approved -> verified when no new reason is sent.
    expect($fuel->refresh()->decision_reason)->toBe('Approved for NLEX delivery');

    // Cross-operator logging attempt via API -> 403 Forbidden
    actingAsFieldApp($otherOperator)->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'quantity_litres' => 100,
        'no_receipt_reason' => 'on_site_bowser',
    ])->assertForbidden();

    // Cross-operator logging attempt via web /status -> 403 Forbidden (even if direct action is invoked)
    expect($otherOperator->can('record', $fuel))->toBeFalse();
    expect(fn () => app(TransitionFuelRequest::class)->handle(
        $otherOperator,
        $fuel,
        FuelRequestStatus::Logged,
        null,
        ['quantity_litres' => 100, 'no_receipt_reason' => 'on_site_bowser'],
    ))->toThrow(AuthorizationException::class);

    // Also block via web route if a non-owner lacks FuelViewAll (e.g., an office-web user with only FuelRecord)
    $webRecorderOnly = User::factory()->create(['is_active' => true]);
    $webRecorderOnly->givePermissionTo('fuel.record');
    $this->actingAs($webRecorderOnly, 'web')->post("/operations/fuel-requests/{$fuel->id}/status", [
        'status' => 'logged',
        'quantity_litres' => 100,
        'no_receipt_reason' => 'on_site_bowser',
    ])->assertForbidden();

    // Owner logs with receipt and total_cost only (no price_per_litre, no reason) -> succeeds,
    // preserves original approval decision_reason, and derives price_per_litre.
    actingAsFieldApp($owner)->post("/api/v1/fuel-requests/{$fuel->id}/logs", [
        'quantity_litres' => 80,
        'total_cost' => 5240.00,
        'receipt' => UploadedFile::fake()->image('receipt.jpg'),
    ], ['Accept' => 'application/json'])->assertCreated();

    $fuel->refresh();
    $log = FuelLog::query()->where('fuel_request_id', $fuel->id)->sole();
    expect($fuel->status)->toBe(FuelRequestStatus::Logged)
        ->and($fuel->decision_reason)->toBe('Approved for NLEX delivery')
        ->and((float) $log->price_per_litre)->toBe(65.50)
        ->and((float) $log->total_cost)->toBe(5240.00);
});

it('enforces upper numeric bounds on fuel log inputs on web and mobile API', function () {
    $owner = fieldUser(RoleName::CraneOperator);
    $manager = fieldUser(RoleName::OperationsManager);
    $manager->givePermissionTo('fuel.record');

    $fuel = FuelRequest::query()->create([
        'reference' => 'FUEL-BOUNDS-01',
        'requester_id' => $owner->id,
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Numeric bounds validation',
        'status' => FuelRequestStatus::Verified,
    ]);

    $oversizedPayload = [
        'quantity_litres' => 100,
        'odometer_km' => 10000000,
        'hour_meter' => 1000000.00,
        'price_per_litre' => 100000.00,
        'total_cost' => 100000000.00,
        'no_receipt_reason' => 'on_site_bowser',
    ];

    actingAsFieldApp($owner)
        ->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", $oversizedPayload)
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['odometer_km', 'hour_meter', 'price_per_litre', 'total_cost']);

    $this->actingAs($manager, 'web')
        ->postJson("/operations/fuel-requests/{$fuel->id}/status", ['status' => 'logged', ...$oversizedPayload])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['odometer_km', 'hour_meter', 'price_per_litre', 'total_cost']);
});

it('prevents skipped stages in fuel request workflow', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $manager = fieldUser(RoleName::OperationsManager);
    $verifier = fieldUser(RoleName::OperationsManager);

    $id = submitFieldFuelRequest($driver, [
        'quantity_litres' => 100,
        'fuel_type' => 'diesel',
        'purpose' => 'Workflow test',
    ])->id;

    // Submitted -> Approved (skipping Forwarded)
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])
        ->assertSessionHasErrors('status');

    // Submitted -> Verified (skipping Forwarded and Approved)
    $this->actingAs($verifier, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])
        ->assertSessionHasErrors('status');

    // Submitted -> Logged (skipping all intermediate stages)
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$id}/logs", ['no_receipt_reason' => 'on_site_bowser', 'quantity_litres' => 100])
        ->assertJsonValidationErrors('status');
});

it('prevents duplicate logging of a fuel request', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $dispatcher = fieldUser(RoleName::OperationsManager);
    $manager = fieldUser(RoleName::OperationsManager);
    $verifier = fieldUser(RoleName::OperationsManager);

    $id = submitFieldFuelRequest($driver, ['quantity_litres' => 100, 'fuel_type' => 'diesel', 'purpose' => 'Duplicate test'])->id;

    $this->actingAs($dispatcher, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])->assertRedirect('/');
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])->assertRedirect('/');
    $this->actingAs($verifier, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])->assertRedirect('/');

    // First logging attempt -> succeeds
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$id}/logs", ['no_receipt_reason' => 'on_site_bowser', 'quantity_litres' => 100])->assertCreated();
    expect(FuelRequest::findOrFail($id)->status)->toBe(FuelRequestStatus::Logged);

    // Second logging attempt -> fails
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$id}/logs", ['no_receipt_reason' => 'on_site_bowser', 'quantity_litres' => 100])
        ->assertJsonValidationErrors('status');
});

it('validates quantities and meter readings during creation and logging', function () {
    $driver = fieldUser(RoleName::CraneOperator);

    // Creating with 0 litres fails
    actingAsFieldApp($driver)->postJson('/api/v1/fuel-requests', [
        'client_request_id' => (string) Str::uuid(),
        'quantity_litres' => 0,
        'fuel_type' => 'diesel',
        'purpose' => 'Zero litres',
    ])->assertJsonValidationErrors('quantity_litres');

    // Creating with negative litres fails
    actingAsFieldApp($driver)->postJson('/api/v1/fuel-requests', [
        'client_request_id' => (string) Str::uuid(),
        'quantity_litres' => -50,
        'fuel_type' => 'diesel',
        'purpose' => 'Negative litres',
    ])->assertJsonValidationErrors('quantity_litres');
});

it('enforces role authorization at each step of the fuel workflow', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $dispatcher = fieldUser(RoleName::OperationsManager);
    $manager = fieldUser(RoleName::OperationsManager);

    $id = submitFieldFuelRequest($driver, ['quantity_litres' => 50, 'fuel_type' => 'diesel', 'purpose' => 'Auth test'])->id;

    // Operators have no web session, so office steps are refused outright
    $this->actingAs($driver, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])->assertForbidden();
    $this->actingAs($driver, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])->assertForbidden();
    $this->actingAs($driver, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])->assertForbidden();

    // Operations Manager can forward, approve, and verify
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])->assertRedirect('/');
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])->assertRedirect('/');
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])->assertRedirect('/');
});

it('handles receipt file uploads securely during fuel logging', function () {
    Storage::fake('private');

    $driver = fieldUser(RoleName::CraneOperator);
    $dispatcher = fieldUser(RoleName::OperationsManager);
    $manager = fieldUser(RoleName::OperationsManager);
    $verifier = fieldUser(RoleName::OperationsManager);

    $id = submitFieldFuelRequest($driver, ['quantity_litres' => 90, 'fuel_type' => 'diesel', 'purpose' => 'Receipt test'])->id;

    $this->actingAs($dispatcher, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'forwarded'])->assertRedirect('/');
    $this->actingAs($manager, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'approved'])->assertRedirect('/');
    $this->actingAs($verifier, 'web')->post("/operations/fuel-requests/{$id}/status", ['status' => 'verified'])->assertRedirect('/');

    // Invalid file upload (e.g. php file) -> fails validation
    $badFile = UploadedFile::fake()->create('malicious.php', 10, 'text/x-php');
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$id}/logs", [
        'quantity_litres' => 90,
        'receipt' => $badFile,
    ])->assertJsonValidationErrors('receipt');

    // Valid receipt upload (e.g. pdf receipt) -> succeeds
    $receipt = UploadedFile::fake()->create('fuel_receipt.pdf', 200, 'application/pdf');
    actingAsFieldApp($driver)->postJson("/api/v1/fuel-requests/{$id}/logs", [
        'quantity_litres' => 90,
        'receipt' => $receipt,
    ])->assertCreated();

    $fuelLog = FuelLog::query()->where('fuel_request_id', $id)->sole();
    expect($fuelLog->receipt_path)->not()->toBeNull();
    expect(Storage::disk('private')->exists($fuelLog->receipt_path))->toBeTrue();

    $attachment = Attachment::query()->where('owner_id', $fuelLog->id)->where('owner_type', $fuelLog->getMorphClass())->sole();
    expect($attachment->kind)->toBe('fuel_receipt')
        ->and($attachment->original_filename)->toBe('fuel_receipt.pdf')
        ->and($attachment->mime_type)->toBe('application/pdf');
});

it('rolls back fuel state and receipt storage when audit persistence fails after upload', function () {
    Storage::fake('private');

    $driver = fieldUser(RoleName::CraneOperator);
    $fuel = FuelRequest::query()->create([
        'reference' => 'FUEL-RECEIPT-ROLLBACK',
        'requester_id' => $driver->id,
        'quantity_litres' => 90,
        'fuel_type' => 'diesel',
        'purpose' => 'Receipt rollback test',
        'status' => FuelRequestStatus::Verified,
    ]);

    $auditWrites = 0;
    DB::listen(function (QueryExecuted $query) use (&$auditWrites): void {
        if (str_contains(strtolower($query->sql), 'insert into "audit_events"')) {
            $auditWrites++;
            if ($auditWrites >= 2) {
                throw new RuntimeException('simulated fuel audit persistence failure');
            }
        }
    });

    actingAsFieldApp($driver)
        ->postJson("/api/v1/fuel-requests/{$fuel->id}/logs", [
            'quantity_litres' => 90,
            'receipt' => UploadedFile::fake()->create('rollback.pdf', 100, 'application/pdf'),
        ])
        ->assertServerError();

    expect($fuel->fresh()->status)->toBe(FuelRequestStatus::Verified)
        ->and(FuelLog::query()->count())->toBe(0)
        ->and(Attachment::query()->count())->toBe(0)
        ->and(Storage::disk('private')->allFiles('fuel-receipts'))->toBe([]);
});

it('accepts own location sharing but reserves the all-operations feed for office roles', function () {
    $driver = fieldUser(RoleName::CraneOperator);
    $dispatcher = fieldUser(RoleName::OperationsManager);
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-LOC-001',
        'client' => 'Location Client',
        'title' => 'Location Job',
        'site' => 'Site L',
        'status' => DispatchStatus::Working,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->subHour(),
        'scheduled_end' => now()->addHours(2),
        'created_by' => $dispatcher->id,
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $driver->id,
        'assignment_type' => 'driver',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subHour(),
    ]);

    actingAsFieldApp($driver)
        ->withHeader('Idempotency-Key', (string) Str::uuid())
        ->postJson('/api/v1/locations', ['latitude' => 14.5995, 'longitude' => 120.9842, 'accuracy_metres' => 8, 'captured_at' => now()->subMinute()->toIso8601String(), 'sharing_enabled' => true, 'dispatch_job_id' => $job->id])
        ->assertCreated();
    expect(LocationUpdate::query()->where('user_id', $driver->id)->where('source', 'field-mobile')->exists())->toBeTrue();
    expect(AuditEvent::query()->where('action', 'tracking.location_shared')->where('actor_id', $driver->id)->exists())->toBeTrue();
    $this->actingAs($driver, 'web')->getJson('/operations/locations')->assertForbidden();
    $this->actingAs($dispatcher, 'web')->getJson('/operations/locations')->assertOk();
});

it('includes equipment kind, subtype, and registration number in the fuel workspace view model', function () {
    $operator = fieldUser(RoleName::CraneOperator);
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-5501',
        'name' => 'Liebherr 50T Mobile Crane',
        'kind' => 'mobile_crane',
        'subtype' => 'All-Terrain Mobile Crane',
        'registration_number' => 'CRN-5501-PH',
        'manufacturer' => 'Liebherr',
        'model' => 'LTM 1050',
        'status' => AssetStatus::ReadyForService,
    ]);

    $fuel = FuelRequest::query()->create([
        'reference' => 'FUEL-TEST-001',
        'requester_id' => $operator->id,
        'operational_asset_id' => $asset->id,
        'quantity_litres' => 50,
        'fuel_type' => 'diesel',
        'purpose' => 'Site crane lifting',
        'status' => FuelRequestStatus::Forwarded,
    ]);

    $viewModel = FuelWorkspaceViewModel::single($fuel);

    expect($viewModel['asset'])->not()->toBeNull()
        ->and($viewModel['asset']['id'])->toBe($asset->id)
        ->and($viewModel['asset']['code'])->toBe('CRN-5501')
        ->and($viewModel['asset']['name'])->toBe('Liebherr 50T Mobile Crane')
        ->and($viewModel['asset']['kind'])->toBe('mobile_crane')
        ->and($viewModel['asset']['subtype'])->toBe('All-Terrain Mobile Crane')
        ->and($viewModel['asset']['registration_number'])->toBe('CRN-5501-PH')
        ->and($viewModel['asset']['manufacturer'])->toBe('Liebherr')
        ->and($viewModel['asset']['model'])->toBe('LTM 1050');
});
