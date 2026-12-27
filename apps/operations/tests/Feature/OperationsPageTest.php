<?php

use App\Modules\Dispatch\Actions\CreateManualDispatchHandoff;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Data\LocationSampleDto;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('keeps operational dispatches visible when historical jobs exceed the workspace limit', function () {
    $this->freezeTime();
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $base = [
        'client' => 'Workspace ordering client',
        'title' => 'Workspace ordering fixture',
        'site' => 'Manila',
        'priority' => DispatchPriority::Routine,
        'created_by' => $manager->id,
    ];

    foreach (range(1, 101) as $day) {
        DispatchJob::query()->create($base + [
            'reference' => 'HISTORY-'.$day,
            'status' => $day === 1 ? DispatchStatus::Cancelled : DispatchStatus::Completed,
            'scheduled_start' => now()->subDays($day + 10),
            'scheduled_end' => now()->subDays($day + 10)->addHours(4),
        ])->forceFill(['updated_at' => now()->subDays($day)])->saveQuietly();
    }

    foreach ([
        'ACTIVE' => DispatchStatus::Dispatched,
        'PENDING' => DispatchStatus::PendingApproval,
        'UPCOMING' => DispatchStatus::Scheduled,
        'UNSCHEDULED' => DispatchStatus::Draft,
    ] as $reference => $status) {
        DispatchJob::query()->create($base + [
            'reference' => $reference,
            'status' => $status,
            'scheduled_start' => $reference === 'UNSCHEDULED' ? null : now()->addDay(),
            'scheduled_end' => $reference === 'UNSCHEDULED' ? null : now()->addDay()->addHours(4),
        ]);
    }

    $this->actingAs($manager)->get('/?view=dispatch')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-dispatch', fn (Assert $section) => $section
                ->has('jobs', 100)
                ->where('jobs.0.reference', 'ACTIVE')
                ->where('jobs', function ($jobs): bool {
                    $references = collect($jobs)->pluck('reference');

                    expect($references->take(4)->all())->toContain('ACTIVE', 'PENDING', 'UPCOMING', 'UNSCHEDULED');
                    expect($references->all())->toContain('HISTORY-1', 'HISTORY-2')->not->toContain('HISTORY-101');

                    return true;
                })));
});

it('serves canonical live dispatch view models and capability navigation', function () {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);

    DispatchJob::query()->create([
        'reference' => 'CON-1001',
        'client' => 'Arcwell',
        'title' => 'HVAC lift',
        'site' => 'Quezon City',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::PendingApproval,
        'created_by' => $dispatcher->id,
    ]);
    $client = Client::query()->create([
        'code' => 'CLI-1001',
        'company_name' => 'Arcwell',
        'address' => 'Quezon City',
        'status' => 'active',
    ]);
    ServiceRequest::query()->create([
        'reference' => 'SR-1001',
        'client_id' => $client->id,
        'created_by' => $dispatcher->id,
        'project_name' => 'Plant lift',
        'service_type' => 'crane',
        'location' => 'Pasig City',
        'site_notes' => 'Use the east gate.',
        'scheduled_date' => now()->addDays(2),
        'priority' => DispatchPriority::Routine,
        'status' => 'submitted',
        'requirements' => ['25t crane'],
    ]);

    $this->actingAs($dispatcher)->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('workspace')
            ->where('navigation.0.id', 'overview')
            ->where('navigation.0.label', 'Today')
            ->where('navigation.1.id', 'dispatch')
            ->where('navigation.1.label', 'Dispatch')
            ->where('navigation.1.group', 'operations')
            ->where('navigation.2.key', 'assign')
            ->where('navigation.2.group', 'operations')
            ->where('navigation.3.key', 'fleet')
            ->where('navigation.3.label', 'Fleet')
            ->where('navigation.3.group', 'operations')
            ->where('navigation.4.id', 'fuel')
            ->where('navigation.4.label', 'Fuel')
            ->where('navigation.4.group', 'operations')
            ->where('navigation.5.id', 'reports')
            ->where('navigation.5.label', 'Reports')
            ->where('navigation.5.group', 'records')
            ->where('navigation.6.key', 'sos')
            ->where('navigation.6.label', 'SOS incidents')
            ->where('navigation.6.group', 'records')
            ->where('navigation', fn ($navigation): bool => ! collect($navigation)->contains('id', 'users'))
            ->where('capabilities.create_dispatch', true)
            ->missing('capabilities.create_client')
            ->missing('capabilities.create_service_request')
            ->where('capabilities.convert_service_request', true)
            ->missing('capabilities.register_asset')
            ->has('workspace.refreshed_at')
            ->where('workspace.stale_after_seconds', 120)
            ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
                ->has('jobs', 1)
                ->where('jobs.0.reference', 'CON-1001')
                ->where('jobs.0.priority', [
                    'value' => 'priority',
                    'label' => 'Priority',
                ])
                ->where('jobs.0.status', [
                    'value' => 'pending_approval',
                    'label' => 'Pending approval',
                ])
                ->has('clients', 1)
                ->where('clients.0.code', 'CLI-1001')
                ->has('serviceRequests', 1)
                ->where('serviceRequests.0.reference', 'SR-1001')
                ->where('serviceRequests.0.client.company_name', 'Arcwell')
                ->where('serviceRequests.0.status', [
                    'value' => 'submitted',
                    'label' => 'Submitted',
                ])
                ->where('serviceRequests.0.dispatch_jobs_count', 0)
                ->has('assets')
                ->has('fuelRequests'))
        );
});

