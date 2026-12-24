<?php

use App\Modules\Assignment\Models\EquipmentHandover;
use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\ViewModels\DispatchExecutionViewModel;
use App\Modules\Dispatch\ViewModels\DispatchWorkspaceViewModel;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchCancellationNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Enums\UnitLinkReleaseReason;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Models\UnitLink;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(ValidateCsrfToken::class);
    $this->seed(RolePermissionSeeder::class);
});

function handoffUser(RoleName $role): User
{
    $user = User::factory()->create();
    $user->syncRoles([$role->value]);

    return $user;
}

function handoffClient(): Client
{
    return Client::query()->create([
        'code' => 'CLI-HANDOFF-'.fake()->unique()->numerify('####'),
        'company_name' => 'Handoff Customer',
        'status' => 'active',
    ]);
}

function handoffAsset(string $code): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => $code,
        'name' => 'Handoff equipment',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);
}

it('creates and links a rental delivery dispatch only after approval', function (): void {
    $dispatcher = handoffUser(RoleName::OperationsManager);
    $manager = handoffUser(RoleName::OperationsManager);
    $client = handoffClient();
    $asset = handoffAsset('EQ-HANDOFF-RENTAL');
    $start = now()->addDays(2);

    $this->actingAs($dispatcher)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-HANDOFF-1',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->addDay()->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Customer delivery yard',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-HANDOFF-1')->sole();

    expect($reservation->fulfillmentMode())->toBe(RentalFulfillmentMode::Delivery)
        ->and($reservation->dispatchHandoffPayload())->toMatchArray(['ready' => false]);

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")
        ->assertUnprocessable()
        ->assertJsonValidationErrors('status');
    expect(DispatchJob::query()->where('source_type', 'rental_reservation')->count())->toBe(0);

    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();

    $response = $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")
        ->assertCreated();
    $job = DispatchJob::query()->where('source_type', 'rental_reservation')->sole();

    expect($response->json('data.id'))->toBe($job->id)
        ->and($reservation->fresh()->dispatch_job_id)->toBe($job->id)
        ->and($reservation->fresh()->dispatchJob->is($job))->toBeTrue()
        ->and($job->source->is($reservation->fresh()))->toBeTrue()
        ->and($reservation->fresh()->dispatchHandoffPayload())->toMatchArray([
            'dispatch_job_id' => $job->id,
            'ready' => false,
        ]);

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")
        ->assertCreated();
    expect(DispatchJob::query()->where('source_type', 'rental_reservation')->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'rental_reservation.dispatch_linked')->count())->toBe(1);
});

it('does not create dispatch work for a rental pickup', function (): void {
    $dispatcher = handoffUser(RoleName::OperationsManager);
    $manager = handoffUser(RoleName::OperationsManager);
    $client = handoffClient();
    $asset = handoffAsset('EQ-HANDOFF-PICKUP');
    $start = now()->addDays(2);

    $this->actingAs($dispatcher)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-HANDOFF-PICKUP',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->toDateString(),
        'fulfillment_mode' => 'pickup',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-HANDOFF-PICKUP')->sole();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")
        ->assertUnprocessable()
        ->assertJsonValidationErrors('fulfillment_mode');

    expect($reservation->fresh()->fulfillmentMode())->toBe(RentalFulfillmentMode::Pickup)
        ->and($reservation->fresh()->dispatchHandoffPayload())->toBeNull()
        ->and(DispatchJob::query()->where('source_type', 'rental_reservation')->exists())->toBeFalse();

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/checkout", ['condition' => ['engine' => 'good']])
        ->assertOk();
    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::CheckedOut);
});

it('protects the rental dispatch handoff route', function (): void {
    $dispatcher = handoffUser(RoleName::OperationsManager);
    $fieldWorker = handoffUser(RoleName::CraneOperator);
    $client = handoffClient();

    $asset = handoffAsset('EQ-HANDOFF-AUTH');
    $start = now()->addDays(2);
    $this->actingAs($dispatcher)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-HANDOFF-AUTH',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Auth yard',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-HANDOFF-AUTH')->sole();

    $this->actingAs($fieldWorker)
        ->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")
        ->assertForbidden();
});

