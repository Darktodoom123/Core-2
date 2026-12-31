<?php

use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification as AppNotification;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use App\Shared\Assets\Support\InspectionChecklist;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Broadcasting\Broadcasters\Broadcaster;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('verifies operational asset relationships to dvir inspections, active shift, and blocking work orders', function (): void {
    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-REL-01',
        'name' => '50T Tadano Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    $user = User::factory()->create(['is_active' => true]);

    // Create past completed shift
    OperatorShift::query()->create([
        'user_id' => $user->id,
        'operational_asset_id' => $asset->id,
        'status' => ShiftStatus::COMPLETED,
        'started_at' => now()->subHours(10),
        'ended_at' => now()->subHours(2),
    ]);

    // Create active shift
    $activeShift = OperatorShift::query()->create([
        'user_id' => $user->id,
        'operational_asset_id' => $asset->id,
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHour(),
    ]);

    // Create older completed DVIR
    DvirInspection::query()->create([
        'user_id' => $user->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'pre_trip',
        'has_defects' => false,
        'completed_at' => now()->subHours(3),
    ]);

    // Create latest completed DVIR
    $latestDvir = DvirInspection::query()->create([
        'user_id' => $user->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'post_trip',
        'has_defects' => false,
        'completed_at' => now()->subMinutes(10),
    ]);

    // Create non-blocking work order
    MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $user->id,
        'status' => 'pending',
        'defect' => 'Wiper blade replacement',
        'dispatch_blocking' => false,
    ]);

    // Create active blocking work order
    $blockingOrder = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $user->id,
        'status' => 'pending',
        'defect' => 'Hydraulic line rupture',
        'dispatch_blocking' => true,
    ]);

    expect($asset->dvirInspections)->toHaveCount(2)
        ->and($asset->latestDvirInspection?->id)->toBe($latestDvir->id)
        ->and($asset->activeOperatorShift?->id)->toBe($activeShift->id)
        ->and($asset->activeBlockingWorkOrder?->id)->toBe($blockingOrder->id);
});

it('automatically locks asset to UnderMaintenance and creates dispatch-blocking work order on critical DVIR defects', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-LOCK-01',
        'name' => '80T Demag Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'remarks' => 'Outrigger cylinder leaking hydraulic fluid.',
            'checks' => [
                [
                    'category' => 'hydraulics',
                    'label' => 'Outrigger Jack Cylinder',
                    'status' => 'critical',
                    'notes' => 'Severe fluid pressure drop, risk of collapse.',
                ],
                [
                    'category' => 'electrical',
                    'label' => 'Beacon Light',
                    'status' => 'good',
                ],
            ],
        ]);

    $response->assertCreated();

    // Verify asset transitioned to UnderMaintenance
    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);

    // Verify dispatch-blocking MaintenanceWorkOrder created
    $workOrder = MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->first();
    expect($workOrder)->not->toBeNull();
    expect($workOrder?->dispatch_blocking)->toBeTrue();
    expect($workOrder?->status)->toBe('pending');
    expect($workOrder?->defect)->toContain('Outrigger Jack Cylinder');
    expect($workOrder?->defect)->toContain('Severe fluid pressure drop');

    // Verify AuditEvents logged
    $this->assertDatabaseHas('audit_events', [
        'subject_type' => $asset->getMorphClass(),
        'subject_id' => (string) $asset->id,
        'action' => 'asset.safety_lockout_dvir',
    ]);

    $this->assertDatabaseHas('audit_events', [
        'subject_type' => $workOrder?->getMorphClass(),
        'subject_id' => (string) $workOrder?->id,
        'action' => 'maintenance.opened',
    ]);

    // The office hears about the lockout; the reporting operator does not.
    $alerts = AppNotification::query()->where('notifiable_id', $manager->id)->get()
        ->filter(fn (AppNotification $n): bool => ($n->data['event'] ?? null) === 'inspection.dvir_lockout');
    expect($alerts)->toHaveCount(1)
        ->and($alerts->first()->data['asset_code'])->toBe('CRN-LOCK-01');
    expect(AppNotification::query()->where('notifiable_id', $operator->id)->get()
        ->filter(fn (AppNotification $n): bool => ($n->data['event'] ?? null) === 'inspection.dvir_lockout'))->toBeEmpty();
});

it('resolves asset by asset_code fallback and triggers lockout when operational_asset_id is missing', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-RESOLVE-01',
        'name' => '100T Grove Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $response = $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'asset_code' => 'CRN-RESOLVE-01',
            'has_defects' => true,
            'signature_captured' => true,
            'remarks' => 'Boom hoist cable frayed.',
            'checks' => [
                [
                    'category' => 'cables',
                    'label' => 'Main Hoist Cable',
                    'status' => 'critical',
                    'notes' => 'Multiple broken cable strands.',
                ],
            ],
        ]);

    $response->assertCreated();
    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);

    $workOrder = MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->first();
    expect($workOrder)->not->toBeNull();
    expect($workOrder?->dispatch_blocking)->toBeTrue();
});

