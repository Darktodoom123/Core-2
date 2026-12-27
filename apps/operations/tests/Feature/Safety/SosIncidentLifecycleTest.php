<?php

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Actions\EscalateUnacknowledgedSosIncident;
use App\Platform\Safety\Actions\PruneSosIncidentCoordinates;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Events\SosIncidentChanged;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRecipient;
use App\Platform\Workspace\Support\ActiveSosIncidents;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config(['sos.enabled' => true]);
    Queue::fake();
});

function safetyUser(RoleName $role, string $name = 'Safety user'): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

/** @return array{job: DispatchJob, assignment: DispatchPersonnelAssignment} */
function safetyAssignment(User $worker, User $assignedBy, string $reference = 'SOS-DSP-001'): array
{
    $job = DispatchJob::query()->create([
        'reference' => $reference,
        'client' => 'Synthetic safety client',
        'title' => 'Synthetic safety dispatch',
        'site' => 'Synthetic safety site',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Accepted,
        'version' => 1,
        'created_by' => $assignedBy->id,
    ]);
    $assignment = DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id,
        'user_id' => $worker->id,
        'assignment_type' => 'driver',
        'response_status' => 'accepted',
        'assigned_by' => $assignedBy->id,
        'active_from' => now()->subMinute(),
    ]);

    return ['job' => $job, 'assignment' => $assignment];
}

function triggerSafety(User $worker, array $payload = [], ?string $token = null): TestResponse
{
    $token ??= $worker->createToken('Synthetic SOS device')->plainTextToken;
    $commandId = $payload['command_id'] ?? (string) Str::uuid();

    return test()->withToken($token)->withHeader('Idempotency-Key', $commandId)->postJson('/api/v1/sos-incidents', [
        'command_id' => $commandId,
        ...$payload,
    ]);
}

it('keeps SOS disabled unless explicitly enabled', function (): void {
    config(['sos.enabled' => false]);
    $worker = safetyUser(RoleName::CraneOperator);

    triggerSafety($worker)->assertStatus(503)->assertJsonPath('error', 'sos_disabled');
    expect(SosIncident::query()->count())->toBe(0);
});

it('accepts a field SOS without a dispatch and snapshots dispatcher and manager recipients', function (): void {
    $dispatcher = safetyUser(RoleName::OperationsManager, 'Synthetic dispatcher');
    $manager = safetyUser(RoleName::OperationsManager, 'Synthetic manager');
    $worker = safetyUser(RoleName::CraneOperator, 'Synthetic field worker');

    triggerSafety($worker, ['worker_note' => 'Synthetic test note'])
        ->assertCreated()
        ->assertJsonPath('data.status', 'active')
        ->assertJsonPath('data.dispatch', null);

    $incident = SosIncident::query()->sole();
    expect($incident->reporter_id)->toBe($worker->id)
        ->and((int) abs($incident->escalation_due_at->diffInSeconds($incident->received_at)))->toBe(180)
        ->and(SosIncidentRecipient::query()->where('sos_incident_id', $incident->id)->pluck('user_id')->all())
        ->toEqualCanonicalizing([$dispatcher->id, $manager->id]);
});

it('replays the same command and reuses a different command while an incident is unresolved', function (): void {
    $worker = safetyUser(RoleName::CraneOperator);
    $firstCommand = (string) Str::uuid();

    triggerSafety($worker, ['command_id' => $firstCommand])->assertCreated();
    triggerSafety($worker, ['command_id' => $firstCommand])->assertOk()->assertJsonPath('reused', true);
    triggerSafety($worker, ['command_id' => (string) Str::uuid()])->assertOk()
        ->assertJsonPath('reused_active_incident', true);

    expect(SosIncident::query()->where('reporter_id', $worker->id)->count())->toBe(1);
});

