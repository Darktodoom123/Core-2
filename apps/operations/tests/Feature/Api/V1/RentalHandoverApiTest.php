<?php

use App\Modules\Dispatch\Enums\DispatchAttemptStatus;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\ViewModels\DispatchExecutionViewModel;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalHandoverEvidence;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Storage::fake('public');
    Storage::fake('private');
});

function createRentalTestEntities(): array
{
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['is_active' => true]);
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $operatorToken = $operator->createToken('Mobile Operator Token')->plainTextToken;

    $client = Client::query()->create([
        'code' => 'CLI-TEST-'.Str::random(4),
        'company_name' => 'First Balfour Construction',
        'status' => 'active',
    ]);

    $asset = OperationalAsset::query()->create([
        'code' => 'EQ-RENT-'.Str::random(4),
        'name' => '50T Tadano Crane',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);

    $reservation = RentalReservation::query()->create([
        'reference' => 'REN-TEST-'.Str::random(6),
        'client_id' => $client->id,
        'created_by' => $manager->id,
        'status' => RentalReservationStatus::Reserved,
        'start_date' => now()->toDateString(),
        'end_date' => now()->addDays(2)->toDateString(),
        'fulfillment_mode' => RentalFulfillmentMode::Delivery,
        'delivery_location' => 'Depot Bay 4',
        'total_cents' => 100000,
    ]);

    $job = DispatchJob::query()->create([
        'reference' => 'DISP-RENT-'.Str::random(6),
        'client' => $client->company_name,
        'title' => 'Rental Delivery Dispatch',
        'site' => 'Depot Bay 4',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Working,
        'version' => 1,
        'created_by' => $manager->id,
        'source_type' => DispatchSourceType::RentalReservation->value,
        'source_id' => $reservation->id,
    ]);

    $reservation->update(['dispatch_job_id' => $job->id]);

    $handoff = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'legacy_dispatch_job_id' => $job->id,
        'source_type' => DispatchSourceType::RentalReservation->value,
        'source_id' => $reservation->id,
        'source_reference' => $reservation->reference,
        'external_reference' => $reservation->reference,
        'status' => 'active',
    ]);

    $attempt = DispatchExecutionAttempt::query()->create([
        'workspace_key' => 'operations',
        'handoff_id' => $handoff->id,
        'attempt_number' => 1,
        'status' => DispatchAttemptStatus::Working,
        'version' => 1,
    ]);

    $job->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);

    return [
        'manager' => $manager,
        'operator' => $operator,
        'operatorToken' => $operatorToken,
        'reservation' => $reservation,
        'job' => $job,
        'attempt' => $attempt,
    ];
}

it('records rental checkout handover evidence, completes linked dispatch attempt, and satisfies idempotency', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation, 'job' => $job, 'attempt' => $attempt] = createRentalTestEntities();

    $commandId = (string) Str::uuid();
    $mockSignature = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    $mockPhoto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    $payload = [
        'handover_type' => 'checkout',
        'hour_meter' => 1420.5,
        'fuel_percent' => 95,
        'condition_assessment' => 'excellent',
        'condition_notes' => 'Zero safety defects observed. Ready for site operation.',
        'signee_name' => 'Engr. Antonio Santos',
        'signee_role' => 'Site Operations Engineer',
        'signature_base64' => $mockSignature,
        'photos' => [
            [
                'base64' => $mockPhoto,
                'label' => 'Front Boom Walkaround',
            ],
        ],
        'command_id' => $commandId,
    ];

    $response = $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $payload)
        ->assertCreated();

    expect($response->json('message'))->toBe('Rental handover evidence recorded successfully.')
        ->and($response->json('data.hour_meter'))->toBe(1420.5)
        ->and($response->json('data.fuel_percent'))->toBe(95)
        ->and($response->json('data.signee_name'))->toBe('Engr. Antonio Santos')
        ->and($response->json('data.handover_type'))->toBe('checkout');

    $evidence = RentalHandoverEvidence::query()->where('rental_reservation_id', $reservation->id)->sole();
    expect($evidence->hour_meter)->toEqual(1420.5)
        ->and($evidence->fuel_percent)->toBe(95)
        ->and($evidence->damage_noted)->toBeFalse()
        ->and($evidence->signature_path)->not->toBeNull()
        ->and(count($evidence->photos))->toBe(1);

    // Linked dispatch job and attempt progressed to completed
    expect($job->fresh()->status)->toBe(DispatchStatus::Completed)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Completed);

    // Rental reservation remains in Reserved status (managerial checkout action required)
    expect($reservation->fresh()->status)->toBe(RentalReservationStatus::Reserved);

    // Replaying same command_id idempotently returns identical response
    $replayResponse = $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $payload)
        ->assertCreated();

    expect($replayResponse->json('data.id'))->toBe($response->json('data.id'));

    // Submitting conflicting payload with same command_id is rejected with 422
    $conflictingPayload = array_merge($payload, ['hour_meter' => 9999.0]);
    $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $conflictingPayload)
        ->assertUnprocessable()
        ->assertJsonValidationErrors('command_id');
});

