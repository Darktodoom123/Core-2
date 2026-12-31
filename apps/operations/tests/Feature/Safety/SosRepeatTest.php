<?php

declare(strict_types=1);

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Jobs\SendPushNotificationJob;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Safety\Actions\AcknowledgeSosIncident;
use App\Platform\Safety\Actions\CancelSosIncident;
use App\Platform\Safety\Actions\EscalateUnacknowledgedSosIncident;
use App\Platform\Safety\Actions\PruneSosIncidentCoordinates;
use App\Platform\Safety\Actions\ResolveSosIncident;
use App\Platform\Safety\Contracts\SosResponderDelivery;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Events\SosIncidentChanged;
use App\Platform\Safety\Jobs\DeliverSosEscalationJob;
use App\Platform\Safety\Jobs\DeliverSosRepeatAlertJob;
use App\Platform\Safety\Jobs\DeliverSosResponderNotificationsJob;
use App\Platform\Safety\Jobs\EscalateSosIncidentJob;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Platform\Safety\Services\WebhookSosEscalationDelivery;
use App\Platform\Workspace\Support\ActiveSosIncidents;
use App\Platform\Workspace\Support\WorkspaceRecordData;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config(['sos.enabled' => true, 'queue.default' => 'database']);
    Queue::fake();
    $this->travelTo(now()->startOfSecond());
    $this->manager = repeatUser(RoleName::OperationsManager, 'Mara Manager');
    $this->worker = repeatUser(RoleName::CraneOperator, 'Omar Operator');
    $this->phone = ['Authorization' => 'Bearer '.$this->worker->createToken('Phone')->plainTextToken];
});

function repeatUser(RoleName $role, string $name): User
{
    $user = User::factory()->create(['name' => $name, 'is_active' => true]);
    $user->syncRoles([$role->value]);

    return $user;
}

function repeatJob(User $worker, User $manager, string $reference): DispatchJob
{
    $job = DispatchJob::query()->create([
        'reference' => $reference, 'client' => 'Client', 'title' => 'Lift '.$reference, 'site' => 'Site '.$reference,
        'priority' => DispatchPriority::Routine, 'status' => DispatchStatus::Accepted, 'version' => 1, 'created_by' => $manager->id,
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $job->id, 'user_id' => $worker->id, 'assignment_type' => 'driver',
        'response_status' => 'accepted', 'assigned_by' => $manager->id, 'active_from' => now()->subMinute(),
    ]);

    return $job;
}

/** @param array<string, mixed> $payload */
function pressSos(object $test, array $payload = []): TestResponse
{
    return $test->withHeaders($test->phone)->postJson('/api/v1/sos-incidents', [
        'command_id' => (string) Str::uuid(),
        'device_activated_at' => now()->toIso8601String(),
        ...$payload,
    ]);
}

/** The queue worker has told the responders about the first press. */
function deliverFirstAlert(): void
{
    (new DeliverSosResponderNotificationsJob(SosIncident::query()->sole()->id))->handle(app(SosResponderDelivery::class));
}

function deliverRepeatAlert(): void
{
    (new DeliverSosRepeatAlertJob((int) SosIncidentRepeat::query()->max('id')))->handle(app(SosResponderDelivery::class));
}