it('serves operational overview workspace for Operations Manager and System Administrator roles', function () {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($manager)->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('auth.role', 'operations_manager')
            ->where('navigation.0.id', 'overview')
            ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
                ->has('jobs')
                ->has('assets')
                ->has('approvals')
                ->has('fuelRequests'))
        );

    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $this->actingAs($admin)->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('auth.role', 'system_administrator')
            ->where('navigation.0.id', 'overview')
            ->where('navigation', fn ($nav): bool => collect($nav)->contains('id', 'gpt-recommendations'))
            ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
                ->has('users')
                ->missing('auditEvents'))
        );
});

it('exposes the live users workspace only to accounts with user-management permission', function () {
    $admin = User::factory()->create();
    $admin->syncRoles([RoleName::SystemAdministrator->value]);

    $this->actingAs($admin)->get('/?view=users')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'users')
            ->where('navigation', fn ($navigation): bool => collect($navigation)
                ->contains(fn (array $item): bool => $item['id'] === 'users'
                    && $item['label'] === 'Users & access'))
            ->loadDeferredProps('workspace-users', fn (Assert $section) => $section
                ->has('users', 1)
                ->where('users.0.id', $admin->id)));

    $this->actingAs($admin)->get('/?view=audit')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'audit')
            ->missing('auditEvents'));

    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($manager)->get('/?view=users')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'overview')
            ->where('navigation', fn ($navigation): bool => ! collect($navigation)->contains('id', 'users')));
});

it('serves only the latest visible location per asset in the workspace feed', function () {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);
    $driver = User::factory()->create();
    $driver->syncRoles([RoleName::CraneOperator->value]);
    $secondDriver = User::factory()->create();
    $secondDriver->syncRoles([RoleName::CraneOperator->value]);

    $asset1 = OperationalAsset::query()->create([
        'code' => 'CRN-001',
        'name' => 'Crane 1',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
        'location' => 'Main Yard',
    ]);
    $asset2 = OperationalAsset::query()->create([
        'code' => 'CRN-002',
        'name' => 'Crane 2',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
        'location' => 'South Yard',
    ]);

    /** @var TrackingClientInterface $trackingClient */
    $trackingClient = app(TrackingClientInterface::class);

    $trackingClient->ingestLocation(LocationSampleDto::fromArray([
        'user_id' => $driver->id,
        'operational_asset_id' => $asset1->id,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'sharing_enabled' => true,
        'captured_at' => now()->subMinutes(10),
        'received_at' => now()->subMinutes(10),
    ]));
    $latestDriverLocation = $trackingClient->ingestLocation(LocationSampleDto::fromArray([
        'user_id' => $driver->id,
        'operational_asset_id' => $asset1->id,
        'latitude' => 14.6010,
        'longitude' => 120.9850,
        'sharing_enabled' => true,
        'captured_at' => now()->subMinute(),
        'received_at' => now()->subMinute(),
    ]));
    $secondDriverLocation = $trackingClient->ingestLocation(LocationSampleDto::fromArray([
        'user_id' => $secondDriver->id,
        'operational_asset_id' => $asset2->id,
        'latitude' => 14.6020,
        'longitude' => 120.9860,
        'sharing_enabled' => true,
        'captured_at' => now()->subMinutes(2),
        'received_at' => now()->subMinutes(2),
    ]));

    $this->actingAs($dispatcher)->get('/')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-overview', fn (Assert $section) => $section
                ->has('locations', 2)
                ->where('locations', function ($locations) use ($latestDriverLocation, $secondDriverLocation): bool {
                    return collect($locations)->pluck('id')->sort()->values()->all() === collect([
                        $latestDriverLocation->id,
                        $secondDriverLocation->id,
                    ])->sort()->values()->all();
                })));
});

it('derives the initial workspace section from the authorized navigation', function () {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($dispatcher)->get('/?view=dispatch')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'dispatch')
            ->where('navigation.1.id', 'dispatch'));

    $fuelViewer = User::factory()->create();
    $fuelViewer->givePermissionTo(PermissionName::FuelViewAll->value);

    $this->actingAs($fuelViewer)->get('/?view=dispatch')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'overview')
            ->where('navigation.0.id', 'overview')
            ->where('navigation', fn ($navigation): bool => ! collect($navigation)->contains('id', 'dispatch')));
});