it('records return check-in evidence with damage details flagged', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    $reservation->update(['status' => RentalReservationStatus::CheckedOut]);

    $commandId = (string) Str::uuid();
    $payload = [
        'handover_type' => 'return',
        'hour_meter' => 1550.0,
        'fuel_percent' => 80,
        'condition_assessment' => 'fair',
        'condition_notes' => 'Returned after 48-hour rental.',
        'damage_noted' => true,
        'damage_notes' => 'Dent on rear right stabilizer outrigger pad.',
        'signee_name' => 'Engr. Rafael Mendoza',
        'signee_role' => 'Receiving Inspector',
        'command_id' => $commandId,
    ];

    $response = $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson("/api/v1/rentals/{$reservation->id}/return", $payload)
        ->assertCreated();

    expect($response->json('data.damage_noted'))->toBeTrue()
        ->and($response->json('data.damage_notes'))->toBe('Dent on rear right stabilizer outrigger pad.')
        ->and($response->json('data.handover_type'))->toBe('return');

    $evidence = RentalHandoverEvidence::query()->where('rental_reservation_id', $reservation->id)->sole();
    expect($evidence->damage_noted)->toBeTrue()
        ->and($evidence->damage_notes)->toBe('Dent on rear right stabilizer outrigger pad.');
});

it('rejects unauthenticated requests to rental handover endpoints', function (): void {
    ['reservation' => $reservation] = createRentalTestEntities();

    $this->postJson("/api/v1/rentals/{$reservation->id}/handover", ['hour_meter' => 10, 'fuel_percent' => 100, 'signee_name' => 'John'])
        ->assertUnauthorized();
});

it('rejects unauthorized users from submitting handover evidence', function (): void {
    ['reservation' => $reservation] = createRentalTestEntities();

    // Unauthorized user has no rental/dispatch permissions
    $unauthorizedUser = User::factory()->create(['is_active' => true]);
    $token = $unauthorizedUser->createToken('Unauthorized Token')->plainTextToken;

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'hour_meter' => 100.0,
            'fuel_percent' => 100,
            'signee_name' => 'Intruder',
        ])
        ->assertForbidden();
});

it('validates required fields on rental handover submission', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'hour_meter' => -5,
            'fuel_percent' => 150,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['hour_meter', 'fuel_percent', 'signee_name']);
});

it('fails validation with 422 on non-image attachment payloads without storing files to disk', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    $payload = [
        'handover_type' => 'checkout',
        'hour_meter' => 100.0,
        'fuel_percent' => 90,
        'signee_name' => 'Test Inspector',
        'signature_base64' => 'data:image/png;base64,'.base64_encode('plain text content that is not an image'),
        'photos' => [
            [
                'base64' => 'data:image/jpeg;base64,'.base64_encode('plain text content'),
                'label' => 'Fake Photo',
            ],
        ],
    ];

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $payload)
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['signature_base64', 'photos.0.base64']);

    expect(RentalHandoverEvidence::query()->where('rental_reservation_id', $reservation->id)->count())->toBe(0)
        ->and(Storage::disk('public')->allFiles('rental_evidence'))->toBeEmpty()
        ->and(Storage::disk('private')->allFiles('rental_evidence'))->toBeEmpty();
});