it('denies office roles even if the trigger permission is manually granted', function (): void {
    $administrator = safetyUser(RoleName::SystemAdministrator);
    $administrator->givePermissionTo(PermissionName::SosTrigger->value);

    triggerSafety($administrator)->assertForbidden();
});

it('tells the office which units are on the job when the phone named none', function (): void {
    $worker = safetyUser(RoleName::CraneOperator);
    $manager = safetyUser(RoleName::OperationsManager, 'Safety manager');
    $job = safetyAssignment($worker, $manager)['job'];
    foreach (['CRN-ON' => null, 'CRN-GONE' => now()->subMinute()] as $code => $until) {
        $asset = OperationalAsset::query()->create(['code' => $code, 'name' => "Crane {$code}", 'kind' => 'mobile_crane', 'status' => 'working']);
        DispatchAssetAssignment::query()->create([
            'dispatch_job_id' => $job->id,
            'operational_asset_id' => $asset->id,
            'assignment_type' => 'crane',
            'assigned_by' => $manager->id,
            'active_from' => now()->subHour(),
            'active_until' => $until,
        ]);
    }
    triggerSafety($worker, ['dispatch_job_id' => $job->id])->assertSuccessful();

    $incident = ActiveSosIncidents::for($manager)[0];

    expect($incident['asset'])->toBeNull()
        ->and(array_column($incident['dispatch']['units'], 'code'))->toBe(['CRN-ON']);
});

it('returns not found for a dispatch outside the worker assignment scope', function (): void {
    $worker = safetyUser(RoleName::CraneOperator);
    $otherWorker = safetyUser(RoleName::CraneOperator);
    $dispatcher = safetyUser(RoleName::OperationsManager);
    $assignment = safetyAssignment($otherWorker, $dispatcher);

    triggerSafety($worker, ['dispatch_job_id' => $assignment['job']->id])->assertNotFound();
    expect(SosIncident::query()->count())->toBe(0);
});

it('allows the worker to classify an active incident and attach only an assigned asset', function (): void {
    $dispatcher = safetyUser(RoleName::OperationsManager);
    $worker = safetyUser(RoleName::CraneOperator);
    $assignment = safetyAssignment($worker, $dispatcher, 'SOS-DSP-CLASSIFY');
    $assetId = DB::table('operational_assets')->insertGetId([
        'code' => 'SOS-ASSET-001', 'name' => 'Synthetic safety asset', 'kind' => 'vehicle', 'status' => 'available',
        'created_at' => now(), 'updated_at' => now(),
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $assignment['job']->id, 'operational_asset_id' => $assetId, 'assignment_type' => 'vehicle',
        'assigned_by' => $dispatcher->id, 'active_from' => now()->subMinute(),
    ]);

    $response = triggerSafety($worker, ['dispatch_job_id' => $assignment['job']->id]);
    $incident = SosIncident::query()->sole();

    test()->withToken($worker->tokens()->latest()->first()->token)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", [
        'category' => 'critical_asset_malfunction', 'operational_asset_id' => $assetId,
    ])->assertOk()->assertJsonPath('data.category', 'critical_asset_malfunction');

    expect($response->status())->toBe(201)->and($incident->fresh()->operational_asset_id)->toBe($assetId);
});

it('acknowledges without resolving, then requires a code and note to resolve', function (): void {
    $dispatcher = safetyUser(RoleName::OperationsManager);
    $worker = safetyUser(RoleName::CraneOperator);
    $incident = tap(triggerSafety($worker)->assertCreated(), fn () => null);
    $model = SosIncident::query()->sole();

    test()->actingAs($dispatcher)->postJson("/operations/sos-incidents/{$model->id}/acknowledge")
        ->assertOk()->assertJsonPath('data.status', 'acknowledged');
    expect($model->fresh()->status)->toBe(SosIncidentStatus::Acknowledged);

    test()->actingAs($dispatcher)->postJson("/operations/sos-incidents/{$model->id}/resolve", [
        'resolution_code' => 'worker_safe', 'resolution_notes' => 'Synthetic test closure note',
    ])->assertOk()->assertJsonPath('data.status', 'resolved');
    expect($model->fresh()->status)->toBe(SosIncidentStatus::Resolved);
});

