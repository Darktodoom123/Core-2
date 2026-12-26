<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use App\Platform\Workspace\Queries\WorkspaceJobReportsQuery;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('paginates and searches assets beyond 100 records with stable ordering and wildcard escaping', function (): void {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);

    // Create 105 assets
    for ($i = 1; $i <= 105; $i++) {
        OperationalAsset::query()->create([
            'code' => sprintf('AST-%03d', $i),
            'name' => "Asset {$i}",
            'kind' => $i <= 50 ? 'mobile_crane' : 'heavy_truck',
            'subtype' => $i <= 50 ? 'hydraulic_crane' : 'dump_truck',
            'status' => AssetStatus::Available,
        ]);
    }

    // Special asset with wildcard chars in code
    OperationalAsset::query()->create([
        'code' => 'AST_SPECIAL%01',
        'name' => 'Special Wildcard Rig',
        'kind' => 'special_equipment',
        'status' => AssetStatus::Available,
    ]);

    $query = app(WorkspaceAssetsQuery::class);

    // Page 1 (default 50)
    $page1 = $query->paginate($dispatcher, ['page' => 1, 'per_page' => 50]);
    expect($page1->total())->toBe(106);
    expect($page1->count())->toBe(50);
    expect($page1->items()[0]->code)->toBe('AST-001');

    // Page 3 (items 101 to 106)
    $page3 = $query->paginate($dispatcher, ['page' => 3, 'per_page' => 50]);
    expect($page3->count())->toBe(6);
    expect($page3->items()[0]->code)->toBe('AST-101');

    // Category filter: cranes
    $cranes = $query->paginate($dispatcher, ['category' => 'cranes', 'per_page' => 100]);
    expect($cranes->total())->toBe(50);

    OperationalAsset::query()->create([
        'code' => 'TWR-CATEGORY-01',
        'name' => 'Tower category test',
        'kind' => 'tower_crane',
        'subtype' => 'Topless Tower Crane',
        'status' => AssetStatus::Available,
    ]);
    OperationalAsset::query()->create([
        'code' => 'HEQ-CATEGORY-01',
        'name' => 'Heavy equipment category test',
        'kind' => 'equipment',
        'subtype' => 'Wheel Loader',
        'status' => AssetStatus::Available,
    ]);

    expect($query->total($dispatcher, ['category' => 'mobile_cranes']))->toBe(50)
        ->and($query->total($dispatcher, ['category' => 'tower_cranes']))->toBe(1)
        ->and($query->total($dispatcher, ['category' => 'heavy_equipment']))->toBe(2);

    // Escaped wildcard search: searching "AST_SPECIAL" should match "AST_SPECIAL%01" literally
    $wildcardSearch = $query->paginate($dispatcher, ['search' => 'AST_SPECIAL%']);
    expect($wildcardSearch->total())->toBe(1);
    expect($wildcardSearch->items()[0]->code)->toBe('AST_SPECIAL%01');
});

it('paginates GPT decision history and resolves a deep-linked recommendation outside the current page', function (): void {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);
    $admin->givePermissionTo(PermissionName::GptUseDispatch->value);

    $job = DispatchJob::query()->create([
        'reference' => 'JOB-GPT-HISTORY',
        'client' => 'History Client',
        'title' => 'History audit test',
        'site' => 'Makati yard',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $admin->id,
        'version' => 1,
    ]);

    $selectedId = null;
    for ($i = 1; $i <= 26; $i++) {
        $recommendation = GptRecommendation::query()->create([
            'subject_type' => $job->getMorphClass(),
            'subject_id' => $job->id,
            'requested_by' => $admin->id,
            'decided_by' => $admin->id,
            'decided_at' => now()->subSeconds($i),
            'purpose' => 'dispatch_assignment',
            'context_hash' => "history-{$i}",
            'input_references' => [],
            'recommendation' => [],
            'conflicts' => [],
            'model' => 'test-model',
            'status' => 'rejected',
            'created_at' => now()->subSeconds($i),
            'updated_at' => now()->subSeconds($i),
        ]);

        if ($i === 1) {
            $selectedId = $recommendation->id;
        }
    }

    $manifest = public_path('build/manifest.json');
    $version = file_exists($manifest) ? hash_file('xxh128', $manifest) : '';
    $response = $this->actingAs($admin)
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => $version,
            'X-Inertia-Partial-Component' => 'workspace',
            'X-Inertia-Partial-Data' => 'gptRecommendations,gptRecommendationHistory_pagination,gptSelectedRecommendation',
        ])
        ->get("/operations?view=gpt-recommendations&gpt_history_page=2&selected={$selectedId}");

    $response->assertOk();
    $page = $response->json('props');

    expect($page['gptRecommendationHistory_pagination'])->toMatchArray([
        'current_page' => 2,
        'last_page' => 2,
        'per_page' => 25,
        'total' => 26,
        'from' => 26,
        'to' => 26,
    ])
        ->and($page['gptRecommendations'])->toHaveCount(1)
        ->and($page['gptRecommendations'][0]['subject_id'])->toBe($job->id)
        ->and($page['gptSelectedRecommendation']['id'])->toBe($selectedId);
});