it('compensates and removes staged storage files if database transaction fails', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    RentalHandoverEvidence::saving(function (): void {
        throw new RuntimeException('Simulated database write failure during handover');
    });

    $validBase64Png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    $payload = [
        'handover_type' => 'checkout',
        'hour_meter' => 100.0,
        'fuel_percent' => 90,
        'signee_name' => 'Test Inspector',
        'signature_base64' => $validBase64Png,
        'photos' => [
            [
                'base64' => $validBase64Png,
                'label' => 'Valid Photo',
            ],
        ],
    ];

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $payload)
        ->assertStatus(500);

    expect(Storage::disk('public')->allFiles('rental_evidence'))->toBeEmpty();
});

it('binds evidence explicitly to selected job and asset when operator has multiple matching assignments', function (): void {
    ['operator' => $operator, 'operatorToken' => $token, 'reservation' => $reservationA, 'job' => $jobA, 'attempt' => $attemptA] = createRentalTestEntities();

    // Create a second active reservation, job, and attempt assigned to the same operator
    $manager = User::query()->where('email', '!=', $operator->email)->first();
    $client = Client::query()->first();

    $assetB = OperationalAsset::query()->create([
        'code' => 'EQ-RENT-'.Str::random(4),
        'name' => '80T Liebherr Crane',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);

    $reservationB = RentalReservation::query()->create([
        'reference' => 'REN-TEST-'.Str::random(6),
        'client_id' => $client->id,
        'created_by' => $manager->id,
        'status' => RentalReservationStatus::Reserved,
        'start_date' => now()->toDateString(),
        'end_date' => now()->addDays(3)->toDateString(),
        'fulfillment_mode' => RentalFulfillmentMode::Delivery,
        'delivery_location' => 'Port Area Pier 7',
        'total_cents' => 200000,
    ]);
    $reservationB->items()->create([
        'operational_asset_id' => $assetB->id,
        'quantity' => 1,
        'rate_cents' => 200,
        'line_total_cents' => 400,
    ]);

    $jobB = DispatchJob::query()->create([
        'reference' => 'DISP-RENT-'.Str::random(6),
        'client' => $client->company_name,
        'title' => 'Second Rental Delivery Dispatch',
        'site' => 'Port Area Pier 7',
        'priority' => DispatchPriority::Priority,
        'status' => DispatchStatus::Working,
        'version' => 1,
        'created_by' => $manager->id,
        'source_type' => DispatchSourceType::RentalReservation->value,
        'source_id' => $reservationB->id,
    ]);
    $reservationB->update(['dispatch_job_id' => $jobB->id]);

    $handoffB = DispatchHandoff::query()->create([
        'workspace_key' => 'operations',
        'legacy_dispatch_job_id' => $jobB->id,
        'source_type' => DispatchSourceType::RentalReservation->value,
        'source_id' => $reservationB->id,
        'source_reference' => $reservationB->reference,
        'external_reference' => $reservationB->reference,
        'status' => 'active',
    ]);

    $attemptB = DispatchExecutionAttempt::query()->create([
        'workspace_key' => 'operations',
        'handoff_id' => $handoffB->id,
        'attempt_number' => 1,
        'status' => DispatchAttemptStatus::Working,
        'version' => 1,
    ]);

    $jobB->personnelAssignments()->create([
        'user_id' => $operator->id,
        'assignment_type' => 'crane_operator',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);

    // Submit evidence explicitly selecting Job B and Asset B
    $commandId = (string) Str::uuid();
    $payload = [
        'handover_type' => 'checkout',
        'dispatch_job_id' => $jobB->id,
        'operational_asset_id' => $assetB->id,
        'hour_meter' => 840.0,
        'fuel_percent' => 100,
        'condition_assessment' => 'excellent',
        'signee_name' => 'Engr. Pier Supervisor',
        'command_id' => $commandId,
    ];

    $response = $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId)
        ->postJson("/api/v1/rentals/{$reservationB->id}/checkout", $payload)
        ->assertCreated();

    expect($response->json('data.dispatch_job_id'))->toBe($jobB->id)
        ->and($response->json('data.rental_reservation_id'))->toBe($reservationB->id)
        ->and($response->json('data.operational_asset_id'))->toBe($assetB->id);

    // Explicitly targeted Job B and Attempt B are completed
    expect($jobB->fresh()->status)->toBe(DispatchStatus::Completed)
        ->and($attemptB->fresh()->status)->toBe(DispatchAttemptStatus::Completed);

    // Job A and Attempt A remain untouched in Working status
    expect($jobA->fresh()->status)->toBe(DispatchStatus::Working)
        ->and($attemptA->fresh()->status)->toBe(DispatchAttemptStatus::Working);
});

it('rejects a dispatch job from another rental when the reservation has no linked job', function (): void {
    ['manager' => $manager, 'reservation' => $reservation, 'job' => $ownJob] = createRentalTestEntities();
    ['job' => $otherJob, 'attempt' => $otherAttempt] = createRentalTestEntities();
    $reservation->update(['dispatch_job_id' => null]);
    $token = $manager->createToken('test')->plainTextToken;

    $submit = fn (int $jobId) => $this->withToken($token)
        ->withHeader('X-Command-Id', $commandId = (string) Str::uuid())
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", [
            'dispatch_job_id' => $jobId,
            'hour_meter' => 100,
            'fuel_percent' => 50,
            'signee_name' => 'Maria Cruz',
            'command_id' => $commandId,
        ]);

    $submit($otherJob->id)->assertUnprocessable()->assertJsonValidationErrors('dispatch_job_id');

    expect(RentalHandoverEvidence::query()->count())->toBe(0)
        ->and($otherJob->refresh()->status)->toBe(DispatchStatus::Working)
        ->and($otherAttempt->refresh()->status)->toBe(DispatchAttemptStatus::Working);

    // A job raised for this very reservation is still accepted.
    $submit($ownJob->id)->assertCreated()->assertJsonPath('data.dispatch_job_id', $ownJob->id);
});