it('requires a completed rental delivery dispatch before checkout', function (): void {
    $dispatcher = handoffUser(RoleName::OperationsManager);
    $manager = handoffUser(RoleName::OperationsManager);
    $client = handoffClient();
    $asset = handoffAsset('EQ-HANDOFF-CHECKOUT');
    $start = now()->addDays(2);

    $this->actingAs($dispatcher)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-HANDOFF-CHECKOUT',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Checkout yard',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-HANDOFF-CHECKOUT')->sole();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();
    $this->actingAs($dispatcher)->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")->assertCreated();
    $job = $reservation->fresh()->dispatchJob;

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/checkout", ['condition' => ['engine' => 'good']])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('status');
    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::Reserved);

    $job->update(['status' => DispatchStatus::Completed]);
    $job->canonicalHandoff->attempts()->sole()->update(['status' => DispatchAttemptStatus::Completed, 'version' => 2]);
    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/checkout", ['condition' => ['engine' => 'good']])
        ->assertOk();
    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::CheckedOut);
});

it('cascades cancellation to a non-terminal linked rental dispatch, attempt, assignments, handover, unit link, and notifications', function (): void {
    Queue::fake();
    $manager = handoffUser(RoleName::OperationsManager);
    $operator = handoffUser(RoleName::CraneOperator);
    $client = handoffClient();
    $asset = handoffAsset('EQ-HANDOFF-CASCADE');
    $start = now()->addDays(2);

    $this->actingAs($manager)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-CASCADE-1',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->addDay()->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Cascade yard',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-CASCADE-1')->sole();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")->assertCreated();
    $job = $reservation->fresh()->dispatchJob;
    $attempt = $job->canonicalHandoff->attempts()->sole();
    $initialJobVersion = $job->version;
    $initialAttemptVersion = $attempt->version;

    $personnelAssignment = $job->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'active_from' => now(),
    ]);
    $assetAssignment = $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id,
        'assignment_type' => 'equipment',
        'assigned_by' => $manager->id,
        'active_from' => now(),
    ]);
    $handover = EquipmentHandover::query()->create([
        'dispatch_job_id' => $job->id,
        'outgoing_user_id' => $operator->id,
        'asset_code' => $asset->code,
        'handover_token_hash' => hash('sha256', 'tok-cascade-1'),
        'pin_hash' => Hash::make('1234'),
        'payload' => [],
        'expires_at' => now()->addHour(),
    ]);
    $unitLink = UnitLink::query()->create([
        'operational_asset_id' => $asset->id,
        'user_id' => $operator->id,
        'dispatch_job_id' => $job->id,
        'linked_at' => now(),
    ]);

    $this->actingAs($manager)
        ->postJson("/operations/rental-reservations/{$reservation->id}/cancel", ['reason' => '  Client postponed delivery  '])
        ->assertOk();

    $expectedDispatchReason = 'Rental REN-CASCADE-1 cancelled: Client postponed delivery';
    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::Cancelled)
        ->and($job->fresh()->status)->toBe(DispatchStatus::Cancelled)
        ->and($job->fresh()->version)->toBe($initialJobVersion + 1)
        ->and($job->fresh()->cancelled_by)->toBe($manager->id)
        ->and($job->fresh()->cancelled_at)->not->toBeNull()
        ->and($job->fresh()->cancellation_reason)->toBe($expectedDispatchReason)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Cancelled)
        ->and($attempt->fresh()->version)->toBe($initialAttemptVersion + 1)
        ->and($attempt->fresh()->cancelled_by)->toBe($manager->id)
        ->and($attempt->fresh()->cancellation_reason)->toBe($expectedDispatchReason)
        ->and($personnelAssignment->fresh()->active_until)->not->toBeNull()
        ->and($assetAssignment->fresh()->active_until)->not->toBeNull()
        ->and($handover->fresh()->cancelled_at)->not->toBeNull()
        ->and($unitLink->fresh()->released_at)->not->toBeNull()
        ->and($unitLink->fresh()->release_reason)->toBe(UnitLinkReleaseReason::Released);

    $rentalAudit = AuditEvent::query()->where('action', 'rental_reservation.cancelled')->sole();
    expect($rentalAudit->reason)->toBe('Client postponed delivery')
        ->and($rentalAudit->after)->not->toHaveKey('cancellation_reason');

    $dispatchAudit = AuditEvent::query()->where('action', 'dispatch.cancelled')->sole();
    expect($dispatchAudit->reason)->toBe($expectedDispatchReason)
        ->and((string) $dispatchAudit->subject_id)->toBe((string) $job->id);

    Queue::assertPushed(
        SendQueuedNotificationJob::class,
        static fn (SendQueuedNotificationJob $queued): bool => $queued->recipient->is($operator)
            && $queued->notification instanceof DispatchCancellationNotification
            && $queued->notification->job->is($job)
            && $queued->notification->reason === $expectedDispatchReason,
    );
});

