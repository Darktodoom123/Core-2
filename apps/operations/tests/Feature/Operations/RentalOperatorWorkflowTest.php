<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Rental\Enums\RentalOperatorType;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalOperatorAssignment;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(ValidateCsrfToken::class);
    $this->seed(RolePermissionSeeder::class);
});

function rentalOperatorUser(RoleName $role, string $name): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

function rentalOperatorClient(): Client
{
    return Client::query()->create([
        'code' => 'CLI-OP-'.fake()->unique()->numerify('####'),
        'company_name' => 'Rental Operator Client',
        'status' => 'active',
    ]);
}

function rentalOperatorAsset(string $kind = 'crane'): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => 'EQ-OP-'.fake()->unique()->numerify('####'),
        'name' => 'Rental operator asset',
        'kind' => $kind,
        'status' => AssetStatus::Available,
    ]);
}

function rentalOperatorReservation(
    User $creator,
    OperationalAsset $asset,
    RentalReservationStatus $status = RentalReservationStatus::Reserved,
    ?CarbonImmutable $start = null,
    ?CarbonImmutable $end = null,
): RentalReservation {
    $start ??= CarbonImmutable::now()->addDay()->startOfDay();
    $end ??= $start->addDay();
    $client = rentalOperatorClient();
    $reservation = RentalReservation::query()->create([
        'reference' => 'REN-OP-'.fake()->unique()->numerify('#####'),
        'client_id' => $client->id,
        'created_by' => $creator->id,
        'status' => $status,
        'start_date' => $start->toDateString(),
        'end_date' => $end->toDateString(),
        'fulfillment_mode' => 'delivery',
        'total_cents' => 100,
    ]);

    $reservation->items()->create([
        'operational_asset_id' => $asset->id,
        'quantity' => 1,
        'rate_cents' => 100,
        'line_total_cents' => 200,
    ]);

    return $reservation->fresh(['items.asset']);
}

function rentalOperatorCredential(User $operator, RentalOperatorType $type, ?CarbonImmutable $expiresAt = null): void
{
    $operator->personnelProfile()->create(['availability_status' => 'available']);
    $operator->personnelCredentials()->create([
        'kind' => $type === RentalOperatorType::Driver ? 'driver_license' : 'operator_certification',
        'credential_number' => 'CRED-OP-'.fake()->unique()->numerify('#####'),
        'credential_type' => $type->value,
        'issued_at' => CarbonImmutable::now()->subYear()->toDateString(),
        'expires_at' => ($expiresAt ?? CarbonImmutable::now()->addYear())->toDateString(),
        'status' => 'active',
    ]);
}

it('assigns a qualified operator to a reserved rental item', function (): void {
    $dispatcher = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Rental crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $asset = rentalOperatorAsset();
    $reservation = rentalOperatorReservation($dispatcher, $asset);
    $item = $reservation->items->sole();

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::CraneOperator->value,
        ])
        ->assertOk()
        ->assertJsonPath('data.user_id', $operator->id)
        ->assertJsonPath('data.rental_reservation_item_id', $item->id);

    $this->assertDatabaseHas('rental_operator_assignments', [
        'rental_reservation_id' => $reservation->id,
        'rental_reservation_item_id' => $item->id,
        'user_id' => $operator->id,
        'operator_type' => RentalOperatorType::CraneOperator->value,
        'active_from' => $reservation->start_date->startOfDay()->toDateTimeString(),
        'active_until' => $reservation->end_date->addDay()->startOfDay()->toDateTimeString(),
    ]);
});

it('assigns a crane operator to a rented tower crane', function (): void {
    $dispatcher = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Rental tower crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $reservation = rentalOperatorReservation($dispatcher, rentalOperatorAsset('tower_crane'));
    $item = $reservation->items->sole();

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::CraneOperator->value,
        ])
        ->assertOk()
        ->assertJsonPath('data.user_id', $operator->id);
});

it('words the operator error clearly when the rented asset has no operator type', function (): void {
    $dispatcher = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Rental crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $reservation = rentalOperatorReservation($dispatcher, rentalOperatorAsset('unknown_kind'));
    $item = $reservation->items->sole();

    $response = $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::CraneOperator->value,
        ])
        ->assertUnprocessable();

    expect($response->json('errors.operator_type.0'))->toBe('This equipment requires a qualified operator.');
});

it('rejects an operator whose role and credential do not match the rented asset', function (): void {
    $dispatcher = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Rental driver');
    rentalOperatorCredential($operator, RentalOperatorType::Driver);
    $reservation = rentalOperatorReservation($dispatcher, rentalOperatorAsset());
    $item = $reservation->items->sole();

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::Driver->value,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('operator_type');

    expect($reservation->operatorAssignments()->count())->toBe(0);
});

it('keeps rental operator assignment behind its exact permission', function (): void {
    $assignmentActor = User::factory()->create(['name' => 'Rental assignment actor']);
    $assignmentActor->givePermissionTo(PermissionName::RentalOperate->value);
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Rental crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $reservation = rentalOperatorReservation($assignmentActor, rentalOperatorAsset());
    $item = $reservation->items->sole();

    $this->actingAs($assignmentActor)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::CraneOperator->value,
        ])
        ->assertForbidden();
});