it('paginates fuel requests beyond 100 records and computes truthful stage counts', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $requester = User::factory()->create(['name' => 'Field Driver One']);
    $requester->syncRoles([RoleName::CraneOperator->value]);

    // Create 110 fuel requests across different statuses
    for ($i = 1; $i <= 110; $i++) {
        $status = match ($i % 5) {
            0 => FuelRequestStatus::Submitted,
            1 => FuelRequestStatus::Forwarded,
            2 => FuelRequestStatus::Approved,
            3 => FuelRequestStatus::Verified,
            default => FuelRequestStatus::Logged,
        };

        $req = FuelRequest::query()->create([
            'reference' => sprintf('FR-2026-%04d', $i),
            'requester_id' => $requester->id,
            'quantity_litres' => 100.0,
            'fuel_type' => 'diesel',
            'purpose' => "Field operations shift {$i}",
            'status' => $status,
            'created_at' => now()->subMinutes(120 - $i),
        ]);

        if ($status === FuelRequestStatus::Logged && $i === 4) {
            FuelLog::query()->create([
                'fuel_request_id' => $req->id,
                'recorded_by' => $manager->id,
                'quantity_litres' => 160.0, // variance / anomaly
                'is_anomaly' => true,
                'recorded_at' => now(),
            ]);
        }
    }

    $query = app(WorkspaceFuelRequestsQuery::class);

    // Page 1 (25 items)
    $page1 = $query->paginate($manager, ['page' => 1, 'per_page' => 25]);
    expect($page1->total())->toBe(110);
    expect($page1->count())->toBe(25);

    // Page 5 (last 10 items)
    $page5 = $query->paginate($manager, ['page' => 5, 'per_page' => 25]);
    expect($page5->count())->toBe(10);

    // Stage counts
    $counts = $query->counts($manager);
    expect($counts['total'])->toBe(110);
    expect($counts['pending'])->toBe(44); // submitted (22) + forwarded (22)
    expect($counts['approved'])->toBe(22);
    expect($counts['verified'])->toBe(22);
    expect($counts['logged'])->toBe(22);
    expect($counts['anomalies'])->toBe(1);

    // Search by reference
    $searchRes = $query->paginate($manager, ['search' => 'FR-2026-0042']);
    expect($searchRes->total())->toBe(1);
    expect($searchRes->items()[0]->reference)->toBe('FR-2026-0042');

    // Filter by anomalies
    $anomalyRes = $query->paginate($manager, ['status' => 'anomalies']);
    expect($anomalyRes->total())->toBe(1);
});

it('paginates completion records beyond 100 and counts every one', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $author = User::factory()->create(['name' => 'Reporting Tech One']);
    $author->syncRoles([RoleName::CraneOperator->value]);

    // One completion record per job, so 105 records need 105 jobs.
    for ($i = 1; $i <= 105; $i++) {
        $job = DispatchJob::query()->create([
            'reference' => sprintf('DSP-2026-9%03d', $i),
            'client' => 'Test Client',
            'title' => 'Test Dispatch Job',
            'site' => 'Site A',
            'status' => DispatchStatus::Completed,
            'priority' => DispatchPriority::Routine,
            'scheduled_start' => now()->subHours(4),
            'scheduled_end' => now()->subHour(),
            'created_by' => $manager->id,
            'version' => 1,
        ]);

        JobReport::query()->create([
            'dispatch_job_id' => $job->id,
            'author_id' => $author->id,
            'work_summary' => "Completed field inspection stage {$i}",
            'submitted_at' => now()->subMinutes(120 - $i),
            'created_at' => now()->subMinutes(120 - $i),
        ]);
    }

    $query = app(WorkspaceJobReportsQuery::class);

    $page1 = $query->paginate($manager, ['page' => 1, 'per_page' => 25]);
    expect($page1->total())->toBe(105)
        ->and($page1->count())->toBe(25);

    $page5 = $query->paginate($manager, ['page' => 5, 'per_page' => 25]);
    expect($page5->count())->toBe(5)
        ->and($query->count($manager))->toBe(105);

    $search = $query->paginate($manager, ['search' => 'stage 42']);
    expect($search->total())->toBe(1);
});