it('escalates once at the server deadline and preserves the acknowledgement history', function (): void {
    $dispatcher = safetyUser(RoleName::OperationsManager);
    $worker = safetyUser(RoleName::CraneOperator);
    triggerSafety($worker)->assertCreated();
    $incident = SosIncident::query()->sole();
    $incident->update(['escalation_due_at' => now()->subSecond()]);

    app(EscalateUnacknowledgedSosIncident::class)->handle($incident->id);
    app(EscalateUnacknowledgedSosIncident::class)->handle($incident->id);

    expect($incident->fresh()->status)->toBe(SosIncidentStatus::Escalated)
        ->and($incident->fresh()->escalated_at)->not()->toBeNull();

    test()->actingAs($dispatcher)->postJson("/operations/sos-incidents/{$incident->id}/acknowledge")
        ->assertOk()->assertJsonPath('data.status', 'acknowledged');
    expect($incident->fresh()->escalated_at)->not()->toBeNull();
});

it('cancels rather than deletes a delivered false alarm', function (): void {
    $worker = safetyUser(RoleName::CraneOperator);
    triggerSafety($worker)->assertCreated();
    $incident = SosIncident::query()->sole();

    test()->withToken($worker->tokens()->latest()->first()->token)->postJson("/api/v1/sos-incidents/{$incident->id}/cancel", [
        'cancellation_reason' => 'Synthetic false alarm',
    ])->assertOk()->assertJsonPath('data.status', 'cancelled');

    expect(SosIncident::query()->whereKey($incident->id)->exists())->toBeTrue()
        ->and($incident->fresh()->cancellation_reason)->toBe('Synthetic false alarm');
});

it('prunes precise coordinates while retaining the incident record', function (): void {
    $worker = safetyUser(RoleName::CraneOperator);
    triggerSafety($worker, ['latitude' => 14.5995, 'longitude' => 120.9842, 'accuracy_metres' => 12])->assertCreated();
    $incident = SosIncident::query()->sole();
    $incident->update(['location_captured_at' => now()->subDays(31)]);

    app(PruneSosIncidentCoordinates::class)->handle();
    $incident->refresh();

    expect($incident->latitude)->toBeNull()
        ->and($incident->longitude)->toBeNull()
        ->and($incident->location_pruned_at)->not()->toBeNull()
        ->and(SosIncident::query()->whereKey($incident->id)->exists())->toBeTrue();
});

it('keeps company emergency contact phones encrypted and does not expose them in configuration output', function (): void {
    $admin = safetyUser(RoleName::SystemAdministrator);

    test()->actingAs($admin)->postJson('/operations/sos-configuration/contacts', [
        'name' => 'Synthetic escalation contact', 'role_label' => 'Synthetic duty officer',
        'phone_e164' => '+15550000001', 'escalation_order' => 1,
    ])->assertCreated();

    $contact = SosEmergencyContact::query()->sole();
    expect($contact->phone_e164)->toBe('+15550000001')
        ->and((string) $contact->getRawOriginal('phone_e164'))->not()->toContain('+15550000001');

    test()->actingAs($admin)->getJson('/operations/sos-configuration/contacts')
        ->assertOk()->assertJsonMissing(['phone_e164' => '+15550000001']);
});

it('assigns monotonic SOS-YYYY-NNNN references and preserves reference on idempotent replay', function (): void {
    $worker1 = safetyUser(RoleName::CraneOperator);
    $worker2 = safetyUser(RoleName::CraneOperator);
    $commandId = (string) Str::uuid();

    $first = triggerSafety($worker1, ['command_id' => $commandId])->assertCreated();
    $replay = triggerSafety($worker1, ['command_id' => $commandId])->assertOk();
    app('auth')->forgetGuards();
    $second = triggerSafety($worker2)->assertCreated();

    $year = now()->year;
    expect($first->json('data.reference'))->toBe(sprintf('SOS-%d-0001', $year))
        ->and($replay->json('data.reference'))->toBe($first->json('data.reference'))
        ->and($second->json('data.reference'))->toBe(sprintf('SOS-%d-0002', $year));
});