it('triggers lockout when inspection contains an attention check', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-ATTN-01',
        'name' => 'Tadano GT-550E',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                [
                    'category' => 'tires_tracks',
                    'label' => 'Steering Axle Tire Tread',
                    'status' => 'attention',
                    'notes' => 'Tread depth worn near regulatory minimum.',
                ],
            ],
        ])->assertCreated();

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);
    $workOrder = MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->first();
    expect($workOrder?->dispatch_blocking)->toBeTrue();
});

it('requires post-repair verification to release a lockout even after a passing routine DVIR', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-POST-REP',
        'name' => 'Liebherr LTM 1100',
        'kind' => 'crane',
        'status' => AssetStatus::UnderMaintenance,
    ]);

    $workOrder = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $manager->id,
        'status' => 'pending',
        'defect' => 'Brake pad wear',
        'dispatch_blocking' => true,
        'created_at' => now()->subHour(),
    ]);

    // Release before passing inspection fails with 422
    $this->actingAs($manager)->postJson("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Replaced brake pads'],
    ])->assertUnprocessable()->assertJsonValidationErrors(['inspection']);

    // Complete repair
    $this->actingAs($manager)->postJson("/operations/maintenance/{$workOrder->id}/complete", [
        'work_performed' => ['Replaced brake pads'],
    ])->assertOk();

    // A routine DVIR does not certify the repair.
    DvirInspection::query()->create([
        'user_id' => $manager->id,
        'operational_asset_id' => $asset->id,
        'inspection_type' => 'post_trip',
        'has_defects' => false,
        'critical_defects_count' => 0,
        'completed_at' => now(),
    ]);

    $this->actingAs($manager)->postJson("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Replaced brake pads'],
    ])->assertUnprocessable()->assertJsonValidationErrors(['inspection']);
    expect($workOrder->refresh()->released_at)->toBeNull();
    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);

    $this->actingAs($manager)->postJson("/operations/assets/{$asset->id}/inspections", [
        'type' => 'post_repair',
        'result' => 'passed',
        'checklist' => [...array_fill_keys(InspectionChecklist::STANDARD_ITEMS, true), "work_order_{$workOrder->id}" => true],
    ])->assertCreated();

    // Release after dedicated post-repair verification succeeds.
    $this->actingAs($manager)->postJson("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Replaced brake pads and tested calipers'],
        'parts' => ['BP-500'],
    ])->assertOk();

    expect($workOrder->refresh()->released_at)->not->toBeNull();
    expect($workOrder->dispatch_blocking)->toBeFalse();
    expect($workOrder->release_override_reason)->toBeNull();
    expect($asset->refresh()->status)->toBe(AssetStatus::ReadyForService);

    $this->assertDatabaseHas('audit_events', [
        'action' => 'maintenance.released',
        'subject_id' => (string) $workOrder->id,
    ]);
});

it('allows authorized operations manager to clear lockout via managerial override', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-OVERRIDE',
        'name' => 'Kato 25T City Crane',
        'kind' => 'crane',
        'status' => AssetStatus::UnderMaintenance,
    ]);

    $workOrder = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $manager->id,
        'status' => 'pending',
        'defect' => 'Minor beacon wire loose',
        'dispatch_blocking' => true,
        'created_at' => now()->subMinutes(30),
    ]);

    // Managerial override requires reason if managerial_override is true
    $this->actingAs($manager)->postJson("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Temporary tie-down of beacon harness'],
        'managerial_override' => true,
        'override_reason' => '',
    ])->assertUnprocessable()->assertJsonValidationErrors(['override_reason']);

    // Managerial override with reason successfully waives inspection requirement
    $this->actingAs($manager)->postJson("/operations/maintenance/{$workOrder->id}/release", [
        'work_performed' => ['Temporary tie-down of beacon harness'],
        'managerial_override' => true,
        'override_reason' => 'Emergency daylight mobilization approved by Fleet Director.',
    ])->assertOk();

    expect($workOrder->refresh()->released_at)->not->toBeNull();
    expect($workOrder->dispatch_blocking)->toBeFalse();
    expect($workOrder->release_override_reason)->toBe('Emergency daylight mobilization approved by Fleet Director.');
    expect($workOrder->release_verified_by)->toBe($manager->id);
    expect($asset->refresh()->status)->toBe(AssetStatus::ReadyForService);

    $this->assertDatabaseHas('audit_events', [
        'action' => 'maintenance.released',
        'subject_id' => (string) $workOrder->id,
    ]);
});

it('locks the unit when the operator declares it unsafe without picking a defect', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-UNSAFE-01',
        'name' => 'Tadano GR-600',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'remarks' => 'Strange grinding from the slew drive.',
            'checks' => [
                ['category' => 'structural', 'label' => 'Boom & jib structure', 'status' => 'good'],
            ],
        ])->assertCreated();

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);

    $workOrder = MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->first();
    expect($workOrder?->dispatch_blocking)->toBeTrue()
        ->and($workOrder?->defect)->toContain('Operator declared the unit unsafe')
        ->and($workOrder?->defect)->toContain('Strange grinding from the slew drive.');
});