it('saves, audits and announces another press while the first is active, and keeps its deadline', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    $deadline = SosIncident::query()->sole()->escalation_due_at;
    Event::fake([SosIncidentChanged::class]);
    $this->travel(70)->seconds();
    $command = (string) Str::uuid();

    pressSos($this, ['command_id' => $command])->assertOk()
        ->assertJsonPath('reused', true)
        ->assertJsonPath('reused_active_incident', true)
        ->assertJsonPath('data.status', 'active');

    $incident = SosIncident::query()->sole();
    $repeat = SosIncidentRepeat::query()->sole();
    $audit = AuditEvent::query()->where('action', 'safety.sos_repeated')->sole();
    expect($incident->status)->toBe(SosIncidentStatus::Active)
        ->and($incident->escalation_due_at->equalTo($deadline))->toBeTrue()
        ->and($repeat->sos_incident_id)->toBe($incident->id)
        ->and($repeat->command_id)->toBe($command)
        ->and($repeat->received_at->equalTo(now()))->toBeTrue()
        ->and($audit->actor_id)->toBe($this->worker->id)
        ->and($audit->after)->toMatchArray(['command_id' => $command, 'responders_alerted' => true]);
    Queue::assertPushedOn('emergency', DeliverSosRepeatAlertJob::class, fn ($job): bool => $job->repeatId === $repeat->id);
    Queue::assertPushed(EscalateSosIncidentJob::class, 1);
    Event::assertDispatched(SosIncidentChanged::class, fn ($event): bool => $event->action === 'repeated' && $event->incident->id === $incident->id);
});

it('keeps an escalated incident escalated and alerts the responders, not the contacts, again', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    $this->travel(181)->seconds();
    app(EscalateUnacknowledgedSosIncident::class)->handle(SosIncident::query()->sole()->id);
    $before = SosIncident::query()->sole();

    pressSos($this)->assertOk()->assertJsonPath('data.status', 'escalated');

    $incident = $before->fresh();
    expect($incident->status)->toBe(SosIncidentStatus::Escalated)
        ->and($incident->escalated_at->equalTo($before->escalated_at))->toBeTrue()
        ->and($incident->escalation_due_at->equalTo($before->escalation_due_at))->toBeTrue();
    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 1);
    Queue::assertPushed(DeliverSosEscalationJob::class, 1);
});

it('makes an acknowledged incident active again with a new deadline that escalates', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    $this->travel(20)->seconds();
    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    $acknowledgedAt = now()->toIso8601String();
    $this->travel(10)->seconds();

    pressSos($this)->assertOk()->assertJsonPath('data.status', 'active')->assertJsonPath('data.acknowledged_at', null);

    $incident = SosIncident::query()->sole();
    $audit = AuditEvent::query()->where('action', 'safety.sos_repeated')->sole();
    expect($incident->escalation_due_at->equalTo(now()->addSeconds(180)))->toBeTrue()
        ->and($incident->acknowledged_by)->toBeNull()
        ->and($incident->acknowledged_at)->toBeNull()
        ->and($incident->escalated_at)->toBeNull()
        ->and($audit->before)->toMatchArray(['status' => 'acknowledged', 'acknowledged_by' => $this->manager->id, 'acknowledged_at' => $acknowledgedAt])
        ->and($audit->after)->toMatchArray(['status' => 'active', 'responders_alerted' => true]);
    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 1);
    Queue::assertPushed(EscalateSosIncidentJob::class, fn ($job): bool => $job->delay !== null && $incident->escalation_due_at->equalTo($job->delay));

    expect(fn () => app(ResolveSosIncident::class)->handle($this->manager, $incident, SosResolutionCode::WorkerSafe, 'Old answer.'))
        ->toThrow(ValidationException::class);

    $this->travel(181)->seconds();
    expect(app(EscalateUnacknowledgedSosIncident::class)->handle($incident->id)->status)->toBe(SosIncidentStatus::Escalated);
});

it('escalates a reopened incident at once when nobody can respond any more', function (): void {
    pressSos($this)->assertCreated();
    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    $this->manager->forceFill(['is_active' => false])->save();

    pressSos($this)->assertOk()->assertJsonPath('data.status', 'escalated');

    expect(AuditEvent::query()->where('action', 'safety.sos_escalated')->count())->toBe(1);
    Queue::assertPushed(DeliverSosEscalationJob::class, 1);
});

