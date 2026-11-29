<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\ApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Geocoding\Models\GeocodedPlace;
use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Data\LocationSampleDto;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function performanceWorkspaceDispatcher(string $name = 'Performance dispatcher'): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([RoleName::OperationsManager->value]);

    return $user;
}

function performanceWorkspaceJob(User $dispatcher, string $reference = 'PERF-1001'): DispatchJob
{
    return DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Performance client',
        'title' => 'Performance dispatch',
        'site' => 'Quezon City',
        'scheduled_start' => now()->addDay()->startOfHour(),
        'scheduled_end' => now()->addDay()->startOfHour()->addHours(4),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $dispatcher->id,
    ]);
}

it('keeps the initial workspace response to the shell and defers only the authorized initial section', function (): void {
    $dispatcher = performanceWorkspaceDispatcher();

    $queryCount = 0;
    DB::listen(static function () use (&$queryCount): void {
        $queryCount++;
    });
    $response = $this->actingAs($dispatcher)->get('/');
    $initialQueryCount = $queryCount;

    $response->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('workspace')
        ->has('navigation')
        ->has('capabilities')
        ->has('workspace')
        ->has('badges')
        ->missing('jobs')
        ->missing('users')
        ->missing('notifications')
        ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
            ->has('jobs')
            ->has('clients')
            ->has('serviceRequests')
            ->has('assets')));

    $page = json_decode(json_encode($response->viewData('page')), true, flags: JSON_THROW_ON_ERROR);

    expect($page['deferredProps']['workspace-overview'] ?? [])->toContain('jobs')
        ->and($page['props'])->not->toHaveKey('users')
        ->and($initialQueryCount)->toBeLessThanOrEqual(14)
        ->and(strlen(json_encode($page['props'], JSON_THROW_ON_ERROR)))->toBeLessThan(150_000);
});

it('loads only the mapped dispatch section on a partial deferred visit', function (): void {
    $dispatcher = performanceWorkspaceDispatcher();
    $job = performanceWorkspaceJob($dispatcher, 'PERF-1002');

    $queryCount = 0;
    DB::listen(static function () use (&$queryCount): void {
        $queryCount++;
    });
    $response = $this->actingAs($dispatcher)->get('/?view=dispatch');
    $initialQueryCount = $queryCount;

    $response->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('initial_section', 'dispatch')
        ->missing('users')
        ->missing('notifications')
        ->loadDeferredProps('workspace-dispatch', fn (Assert $section) => $section
            ->has('jobs')
            ->where('jobs.0.reference', $job->reference)
            ->has('clients')
            ->has('serviceRequests')
            ->has('assets')));

    expect($initialQueryCount)->toBeLessThanOrEqual(14);
});

function seedPerformanceTelemetryAssets(User $dispatcher, int $count = 12): void
{
    $client = app(TrackingClientInterface::class);
    $driver = User::factory()->create(['name' => 'Telemetry Driver']);
    $driver->syncRoles([RoleName::CraneOperator->value]);

    for ($index = 1; $index <= $count; $index++) {
        $isActive = $index % 2 === 1;
        $asset = OperationalAsset::query()->create([
            'code' => sprintf('PERF-TEL-%03d', $index),
            'name' => "Telemetry Crane {$index}",
            'kind' => 'mobile_crane',
            'status' => $isActive ? AssetStatus::Working : AssetStatus::Available,
        ]);

        $job = DispatchJob::query()->create([
            'reference' => sprintf('PERF-TEL-JOB-%03d', $index),
            'client' => 'Telemetry Client',
            'title' => "Telemetry Dispatch {$index}",
            'site' => 'Quezon City',
            'scheduled_start' => now()->addHour(),
            'scheduled_end' => now()->addHours(5),
            'priority' => DispatchPriority::Routine,
            'status' => $isActive ? DispatchStatus::Working : DispatchStatus::Completed,
            'created_by' => $dispatcher->id,
        ]);

        DispatchAssetAssignment::query()->create([
            'dispatch_job_id' => $job->id,
            'operational_asset_id' => $asset->id,
            'assignment_type' => 'primary',
            'assigned_by' => $dispatcher->id,
            'active_from' => now()->subHours(4),
            'active_until' => $isActive ? null : now()->subMinutes(10),
        ]);

        $capturedAt = now()->subMinutes(2);
        $latitude = 14.6000 + ($index * 0.001);
        $longitude = 121.0000 + ($index * 0.001);

        GeocodedPlace::query()->create([
            'coordinate_key' => PlaceNameResolver::key($latitude, $longitude),
            'latitude' => round($latitude, 5),
            'longitude' => round($longitude, 5),
            'primary_name' => "Quezon City Yard {$index}",
            'secondary_name' => 'Metro Manila',
            'provider' => 'test-cache',
            'resolved_at' => now(),
        ]);

        $client->ingestLocation(LocationSampleDto::fromArray([
            'user_id' => $driver->id,
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
            'latitude' => $latitude,
            'longitude' => $longitude,
            'sharing_enabled' => true,
            'source' => 'mobile',
            'captured_at' => $capturedAt->toIso8601String(),
            'received_at' => $capturedAt->toIso8601String(),
        ]));
    }
}