it('enforces assignment boundaries and rejects unassigned operators', function (): void {
    ['reservation' => $reservation] = createRentalTestEntities();

    // Create a different crane operator who is NOT assigned to this reservation or job
    $unassignedOperator = User::factory()->create(['is_active' => true]);
    $unassignedOperator->syncRoles([RoleName::CraneOperator->value]);
    $unassignedToken = $unassignedOperator->createToken('Unassigned Operator Token')->plainTextToken;

    $payload = [
        'handover_type' => 'checkout',
        'hour_meter' => 100.0,
        'fuel_percent' => 90,
        'signee_name' => 'Intruder',
    ];

    $this->withToken($unassignedToken)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $payload)
        ->assertForbidden();
});

it('does not complete dispatch attempt if attempt is not in working or arrived status', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation, 'job' => $job, 'attempt' => $attempt] = createRentalTestEntities();

    // Set job and attempt to Scheduled
    $job->update(['status' => DispatchStatus::Scheduled]);
    $attempt->update(['status' => DispatchAttemptStatus::Draft]);

    $payload = [
        'handover_type' => 'checkout',
        'hour_meter' => 1420.5,
        'fuel_percent' => 95,
        'signee_name' => 'Engr. Antonio Santos',
    ];

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", $payload)
        ->assertCreated();

    // Evidence is recorded, but job and attempt are NOT forced to Completed
    expect($job->fresh()->status)->toBe(DispatchStatus::Scheduled)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Draft)
        ->and($reservation->fresh()->status)->toBe(RentalReservationStatus::Reserved);
});

it('handles multi-asset rental reservation requiring explicit asset identification and completes dispatch attempt only when all assets are evidenced', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation, 'job' => $job, 'attempt' => $attempt] = createRentalTestEntities();

    $asset1 = OperationalAsset::query()->create([
        'code' => 'EQ-MULTI-1-'.Str::random(4),
        'name' => 'Excavator 20T',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);
    $asset2 = OperationalAsset::query()->create([
        'code' => 'EQ-MULTI-2-'.Str::random(4),
        'name' => 'Bulldozer D6',
        'kind' => 'equipment',
        'status' => AssetStatus::Available,
    ]);

    $reservation->items()->createMany([
        [
            'operational_asset_id' => $asset1->id,
            'quantity' => 1,
            'rate_cents' => 100,
            'line_total_cents' => 100,
        ],
        [
            'operational_asset_id' => $asset2->id,
            'quantity' => 1,
            'rate_cents' => 100,
            'line_total_cents' => 100,
        ],
    ]);

    // 1. Submitting without operational_asset_id when multi-asset rental is rejected with 422
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", [
            'handover_type' => 'checkout',
            'hour_meter' => 100.0,
            'fuel_percent' => 90,
            'signee_name' => 'Supervisor',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['operational_asset_id']);

    // 2. Submitting evidence for Asset 1 records evidence but does NOT complete dispatch attempt
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", [
            'handover_type' => 'checkout',
            'operational_asset_id' => $asset1->id,
            'hour_meter' => 100.0,
            'fuel_percent' => 90,
            'signee_name' => 'Supervisor',
        ])
        ->assertCreated();

    expect(RentalHandoverEvidence::query()->where('rental_reservation_id', $reservation->id)->count())->toBe(1)
        ->and($job->fresh()->status)->toBe(DispatchStatus::Working)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Working);

    // 3. Submitting evidence for Asset 2 completes all assets and therefore transitions attempt and job to Completed
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", [
            'handover_type' => 'checkout',
            'operational_asset_id' => $asset2->id,
            'hour_meter' => 250.0,
            'fuel_percent' => 85,
            'signee_name' => 'Supervisor',
        ])
        ->assertCreated();

    expect(RentalHandoverEvidence::query()->where('rental_reservation_id', $reservation->id)->count())->toBe(2)
        ->and($job->fresh()->status)->toBe(DispatchStatus::Completed)
        ->and($attempt->fresh()->status)->toBe(DispatchAttemptStatus::Completed);
});

