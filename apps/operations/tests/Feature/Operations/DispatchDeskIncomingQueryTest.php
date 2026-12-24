<?php

declare(strict_types=1);

use App\Modules\Dispatch\Enums\BusinessLine;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Enums\ServiceRequestStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Dispatch\ViewModels\DispatchWorkspaceViewModel;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('filters by type and search and sorts emergencies first before pagination while returning unfiltered counts', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $client = Client::query()->create([
        'code' => 'CL-INC-01',
        'company_name' => 'Laguna Solar Builders',
        'status' => 'active',
    ]);

    // Create 26 routine service requests first so older timestamps fill page 1 if sorted only by created_at.
    for ($i = 1; $i <= 26; $i++) {
        ServiceRequest::query()->create([
            'reference' => sprintf('JO-2026-%04d', $i),
            'client_id' => $client->id,
            'created_by' => $manager->id,
            'business_line' => BusinessLine::Service->value,
            'project_name' => "Routine Staging {$i}",
            'service_type' => 'crane_lift',
            'location' => 'Calamba Yard',
            'scheduled_date' => now()->addDays(5 + $i),
            'priority' => DispatchPriority::Routine->value,
            'status' => ServiceRequestStatus::Submitted->value,
        ]);
    }

    // Create a newer emergency service request that MUST appear first on page 1.
    ServiceRequest::query()->create([
        'reference' => 'JO-2026-9999',
        'client_id' => $client->id,
        'created_by' => $manager->id,
        'business_line' => BusinessLine::Service->value,
        'project_name' => 'Emergency Substation Swap',
        'service_type' => 'crane_lift',
        'location' => 'Bay Substation',
        'scheduled_date' => now()->addDay(),
        'priority' => DispatchPriority::Emergency->value,
        'status' => ServiceRequestStatus::Submitted->value,
    ]);

    // Create 3 delivery rentals that would otherwise sit on page 2.
    for ($r = 1; $r <= 3; $r++) {
        RentalReservation::query()->create([
            'reference' => sprintf('RN-2026-%04d', $r),
            'client_id' => $client->id,
            'created_by' => $manager->id,
            'status' => RentalReservationStatus::Reserved->value,
            'start_date' => now()->addDays(2 + $r)->toDateString(),
            'end_date' => now()->addDays(4 + $r)->toDateString(),
            'delivery_location' => "Cavite Pier {$r}",
            'fulfillment_mode' => RentalFulfillmentMode::Delivery->value,
            'total_cents' => 100_000,
        ]);
    }

    // Page 1 unfiltered: emergency item first, unfiltered counts sum to 30 (27 service + 3 rental).
    $page1 = $this->actingAs($manager)
        ->getJson('/operations/dispatch-desk/incoming?page=1')
        ->assertOk();

    expect($page1->json('items.0.reference'))->toBe('JO-2026-9999')
        ->and($page1->json('total'))->toBe(30)
        ->and($page1->json('counts'))->toBe([
            'total' => 30,
            'service' => 27,
            'rental' => 3,
        ]);

    // Filtering type=rental finds all 3 rentals on page 1 (not lost on page 2) while preserving unfiltered counts.
    $rentalsOnly = $this->actingAs($manager)
        ->getJson('/operations/dispatch-desk/incoming?page=1&type=rental')
        ->assertOk();

    expect($rentalsOnly->json('total'))->toBe(3)
        ->and($rentalsOnly->json('items'))->toHaveCount(3)
        ->and($rentalsOnly->json('items.0.mode'))->toBe('rental')
        ->and($rentalsOnly->json('counts'))->toBe([
            'total' => 30,
            'service' => 27,
            'rental' => 3,
        ]);

    // Searching across all pages matches a rental from page 2.
    $searchResult = $this->actingAs($manager)
        ->getJson('/operations/dispatch-desk/incoming?page=1&search=Cavite%20Pier%202')
        ->assertOk();

    expect($searchResult->json('total'))->toBe(1)
        ->and($searchResult->json('items.0.reference'))->toBe('RN-2026-0002');
});

it('supports include_dispatched without inflating incoming badge counts and exposes multi-dispatch source metadata', function (): void {
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $client = Client::query()->create([
        'code' => 'CL-MULTI-01',
        'company_name' => 'Multi Dispatch Client',
        'status' => 'active',
    ]);

    $sr = ServiceRequest::query()->create([
        'reference' => 'JO-2026-MULTI',
        'client_id' => $client->id,
        'created_by' => $manager->id,
        'business_line' => BusinessLine::Service->value,
        'project_name' => 'Multi-day Lift',
        'service_type' => 'crane_lift',
        'location' => 'Makati',
        'scheduled_date' => now()->addDay(),
        'priority' => DispatchPriority::Routine->value,
        'status' => ServiceRequestStatus::Dispatching->value,
    ]);

    $job = DispatchJob::query()->create([
        'service_request_id' => $sr->id,
        'source_type' => 'service_request',
        'source_id' => $sr->id,
        'source_reference' => $sr->reference,
        'reference' => 'DSP-MULTI-1',
        'client' => $client->company_name,
        'title' => 'Day 1 Lift',
        'site' => 'Makati',
        'scheduled_start' => now()->addDay(),
        'scheduled_end' => now()->addDay()->addHours(4),
        'priority' => DispatchPriority::Routine->value,
        'status' => DispatchStatus::Draft->value,
        'created_by' => $manager->id,
        'version' => 1,
    ]);

    $default = $this->actingAs($manager)->getJson('/operations/dispatch-desk/incoming')->assertOk();
    expect($default->json('total'))->toBe(0)
        ->and($default->json('counts.service'))->toBe(0);

    $included = $this->actingAs($manager)->getJson('/operations/dispatch-desk/incoming?include_dispatched=1')->assertOk();
    expect($included->json('total'))->toBe(1)
        ->and($included->json('counts.service'))->toBe(0)
        ->and($included->json('items.0.reference'))->toBe('JO-2026-MULTI')
        ->and($included->json('items.0.dispatch_jobs_count'))->toBe(1);

    $job->load('serviceRequest:id,reference,status');
    $serialized = DispatchWorkspaceViewModel::job($job);
    expect($serialized['source']['can_create_another_dispatch'])->toBeTrue()
        ->and($serialized['source']['dispatch_jobs_count'])->toBe(1);
});
