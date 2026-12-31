<?php

declare(strict_types=1);

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Actions\AcknowledgeSosIncident;
use App\Platform\Safety\Actions\EscalateUnacknowledgedSosIncident;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Events\SosIncidentChanged;
use App\Platform\Safety\Jobs\DeliverSosEscalationJob;
use App\Platform\Safety\Jobs\DeliverSosRepeatAlertJob;
use App\Platform\Safety\Jobs\DeliverSosResponderNotificationsJob;
use App\Platform\Safety\Jobs\EscalateSosIncidentJob;
use App\Platform\Safety\Models\SosIncident;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Broadcasting\Broadcasters\Broadcaster;
use Illuminate\Broadcasting\BroadcastException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    Broadcast::extend('unreachable', fn () => new class extends Broadcaster
    {
        public function auth($request): mixed
        {
            return null;
        }

        public function validAuthenticationResponse($request, $result): mixed
        {
            return null;
        }

        public function broadcast(array $channels, $event, array $payload = []): void
        {
            throw new BroadcastException('Reverb is unreachable.');
        }
    });
    config([
        'sos.enabled' => true,
        'queue.default' => 'database',
        'broadcasting.connections.unreachable' => ['driver' => 'unreachable'],
        'broadcasting.default' => 'unreachable',
    ]);
    Queue::fake();
    Exceptions::fake([BroadcastException::class]);

    $this->worker = User::factory()->create(['is_active' => true]);
    $this->worker->syncRoles([RoleName::CraneOperator->value]);
    $this->phone = ['Authorization' => 'Bearer '.$this->worker->createToken('Phone')->plainTextToken];
});

function sosOutageManager(): User
{
    $manager = User::factory()->create(['is_active' => true]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    return $manager;
}

function raiseSosDuringOutage(object $test): TestResponse
{
    return $test->withHeaders($test->phone)->postJson('/api/v1/sos-incidents', [
        'command_id' => (string) Str::uuid(),
        'category' => 'unclassified',
        'device_activated_at' => now()->toIso8601String(),
    ]);
}

it('alerts responders and answers the phone normally when live updates are down', function (): void {
    sosOutageManager();

    raiseSosDuringOutage($this)->assertCreated();

    $incident = SosIncident::query()->sole();
    expect($incident->status)->toBe(SosIncidentStatus::Active);
    Queue::assertPushed(DeliverSosResponderNotificationsJob::class, fn ($job): bool => $job->incidentId === $incident->id);
    Queue::assertPushed(EscalateSosIncidentJob::class, fn ($job): bool => $job->incidentId === $incident->id);
    Exceptions::assertReported(BroadcastException::class);
});

it('escalates at once when nobody can respond and live updates are down', function (): void {
    raiseSosDuringOutage($this)->assertCreated();

    $incident = SosIncident::query()->sole();
    expect($incident->status)->toBe(SosIncidentStatus::Escalated)
        ->and(SosIncident::query()->awaitingEscalation()->exists())->toBeFalse();
    Queue::assertPushed(DeliverSosEscalationJob::class, fn ($job): bool => $job->incidentId === $incident->id);
});

it('queues the alert before the live update, so nothing that breaks there can hold it back', function (): void {
    sosOutageManager();
    $queued = null;
    Event::listen(SosIncidentChanged::class, function () use (&$queued): void {
        $queued = Queue::pushed(DeliverSosResponderNotificationsJob::class)->count();
    });

    raiseSosDuringOutage($this)->assertCreated();

    expect($queued)->toBe(1);
});

it('alerts responders again when SOS is pressed again and live updates are down', function (): void {
    sosOutageManager();
    $queued = null;
    Event::listen(SosIncidentChanged::class, function (SosIncidentChanged $event) use (&$queued): void {
        $queued = $event->action === 'repeated' ? Queue::pushed(DeliverSosRepeatAlertJob::class)->count() : null;
    });
    raiseSosDuringOutage($this)->assertCreated();

    raiseSosDuringOutage($this)->assertOk();

    expect($queued)->toBe(1);
    Exceptions::assertReported(BroadcastException::class);
});

it('answers saved SOS changes normally when live updates are down', function (): void {
    $manager = sosOutageManager();
    $own = fn (): SosIncident => SosIncident::factory()->create(['reporter_id' => $this->worker->id, 'status' => SosIncidentStatus::Active]);

    $incident = $own();
    $this->withHeaders($this->phone)->patchJson("/api/v1/sos-incidents/{$incident->id}/location", ['latitude' => 14.55, 'longitude' => 121.05, 'accuracy_metres' => 6])->assertSuccessful();
    $this->withHeaders($this->phone)->patchJson("/api/v1/sos-incidents/{$incident->id}/classification", ['category' => 'other_immediate_danger', 'worker_note' => 'Gas smell near the crane.'])->assertSuccessful();
    $this->withHeaders($this->phone)->postJson("/api/v1/sos-incidents/{$incident->id}/cancel", ['cancellation_reason' => 'Pressed by mistake.'])->assertSuccessful();

    $second = $own();
    app(AcknowledgeSosIncident::class)->handle($manager, $second);
    expect($second->fresh()->status)->toBe(SosIncidentStatus::Acknowledged)
        ->and(AuditEvent::query()->where('action', 'safety.sos_acknowledged')->count())->toBe(1);

    $third = SosIncident::factory()->create(['reporter_id' => $manager->id, 'status' => SosIncidentStatus::Active, 'escalation_due_at' => now()->subMinute()]);
    app(EscalateUnacknowledgedSosIncident::class)->handle($third->id);
    Queue::assertPushed(DeliverSosEscalationJob::class, fn ($job): bool => $job->incidentId === $third->id);
});