it('shares zero-phone active company emergency contacts with SOS viewers without exposing phone_e164 or phone_hash', function (): void {
    $manager = safetyUser(RoleName::OperationsManager);
    $admin = safetyUser(RoleName::SystemAdministrator);

    SosEmergencyContact::query()->create([
        'name' => 'Engr. Victor Santos',
        'role_label' => 'Safety Director',
        'phone_e164' => '+639171234567',
        'phone_hash' => hash_hmac('sha256', '+639171234567', (string) config('app.key')),
        'escalation_order' => 1,
        'is_active' => true,
    ]);
    SosEmergencyContact::query()->create([
        'name' => 'Inactive Contact',
        'role_label' => 'Former Supervisor',
        'phone_e164' => '+639179999999',
        'phone_hash' => hash_hmac('sha256', '+639179999999', (string) config('app.key')),
        'escalation_order' => 2,
        'is_active' => false,
    ]);

    foreach ([$manager, $admin] as $viewer) {
        $response = test()->actingAs($viewer)
            ->get('/?view=sos')
            ->assertOk();

        $page = $response->viewData('page');
        $contacts = $page['props']['sosEmergencyContacts'] ?? [];

        expect($contacts)->toHaveCount(1)
            ->and($contacts[0])->toMatchArray([
                'name' => 'Engr. Victor Santos',
                'role_label' => 'Safety Director',
                'escalation_order' => 1,
            ])
            ->and(array_keys($contacts[0]))->toEqual(['id', 'name', 'role_label', 'escalation_order'])
            ->and($response->getContent())->not()->toContain('+639171234567')
            ->and($response->getContent())->not()->toContain('phone_e164')
            ->and($response->getContent())->not()->toContain('phone_hash');
    }
});

it('returns deliberate call and SMS actions only for a validated configured number', function (): void {
    config([
        'sos.local_emergency_label' => 'Duty officer',
        'sos.local_emergency_number' => '+15550000002',
    ]);
    $worker = safetyUser(RoleName::CraneOperator);
    $token = $worker->createToken('Synthetic SOS configuration device')->plainTextToken;

    test()->withToken($token)->getJson('/api/v1/sos-configuration')
        ->assertOk()
        ->assertJsonPath('data.actions.0.kind', 'call')
        ->assertJsonPath('data.actions.0.uri', 'tel:+15550000002')
        ->assertJsonPath('data.actions.1.kind', 'sms')
        ->assertJsonPath('data.actions.1.uri', 'sms:+15550000002');
});

it('broadcasts SosIncidentChanged when incident location is updated', function (): void {
    Event::fake([SosIncidentChanged::class]);
    $worker = safetyUser(RoleName::CraneOperator);
    $token = $worker->createToken('Synthetic SOS device')->plainTextToken;
    triggerSafety($worker, [], $token)->assertCreated();
    $incident = SosIncident::query()->sole();

    test()->withToken($token)->patchJson("/api/v1/sos-incidents/{$incident->id}/location", [
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'accuracy_metres' => 10,
    ])->assertOk();

    expect((float) $incident->fresh()->latitude)->toBe(14.5995);

    Event::assertDispatched(SosIncidentChanged::class, function ($event) use ($incident) {
        return $event->incident->id === $incident->id && $event->action === 'location_updated';
    });
});