it('adds a manager who joined since the first press to the responders', function (): void {
    pressSos($this)->assertCreated();
    $newManager = repeatUser(RoleName::OperationsManager, 'Nina New');

    pressSos($this)->assertOk();
    deliverRepeatAlert();

    expect(SosIncident::query()->sole()->recipients()->pluck('user_id')->all())->toEqualCanonicalizing([$this->manager->id, $newManager->id])
        ->and(Notification::query()->where('notifiable_id', $newManager->id)->count())->toBe(1);
});

it('does nothing when the same press is sent again, also after the incident is closed', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    $this->travel(70)->seconds();
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command])->assertOk();
    deliverRepeatAlert();
    Event::fake([SosIncidentChanged::class]);

    pressSos($this, ['command_id' => $command])->assertOk()->assertJsonPath('reused_active_incident', true);

    $incident = SosIncident::query()->sole();
    app(AcknowledgeSosIncident::class)->handle($this->manager, $incident);
    app(ResolveSosIncident::class)->handle($this->manager, $incident, SosResolutionCode::WorkerSafe, 'Safe.', 1);
    pressSos($this, ['command_id' => $command])->assertOk()
        ->assertJsonPath('data.id', $incident->id)
        ->assertJsonPath('data.status', 'resolved')
        ->assertJsonPath('reused_active_incident', false);

    expect(SosIncident::query()->count())->toBe(1)
        ->and(SosIncidentRepeat::query()->count())->toBe(1)
        ->and(AuditEvent::query()->where('action', 'safety.sos_repeated')->count())->toBe(1);
    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 1);
    Event::assertNotDispatched(SosIncidentChanged::class, fn ($event): bool => $event->action === 'repeated');
});

it('hides a repeat from another operator who sends its command id', function (): void {
    pressSos($this)->assertCreated();
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command])->assertOk();
    $other = repeatUser(RoleName::CraneOperator, 'Other Operator');
    app('auth')->forgetGuards();
    $this->phone = ['Authorization' => 'Bearer '.$other->createToken('Phone')->plainTextToken];

    pressSos($this, ['command_id' => $command])->assertNotFound();
});

it('saves every press but alerts responders at most once a minute, unless it reopens the incident', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();

    $this->travel(30)->seconds();
    pressSos($this)->assertOk();
    Queue::assertNotPushed(DeliverSosRepeatAlertJob::class);
    $this->travel(31)->seconds();
    pressSos($this)->assertOk();
    deliverRepeatAlert();
    $this->travel(59)->seconds();
    pressSos($this)->assertOk();
    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 1);

    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    pressSos($this)->assertOk();

    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 2);
    expect(SosIncidentRepeat::query()->count())->toBe(4)
        ->and(SosIncidentRepeat::query()->orderBy('id')->pluck('alerts_responders')->all())->toBe([false, true, false, true]);
});

it('alerts at once when no responder has been told about the first press yet', function (): void {
    pressSos($this)->assertCreated();
    pressSos($this)->assertOk();

    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 1);
});

it('sets the notification unread again and pushes once for each repeat', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    Notification::query()->sole()->update(['status' => 'read', 'read_at' => now()]);
    $keys = array_keys(Notification::query()->sole()->data);
    $this->travel(70)->seconds();
    pressSos($this)->assertOk();

    deliverRepeatAlert();
    deliverRepeatAlert();

    $notification = Notification::query()->sole();
    $repeat = SosIncidentRepeat::query()->sole();
    expect($notification->status)->toBe('unread')
        ->and($notification->read_at)->toBeNull()
        ->and($notification->created_at->equalTo(now()))->toBeTrue()
        ->and(array_keys($notification->data))->toBe($keys)
        ->and($repeat->alerted_at)->not->toBeNull();
    Queue::assertPushed(SendPushNotificationJob::class, 2);
    Queue::assertPushedOn('emergency', SendPushNotificationJob::class, fn ($job): bool => str_ends_with((string) $job->deduplicationKey, $repeat->command_id)
        && $job->payload->data['event'] === 'safety.sos_received' && $job->recipient->is($this->manager));
});

