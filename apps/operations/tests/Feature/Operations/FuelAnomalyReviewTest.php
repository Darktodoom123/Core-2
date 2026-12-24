<?php

use App\Modules\Fuel\Http\Resources\V1\FuelRequestResource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('reviews a fuel anomaly, preserves immutable anomaly flags, removes it from active anomalies, and enforces BR-FUL-014', function (): void {
    $verifier = User::factory()->create(['name' => 'Fuel Verifier']);
    $verifier->syncRoles([RoleName::OperationsManager->value]);

    $operator = User::factory()->create(['name' => 'Fuel Operator']);
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $request = FuelRequest::query()->create([
        'reference' => 'FUEL-ANOM-01',
        'requester_id' => $operator->id,
        'status' => 'logged',
        'fuel_type' => 'diesel',
        'quantity_litres' => 100,
        'purpose' => 'Site generator refill',
    ]);

    $log = FuelLog::query()->create([
        'fuel_request_id' => $request->id,
        'recorded_by' => $operator->id,
        'quantity_litres' => 145,
        'is_anomaly' => true,
        'anomaly_reason' => 'Exceeded baseline by 45%.',
        'recorded_at' => now(),
    ]);

    // Self-actor (requester/recorder) cannot review own anomaly
    $this->actingAs($operator)
        ->postJson("/operations/fuel-logs/{$log->id}/anomaly-review", ['note' => 'Self review'])
        ->assertForbidden();

    // Verifier who recorded the log is also blocked by BR-FUL-014
    $selfRecorder = User::factory()->create(['name' => 'Self Recorder Manager']);
    $selfRecorder->syncRoles([RoleName::OperationsManager->value]);
    $selfRequest = FuelRequest::query()->create([
        'reference' => 'FUEL-ANOM-02',
        'requester_id' => $operator->id,
        'submitted_by' => $selfRecorder->id,
        'status' => 'logged',
        'fuel_type' => 'diesel',
        'quantity_litres' => 80,
        'purpose' => 'Proxy submit test',
    ]);
    $selfLog = FuelLog::query()->create([
        'fuel_request_id' => $selfRequest->id,
        'recorded_by' => $operator->id,
        'quantity_litres' => 120,
        'is_anomaly' => true,
        'anomaly_reason' => 'High variance',
        'recorded_at' => now(),
    ]);
    $this->actingAs($selfRecorder)
        ->postJson("/operations/fuel-logs/{$selfLog->id}/anomaly-review", ['note' => 'Submitter self-review'])
        ->assertForbidden();

    // Active queue includes both anomalies before review
    $query = app(WorkspaceFuelRequestsQuery::class);
    expect($query->counts($verifier)['anomalies'])->toBe(2)
        ->and($query->paginate($verifier, ['status' => 'anomalies'])->total())->toBe(2);

    // Review first anomaly
    $this->actingAs($verifier)
        ->post("/operations/fuel-logs/{$log->id}/anomaly-review", ['note' => 'Verified extra idle run time due to grid outage.'])
        ->assertRedirect()
        ->assertSessionHas('flash.tone', 'success');

    $log->refresh();
    expect($log->is_anomaly)->toBeTrue()
        ->and($log->anomaly_reason)->toBe('Exceeded baseline by 45%.')
        ->and($log->anomaly_reviewed_by)->toBe($verifier->id)
        ->and($log->anomaly_reviewed_at)->not->toBeNull()
        ->and($log->anomaly_review_note)->toBe('Verified extra idle run time due to grid outage.')
        ->and($log->requiresAnomalyReview())->toBeFalse();

    $this->assertDatabaseHas('audit_events', [
        'action' => 'fuel.anomaly_reviewed',
        'actor_id' => $verifier->id,
        'subject_id' => (string) $log->id,
    ]);

    // Second review rejected
    $this->actingAs($verifier)
        ->postJson("/operations/fuel-logs/{$log->id}/anomaly-review", ['note' => 'Duplicate review'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('anomaly');

    // Reviewed anomaly leaves active anomalies queue and count
    expect($query->counts($verifier)['anomalies'])->toBe(1)
        ->and($query->paginate($verifier, ['status' => 'anomalies'])->total())->toBe(1);

    // ViewModel and API Resource serialize all anomaly review fields
    $hydrated = $request->fresh(['requester', 'logs.recorder', 'logs.anomalyReviewer', 'logs.attachments']);
    $vmLog = FuelWorkspaceViewModel::single($hydrated)['logs'][0];
    expect($vmLog['requires_anomaly_review'])->toBeFalse()
        ->and($vmLog['anomaly_review_note'])->toBe('Verified extra idle run time due to grid outage.')
        ->and($vmLog['anomaly_reviewed_by'])->toBe(['id' => $verifier->id, 'name' => 'Fuel Verifier'])
        ->and($vmLog['anomaly_reviewed_at'])->not->toBeNull();

    $httpRequest = Request::create('/api/v1/fuel-requests');
    $httpRequest->setUserResolver(fn () => $verifier);
    $resourceLog = (new FuelRequestResource($hydrated))->toArray($httpRequest)['logs'][0];
    expect($resourceLog['requires_anomaly_review'])->toBeFalse()
        ->and($resourceLog['anomaly_review_note'])->toBe('Verified extra idle run time due to grid outage.')
        ->and($resourceLog['anomaly_reviewed_by'])->toBe(['id' => $verifier->id, 'name' => 'Fuel Verifier'])
        ->and($resourceLog['anomaly_reviewed_at'])->not->toBeNull();
});
