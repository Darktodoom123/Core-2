<?php

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['name' => 'Filter manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->job = DispatchJob::query()->create([
        'reference' => 'FILTER-1', 'client' => 'Client', 'title' => 'Lift', 'site' => 'Manila', 'priority' => 'routine', 'status' => 'dispatched',
        'scheduled_start' => now()->subHour(), 'scheduled_end' => now()->addHours(5), 'created_by' => $this->manager->id,
    ]);
    foreach (['Jayson dela Cruz', 'Vera Operario', 'Noel Castillo'] as $name) {
        $user = User::factory()->create(['name' => $name]);
        $user->syncRoles([RoleName::CraneOperator->value]);
        $user->personnelProfile()->create(['availability_status' => 'available']);
    }
    foreach (['CRN-201', 'TRK-101'] as $code) {
        OperationalAsset::query()->create([
            'code' => $code, 'name' => $code, 'kind' => str_starts_with($code, 'TRK') ? 'truck' : 'mobile_crane', 'status' => AssetStatus::Available,
        ]);
    }
});

/** The partial visit the pickers send; Inertia writes booleans in the address as words. */
function candidateVisit(User $viewer, DispatchJob $job, string $query, string $prop): TestResponse
{
    $manifest = public_path('build/manifest.json');

    return test()->actingAs($viewer)
        ->withHeaders([
            'X-Inertia' => 'true',
            'X-Inertia-Version' => file_exists($manifest) ? hash_file('xxh128', $manifest) : '',
            'X-Inertia-Partial-Component' => 'dispatch-detail',
            'X-Inertia-Partial-Data' => $prop,
        ])
        ->get("/operations/dispatch-jobs/{$job->id}?{$query}");
}

it('answers the filter exactly as the picker sends it', function (string $flag): void {
    $response = candidateVisit($this->manager, $this->job, "resource=personnel&type=crane_operator&search=Jayson&page=1&per_page=25&eligible_only={$flag}", 'personnel_candidates');

    $response->assertOk();
    if ($flag === 'false') {
        expect(array_column($response->json('props.personnel_candidates.data'), 'name'))->toBe(['Jayson dela Cruz'])
            ->and($response->json('props.personnel_candidates.pagination.total'))->toBe(1);
    }
})->with(['false', 'true', '0', '1']);

it('answers the equipment filter exactly as the picker sends it', function (): void {
    $response = candidateVisit($this->manager, $this->job, 'resource=assets&search=crn-201&page=1&per_page=25&eligible_only=false', 'asset_candidates');

    $response->assertOk();
    expect(array_column($response->json('props.asset_candidates.data'), 'code'))->toBe(['CRN-201']);
});

it('still refuses a value that is no yes or no', function (): void {
    $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$this->job->id}?eligible_only=maybe")
        ->assertSessionHasErrors('eligible_only');
});

it('finds people by name only, whatever the capitals', function (string $search, array $names): void {
    $page = app(PersonnelCandidateQuery::class)->page($this->job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel', 'search' => $search]));

    expect(array_column($page->data, 'name'))->toBe($names);
})->with([
    'lower case' => ['jayson', ['Jayson dela Cruz']],
    // "era" also sits inside the role name every operator has.
    'part of a name' => ['era', ['Vera Operario']],
]);