it('does not alert for a repeat on an incident that closed before the job ran', function (): void {
    pressSos($this)->assertCreated();
    pressSos($this)->assertOk();
    app(CancelSosIncident::class)->handle($this->manager, SosIncident::query()->sole(), 'Checked by phone.', 1);

    deliverRepeatAlert();

    Queue::assertNotPushed(SendPushNotificationJob::class);
});

it('never lets the reporter cancel an incident that was pressed again, while a manager can', function (SosIncidentStatus $status): void {
    pressSos($this)->assertCreated();
    pressSos($this)->assertOk();
    $incident = SosIncident::query()->sole();
    $incident->update(['status' => $status]);

    $this->withHeaders($this->phone)->postJson("/api/v1/sos-incidents/{$incident->id}/cancel", ['cancellation_reason' => 'False alarm.'])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'SOS was pressed more than once, so the alert is still active. Tell your manager if it was a false alarm.');
    expect($incident->fresh()->status)->toBe($status);

    expect(app(CancelSosIncident::class)->handle($this->manager, $incident, 'Checked by phone.', 1)->status)->toBe(SosIncidentStatus::Cancelled);
})->with([SosIncidentStatus::Active, SosIncidentStatus::Escalated, SosIncidentStatus::Acknowledged]);

it('saves a repeat with an unknown job or unit empty instead of refusing it', function (): void {
    pressSos($this)->assertCreated();
    $foreign = repeatJob(repeatUser(RoleName::CraneOperator, 'Someone Else'), $this->manager, 'DSP-FOREIGN');
    $own = repeatJob($this->worker, $this->manager, 'DSP-OWN');

    pressSos($this, ['dispatch_job_id' => $foreign->id])->assertOk();
    pressSos($this, ['dispatch_job_id' => $own->id, 'operational_asset_id' => 999999])->assertOk();

    expect(SosIncidentRepeat::query()->orderBy('id')->pluck('dispatch_job_id')->all())->toBe([null, $own->id])
        ->and(SosIncidentRepeat::query()->whereNotNull('operational_asset_id')->count())->toBe(0);
});

it('keeps the first details, and shows the office the newest position, job and reason', function (): void {
    $first = repeatJob($this->worker, $this->manager, 'DSP-FIRST');
    $second = repeatJob($this->worker, $this->manager, 'DSP-SECOND');
    pressSos($this, ['dispatch_job_id' => $first->id, 'category' => 'site_accident', 'worker_note' => 'First note', 'latitude' => 14.5, 'longitude' => 121.0, 'accuracy_metres' => 9])->assertCreated();
    $firstPress = now()->toIso8601String();
    $this->travel(90)->seconds();
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command, 'dispatch_job_id' => $second->id, 'category' => 'vehicular_accident', 'worker_note' => 'Second note', 'latitude' => 14.6, 'longitude' => 121.1, 'accuracy_metres' => 5])
        ->assertOk()->assertJsonPath('data.worker_note', 'First note');
    $secondPress = now()->toIso8601String();
    $this->travel(5)->seconds();
    pressSos($this)->assertOk();

    $incident = SosIncident::query()->sole();
    expect((float) $incident->latitude)->toBe(14.5)
        ->and($incident->category->value)->toBe('site_accident')
        ->and($incident->dispatch_job_id)->toBe($first->id);

    $shown = ActiveSosIncidents::for($this->manager)[0];
    expect($shown['location']['latitude'])->toBe(14.6)
        ->and($shown['location']['captured_at'])->toBe($secondPress)
        ->and($shown['dispatch']['reference'])->toBe('DSP-SECOND')
        ->and($shown['category']['value'])->toBe('vehicular_accident')
        ->and($shown['last_repeat_at'])->toBe(now()->toIso8601String())
        ->and($shown['repeat_count'])->toBe(2)
        ->and($shown['presses'])->toHaveCount(3)
        ->and($shown['presses'][0])->toMatchArray(['at' => $firstPress, 'note' => 'First note', 'dispatch_reference' => 'DSP-FIRST'])
        ->and($shown['presses'][1])->toMatchArray(['at' => $secondPress, 'note' => 'Second note', 'dispatch_reference' => 'DSP-SECOND']);

    $audit = AuditEvent::query()->where('action', 'safety.sos_repeated')->get()->toJson();
    expect($audit)->not->toContain('Second note')->not->toContain('14.6')->not->toContain('121.1')->toContain($command);
});