it('leaves the unit available after a clean inspection', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-CLEAN-01',
        'name' => 'Grove GMK 4100',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => false,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'structural', 'label' => 'Boom & jib structure', 'status' => 'good'],
            ],
        ])->assertCreated();

    expect($asset->refresh()->status)->toBe(AssetStatus::Available)
        ->and(MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->exists())->toBeFalse();
});

it('locks a tower crane from the payload the field phone sends', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'TWR-PHONE-01',
        'name' => 'Potain MDT 219',
        'kind' => 'tower_crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    // Mirrors buildDvirSubmitPayload in packages/field-mobile/src/screens/dvir/dvir-record-builder.ts.
    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'asset_code' => 'TWR-PHONE-01',
            'asset_name' => 'Potain MDT 219',
            'inspector_name' => $operator->name,
            'starting_odometer_km' => null,
            'ending_odometer_km' => null,
            'engine_hours' => 1520.5,
            'has_defects' => true,
            'signature_captured' => true,
            'remarks' => null,
            'checks' => [
                [
                    'id' => 'tower_catwalk_lifeline',
                    'category' => 'structural',
                    'label' => 'Tower Crane: Jib & Weather-Vaning: Catwalk lifeline',
                    'status' => 'attention',
                    'status_label' => 'Needs attention · Reported defect',
                ],
                [
                    'id' => 'tower_cab_panel_isolator',
                    'category' => 'electrical',
                    'label' => 'Tower Crane: Electrical: Main isolator',
                    'status' => 'critical',
                    'status_label' => 'Critical Defect · Block dispatch',
                ],
            ],
        ])->assertCreated()
        ->assertJsonPath('data.critical_defects_count', 1);

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);

    $workOrder = MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->sole();
    expect($workOrder->dispatch_blocking)->toBeTrue()
        ->and($workOrder->defect)->toContain('[ATTENTION] Tower Crane: Jib & Weather-Vaning: Catwalk lifeline (structural)')
        ->and($workOrder->defect)->toContain('[CRITICAL] Tower Crane: Electrical: Main isolator (electrical)');
});

it('still answers 201 with the unit locked when live updates are down, so the phone does not resubmit', function (): void {
    Broadcast::extend('unreachable', fn () => new class extends Broadcaster
    {
        public function auth($request): mixed
        {
            return null;
        }

        public function validAuthenticationResponse($request, $result): mixed
        {
            return null;
        }

        public function broadcast(array $channels, $event, array $payload = []): void
        {
            throw new BroadcastException('Reverb is unreachable.');
        }
    });
    config([
        'broadcasting.connections.unreachable' => ['driver' => 'unreachable'],
        'broadcasting.default' => 'unreachable',
    ]);

    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-NOREVERB-01',
        'name' => 'Kato SR-250',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);

    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);

    $this->withToken($token)
        ->withHeader('X-Command-Id', (string) Str::uuid())
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'safety_devices', 'label' => 'Operator declared the unit unsafe to operate', 'status' => 'critical'],
            ],
        ])->assertCreated();

    expect($asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance)
        ->and(MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->count())->toBe(1);
});

it('appends defects to an existing open blocking work order instead of creating duplicates and preserves completed_at', function (): void {
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    $asset = OperationalAsset::query()->create([
        'code' => 'CRN-DEDUP-01',
        'name' => 'Dedup Lockout Crane',
        'kind' => 'crane',
        'status' => AssetStatus::UnderMaintenance,
    ]);
    UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'linked_by' => $operator->id,
        'linked_at' => now(),
    ]);
    $originalCompletedAt = now()->subMinutes(15)->startOfSecond();
    $existing = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $operator->id,
        'status' => 'repair_completed',
        'defect' => 'Original hydraulic leak defect',
        'dispatch_blocking' => true,
        'completed_at' => $originalCompletedAt,
        'remarks' => 'Initial work order',
    ]);

    $this->withToken($token)
        ->postJson('/api/v1/dvir/inspections', [
            'inspection_type' => 'pre_trip',
            'operational_asset_id' => $asset->id,
            'has_defects' => true,
            'signature_captured' => true,
            'checks' => [
                ['category' => 'brakes', 'label' => 'Service Brake Line', 'status' => 'critical', 'notes' => 'Leaking air line'],
            ],
        ])->assertCreated();

    expect(MaintenanceWorkOrder::query()->where('operational_asset_id', $asset->id)->count())->toBe(1);

    $existing->refresh();
    expect($existing->defect)->toContain('Original hydraulic leak defect')
        ->and($existing->defect)->toContain('Service Brake Line')
        ->and($existing->completed_at?->equalTo($originalCompletedAt))->toBeTrue();

    $this->assertDatabaseHas('audit_events', [
        'action' => 'maintenance.updated',
        'subject_id' => (string) $existing->id,
    ]);
});