it('broadcasts SosIncidentChanged when incident is classified', function (): void {
    Event::fake([SosIncidentChanged::class]);
    $worker = safetyUser(RoleName::CraneOperator);
    $token = $worker->createToken('Synthetic SOS device')->plainTextToken;
    triggerSafety($worker, [], $token)->assertCreated();
    $incident = SosIncident::query()->sole();

    test()->withToken($token)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", [
        'category' => 'site_accident',
        'worker_note' => 'Scaffold collapse at sector 4',
    ])->assertOk()->assertJsonPath('data.category', 'site_accident');

    Event::assertDispatched(SosIncidentChanged::class, function ($event) use ($incident) {
        return $event->incident->id === $incident->id && $event->action === 'classified';
    });
});

it('lists deactivated company emergency contacts only when include_inactive is requested without exposing phones', function (): void {
    $admin = safetyUser(RoleName::SystemAdministrator);

    $active = SosEmergencyContact::factory()->create([
        'name' => 'Active Contact',
        'role_label' => 'Safety Lead',
        'phone_e164' => '+15550000010',
        'phone_hash' => hash_hmac('sha256', '+15550000010', (string) config('app.key')),
        'escalation_order' => 1,
        'is_active' => true,
    ]);
    $inactive = SosEmergencyContact::factory()->create([
        'name' => 'Archived Contact',
        'role_label' => 'Former Duty',
        'phone_e164' => '+15550000011',
        'phone_hash' => hash_hmac('sha256', '+15550000011', (string) config('app.key')),
        'escalation_order' => 2,
        'is_active' => false,
    ]);

    $defaultIds = collect(
        test()->actingAs($admin)
            ->getJson('/operations/sos-configuration/contacts')
            ->assertOk()
            ->assertJsonMissing(['phone_e164' => '+15550000010'])
            ->assertJsonMissing(['phone_e164' => '+15550000011'])
            ->json('data'),
    )->pluck('id')->all();

    expect($defaultIds)->toBe([$active->id]);

    $allIds = collect(
        test()->actingAs($admin)
            ->getJson('/operations/sos-configuration/contacts?include_inactive=1')
            ->assertOk()
            ->assertJsonMissing(['phone_e164' => '+15550000010'])
            ->assertJsonMissing(['phone_e164' => '+15550000011'])
            ->json('data'),
    )->pluck('id')->all();

    expect($allIds)->toBe([$active->id, $inactive->id]);
});

it('reorders company emergency contacts, writes an audit event, blocks non-admins, and omits phone numbers', function (): void {
    $admin = safetyUser(RoleName::SystemAdministrator);
    $manager = safetyUser(RoleName::OperationsManager);

    $first = SosEmergencyContact::factory()->create([
        'name' => 'First Contact',
        'role_label' => 'Duty Officer',
        'phone_e164' => '+15550000021',
        'phone_hash' => hash_hmac('sha256', '+15550000021', (string) config('app.key')),
        'escalation_order' => 1,
        'is_active' => true,
    ]);
    $second = SosEmergencyContact::factory()->create([
        'name' => 'Second Contact',
        'role_label' => 'Backup Officer',
        'phone_e164' => '+15550000022',
        'phone_hash' => hash_hmac('sha256', '+15550000022', (string) config('app.key')),
        'escalation_order' => 2,
        'is_active' => true,
    ]);

    test()->actingAs($manager)
        ->putJson('/operations/sos-configuration/contacts/reorder', [
            'contact_ids' => [$second->id, $first->id],
        ])
        ->assertForbidden();

    $response = test()->actingAs($admin)
        ->putJson('/operations/sos-configuration/contacts/reorder', [
            'contact_ids' => [$second->id, $first->id],
        ])
        ->assertOk()
        ->assertJsonMissing(['phone_e164' => '+15550000021'])
        ->assertJsonMissing(['phone_e164' => '+15550000022']);

    expect(collect($response->json('data'))->pluck('id')->all())->toBe([$second->id, $first->id])
        ->and($second->fresh()->escalation_order)->toBe(1)
        ->and($first->fresh()->escalation_order)->toBe(2);

    $auditCount = DB::table('audit_events')
        ->where('action', 'safety.sos_contacts_reordered')
        ->count();
    expect($auditCount)->toBe(1);
});