it('shows details the operator adds after a repeat', function (): void {
    pressSos($this, ['category' => 'site_accident'])->assertCreated();
    pressSos($this, ['category' => 'vehicular_accident'])->assertOk();
    $incident = SosIncident::query()->sole();

    $this->withHeaders($this->phone)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", ['category' => 'other_immediate_danger', 'worker_note' => 'Gas'])->assertOk();

    expect(ActiveSosIncidents::for($this->manager)[0]['category']['value'])->toBe('other_immediate_danger');
});

it('answers the phone with the same fields for a repeat as for a retry', function (): void {
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command])->assertCreated();
    $retry = pressSos($this, ['command_id' => $command])->assertOk();
    $repeat = pressSos($this)->assertOk();

    expect(array_keys($repeat->json()))->toBe(array_keys($retry->json()))
        ->and(array_keys($repeat->json('data')))->toBe(array_keys($retry->json('data')));
});

it('clears the position of a repeat after the retention window and audits it', function (): void {
    pressSos($this)->assertCreated();
    pressSos($this, ['latitude' => 14.6, 'longitude' => 121.1, 'accuracy_metres' => 5])->assertOk();
    $this->travel(31)->days();

    app(PruneSosIncidentCoordinates::class)->handle();

    $repeat = SosIncidentRepeat::query()->sole();
    expect($repeat->latitude)->toBeNull()
        ->and($repeat->longitude)->toBeNull()
        ->and($repeat->accuracy_metres)->toBeNull()
        ->and($repeat->location_pruned_at)->not->toBeNull()
        ->and(AuditEvent::query()->where('action', 'safety.sos_coordinates_pruned')->count())->toBe(1);
});

it('queues the alert again when a retry finds that no responder was ever told', function (): void {
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command])->assertCreated();
    pressSos($this, ['command_id' => $command])->assertOk();
    Queue::assertPushed(DeliverSosResponderNotificationsJob::class, 2);

    deliverFirstAlert();
    pressSos($this, ['command_id' => $command])->assertOk();
    Queue::assertPushed(DeliverSosResponderNotificationsJob::class, 2);

    $this->travel(70)->seconds();
    $repeat = (string) Str::uuid();
    pressSos($this, ['command_id' => $repeat])->assertOk();
    pressSos($this, ['command_id' => $repeat])->assertOk();
    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 2);
    deliverRepeatAlert();
    pressSos($this, ['command_id' => $repeat])->assertOk();
    Queue::assertPushed(DeliverSosRepeatAlertJob::class, 2);
    expect(SosIncidentRepeat::query()->count())->toBe(1);
});

it('queues the escalation again when a retry finds an incident without any responder', function (): void {
    $this->manager->forceFill(['is_active' => false])->save();
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command])->assertCreated();
    pressSos($this, ['command_id' => $command])->assertOk();

    Queue::assertPushed(DeliverSosEscalationJob::class, 2);
});

/** @param array<string, mixed> $payload */
function closeOnWeb(object $test, string $action, array $payload): TestResponse
{
    app('auth')->forgetGuards();

    return $test->flushHeaders()->actingAs($test->manager)
        ->postJson('/operations/sos-incidents/'.SosIncident::query()->sole()->id.'/'.$action, [
            ...($action === 'cancel' ? ['cancellation_reason' => 'Pocket press.'] : ['resolution_code' => 'worker_safe', 'resolution_notes' => 'Safe.']),
            ...$payload,
        ]);
}

