<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectPlan;
use App\Modules\Rental\Enums\RentalOperatorType;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalOperatorAssignment;
use App\Modules\Rental\Models\RentalReservation;
use App\Modules\Rental\Models\RentalReservationItem;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Data\AssetUsageRequest;
use App\Shared\Assets\Data\AssetUsageSource;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\AssetUsageType;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

function r2Asset(string $code): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => $code,
        'name' => 'R2 asset',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);
}

function r2Client(): Client
{
    return Client::query()->create(['code' => 'R2-'.fake()->unique()->numerify('#####'), 'company_name' => 'R2 client', 'status' => 'active']);
}

it('excludes only the typed current rental source and keeps exact dispatch boundaries open', function (): void {
    $actor = User::factory()->create();
    $client = r2Client();
    $asset = r2Asset('R2-BOUNDARY');
    $start = CarbonImmutable::parse('2026-08-20 00:00:00');
    $end = $start->addDay();
    $reservation = RentalReservation::query()->create([
        'reference' => 'R2-RENTAL-SOURCE',
        'client_id' => $client->id,
        'created_by' => $actor->id,
        'status' => RentalReservationStatus::Requested,
        'start_date' => $start,
        'end_date' => $start,
        'total_cents' => 100,
    ]);
    RentalReservationItem::query()->create([
        'rental_reservation_id' => $reservation->id,
        'operational_asset_id' => $asset->id,
        'quantity' => 1,
        'rate_cents' => 100,
        'line_total_cents' => 100,
    ]);

    $ownAssessment = app(OperationalAssetAvailability::class)->assess(new AssetUsageRequest(
        assetId: $asset->id,
        usageType: AssetUsageType::RentalApprove,
        windowStart: $start,
        windowEnd: $end,
        source: new AssetUsageSource('rental_reservation', $reservation->id),
    ));
    expect(collect($ownAssessment->conflicts)->pluck('code')->all())->not->toContain('rental.reservation_overlap');

    $job = DispatchJob::query()->create([
        'reference' => 'R2-DISPATCH-BOUNDARY',
        'client' => 'R2 client',
        'title' => 'R2 boundary',
        'site' => 'R2 site',
        'scheduled_start' => $start->subHours(4),
        'scheduled_end' => $start,
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'created_by' => $actor->id,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'equipment',
        'assigned_by' => $actor->id,
        'active_from' => $job->scheduled_start,
    ]);

    $boundaryAssessment = app(OperationalAssetAvailability::class)->assess(new AssetUsageRequest(
        assetId: $asset->id,
        usageType: AssetUsageType::RentalCreate,
        windowStart: $start,
        windowEnd: $end,
    ));

    expect(collect($boundaryAssessment->conflicts)->pluck('code')->all())->not->toContain('dispatch.assignment_overlap');
});