it('rejects SVG payloads in signature and photos even when masqueraded as PNG', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    $svgMarkup = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'handover_type' => 'checkout',
            'hour_meter' => 100.0,
            'fuel_percent' => 90,
            'signee_name' => 'SVG Attacker',
            'signature_base64' => 'data:image/svg+xml;base64,'.base64_encode($svgMarkup),
            'photos' => [
                [
                    'base64' => 'data:application/svg+xml;base64,'.base64_encode($svgMarkup),
                    'label' => 'SVG App',
                ],
                [
                    'base64' => 'data:image/png;base64,'.base64_encode($svgMarkup),
                    'label' => 'Spoofed PNG',
                ],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['signature_base64', 'photos.0.base64', 'photos.1.base64']);

    expect(RentalHandoverEvidence::query()->count())->toBe(0)
        ->and(Storage::disk('private')->allFiles())->toBeEmpty()
        ->and(Storage::disk('public')->allFiles())->toBeEmpty();
});

it('rejects oversized decoded base64 payloads and client-supplied file paths', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    $validPng = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
    expect($validPng)->not->toBeFalse();

    config(['attachments.max_bytes' => 32]);

    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'handover_type' => 'checkout',
            'hour_meter' => 100.0,
            'fuel_percent' => 90,
            'signee_name' => 'Oversized Tester',
            'signature_base64' => 'data:image/png;base64,'.base64_encode($validPng),
            'photos' => [
                [
                    'base64' => 'data:image/png;base64,'.base64_encode($validPng),
                    'file_path' => '/etc/passwd',
                    'label' => 'Client Path',
                ],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['signature_base64', 'photos.0.base64', 'photos.0.file_path']);

    // Client-supplied file_path alone without base64 must also fail validation
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'handover_type' => 'checkout',
            'hour_meter' => 100.0,
            'fuel_percent' => 90,
            'signee_name' => 'Path Only Tester',
            'photos' => [
                [
                    'file_path' => 'rental_evidence/existing/secret.png',
                ],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['photos.0.base64', 'photos.0.file_path']);
});