function dropRepeatsTable(): void
{
    Schema::drop('sos_incident_repeats');
}

it('refuses to close an incident on the web when SOS was pressed again after the dialog was opened', function (string $action, SosIncidentStatus $status): void {
    $this->travelTo(now()->setTimezone('Asia/Manila')->setTime(16, 38));
    pressSos($this)->assertCreated();
    pressSos($this)->assertOk();
    $this->travel(2)->minutes();
    pressSos($this)->assertOk();
    SosIncident::query()->sole()->update(['status' => $status]);
    $message = 'The operator pressed SOS again at 16:40. Read it before you close this.';

    foreach ([[], ['repeat_count' => 0], ['repeat_count' => 1]] as $stale) {
        closeOnWeb($this, $action, $stale)->assertUnprocessable()->assertJsonPath('errors.repeat_count.0', $message);
    }
    expect(SosIncident::query()->sole()->status)->toBe($status);

    closeOnWeb($this, $action, ['repeat_count' => 2])->assertOk();
    expect(SosIncident::query()->sole()->status->isTerminal())->toBeTrue();
})->with([
    'cancel, active' => ['cancel', SosIncidentStatus::Active],
    'cancel, acknowledged' => ['cancel', SosIncidentStatus::Acknowledged],
    'resolve, escalated' => ['resolve', SosIncidentStatus::Escalated],
    'resolve, acknowledged' => ['resolve', SosIncidentStatus::Acknowledged],
]);

it('says that SOS was pressed again, not only that it is unacknowledged, when a stale page resolves it', function (): void {
    pressSos($this)->assertCreated();
    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    pressSos($this)->assertOk();

    closeOnWeb($this, 'resolve', ['repeat_count' => 0])->assertUnprocessable()->assertJsonValidationErrors('repeat_count');
    closeOnWeb($this, 'resolve', ['repeat_count' => 1])->assertUnprocessable()->assertJsonValidationErrors('status');
});

it('still closes an incident that was pressed once without a count', function (): void {
    pressSos($this)->assertCreated();

    closeOnWeb($this, 'cancel', [])->assertOk();
});

it('refuses a manager cancelling through the phone API once SOS was pressed again', function (): void {
    pressSos($this)->assertCreated();
    pressSos($this)->assertOk();
    $incident = SosIncident::query()->sole();
    app('auth')->forgetGuards();

    $this->withHeaders(['Authorization' => 'Bearer '.$this->manager->createToken('Phone')->plainTextToken])
        ->postJson("/api/v1/sos-incidents/{$incident->id}/cancel", ['cancellation_reason' => 'False alarm.', 'repeat_count' => 1])
        ->assertUnprocessable();
    expect($incident->fresh()->status)->toBe(SosIncidentStatus::Active);
});

it('works as before for a first press, its cancel and the strip while the repeats table is missing', function (): void {
    dropRepeatsTable();

    $id = pressSos($this)->assertCreated()->json('data.id');
    $this->withHeaders($this->phone)->patchJson("/api/v1/sos-incidents/{$id}/classification", ['category' => 'site_accident'])->assertOk();
    app(PruneSosIncidentCoordinates::class)->handle();
    $shown = ActiveSosIncidents::for($this->manager)[0];
    $this->withHeaders($this->phone)->postJson("/api/v1/sos-incidents/{$id}/cancel", ['cancellation_reason' => 'False alarm.'])->assertOk();

    expect($shown['repeat_count'])->toBe(0)
        ->and($shown['presses'])->toBe([])
        ->and($shown['category']['value'])->toBe('site_accident')
        ->and(app(WorkspaceRecordData::class)->fetchSosHistory($this->manager)[0]['id'])->toBe($id);
});

