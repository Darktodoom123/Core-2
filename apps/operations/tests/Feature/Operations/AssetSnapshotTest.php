<?php

declare(strict_types=1);

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    // Wednesday 2 December 2026, 10:00 in Manila. Week: Mon 30 Nov to Sun 6 Dec.
    $this->travelTo(CarbonImmutable::parse('2026-12-02 10:00:00', 'Asia/Manila'));
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->asset = OperationalAsset::query()->create([
        'code' => 'TRK-SNAP', 'name' => 'Snapshot truck', 'kind' => 'truck', 'status' => AssetStatus::Available,
        'meter_type' => 'odometer_km', 'baseline_burn_rate' => 4.0, 'burn_rate_unit' => 'km/L',
    ]);
    $this->url = "/operations/assets/{$this->asset->id}/snapshot";
});

function snapshotJob(User $creator, OperationalAsset $asset, string $reference, string $manilaStart, DispatchStatus $status = DispatchStatus::Scheduled, array $assignment = []): DispatchJob
{
    $start = CarbonImmutable::parse($manilaStart, 'Asia/Manila')->utc();
    $job = DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Client', 'title' => "Job {$reference}", 'site' => 'Site',
        'priority' => DispatchPriority::Routine, 'status' => $status,
        'scheduled_start' => $start, 'scheduled_end' => $start->addHours(8), 'created_by' => $creator->id,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $asset->id, 'assignment_type' => 'primary', 'assigned_by' => $creator->id, ...$assignment,
    ]);

    return $job;
}

function snapshotFuel(User $user, OperationalAsset $asset, string $manilaRecordedAt, array $log = [], float $requested = 90.0): void
{
    $request = FuelRequest::query()->create([
        'reference' => 'FUEL-SNAP-'.fake()->unique()->numerify('####'), 'requester_id' => $user->id, 'operational_asset_id' => $asset->id,
        'quantity_litres' => $requested, 'fuel_type' => 'diesel', 'purpose' => 'Haul', 'status' => FuelRequestStatus::Logged,
    ]);
    FuelLog::query()->create([
        'fuel_request_id' => $request->id, 'recorded_by' => $user->id, 'quantity_litres' => 100.0,
        'effective_burn_rate' => 0.25, 'burn_rate_unit' => 'L/km',
        'recorded_at' => CarbonImmutable::parse($manilaRecordedAt, 'Asia/Manila')->utc(), ...$log,
    ]);
}

it('says plainly when nothing is recorded for the unit', function (): void {
    $response = $this->actingAs($this->manager)->getJson($this->url)->assertOk();

    expect($response->json('data'))->toBe([
        'week' => ['start' => '2026-11-30', 'end' => '2026-12-06', 'label' => 'Nov 30 – Dec 6, 2026'],
        'next_job' => null,
        'fuel' => [
            'litres' => 0, 'logs_count' => 0, 'requested_litres' => 0, 'burn_rate' => null, 'baseline_burn_rate' => 4,
            'burn_rate_unit' => 'km/L', 'variance_percent' => null, 'anomalies_count' => 0,
        ],
        'utilization' => [
            'utilized_minutes' => 0, 'scheduled_minutes' => 0, 'utilization_percent' => null, 'utilization_capped' => false,
            'actual_percent' => null, 'measured_until' => '2026-12-02T10:00:00+08:00',
        ],
        'restricted' => [],
    ])->and($response->headers->get('Cache-Control'))->toContain('no-store');
});

it('gives the next job that has not started, not the current, closed or removed ones', function (): void {
    snapshotJob($this->manager, $this->asset, 'NOW', '2026-12-02 07:00:00', DispatchStatus::Working);
    snapshotJob($this->manager, $this->asset, 'LATER', '2026-12-10 07:00:00');
    $next = snapshotJob($this->manager, $this->asset, 'NEXT', '2026-12-04 07:00:00');
    snapshotJob($this->manager, $this->asset, 'CANCELLED', '2026-12-03 07:00:00', DispatchStatus::Cancelled);
    snapshotJob($this->manager, $this->asset, 'REPLACED', '2026-12-03 07:00:00', assignment: ['active_until' => now()->subHour()]);
    snapshotJob($this->manager, $this->asset, 'ARCHIVED', '2026-12-03 07:00:00')->delete();

    $this->actingAs($this->manager)->getJson($this->url)->assertOk()
        ->assertJsonPath('data.next_job', [
            'id' => $next->id, 'reference' => 'NEXT', 'title' => 'Job NEXT', 'site' => 'Site',
            'status' => ['value' => 'scheduled', 'label' => 'Scheduled'],
            'scheduled_start' => '2026-12-03T23:00:00+00:00', 'scheduled_end' => '2026-12-04T07:00:00+00:00',
        ]);
});