it('rejects assigning an operator with an overlapping active dispatch', function (): void {
    $dispatcher = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Busy crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $start = CarbonImmutable::now()->addDays(2)->startOfDay();
    $end = $start->addDay();
    $reservation = rentalOperatorReservation($dispatcher, rentalOperatorAsset(), RentalReservationStatus::Reserved, $start, $end);
    $item = $reservation->items->sole();

    $job = DispatchJob::query()->create([
        'reference' => 'DSP-BUSY-OP-1',
        'client' => 'Overlap Client',
        'title' => 'Active Overlapping Job',
        'site' => 'Site A',
        'scheduled_start' => $start->addHours(8),
        'scheduled_end' => $start->addHours(16),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'created_by' => $dispatcher->id,
        'version' => 1,
    ]);
    $job->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'response_status' => AssignmentResponse::Accepted,
        'assigned_by' => $dispatcher->id,
        'active_from' => $start->addHours(8),
    ]);

    $response = $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::CraneOperator->value,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('user_id');

    expect($response->json('errors.user_id.0'))->toBe('The operator is already assigned to an overlapping dispatch during this rental period.');
});

it('excludes self-linked, completed, cancelled, and rejected dispatch assignments and terminal rental assignments from overlap checks', function (): void {
    $dispatcher = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Available crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $start = CarbonImmutable::now()->addDays(2)->startOfDay();
    $end = $start->addDay();
    $reservation = rentalOperatorReservation($dispatcher, rentalOperatorAsset(), RentalReservationStatus::Reserved, $start, $end);
    $item = $reservation->items->sole();

    // Self-linked REN-DSP job
    $selfJob = DispatchJob::query()->create([
        'reference' => 'REN-DSP-'.$reservation->id,
        'source_type' => DispatchSourceType::RentalReservation->value,
        'source_id' => $reservation->id,
        'client' => 'Self Client',
        'title' => 'Self Delivery',
        'site' => 'Site Self',
        'scheduled_start' => $start->addHours(6),
        'scheduled_end' => $start->addHours(12),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'created_by' => $dispatcher->id,
        'version' => 1,
    ]);
    $reservation->update(['dispatch_job_id' => $selfJob->id]);
    $selfJob->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $dispatcher->id,
        'active_from' => $start->addHours(6),
    ]);

    // Completed and Cancelled overlapping jobs
    foreach ([DispatchStatus::Completed, DispatchStatus::Cancelled] as $idx => $status) {
        $terminalJob = DispatchJob::query()->create([
            'reference' => 'DSP-TERM-'.$idx,
            'client' => 'Terminal Client',
            'title' => 'Terminal Job '.$idx,
            'site' => 'Site T',
            'scheduled_start' => $start->addHours(8),
            'scheduled_end' => $start->addHours(14),
            'priority' => DispatchPriority::Routine,
            'status' => $status,
            'created_by' => $dispatcher->id,
            'version' => 1,
        ]);
        $terminalJob->personnelAssignments()->create([
            'user_id' => $operator->id,
            'assignment_type' => 'crane_operator',
            'assigned_by' => $dispatcher->id,
            'active_from' => $start->addHours(8),
        ]);
    }

    // Rejected assignment on an active job
    $rejectedJob = DispatchJob::query()->create([
        'reference' => 'DSP-REJ-1',
        'client' => 'Rejected Client',
        'title' => 'Rejected Job',
        'site' => 'Site R',
        'scheduled_start' => $start->addHours(8),
        'scheduled_end' => $start->addHours(14),
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Scheduled,
        'created_by' => $dispatcher->id,
        'version' => 1,
    ]);
    $rejectedJob->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'response_status' => AssignmentResponse::Rejected,
        'assigned_by' => $dispatcher->id,
        'active_from' => $start->addHours(8),
    ]);

    // Overlapping assignment on a Cancelled rental
    $cancelledRental = rentalOperatorReservation($dispatcher, rentalOperatorAsset(), RentalReservationStatus::Cancelled, $start, $end);
    RentalOperatorAssignment::query()->create([
        'rental_reservation_id' => $cancelledRental->id,
        'rental_reservation_item_id' => $cancelledRental->items->sole()->id,
        'user_id' => $operator->id,
        'operator_type' => RentalOperatorType::CraneOperator,
        'assigned_by' => $dispatcher->id,
        'active_from' => $start,
        'active_until' => $end->addDay(),
    ]);

    $this->actingAs($dispatcher)
        ->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
            'rental_reservation_item_id' => $item->id,
            'user_id' => $operator->id,
            'operator_type' => RentalOperatorType::CraneOperator->value,
        ])
        ->assertOk()
        ->assertJsonPath('data.user_id', $operator->id);
});

it('never asks about the crane type on a rental and keeps the fact in the history', function (string $certificate, bool $isMismatch): void {
    $manager = rentalOperatorUser(RoleName::OperationsManager, 'Rental dispatcher');
    $operator = rentalOperatorUser(RoleName::CraneOperator, 'Rental crane operator');
    rentalOperatorCredential($operator, RentalOperatorType::CraneOperator);
    $operator->personnelCredentials()->update(['credential_type' => $certificate]);
    $reservation = rentalOperatorReservation($manager, rentalOperatorAsset('tower_crane'));

    $response = $this->actingAs($manager)->postJson("/operations/rental-reservations/{$reservation->id}/operators", [
        'rental_reservation_item_id' => $reservation->items->sole()->id, 'user_id' => $operator->id, 'operator_type' => 'crane_operator',
    ])->assertOk();

    $after = AuditEvent::query()->where('action', 'rental_operator.assigned')->sole()->after;
    expect($response->getContent())->not->toContain('crane_type')
        ->and($after['crane_type_mismatch'] ?? null)->toBe($isMismatch
            ? ['certificate_names' => [$certificate], 'certificate_types' => ['mobile_cranes'], 'unit_crane_type' => 'tower_cranes']
            : null);
})->with([['Mobile crane', true], ['Tower crane', false], ['TESDA NC II', false]]);