it('stores handover evidence privately and serves files only to authorized users with nosniff', function (): void {
    ['manager' => $manager, 'operator' => $operator, 'operatorToken' => $token, 'reservation' => $reservation, 'job' => $job] = createRentalTestEntities();

    $pngBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    $submitResponse = $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'handover_type' => 'checkout',
            'hour_meter' => 510.5,
            'fuel_percent' => 88,
            'signee_name' => 'Authorized Inspector',
            'signature_base64' => $pngBase64,
            'photos' => [
                [
                    'base64' => $pngBase64,
                    'label' => 'Front Bumper',
                ],
            ],
        ])
        ->assertCreated();

    $evidence = RentalHandoverEvidence::query()->where('rental_reservation_id', $reservation->id)->sole();

    expect(Storage::disk('public')->allFiles())->toBeEmpty()
        ->and(Storage::disk('private')->exists((string) $evidence->signature_path))->toBeTrue()
        ->and(Storage::disk('private')->exists((string) $evidence->photos[0]['file_path']))->toBeTrue()
        ->and($evidence->photos[0])->not->toHaveKey('url')
        ->and($submitResponse->json('data.signature_url'))->toBe("/api/v1/rentals/handover-evidences/{$evidence->id}/signature")
        ->and($submitResponse->json('data.photos.0.url'))->toBe("/api/v1/rentals/handover-evidences/{$evidence->id}/photos/0");

    // BFF view model exposes web authorized routes instead of public storage URLs
    $bffData = DispatchExecutionViewModel::make($job->fresh(), $manager);
    expect($bffData['handoff_evidence']['signature_url'])->toBe("/operations/rental-handover-evidences/{$evidence->id}/signature")
        ->and($bffData['handoff_evidence']['photos'][0]['url'])->toBe("/operations/rental-handover-evidences/{$evidence->id}/photos/0");

    // Unauthenticated request blocked
    $this->flushHeaders();
    $this->app['auth']->forgetGuards();
    $this->getJson("/api/v1/rentals/handover-evidences/{$evidence->id}/signature")->assertUnauthorized();
    $this->get("/operations/rental-handover-evidences/{$evidence->id}/signature")->assertRedirect();

    // Unassigned operator blocked
    $unassignedOperator = User::factory()->create(['is_active' => true]);
    $unassignedOperator->syncRoles([RoleName::CraneOperator->value]);
    $unassignedToken = $unassignedOperator->createToken('Unassigned Token')->plainTextToken;

    $this->app['auth']->forgetGuards();
    $this->withToken($unassignedToken)
        ->getJson("/api/v1/rentals/handover-evidences/{$evidence->id}/signature")
        ->assertForbidden();
    $this->withToken($unassignedToken)
        ->getJson("/api/v1/rentals/handover-evidences/{$evidence->id}/photos/0")
        ->assertForbidden();

    // Assigned operator succeeds with X-Content-Type-Options: nosniff
    $this->app['auth']->forgetGuards();
    $sigResponse = $this->withToken($token)
        ->get("/api/v1/rentals/handover-evidences/{$evidence->id}/signature")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('Content-Type', 'image/png');

    expect($sigResponse->headers->get('Content-Disposition'))->toContain('inline');

    // Manager succeeds on web route too
    $this->flushHeaders();
    $this->app['auth']->forgetGuards();
    $this->actingAs($manager)
        ->get("/operations/rental-handover-evidences/{$evidence->id}/photos/0")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('Content-Type', 'image/png');

    // If a non-image (e.g. legacy SVG) exists on private disk, serve with Content-Disposition: attachment + nosniff
    $legacySvgPath = 'rental_evidence/legacy/legacy_sig.svg';
    Storage::disk('private')->put($legacySvgPath, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    $evidence->forceFill(['signature_path' => $legacySvgPath])->save();

    $legacyResponse = $this->actingAs($manager)
        ->get("/operations/rental-handover-evidences/{$evidence->id}/signature")
        ->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff');

    expect($legacyResponse->headers->get('Content-Disposition'))->toContain('attachment');
});

it('defaults missing handover_type to checkout on /handover and forces route handover_type on /checkout and /return', function (): void {
    ['operatorToken' => $token, 'reservation' => $reservation] = createRentalTestEntities();

    // Missing handover_type on /handover defaults to checkout on Reserved rental
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/handover", [
            'hour_meter' => 100.0,
            'fuel_percent' => 90,
            'signee_name' => 'Default Checkout Inspector',
        ])
        ->assertCreated()
        ->assertJsonPath('data.handover_type', 'checkout');

    // Mismatched handover_type: 'return' on /checkout forces 'checkout'
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/checkout", [
            'handover_type' => 'return',
            'hour_meter' => 110.0,
            'fuel_percent' => 88,
            'signee_name' => 'Forced Checkout Inspector',
        ])
        ->assertCreated()
        ->assertJsonPath('data.handover_type', 'checkout');

    // Mismatched handover_type: 'checkout' on /return forces 'return'
    $reservation->update(['status' => RentalReservationStatus::CheckedOut]);
    $this->withToken($token)
        ->postJson("/api/v1/rentals/{$reservation->id}/return", [
            'handover_type' => 'checkout',
            'hour_meter' => 140.0,
            'fuel_percent' => 70,
            'signee_name' => 'Forced Return Inspector',
        ])
        ->assertCreated()
        ->assertJsonPath('data.handover_type', 'return');
});