it('limits dispatch personnel props to resource discovery fields', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create([
        'email' => 'private.operator@example.test',
        'phone' => '+63 917 000 0000',
    ]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $operator->personnelProfile()->create([
        'employee_number' => 'EMP-PRIVATE-01',
        'availability_status' => 'available',
        'emergency_contact_name' => 'Private Contact',
        'emergency_contact_phone' => '+63 918 000 0000',
    ]);
    $operator->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'CERT-PRIVATE-01',
        'credential_type' => 'Mobile crane operator',
        'status' => 'active',
    ]);

    $this->actingAs($manager)->get('/?view=dispatch')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-dispatch', fn (Assert $section) => $section
                ->missing('users')
                ->where('dispatchResourceUsers', function ($users) use ($operator): bool {
                    $resource = collect($users)->firstWhere('id', $operator->id);

                    expect($resource)->toMatchArray([
                        'id' => $operator->id,
                        'name' => $operator->name,
                        'role' => RoleName::CraneOperator->value,
                        'availability_status' => 'available',
                        'has_credentials' => true,
                        'hos_summary' => null,
                    ])->not->toHaveKeys([
                        'username',
                        'email',
                        'phone',
                        'profile',
                        'credentials',
                        'employee_number',
                        'emergency_contact_name',
                        'emergency_contact_phone',
                        'credential_number',
                    ]);

                    expect(collect($users)->pluck('role')->unique()->all())->toBe([RoleName::CraneOperator->value])
                        ->and($resource['readiness'])->toMatchArray(['state' => 'ready', 'reason' => null]);

                    expect($resource['credential_summaries'])->toHaveCount(1);
                    expect($resource['credential_summaries'][0])
                        ->toMatchArray([
                            'kind' => 'operator_certification',
                            'label' => 'Mobile crane operator',
                            'validity_status' => 'no_expiration',
                            'expires_at' => null,
                            'verified' => false,
                        ])
                        ->not->toHaveKeys([
                            'credential_number',
                            'issuing_authority',
                            'notes',
                            'attachment',
                        ]);

                    return true;
                }))
            ->reloadOnly('users', fn (Assert $partial) => $partial->has('users', 0)));
});

it('projects canonical manual provenance independently from the reference prefix', function () {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);

    $job = app(CreateManualDispatchHandoff::class)->handle($dispatcher, [
        'client' => 'Canonical Manual Client',
        'title' => 'Manual service dispatch',
        'site' => 'Quezon City',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'priority' => DispatchPriority::Routine,
        'requirements' => ['Require site induction & PPE compliance verification'],
        'work_stream' => 'service',
        'equipment_subtype' => 'mobile_crane',
    ]);

    expect($job->canonicalHandoff)->not->toBeNull();

    $this->actingAs($dispatcher)->get('/?view=dispatch')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-dispatch', fn (Assert $section) => $section
                ->where('jobs.0.reference', $job->reference)
                ->where('jobs.0.source.type', 'manual')
                ->where('jobs.0.source.label', 'Manual source')
                ->where('jobs.0.source.reference', $job->reference)
                ->where('jobs.0.source.manual_intake', true)
                ->where('jobs.0.source.provenance_indicator', 'manual_intake')));
});

it('projects dispatch job counts from the rendered service request relationships', function () {
    $dispatcher = User::factory()->create();
    $dispatcher->syncRoles([RoleName::OperationsManager->value]);
    $client = Client::query()->create([
        'code' => 'CLI-COUNT-1',
        'company_name' => 'Count Client',
        'status' => 'active',
    ]);

    $unlinkedRequest = ServiceRequest::query()->create([
        'reference' => 'SR-COUNT-1',
        'client_id' => $client->id,
        'created_by' => $dispatcher->id,
        'project_name' => 'Unlinked request',
        'service_type' => 'crane',
        'location' => 'Pasig City',
        'status' => 'submitted',
    ]);
    $linkedRequest = ServiceRequest::query()->create([
        'reference' => 'SR-COUNT-2',
        'client_id' => $client->id,
        'created_by' => $dispatcher->id,
        'project_name' => 'Linked request',
        'service_type' => 'crane',
        'location' => 'Makati City',
        'status' => 'submitted',
    ]);

    DispatchJob::query()->create([
        'service_request_id' => $linkedRequest->id,
        'reference' => 'DSP-SRV-COUNT-1',
        'client' => $client->company_name,
        'title' => 'Linked dispatch',
        'site' => $linkedRequest->location,
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $dispatcher->id,
    ]);

    $this->actingAs($dispatcher)->get('/?view=dispatch')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-dispatch', fn (Assert $section) => $section
                ->has('serviceRequests', 2)
                ->where('serviceRequests', function ($requests) use ($unlinkedRequest, $linkedRequest): bool {
                    $counts = collect($requests)->mapWithKeys(
                        static fn (array $request): array => [$request['reference'] => $request['dispatch_jobs_count']],
                    );

                    return $counts->sortKeys()->all() === collect([
                        $unlinkedRequest->reference => 0,
                        $linkedRequest->reference => 1,
                    ])->sortKeys()->all();
                })));
});