it('leaves a completed linked rental dispatch untouched when cancelling a reserved rental', function (): void {
    Queue::fake();
    $manager = handoffUser(RoleName::OperationsManager);
    $client = handoffClient();
    $asset = handoffAsset('EQ-HANDOFF-COMPLETED');
    $start = now()->addDays(2);

    $this->actingAs($manager)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-COMPLETED-DSP',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->addDay()->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Completed yard',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-COMPLETED-DSP')->sole();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")->assertCreated();
    $job = $reservation->fresh()->dispatchJob;
    $attempt = $job->canonicalHandoff->attempts()->sole();

    $job->update(['status' => DispatchStatus::Completed, 'version' => 2]);
    $attempt->update(['status' => DispatchAttemptStatus::Completed, 'version' => 2]);

    $this->actingAs($manager)
        ->postJson("/operations/rental-reservations/{$reservation->id}/cancel", ['reason' => 'Cancelled prior to checkout'])
        ->assertOk();

    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::Cancelled)
        ->and($job->fresh()->status)->toBe(DispatchStatus::Completed)
        ->and($job->fresh()->version)->toBe(2)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Completed)
        ->and($attempt->fresh()->version)->toBe(2)
        ->and(AuditEvent::query()->where('action', 'dispatch.cancelled')->exists())->toBeFalse();

    Queue::assertNotPushed(SendQueuedNotificationJob::class);
});

it('exposes rental_control and source cancellation flags in dispatch view models even without field evidence', function (): void {
    $manager = handoffUser(RoleName::OperationsManager);
    $client = handoffClient();
    $asset = handoffAsset('EQ-VIEWMODEL-1');
    $start = now()->addDays(2);

    $this->actingAs($manager)->postJson('/operations/rental-reservations', [
        'reference' => 'REN-VM-1',
        'client_id' => $client->id,
        'start_date' => $start->toDateString(),
        'end_date' => $start->addDay()->toDateString(),
        'fulfillment_mode' => 'delivery',
        'delivery_location' => 'Yard 3',
        'items' => [['operational_asset_id' => $asset->id, 'quantity' => 1, 'rate_cents' => 100]],
    ])->assertCreated();
    $reservation = RentalReservation::query()->where('reference', 'REN-VM-1')->sole();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/approve")->assertOk();
    $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/dispatch")->assertCreated();
    $job = $reservation->fresh()->dispatchJob->load('source', 'assetAssignments.asset', 'personnelAssignments.user');
    $attempt = $job->canonicalHandoff->attempts()->sole();

    $jobVm = DispatchWorkspaceViewModel::job($job);
    expect($jobVm['source']['id'])->toBe($reservation->id)
        ->and($jobVm['source']['fulfillment_mode'])->toBe('delivery')
        ->and($jobVm['source']['can_cancel'])->toBeTrue();

    $execBefore = DispatchExecutionViewModel::make($job, $manager);
    expect($execBefore['handoff_evidence'])->toBeNull()
        ->and($execBefore['rental_control'])->toMatchArray([
            'reservation_id' => $reservation->id,
            'reference' => 'REN-VM-1',
            'fulfillment_mode' => 'delivery',
            'status' => 'reserved',
            'has_checkout_evidence' => false,
            'has_return_evidence' => false,
            'can_checkout' => false,
            'can_return' => false,
            'can_cancel' => true,
        ]);

    $job->update(['status' => DispatchStatus::Completed]);
    $attempt->update(['status' => DispatchAttemptStatus::Completed]);

    $execAfter = DispatchExecutionViewModel::make($job->fresh(['source', 'assetAssignments.asset']), $manager);
    expect($execAfter['handoff_evidence'])->toBeNull()
        ->and($execAfter['rental_control']['can_checkout'])->toBeTrue();
});