it('supports Inertia partial reload for companion props on operations workspace', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $author = User::factory()->create();
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-2026-998',
        'client' => 'Test Client',
        'title' => 'Test Dispatch Job',
        'site' => 'Site A',
        'status' => DispatchStatus::Draft,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => now()->addHour(),
        'scheduled_end' => now()->addHours(4),
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $author->id,
        'work_summary' => 'Partial reload verification report',
        'submitted_at' => now(),
    ]);

    // Partial reload requesting only jobReports and companion props
    $manifest = public_path('build/manifest.json');
    $version = file_exists($manifest) ? hash_file('xxh128', $manifest) : '';
    $response = $this->actingAs($manager)
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => $version,
            'X-Inertia-Partial-Component' => 'workspace',
            'X-Inertia-Partial-Data' => 'jobReports,jobReports_total,jobReports_pagination',
        ])
        ->get('/operations?view=reports');

    $response->assertOk();
    $page = $response->json();

    expect($page['props'])->toHaveKeys(['jobReports', 'jobReports_total', 'jobReports_pagination'])
        ->and($page['props'])->not->toHaveKey('jobReports_stats');
    expect($page['props']['jobReports_total'])->toBe(1);
    expect($page['props']['jobReports_pagination']['current_page'])->toBe(1);
});

it('filters assets free in a requested time window across dispatch, maintenance, and rental commitments', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $client = Client::query()->create([
        'code' => 'CLI-WIN-01',
        'company_name' => 'Window Filter Client',
        'contact_person' => 'Client Rep',
        'phone' => '09171234567',
        'email' => 'window-client@example.com',
        'status' => 'active',
    ]);

    $freeAsset = OperationalAsset::query()->create([
        'code' => 'WIN-FREE-01',
        'name' => 'Free Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $disjointAsset = OperationalAsset::query()->create([
        'code' => 'WIN-DISJOINT-02',
        'name' => 'Disjoint Dispatch Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $busyDispatchAsset = OperationalAsset::query()->create([
        'code' => 'WIN-BUSY-03',
        'name' => 'Busy Dispatch Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $maintenanceAsset = OperationalAsset::query()->create([
        'code' => 'WIN-MAINT-04',
        'name' => 'Blocked Maintenance Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $rentalAsset = OperationalAsset::query()->create([
        'code' => 'WIN-RENT-05',
        'name' => 'Rented Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $unavailableAsset = OperationalAsset::query()->create([
        'code' => 'WIN-UNAVAIL-06',
        'name' => 'Locked Out Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Unavailable,
    ]);

    $windowStart = '2026-12-01T08:00:00';
    $windowEnd = '2026-12-01T17:00:00';

    $disjointJob = DispatchJob::query()->create([
        'reference' => 'DSP-WIN-DISJOINT',
        'client' => $client->company_name,
        'title' => 'Earlier Morning Lift',
        'site' => 'North Yard',
        'status' => DispatchStatus::Scheduled,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => '2026-12-01 05:00:00',
        'scheduled_end' => '2026-12-01 07:30:00',
        'created_by' => $manager->id,
        'version' => 1,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $disjointJob->id,
        'operational_asset_id' => $disjointAsset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
    ]);

    $overlappingJob = DispatchJob::query()->create([
        'reference' => 'DSP-WIN-OVERLAP',
        'client' => $client->company_name,
        'title' => 'Conflicting Day Lift',
        'site' => 'South Yard',
        'status' => DispatchStatus::Scheduled,
        'priority' => DispatchPriority::Routine,
        'scheduled_start' => '2026-12-01 10:00:00',
        'scheduled_end' => '2026-12-01 14:00:00',
        'created_by' => $manager->id,
        'version' => 1,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $overlappingJob->id,
        'operational_asset_id' => $busyDispatchAsset->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
    ]);

    MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $maintenanceAsset->id,
        'status' => 'pending',
        'defect' => 'Hydraulic check',
        'dispatch_blocking' => true,
        'technician_id' => $manager->id,
    ]);

    $reservation = RentalReservation::query()->create([
        'reference' => 'RNT-WIN-01',
        'client_id' => $client->id,
        'created_by' => $manager->id,
        'status' => RentalReservationStatus::Reserved,
        'start_date' => '2026-11-30',
        'end_date' => '2026-12-02',
        'fulfillment_mode' => RentalFulfillmentMode::Pickup,
        'total_cents' => 100000,
    ]);
    $reservation->items()->create([
        'operational_asset_id' => $rentalAsset->id,
        'quantity' => 1,
        'rate_cents' => 100000,
        'line_total_cents' => 100000,
    ]);

    $query = app(WorkspaceAssetsQuery::class);
    $free = $query->paginate($manager, [
        'free_from' => $windowStart,
        'free_until' => $windowEnd,
    ]);

    $codes = collect($free->items())->pluck('code')->all();
    expect($codes)->toBe(['WIN-DISJOINT-02', 'WIN-FREE-01'])
        ->and($query->total($manager, ['free_from' => $windowStart, 'free_until' => $windowEnd]))->toBe(2)
        ->and($freeAsset->exists)->toBeTrue()
        ->and($unavailableAsset->exists)->toBeTrue();

    // Reversed or invalid windows are ignored rather than failing or hiding all assets.
    expect($query->total($manager, ['free_from' => $windowEnd, 'free_until' => $windowStart]))->toBe(6);
});