it('still audits, reopens and alerts for a repeat while the repeats table is missing', function (): void {
    $own = repeatJob($this->worker, $this->manager, 'DSP-NOW');
    dropRepeatsTable();
    pressSos($this)->assertCreated();
    deliverFirstAlert();

    $this->travel(30)->seconds();
    pressSos($this)->assertOk();
    Queue::assertNotPushed(DeliverSosRepeatAlertJob::class);

    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    $command = (string) Str::uuid();
    pressSos($this, ['command_id' => $command, 'dispatch_job_id' => $own->id])->assertOk()->assertJsonPath('data.status', 'active');

    expect(AuditEvent::query()->where('action', 'safety.sos_repeated')->count())->toBe(2);
    Queue::assertPushed(EscalateSosIncidentJob::class, 2);
    $job = Queue::pushed(DeliverSosRepeatAlertJob::class)->sole();
    unserialize(serialize($job))->handle(app(SosResponderDelivery::class));
    expect(Notification::query()->sole()->data['dispatch_reference'])->toBe('DSP-NOW');
    Queue::assertPushed(SendPushNotificationJob::class, fn ($push): bool => str_ends_with((string) $push->deduplicationKey, $command));

    closeOnWeb($this, 'cancel', [])->assertOk();
});

it('tells a responder who was added within the minute at once, and nobody twice', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    $newManager = repeatUser(RoleName::OperationsManager, 'Nina New');
    $this->travel(20)->seconds();

    pressSos($this)->assertOk();

    Queue::assertNotPushed(DeliverSosRepeatAlertJob::class);
    Queue::assertPushed(DeliverSosResponderNotificationsJob::class, 2);
    deliverFirstAlert();
    Queue::assertPushed(SendPushNotificationJob::class, 2);
    expect(Notification::query()->where('notifiable_id', $newManager->id)->count())->toBe(1);

    pressSos($this)->assertOk();
    Queue::assertPushed(DeliverSosResponderNotificationsJob::class, 2);
});

it('queues an alert that never went out again at the next press', function (): void {
    pressSos($this)->assertCreated();
    deliverFirstAlert();
    $this->travel(70)->seconds();
    pressSos($this)->assertOk();
    $lost = SosIncidentRepeat::query()->sole();
    $this->travel(5)->seconds();

    pressSos($this)->assertOk();

    expect(Queue::pushed(DeliverSosRepeatAlertJob::class)->pluck('repeatId')->all())->toBe([$lost->id, $lost->id]);
});

it('alerts responders and company contacts with the newest job, reason and time', function (): void {
    $yesterday = repeatJob($this->worker, $this->manager, 'DSP-YESTERDAY');
    pressSos($this, ['dispatch_job_id' => $yesterday->id, 'category' => 'site_accident'])->assertCreated();
    deliverFirstAlert();
    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    $this->travel(20)->hours();
    $today = repeatJob($this->worker, $this->manager, 'DSP-TODAY');
    pressSos($this, ['dispatch_job_id' => $today->id, 'category' => 'vehicular_accident', 'worker_note' => 'Private note', 'latitude' => 14.6, 'longitude' => 121.1])->assertOk();
    $pressedAt = now()->toIso8601String();
    deliverRepeatAlert();

    $notification = Notification::query()->sole();
    $newest = ['dispatch_reference' => 'DSP-TODAY', 'category' => 'vehicular_accident', 'received_at' => $pressedAt];
    expect($notification->data)->toMatchArray($newest)
        ->and($notification->dispatch_job_id)->toBe($today->id)
        ->and(Queue::pushed(SendPushNotificationJob::class)->last()->payload->data['dispatch_job_id'])->toBe($today->id);

    config(['sos.webhook_url' => 'https://alerts.example.test/hooks/sos', 'sos.webhook_secret' => 'valid-long-secret-0123456789']);
    Http::fake(['*' => Http::response([], 200)]);
    SosEmergencyContact::query()->create(['name' => 'Contact', 'role_label' => 'Safety', 'phone_e164' => '+15550001234', 'phone_hash' => hash('sha256', '+15550001234'), 'escalation_order' => 1, 'is_active' => true]);
    app(WebhookSosEscalationDelivery::class)->deliver(SosIncident::query()->sole());
    Http::assertSent(function ($request) use ($newest): bool {
        $payload = json_decode($request->body(), true);

        return array_intersect_assoc($newest, $payload) === $newest && $payload['has_coordinates'] === true
            && array_keys($payload) === ['incident_id', 'contact_id', 'contact_name', 'role_label', 'phone_e164', 'category', 'status', 'received_at', 'escalated_at', 'dispatch_reference', 'has_coordinates'];
    });
    expect(json_encode($notification->data))->not->toContain('Private note')->not->toContain('14.6');
});