it('excludes the rental own delivery dispatch on checkout, allows return with future commitments, and avoids dispatch-rental ID collision', function (): void {
    $this->seed(RolePermissionSeeder::class);
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $operator->personnelCredentials()->create([
        'kind' => 'operator_certification',
        'credential_number' => 'OP-P06-1',
        'credential_type' => 'TESDA',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYear(),
    ]);

    $client = r2Client();
    $asset = r2Asset('R2-SELF-DLV');
    clearDispatchAsset($asset);
    $start = CarbonImmutable::now()->addDays(2)->startOfDay();
    $end = $start->addDay();

    // Delivery rental whose own REN-DSP-{id} assigns the rented asset.
    $this->actingAs($manager)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-SELF-DLV',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $end->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Pier 7',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-SELF-DLV')->sole();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")->assertCreated();
    $deliveryJob = $reservation->fresh()->dispatchJob;
    $attempt = $deliveryJob->canonicalHandoff->attempts()->sole();

    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $deliveryJob->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'equipment',
        'assigned_by' => $manager->id,
        'active_from' => $deliveryJob->scheduled_start,
    ]);

    // Uncompleted delivery dispatch still blocks checkout.
    $this->actingAs($manager)
        ->postJson("/operations/rental-reservations/{$reservation->id}/checkout", ['condition' => ['engine' => 'good']])
        ->assertUnprocessable();

    // Complete REN-DSP-{id}; checkout now succeeds even with no mobile evidence and open assignment row.
    $deliveryJob->update(['status' => DispatchStatus::Completed]);
    $attempt->update(['status' => DispatchAttemptStatus::Completed]);

    // Unrelated overlapping dispatch still blocks checkout.
    $unrelatedJob = DispatchJob::query()->create([
        'reference' => 'DSP-UNRELATED',
        'client' => 'Other client',
        'title' => 'Conflicting dispatch',
        'site' => 'Site B',
        'scheduled_start' => $start->addHours(2),
        'scheduled_end' => $start->addHours(6),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'created_by' => $manager->id,
    ]);
    $unrelatedAssign = DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $unrelatedJob->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'equipment',
        'assigned_by' => $manager->id,
        'active_from' => $unrelatedJob->scheduled_start,
    ]);
    $this->actingAs($manager)
        ->postJson("/operations/rental-reservations/{$reservation->id}/checkout", ['condition' => ['engine' => 'good']])
        ->assertUnprocessable();
    $unrelatedAssign->update(['active_until' => now()]);

    $this->actingAs($manager)
        ->postJson("/operations/rental-reservations/{$reservation->id}/checkout", ['condition' => ['engine' => 'good']])
        ->assertOk();

    // P0-7: ReturnRental succeeds even when a future Scheduled dispatch and future ProjectAllocation exist.
    $futureJob = DispatchJob::query()->create([
        'reference' => 'DSP-FUTURE-RET',
        'client' => 'Future client',
        'title' => 'Future job',
        'site' => 'Future site',
        'scheduled_start' => $end->addDays(5),
        'scheduled_end' => $end->addDays(6),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'created_by' => $manager->id,
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $futureJob->id,
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'equipment',
        'assigned_by' => $manager->id,
        'active_from' => $futureJob->scheduled_start,
    ]);
    $plan = ProjectPlan::query()->create([
        'name' => 'Future Plan',
        'source_reference' => 'REF-FUT-RET',
        'client' => 'Client',
        'site' => 'Site',
        'created_by' => $manager->id,
    ]);
    $phase = $plan->phases()->create([
        'name' => 'Future Phase',
        'kind' => 'operations',
        'starts_at' => $end->addDays(7),
        'ends_at' => $end->addDays(14),
        'coverage' => ['crane_operator' => 0, 'driver' => 0],
    ]);
    $phase->allocations()->create([
        'operational_asset_id' => $asset->id,
        'kind' => 'reservation',
        'starts_at' => $end->addDays(7),
        'ends_at' => $end->addDays(10),
    ]);

    $this->actingAs($manager)
        ->postJson("/operations/rental-reservations/{$reservation->id}/return", ['condition' => ['engine' => 'good']])
        ->assertOk();

    // Soft-deleted asset and blocking maintenance work order still block RentalReturn.
    $blockingWo = MaintenanceWorkOrder::query()->create([
        'operational_asset_id' => $asset->id,
        'technician_id' => $manager->id,
        'status' => 'pending',
        'defect' => 'Hydraulic valve leak',
        'dispatch_blocking' => true,
        'scheduled_at' => now(),
    ]);
    $woAssessment = app(OperationalAssetAvailability::class)->assess(new AssetUsageRequest(
        assetId: $asset->id,
        usageType: AssetUsageType::RentalReturn,
        targetStatus: AssetStatus::Available,
    ));
    expect($woAssessment->allowed())->toBeFalse();
    $blockingWo->update(['released_at' => now()]);
    $asset->delete();
    $deletedAssessment = app(OperationalAssetAvailability::class)->assess(new AssetUsageRequest(
        assetId: $asset->id,
        usageType: AssetUsageType::RentalReturn,
    ));
    expect($deletedAssessment->allowed())->toBeFalse();
    $asset->restore();

    // P1-12: Dispatch eligibility rejects overlapping active rental (excluding Returned/Cancelled and self-linked) with no ID collision.
    $collisionJob = DispatchJob::query()->create([
        'reference' => 'DSP-COLLIDE',
        'client' => 'Collide Client',
        'title' => 'ID collision check',
        'site' => 'Site Z',
        'scheduled_start' => $start,
        'scheduled_end' => $start->addHours(4),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Draft,
        'created_by' => $manager->id,
    ]);
    $collisionRental = RentalReservation::query()->create([
        'reference' => 'REN-COLLIDE-ACTIVE',
        'client_id' => $client->id,
        'created_by' => $manager->id,
        'status' => RentalReservationStatus::Reserved,
        'start_date' => $start->toDateString(),
        'end_date' => $end->toDateString(),
        'total_cents' => 100,
    ]);
    $item = RentalReservationItem::query()->create([
        'rental_reservation_id' => $collisionRental->id,
        'operational_asset_id' => $asset->id,
        'quantity' => 1,
        'rate_cents' => 100,
        'line_total_cents' => 100,
    ]);
    RentalOperatorAssignment::query()->create([
        'rental_reservation_id' => $collisionRental->id,
        'rental_reservation_item_id' => $item->id,
        'user_id' => $operator->id,
        'operator_type' => RentalOperatorType::CraneOperator,
        'assigned_by' => $manager->id,
        'active_from' => $start,
        'active_until' => $end->addDay(),
    ]);

    $eligibility = app(DispatchResourceEligibility::class);
    $blocked = $eligibility->personnel($operator, 'crane_operator', $collisionJob, ignoreCurrentJobAssignment: true);
    expect($blocked['eligible'])->toBeFalse()
        ->and($blocked['schedule_conflicts'][0]['source'])->toBe('rental')
        ->and($blocked['reasons'][0])->toContain('REN-COLLIDE-ACTIVE');

    // Returned/Cancelled rental no longer conflicts.
    $collisionRental->update(['status' => RentalReservationStatus::Cancelled]);
    expect($eligibility->personnel($operator, 'crane_operator', $collisionJob)['eligible'])->toBeTrue();

    // Self-linked rental does not conflict with its own delivery dispatch.
    $collisionRental->update(['status' => RentalReservationStatus::Reserved, 'dispatch_job_id' => $collisionJob->id]);
    expect($eligibility->personnel($operator, 'crane_operator', $collisionJob)['eligible'])->toBeTrue();
});
