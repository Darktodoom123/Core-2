<?php

use App\Modules\Dispatch\Models\Client;
use App\Modules\Rental\Enums\RentalOperatorType;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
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