it('reads only the presses it shows, however often SOS was pressed', function (): void {
    $job = repeatJob($this->worker, $this->manager, 'DSP-NAMED');
    pressSos($this)->assertCreated();
    pressSos($this, ['dispatch_job_id' => $job->id, 'category' => 'site_accident', 'latitude' => 14.6, 'longitude' => 121.1])->assertOk();
    $repeat = SosIncidentRepeat::query()->sole();
    foreach (range(1, 40) as $second) {
        SosIncidentRepeat::query()->create([
            ...$repeat->only(['sos_incident_id', 'device_activated_at']), 'category' => 'unclassified',
            'received_at' => now()->addSeconds($second), 'command_id' => (string) Str::uuid(),
        ]);
    }
    $read = 0;
    SosIncidentRepeat::retrieved(function () use (&$read): void {
        $read++;
    });

    $shown = ActiveSosIncidents::for($this->manager)[0];

    expect($read)->toBeLessThanOrEqual(14)
        ->and($shown['repeat_count'])->toBe(41)
        ->and($shown['presses'])->toHaveCount(11)
        ->and($shown['last_repeat_at'])->toBe(now()->addSeconds(40)->toIso8601String())
        ->and($shown['dispatch']['reference'])->toBe('DSP-NAMED')
        ->and($shown['category']['value'])->toBe('site_accident')
        ->and($shown['location']['latitude'])->toBe(14.6);
});

it('keeps the position of a repeat on the closed incident until it is cleared', function (): void {
    pressSos($this)->assertCreated();
    pressSos($this, ['latitude' => 14.6, 'longitude' => 121.1, 'category' => 'site_accident'])->assertOk();
    app(CancelSosIncident::class)->handle($this->manager, SosIncident::query()->sole(), 'Checked.', 1);
    $history = fn (): array => app(WorkspaceRecordData::class)->fetchSosHistory($this->manager)[0];

    expect($history()['location']['latitude'])->toBe(14.6)
        ->and($history()['category']['value'])->toBe('site_accident')
        ->and($history()['location_pruned_at'])->toBeNull();

    $this->travel(31)->days();
    app(PruneSosIncidentCoordinates::class)->handle();
    expect($history()['location'])->toBeNull()
        ->and($history()['location_pruned_at'])->toBe(now()->toIso8601String());
});

it('queues the escalation of a press again when its alert never went out', function (): void {
    $first = (string) Str::uuid();
    pressSos($this, ['command_id' => $first])->assertCreated();
    pressSos($this, ['command_id' => $first])->assertOk();
    Queue::assertPushed(EscalateSosIncidentJob::class, 2);

    deliverFirstAlert();
    app(AcknowledgeSosIncident::class)->handle($this->manager, SosIncident::query()->sole());
    $again = (string) Str::uuid();
    pressSos($this, ['command_id' => $again])->assertOk();
    pressSos($this, ['command_id' => $again])->assertOk();
    Queue::assertPushed(EscalateSosIncidentJob::class, 4);

    deliverRepeatAlert();
    pressSos($this, ['command_id' => $again])->assertOk();
    Queue::assertPushed(EscalateSosIncidentJob::class, 4);
});