it('loads the deferred tracking section without location N+1 queries and enforces tracking authorization', function (): void {
    $dispatcher = performanceWorkspaceDispatcher();
    seedPerformanceTelemetryAssets($dispatcher, 12);

    $queryCount = 0;
    DB::listen(static function () use (&$queryCount): void {
        $queryCount++;
    });

    $response = $this->actingAs($dispatcher)->get('/?view=tracking');
    $initialQueryCount = $queryCount;

    $queryCount = 0;
    $response->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('initial_section', 'tracking')
        ->missing('jobs')
        ->missing('approvals')
        ->loadDeferredProps('workspace-tracking', fn (Assert $section) => $section
            ->has('assets', 12)
            ->where('assets_total', 12)
            ->has('locations', 12)));
    $deferredQueryCount = $queryCount;

    expect($initialQueryCount)->toBeLessThanOrEqual(14)
        ->and($deferredQueryCount)->toBeLessThanOrEqual(25);

    $unauthorized = User::factory()->create(['name' => 'No Tracking User']);
    $unauthorized->givePermissionTo(PermissionName::UsersManage->value);

    $this->actingAs($unauthorized)
        ->get('/?view=tracking')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'overview')
            ->missing('locations'));
});

it('loads the deferred approvals section with bounded queries and enforces approval authorization', function (): void {
    $dispatcher = performanceWorkspaceDispatcher();

    for ($index = 1; $index <= 5; $index++) {
        $job = performanceWorkspaceJob($dispatcher, sprintf('PERF-APR-%03d', $index));
        ApprovalRequest::query()->create([
            'subject_type' => $job->getMorphClass(),
            'subject_id' => $job->id,
            'kind' => 'reassignment_override',
            'requested_changes' => [],
            'status' => ApprovalStatus::Pending,
            'requested_by' => $dispatcher->id,
        ]);
    }

    $queryCount = 0;
    DB::listen(static function () use (&$queryCount): void {
        $queryCount++;
    });

    $response = $this->actingAs($dispatcher)->get('/?view=approvals');
    $initialQueryCount = $queryCount;

    $queryCount = 0;
    $response->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('initial_section', 'approvals')
        ->missing('assets')
        ->loadDeferredProps('workspace-approvals', fn (Assert $section) => $section
            ->has('approvals', 5)));
    $deferredQueryCount = $queryCount;

    expect($initialQueryCount)->toBeLessThanOrEqual(14)
        ->and($deferredQueryCount)->toBeLessThanOrEqual(12);

    $unauthorized = User::factory()->create(['name' => 'No Approvals User']);
    $unauthorized->givePermissionTo(PermissionName::UsersManage->value);

    $this->actingAs($unauthorized)
        ->get('/?view=approvals')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'overview')
            ->missing('approvals'));
});

it('keeps deferred query counts bounded across overview, dispatch, and assets sections', function (): void {
    $dispatcher = performanceWorkspaceDispatcher();
    seedPerformanceTelemetryAssets($dispatcher, 12);

    $job = performanceWorkspaceJob($dispatcher, 'PERF-OVR-001');
    ApprovalRequest::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'kind' => 'priority_dispatch',
        'requested_changes' => [],
        'status' => ApprovalStatus::Pending,
        'requested_by' => $dispatcher->id,
    ]);

    $queryCount = 0;
    DB::listen(static function () use (&$queryCount): void {
        $queryCount++;
    });

    $overviewResponse = $this->actingAs($dispatcher)->get('/?view=overview');
    $queryCount = 0;
    $overviewResponse->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('initial_section', 'overview')
        ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
            ->has('jobs')
            ->has('assets', 12)
            ->has('locations', 12)
            ->has('approvals')));
    $overviewDeferredQueries = $queryCount;

    $dispatchResponse = $this->actingAs($dispatcher)->get('/?view=dispatch');
    $queryCount = 0;
    $dispatchResponse->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('initial_section', 'dispatch')
        ->loadDeferredProps('workspace-dispatch', fn (Assert $section) => $section
            ->has('jobs')
            ->has('assets', 12)
            ->has('approvals')));
    $dispatchDeferredQueries = $queryCount;

    $assetsResponse = $this->actingAs($dispatcher)->get('/?view=assets');
    $queryCount = 0;
    $assetsResponse->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('initial_section', 'assets')
        ->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
            ->has('assets', 12)
            ->where('assets_total', 12)
            ->has('locations', 12)));
    $assetsDeferredQueries = $queryCount;

    expect($overviewDeferredQueries)->toBeLessThanOrEqual(52)
        ->and($dispatchDeferredQueries)->toBeLessThanOrEqual(44)
        ->and($assetsDeferredQueries)->toBeLessThanOrEqual(24);
});