it('exposes deep-linked page-2 assets via selectedAsset without exceeding per_page, includes open_unit_link, and marks unavailable assets as locked out', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['name' => 'Unit Link Operator']);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $assets = [];
    for ($i = 1; $i <= 52; $i++) {
        $assets[$i] = OperationalAsset::query()->create([
            'code' => sprintf('PAG-%03d', $i),
            'name' => "Paginated Asset {$i}",
            'kind' => 'mobile_crane',
            'status' => $i === 52 ? AssetStatus::Unavailable : AssetStatus::Available,
        ]);
    }

    UnitLink::query()->create([
        'operational_asset_id' => $assets[52]->id,
        'user_id' => $operator->id,
        'linked_at' => now()->subHour(),
    ]);

    $manifest = public_path('build/manifest.json');
    $version = file_exists($manifest) ? hash_file('xxh128', $manifest) : '';
    $response = $this->actingAs($manager)
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => $version,
            'X-Inertia-Partial-Component' => 'workspace',
            'X-Inertia-Partial-Data' => 'assets,assets_total,assets_pagination,selectedAsset',
        ])
        ->get('/operations?view=assets&asset_page=1&asset='.$assets[52]->id);

    $response->assertOk();
    $props = $response->json('props');

    expect($props['assets'])->toHaveCount(50)
        ->and($props['assets_total'])->toBe(52)
        ->and($props['assets_pagination']['last_page'])->toBe(2)
        ->and($props['selectedAsset']['id'])->toBe($assets[52]->id)
        ->and($props['selectedAsset']['open_unit_link']['operator_name'])->toBe('Unit Link Operator')
        ->and($props['selectedAsset']['lockout']['is_locked_out'])->toBeTrue();

    $trackingListResponse = $this->actingAs($manager)
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => $version,
            'X-Inertia-Partial-Component' => 'workspace',
            'X-Inertia-Partial-Data' => 'assets,assets_total,assets_pagination,selectedAsset',
        ])
        ->get('/operations?view=tracking&asset_view=list&asset_page=2');

    $trackingListResponse->assertOk();
    $trackingProps = $trackingListResponse->json('props');

    expect($trackingProps['assets'])->toHaveCount(2)
        ->and($trackingProps['assets_pagination']['current_page'])->toBe(2)
        ->and($trackingProps['assets_pagination']['total'])->toBe(52);
});

it('applies the search to report and archive totals reloaded from another section', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    foreach (['Needle', 'Other'] as $name) {
        $attributes = [
            'client' => "{$name} Client",
            'title' => "{$name} Lift",
            'site' => 'Site A',
            'status' => DispatchStatus::Cancelled,
            'priority' => DispatchPriority::Routine,
            'created_by' => $manager->id,
        ];
        $job = DispatchJob::query()->create([...$attributes, 'reference' => "DSP-{$name}"]);
        JobReport::query()->create([
            'dispatch_job_id' => $job->id,
            'author_id' => $manager->id,
            'work_summary' => "{$name} summary",
            'submitted_at' => now(),
        ]);
        DispatchJob::query()->create([...$attributes, 'reference' => "ARC-{$name}"])->delete();
    }

    $manifest = public_path('build/manifest.json');
    $props = $this->actingAs($manager)
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => file_exists($manifest) ? hash_file('xxh128', $manifest) : '',
            'X-Inertia-Partial-Component' => 'workspace',
            'X-Inertia-Partial-Data' => 'jobReports,jobReports_total,jobReports_pagination,archivedJobs,archivedJobs_total',
        ])
        ->get('/operations?view=fleet&report_search=Needle&archive_search=Needle')
        ->assertOk()
        ->json('props');

    expect($props['jobReports'])->toHaveCount(1)
        ->and($props['jobReports_total'])->toBe(1)
        ->and($props['jobReports_pagination']['total'])->toBe(1)
        ->and($props['archivedJobs'])->toHaveCount(1)
        ->and($props['archivedJobs_total'])->toBe(1);
});
