<?php

declare(strict_types=1);

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

it('ignores list values in workspace filters instead of failing', function (string $section, string $parameter, string $total): void {
    if ($section === 'archive') {
        $this->manager->syncRoles([RoleName::SystemAdministrator->value]);
    }

    $this->actingAs($this->manager)->get("/?view={$section}&{$parameter}[]=x")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->loadDeferredProps("workspace-{$section}", fn (Assert $props) => $props
            ->where($total, 0)));
})->with([
    ['fuel', 'fuel_search', 'fuelRequests_total'],
    ['fuel', 'fuel_status', 'fuelRequests_total'],
    ['fuel', 'fuel_source', 'fuelRequests_total'],
    ['fuel', 'fuel_page', 'fuelRequests_total'],
    ['fuel', 'source', 'fuelRequests_total'],
    ['fuel', 'search', 'fuelRequests_total'],
    ['reports', 'report_search', 'jobReports_total'],
    ['reports', 'search', 'jobReports_total'],
    ['reports', 'job_id', 'jobReports_total'],
    ['archive', 'archive_search', 'archivedJobs_total'],
    ['archive', 'search', 'archivedJobs_total'],
]);

it('rejects list values in the fleet history filters', function (string $url): void {
    $this->actingAs($this->manager)->getJson($url)->assertUnprocessable();
})->with([
    '/operations/dvir-history?filter[]=all',
    '/operations/dvir-history?scope[]=fleet',
    '/operations/inspection-history?result[]=failed',
    '/operations/maintenance-history?state[]=open',
    '/operations/reports/asset-weekly?asset_id[]=1',
    '/operations/reports/asset-weekly?week[]=2026-12-01',
]);