it('adds up the fuel of this Manila week and compares it with the expected rate', function (): void {
    snapshotFuel($this->manager, $this->asset, '2026-11-30 00:30:00', ['effective_burn_rate' => 0.3, 'is_anomaly' => true]);
    snapshotFuel($this->manager, $this->asset, '2026-12-01 09:00:00', ['effective_burn_rate' => 0.3, 'is_anomaly' => true, 'anomaly_reviewed_at' => '2026-12-01 10:00:00']);
    snapshotFuel($this->manager, $this->asset, '2026-11-29 23:30:00', ['quantity_litres' => 500]);
    $other = OperationalAsset::query()->create(['code' => 'TRK-OTHER', 'name' => 'Other', 'kind' => 'truck', 'status' => AssetStatus::Available]);
    snapshotFuel($this->manager, $other, '2026-12-01 09:00:00', ['quantity_litres' => 700]);

    $fuel = $this->actingAs($this->manager)->getJson($this->url)->assertOk()->json('data.fuel');
    $weekly = $this->actingAs($this->manager)->getJson('/operations/reports/weekly-fuel-summary')->assertOk()->json('data.by_asset');
    $row = collect($weekly)->firstWhere('asset_code', 'TRK-SNAP');

    expect($fuel)->toEqual([
        'litres' => 200, 'logs_count' => 2, 'requested_litres' => 180, 'burn_rate' => 3.33, 'baseline_burn_rate' => 4,
        'burn_rate_unit' => 'km/L', 'variance_percent' => 20, 'anomalies_count' => 1,
    ])->and($fuel['burn_rate'])->toEqual($row['average_burn_rate'])
        ->and($fuel['variance_percent'])->toEqual($row['over_percent']);
});

it('gives the same utilization as the weekly utilization route', function (): void {
    snapshotJob($this->manager, $this->asset, 'USED', '2026-12-01 07:00:00', DispatchStatus::Working);
    OperatorShift::query()->create([
        'user_id' => $this->manager->id, 'operational_asset_id' => $this->asset->id, 'status' => 'completed',
        'started_at' => CarbonImmutable::parse('2026-12-01 07:00:00', 'Asia/Manila')->utc(),
        'ended_at' => CarbonImmutable::parse('2026-12-01 15:00:00', 'Asia/Manila')->utc(),
        'operating_minutes' => 180, 'driving_minutes' => 60,
    ]);

    $snapshot = $this->actingAs($this->manager)->getJson($this->url)->assertOk()->json('data.utilization');
    $route = $this->actingAs($this->manager)->getJson("/operations/assets/{$this->asset->id}/utilization")->assertOk()->json('data');

    expect($snapshot['utilization_percent'])->toEqual(50)
        ->and($snapshot)->toEqual(array_intersect_key($route, $snapshot));
});

it('names the parts a user may not see and leaves them out', function (): void {
    snapshotJob($this->manager, $this->asset, 'HIDDEN', '2026-12-04 07:00:00');
    snapshotFuel($this->manager, $this->asset, '2026-12-01 09:00:00');
    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::FleetViewAll->value);

    $this->actingAs($viewer)->getJson($this->url)->assertOk()
        ->assertJsonPath('data.next_job', null)
        ->assertJsonPath('data.fuel', null)
        ->assertJsonPath('data.utilization.scheduled_minutes', 0)
        ->assertJsonPath('data.restricted', ['next_job', 'fuel']);
});

it('shows a viewer of assigned units only those units, without the office figures', function (): void {
    $viewer = User::factory()->create();
    $viewer->givePermissionTo(PermissionName::FleetViewAssigned->value);
    $this->actingAs($viewer)->getJson($this->url)->assertNotFound();

    $job = snapshotJob($this->manager, $this->asset, 'MINE', '2026-12-04 07:00:00');
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'user_id' => $viewer->id, 'assignment_type' => 'operator', 'assigned_by' => $this->manager->id,
    ]);

    $this->actingAs($viewer)->getJson($this->url)->assertOk()
        ->assertJsonPath('data.restricted', ['next_job', 'fuel', 'utilization'])
        ->assertJsonPath('data.utilization', null);
});

it('refuses users without asset access and guests', function (): void {
    $this->getJson($this->url)->assertUnauthorized();
    $this->actingAs(User::factory()->create())->getJson($this->url)->assertForbidden();
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $this->actingAs($operator)->getJson($this->url)->assertForbidden();
    $this->actingAs($this->manager)->getJson('/operations/assets/999999/snapshot')->assertNotFound();
});