it('allows up to 5 minutes of forward device clock skew on device_activated_at and rejects beyond 5 minutes', function (): void {
    $worker = safetyUser(RoleName::CraneOperator, 'Clock skew worker');

    triggerSafety($worker, [
        'device_activated_at' => now()->addMinutes(6)->toIso8601String(),
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['device_activated_at']);

    triggerSafety($worker, [
        'device_activated_at' => now()->addMinutes(3)->toIso8601String(),
    ])->assertCreated();
});

it('allows updating worker_note on an active unclassified incident while preserving category and operational_asset_id', function (): void {
    Event::fake([SosIncidentChanged::class]);
    $dispatcher = safetyUser(RoleName::OperationsManager);
    $worker = safetyUser(RoleName::CraneOperator);
    $assignment = safetyAssignment($worker, $dispatcher, 'SOS-DSP-UNCLASSIFIED-NOTE');
    $assetId = DB::table('operational_assets')->insertGetId([
        'code' => 'SOS-ASSET-NOTE-001', 'name' => 'Synthetic crane asset', 'kind' => 'crane', 'status' => 'available',
        'created_at' => now(), 'updated_at' => now(),
    ]);
    DispatchAssetAssignment::query()->create([
        'dispatch_job_id' => $assignment['job']->id,
        'operational_asset_id' => $assetId,
        'assignment_type' => 'crane',
        'assigned_by' => $dispatcher->id,
        'active_from' => now()->subMinute(),
    ]);

    $token = $worker->createToken('Synthetic SOS note device')->plainTextToken;
    triggerSafety($worker, [
        'dispatch_job_id' => $assignment['job']->id,
        'operational_asset_id' => $assetId,
    ], $token)->assertCreated();

    $incident = SosIncident::query()->sole();
    expect($incident->category->value)->toBe('unclassified')
        ->and($incident->operational_asset_id)->toBe($assetId);

    test()->withToken($token)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", [
        'category' => 'unclassified',
        'worker_note' => 'Hazard near east outrigger pad',
    ])->assertOk()
        ->assertJsonPath('data.category', 'unclassified')
        ->assertJsonPath('data.worker_note', 'Hazard near east outrigger pad')
        ->assertJsonPath('data.asset.id', $assetId);

    $incident->refresh();
    expect($incident->category->value)->toBe('unclassified')
        ->and($incident->operational_asset_id)->toBe($assetId)
        ->and($incident->worker_note)->toBe('Hazard near east outrigger pad');

    Event::assertDispatched(SosIncidentChanged::class, function (SosIncidentChanged $event) use ($incident): bool {
        return $event->incident->id === $incident->id && $event->action === 'classified';
    });

    expect(DB::table('audit_events')->where('action', 'safety.sos_classified')->where('subject_id', $incident->id)->count())->toBe(1);
});

it('rejects downgrading an already-classified incident back to unclassified and rejects blank worker_note', function (): void {
    $worker = safetyUser(RoleName::CraneOperator);
    $token = $worker->createToken('Synthetic SOS validation device')->plainTextToken;
    triggerSafety($worker, [], $token)->assertCreated();
    $incident = SosIncident::query()->sole();

    test()->withToken($token)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", [
        'category' => 'unclassified',
        'worker_note' => '   ',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['worker_note']);

    test()->withToken($token)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", [
        'category' => 'site_accident',
        'worker_note' => 'Initial classification',
    ])->assertOk()
        ->assertJsonPath('data.category', 'site_accident');

    test()->withToken($token)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", [
        'category' => 'unclassified',
        'worker_note' => 'Trying to downgrade',
    ])->assertUnprocessable()
        ->assertJsonValidationErrors(['category']);

    expect($incident->fresh()->category->value)->toBe('site_accident');
});
