<?php

declare(strict_types=1);

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Reporting\Enums\ReportExportType;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Support\ReportFixtures;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Carbon::setTestNow(ReportFixtures::at('2026-10-24 12:00'));
    $this->manager = ReportFixtures::user(RoleName::OperationsManager, 'Maria Manager');
    $this->operator = ReportFixtures::user(RoleName::CraneOperator, 'Ana Cruz');
});

afterEach(fn () => Carbon::setTestNow());

it('names the request kept open beside a filtered fuel list', function (): void {
    $make = fn (string $reference, FuelRequestStatus $status): FuelRequest => FuelRequest::query()->create([
        'reference' => $reference, 'requester_id' => $this->operator->id, 'quantity_litres' => 50,
        'fuel_type' => 'diesel', 'purpose' => 'Lift', 'status' => $status,
    ]);
    $waiting = $make('FR-WAITING', FuelRequestStatus::Submitted);
    $released = $make('FR-RELEASED', FuelRequestStatus::Verified);
    $this->actingAs($this->manager);
    $section = fn (FuelRequest $open, Closure $check) => $this
        ->get("/?view=fuel&fuel_status=pending&fuel_request={$open->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->loadDeferredProps('workspace-fuel', $check));

    $section($released, fn (Assert $props) => $props
        ->has('fuelRequests', 2)
        ->where('fuelRequests_pagination.total', 1)
        ->where('fuelRequests_pagination.kept_open_id', $released->id));
    $section($waiting, fn (Assert $props) => $props
        ->has('fuelRequests', 1)
        ->missing('fuelRequests_pagination.kept_open_id'));
});

it('still shows who and what did a completed dispatch after they were released', function (): void {
    $job = ReportFixtures::job($this->manager, 'DONE', '2026-10-19 08:00', '2026-10-19 16:00', DispatchStatus::Completed, '2026-10-19 15:00');
    $released = ['active_until' => ReportFixtures::at('2026-10-19 15:00')];
    ReportFixtures::crew($job, $this->operator, $released);
    $replaced = ReportFixtures::user(RoleName::CraneOperator, 'Ben Early');
    ReportFixtures::crew($job, $replaced, ['active_until' => ReportFixtures::at('2026-10-19 07:00')]);
    $declined = ReportFixtures::user(RoleName::CraneOperator, 'Cora Declined');
    ReportFixtures::crew($job, $declined, [...$released, 'response_status' => 'rejected']);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => ReportFixtures::asset('CRN-1')->id, 'assignment_type' => 'primary_crane',
        'assigned_by' => $this->manager->id, 'active_from' => $job->scheduled_start, ...$released,
    ]);

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('job.personnel_assignments', fn ($crew): bool => collect($crew)->pluck('name')->all() === ['Ana Cruz'])
            ->where('job.asset_assignments', fn ($units): bool => collect($units)->pluck('code')->all() === ['CRN-1'])
            ->where('capabilities.reassign_resources', false)
            ->where('capabilities.assign_resources', false));
});

it('counts an assignment closed seconds before the finish as lasting to the end', function (): void {
    $job = ReportFixtures::job($this->manager, 'CLOSE', '2026-10-19 08:00', '2026-10-19 16:00', DispatchStatus::Completed, '2026-10-19 15:00');
    ReportFixtures::crew($job, $this->operator, ['active_until' => ReportFixtures::at('2026-10-19 15:00')->subSeconds(5)]);
    $earlier = ReportFixtures::user(RoleName::CraneOperator, 'Ben Early');
    ReportFixtures::crew($job, $earlier, ['active_until' => ReportFixtures::at('2026-10-19 15:00')->subSeconds(6)]);

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('job.personnel_assignments', fn ($crew): bool => collect($crew)->pluck('name')->all() === ['Ana Cruz']));
});

it('still opens a completed dispatch whose unit was removed since', function (): void {
    $job = ReportFixtures::job($this->manager, 'GONE', '2026-10-19 08:00', '2026-10-19 16:00', DispatchStatus::Completed, '2026-10-19 15:00');
    $unit = ReportFixtures::asset('CRN-GONE');
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'operational_asset_id' => $unit->id, 'assignment_type' => 'primary_crane',
        'assigned_by' => $this->manager->id, 'active_from' => $job->scheduled_start, 'active_until' => ReportFixtures::at('2026-10-19 15:00'),
    ]);
    $unit->delete();

    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$job->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('job.asset_assignments', fn ($units): bool => collect($units)->pluck('code')->all() === ['CRN-GONE']));
});

it('names the completion records export as the report is named', function (): void {
    expect(ReportExportType::JobReports->label())->toBe('Completion records');
});
