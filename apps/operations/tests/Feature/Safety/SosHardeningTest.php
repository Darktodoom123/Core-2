<?php

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Jobs\SendPushNotificationJob;
use App\Platform\Safety\Actions\EscalateUnacknowledgedSosIncident;
use App\Platform\Safety\Contracts\SosEscalationDelivery;
use App\Platform\Safety\Enums\SosDeliveryAttemptStatus;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Jobs\DeliverSosEscalationJob;
use App\Platform\Safety\Jobs\DeliverSosResponderNotificationsJob;
use App\Platform\Safety\Jobs\EscalateSosIncidentJob;
use App\Platform\Safety\Jobs\SweepSosEscalationsJob;
use App\Platform\Safety\Models\SosDeliveryAttempt;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRecipient;
use App\Platform\Safety\Services\DatabaseSosResponderDelivery;
use App\Platform\Safety\Services\LogSosEscalationDelivery;
use App\Platform\Safety\Services\NullSosEscalationDelivery;
use App\Platform\Safety\Services\SosIncidentContextResolver;
use App\Platform\Safety\Services\WebhookSosEscalationDelivery;
use App\Platform\Workspace\Events\WorkspaceUpdated;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    config([
        'sos.enabled' => true,
        'sos.queue' => 'emergency',
        'push.queue' => 'default',
    ]);
});

function sosHardeningUser(RoleName $role, string $name = 'SOS Hardening User'): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

function sosHardeningContact(string $phone, int $order = 1, bool $active = true, string $name = 'Duty Officer', string $roleLabel = 'Safety Lead'): SosEmergencyContact
{
    return SosEmergencyContact::factory()->create([
        'name' => $name,
        'role_label' => $roleLabel,
        'phone_e164' => $phone,
        'phone_hash' => hash_hmac('sha256', $phone, (string) config('app.key')),
        'escalation_order' => $order,
        'is_active' => $active,
    ]);
}

it('dispatches SOS responder push notifications onto the configured emergency queue instead of default', function (): void {
    Queue::fake();

    $worker = sosHardeningUser(RoleName::CraneOperator, 'Field Operator');
    $responder = sosHardeningUser(RoleName::OperationsManager, 'Duty Manager');

    $incident = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'status' => SosIncidentStatus::Active,
        'category' => SosIncidentCategory::Unclassified,
    ]);

    $recipient = SosIncidentRecipient::query()->create([
        'sos_incident_id' => $incident->id,
        'user_id' => $responder->id,
        'role_at_alert' => RoleName::OperationsManager->value,
        'resolution_reason' => 'operations_manager',
    ]);

    app(DatabaseSosResponderDelivery::class)->deliver($recipient);

    Queue::assertPushedOn('emergency', SendPushNotificationJob::class, function (SendPushNotificationJob $job) use ($responder, $incident): bool {
        return $job->recipient->id === $responder->id
            && $job->queue === 'emergency'
            && $job->relevanceType === 'sos_incident'
            && $job->relevanceId === $incident->id;
    });

    Queue::assertNotPushed(SendPushNotificationJob::class, static fn (SendPushNotificationJob $job): bool => $job->queue === 'default');
});

it('pins custom sos.queue on responder push delivery and all SOS lifecycle jobs', function (): void {
    Queue::fake();
    config(['sos.queue' => 'emergency-priority']);

    $incidentId = (string) Str::uuid();

    SweepSosEscalationsJob::dispatch();
    DeliverSosResponderNotificationsJob::dispatch($incidentId);
    DeliverSosEscalationJob::dispatch($incidentId);
    EscalateSosIncidentJob::dispatch($incidentId);

    Queue::assertPushedOn('emergency-priority', SweepSosEscalationsJob::class);
    Queue::assertPushedOn('emergency-priority', DeliverSosResponderNotificationsJob::class);
    Queue::assertPushedOn('emergency-priority', DeliverSosEscalationJob::class);
    Queue::assertPushedOn('emergency-priority', EscalateSosIncidentJob::class);

    expect((new SweepSosEscalationsJob)->queue)->toBe('emergency-priority')
        ->and((new DeliverSosResponderNotificationsJob($incidentId))->queue)->toBe('emergency-priority')
        ->and((new DeliverSosEscalationJob($incidentId))->queue)->toBe('emergency-priority')
        ->and((new EscalateSosIncidentJob($incidentId))->queue)->toBe('emergency-priority');
});

it('resolves SosEscalationDelivery drivers from config and safely falls back on unknown drivers', function (): void {
    config(['sos.escalation_driver' => 'null']);
    expect(app(SosEscalationDelivery::class))->toBeInstanceOf(NullSosEscalationDelivery::class);

    config(['sos.escalation_driver' => '']);
    expect(app(SosEscalationDelivery::class))->toBeInstanceOf(NullSosEscalationDelivery::class);

    config(['sos.escalation_driver' => ' LOG ']);
    expect(app(SosEscalationDelivery::class))->toBeInstanceOf(LogSosEscalationDelivery::class);

    config(['sos.escalation_driver' => 'webhook']);
    expect(app(SosEscalationDelivery::class))->toBeInstanceOf(WebhookSosEscalationDelivery::class);

    Log::shouldReceive('warning')
        ->once()
        ->withArgs(function (string $message, array $context): bool {
            return str_contains($message, 'Unknown SOS escalation driver')
                && ($context['driver'] ?? null) === 'unsupported_pager';
        });

    config(['sos.escalation_driver' => 'unsupported_pager']);
    expect(app(SosEscalationDelivery::class))->toBeInstanceOf(NullSosEscalationDelivery::class);
});

it('records idempotent log escalations without leaking phone numbers, raw coordinates, or raw notes', function (): void {
    $worker = sosHardeningUser(RoleName::CraneOperator);
    $incident = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'status' => SosIncidentStatus::Escalated,
        'category' => SosIncidentCategory::SiteAccident,
        'worker_note' => 'Sensitive raw field note never to be logged',
        'latitude' => 14.5995123,
        'longitude' => 120.9842456,
        'location_captured_at' => now(),
        'escalated_at' => now(),
    ]);

    $second = sosHardeningContact('+15550001002', order: 2, active: true, name: 'Second Contact', roleLabel: 'Backup Officer');
    $first = sosHardeningContact('+15550001001', order: 1, active: true, name: 'First Contact', roleLabel: 'Primary Officer');
    $inactive = sosHardeningContact('+15550001003', order: 3, active: false, name: 'Inactive Contact', roleLabel: 'Former Officer');

    /** @var list<array<string, mixed>> $capturedContexts */
    $capturedContexts = [];

    Log::shouldReceive('critical')
        ->twice()
        ->withArgs(function (string $message, array $context) use (&$capturedContexts): bool {
            expect($message)->toBe('SOS escalation recorded via log driver.');
            $capturedContexts[] = $context;

            return true;
        });

    $delivery = app(LogSosEscalationDelivery::class);
    $delivery->deliver($incident);
    // Second run must be completely idempotent (no duplicate attempts or critical logs).
    $delivery->deliver($incident);

    expect($capturedContexts)->toHaveCount(2)
        ->and($capturedContexts[0]['contact_id'])->toBe($first->id)
        ->and($capturedContexts[1]['contact_id'])->toBe($second->id);

    foreach ($capturedContexts as $context) {
        expect($context)->toMatchArray([
            'incident_id' => $incident->id,
            'status' => 'escalated',
            'category' => 'site_accident',
            'has_coordinates' => true,
        ])->and($context)->toHaveKeys([
            'incident_id',
            'contact_id',
            'role_label',
            'escalation_order',
            'status',
            'category',
            'received_at',
            'escalated_at',
            'has_coordinates',
        ]);

        $serialized = json_encode($context, JSON_THROW_ON_ERROR);
        expect($serialized)->not->toContain('+15550001001')
            ->and($serialized)->not->toContain('+15550001002')
            ->and($serialized)->not->toContain('14.5995')
            ->and($serialized)->not->toContain('120.9842')
            ->and($serialized)->not->toContain('Sensitive raw field note');
    }

    $attempts = SosDeliveryAttempt::query()
        ->where('sos_incident_id', $incident->id)
        ->where('channel', 'log')
        ->orderBy('id')
        ->get();

    expect($attempts)->toHaveCount(2)
        ->and($attempts->pluck('target_id')->all())->toBe([(string) $first->id, (string) $second->id])
        ->and($attempts->pluck('target_id')->all())->not->toContain((string) $inactive->id);

    foreach ($attempts as $attempt) {
        expect($attempt->target_type)->toBe('company_contact')
            ->and($attempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Delivered)
            ->and($attempt->attempted_at)->not->toBeNull()
            ->and($attempt->delivered_at)->not->toBeNull();
    }
});

it('delivers signed HMAC-SHA256 webhooks and skips already delivered contacts on retry', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-11-30T12:00:00Z'));

    try {
        $secret = 'super-secure-sos-webhook-secret-2026';
        config([
            'sos.escalation_driver' => 'webhook',
            'sos.webhook_url' => 'https://alerts.example.test/hooks/sos',
            'sos.webhook_secret' => $secret,
            'sos.webhook_timeout_seconds' => 4.0,
        ]);

        $worker = sosHardeningUser(RoleName::CraneOperator);
        $manager = sosHardeningUser(RoleName::OperationsManager);
        $job = DispatchJob::query()->create([
            'reference' => 'SOS-HOOK-2026-001',
            'client' => 'Synthetic Client',
            'title' => 'Crane Lift',
            'site' => 'North Yard',
            'priority' => DispatchPriority::Routine,
            'status' => DispatchStatus::Accepted,
            'version' => 1,
            'created_by' => $manager->id,
        ]);

        $incident = SosIncident::factory()->create([
            'reporter_id' => $worker->id,
            'dispatch_job_id' => $job->id,
            'status' => SosIncidentStatus::Escalated,
            'category' => SosIncidentCategory::VehicularAccident,
            'worker_note' => 'Private note not in webhook',
            'latitude' => 14.5995123,
            'longitude' => 120.9842456,
            'location_captured_at' => now(),
            'escalated_at' => now(),
        ]);

        $first = sosHardeningContact('+15550002001', order: 1, active: true, name: 'Primary Duty', roleLabel: 'Safety Director');
        $second = sosHardeningContact('+15550002002', order: 2, active: true, name: 'Secondary Duty', roleLabel: 'Ops Lead');

        Http::fake([
            'https://alerts.example.test/hooks/sos' => Http::sequence()
                ->push(['id' => 'wh-ref-001'], 200)
                ->push(['error' => 'upstream unavailable'], 503)
                ->push(['reference' => 'wh-ref-002'], 202),
        ]);

        $delivery = app(WebhookSosEscalationDelivery::class);
        expect(fn () => $delivery->deliver($incident))
            ->toThrow(RuntimeException::class, 'retryable failure(s)');

        $firstAttempt = SosDeliveryAttempt::query()
            ->where('sos_incident_id', $incident->id)
            ->where('channel', 'webhook')
            ->where('target_id', (string) $first->id)
            ->sole();

        $secondAttempt = SosDeliveryAttempt::query()
            ->where('sos_incident_id', $incident->id)
            ->where('channel', 'webhook')
            ->where('target_id', (string) $second->id)
            ->sole();

        expect($firstAttempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Delivered)
            ->and($firstAttempt->provider_reference)->toBe('wh-ref-001')
            ->and($firstAttempt->delivered_at)->not->toBeNull()
            ->and($firstAttempt->retry_count)->toBe(0)
            ->and($secondAttempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Failed)
            ->and($secondAttempt->failure_code)->toBe('http_503')
            ->and($secondAttempt->delivered_at)->toBeNull()
            ->and($secondAttempt->retry_count)->toBe(1);

        // Retry delivery: first contact must NOT be sent again; second contact succeeds.
        $delivery->deliver($incident);

        $secondAttempt->refresh();
        expect($secondAttempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Delivered)
            ->and($secondAttempt->provider_reference)->toBe('wh-ref-002')
            ->and($secondAttempt->failure_code)->toBeNull()
            ->and($secondAttempt->delivered_at)->not->toBeNull()
            ->and($secondAttempt->retry_count)->toBe(1);

        Http::assertSentCount(3);

        $sentContactIds = [];
        Http::assertSent(function (Request $request) use ($secret, $incident, &$sentContactIds): bool {
            $body = $request->body();
            $timestamp = $request->header('X-Sos-Timestamp')[0] ?? '';
            $digest = $request->header('X-Sos-Payload-Digest')[0] ?? '';
            $signature = $request->header('X-Sos-Signature')[0] ?? '';
            $idempotencyKey = $request->header('X-Idempotency-Key')[0] ?? '';

            $expectedDigest = hash('sha256', $body);
            $expectedSignature = hash_hmac('sha256', $timestamp."\n".$expectedDigest, $secret);

            /** @var array<string, mixed> $decoded */
            $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
            $sentContactIds[] = $decoded['contact_id'];

            expect($request->url())->toBe('https://alerts.example.test/hooks/sos')
                ->and($timestamp)->toBe((string) now()->getTimestamp())
                ->and($digest)->toBe($expectedDigest)
                ->and(hash_equals($expectedSignature, $signature))->toBeTrue()
                ->and($idempotencyKey)->toBe(sprintf('sos-escalation:%s:%d', $incident->id, (int) $decoded['contact_id']))
                ->and($decoded)->toMatchArray([
                    'incident_id' => $incident->id,
                    'category' => 'vehicular_accident',
                    'status' => 'escalated',
                    'dispatch_reference' => 'SOS-HOOK-2026-001',
                    'has_coordinates' => true,
                ])
                ->and($decoded)->not->toHaveKey('latitude')
                ->and($decoded)->not->toHaveKey('longitude')
                ->and($decoded)->not->toHaveKey('worker_note');

            return true;
        });

        expect($sentContactIds)->toBe([$first->id, $second->id, $second->id]);
    } finally {
        Carbon::setTestNow();
    }
});

it('records webhook HTTP 503 and transport failures safely without leaking secrets or phone numbers', function (): void {
    $secret = 'top-secret-hmac-key-never-log-this';
    $phone = '+15550003001';

    config([
        'sos.webhook_url' => 'https://alerts.example.test/hooks/sos?token=hidden',
        'sos.webhook_secret' => $secret,
        'sos.webhook_timeout_seconds' => 3.0,
    ]);

    $worker = sosHardeningUser(RoleName::CraneOperator);
    $incident = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'status' => SosIncidentStatus::Escalated,
        'escalated_at' => now(),
    ]);
    $contact = sosHardeningContact($phone, order: 1);

    /** @var list<array{message: string, context: array<string, mixed>}> $warnings */
    $warnings = [];
    Log::shouldReceive('warning')
        ->twice()
        ->withArgs(function (string $message, array $context) use (&$warnings): bool {
            $warnings[] = ['message' => $message, 'context' => $context];

            return true;
        });

    $callCount = 0;
    Http::fake([
        'https://alerts.example.test/*' => static function () use (&$callCount) {
            $callCount++;
            if ($callCount === 1) {
                return Http::response(['detail' => 'Service Unavailable'], 503);
            }

            throw new ConnectionException('Connection timed out for https://alerts.example.test/hooks/sos?token=hidden');
        },
    ]);

    $delivery = app(WebhookSosEscalationDelivery::class);
    expect(fn () => $delivery->deliver($incident))
        ->toThrow(RuntimeException::class, 'retryable failure(s)');

    $attempt = SosDeliveryAttempt::query()
        ->where('sos_incident_id', $incident->id)
        ->where('channel', 'webhook')
        ->where('target_id', (string) $contact->id)
        ->sole();

    expect($attempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Failed)
        ->and($attempt->failure_code)->toBe('http_503')
        ->and($attempt->retry_count)->toBe(1)
        ->and($attempt->delivered_at)->toBeNull();

    // Second attempt encounters a transport exception and also re-throws for job retry.
    expect(fn () => $delivery->deliver($incident))
        ->toThrow(RuntimeException::class, 'retryable failure(s)');
    $attempt->refresh();

    expect($attempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Failed)
        ->and($attempt->failure_code)->toBe('transport_error')
        ->and($attempt->retry_count)->toBe(2)
        ->and($attempt->delivered_at)->toBeNull()
        ->and($warnings)->toHaveCount(2);

    foreach ($warnings as $warning) {
        $serialized = json_encode($warning, JSON_THROW_ON_ERROR);
        expect($serialized)->not->toContain($secret)
            ->and($serialized)->not->toContain($phone)
            ->and($serialized)->not->toContain('token=hidden');
    }
});

it('records Skipped attempts without outbound HTTP calls when webhook configuration is missing or insecure', function (): void {
    Http::fake();

    $contact = sosHardeningContact('+15550004001', order: 1);
    $delivery = app(WebhookSosEscalationDelivery::class);

    // 1. Missing webhook_url
    config([
        'sos.webhook_url' => null,
        'sos.webhook_secret' => 'valid-long-secret-0123456789',
    ]);
    $incidentMissingUrl = SosIncident::factory()->create(['reporter_id' => sosHardeningUser(RoleName::CraneOperator)->id]);
    $delivery->deliver($incidentMissingUrl);

    // 2. Missing webhook_secret
    config([
        'sos.webhook_url' => 'https://alerts.example.test/hooks/sos',
        'sos.webhook_secret' => '',
    ]);
    $incidentMissingSecret = SosIncident::factory()->create(['reporter_id' => sosHardeningUser(RoleName::CraneOperator)->id]);
    $delivery->deliver($incidentMissingSecret);

    // 3. Non-HTTPS URL or short secret in production
    $originalEnv = app()->environment();
    try {
        app()->detectEnvironment(static fn (): string => 'production');

        config([
            'sos.webhook_url' => 'http://alerts.example.test/hooks/sos',
            'sos.webhook_secret' => 'valid-production-secret-1234',
        ]);
        $incidentHttpInProd = SosIncident::factory()->create(['reporter_id' => sosHardeningUser(RoleName::CraneOperator)->id]);
        $delivery->deliver($incidentHttpInProd);

        config([
            'sos.webhook_url' => 'https://alerts.example.test/hooks/sos',
            'sos.webhook_secret' => 'too-short',
        ]);
        $incidentShortSecretInProd = SosIncident::factory()->create(['reporter_id' => sosHardeningUser(RoleName::CraneOperator)->id]);
        $delivery->deliver($incidentShortSecretInProd);
    } finally {
        app()->detectEnvironment(static fn (): string => $originalEnv);
    }

    Http::assertNothingSent();

    foreach ([$incidentMissingUrl, $incidentMissingSecret, $incidentHttpInProd, $incidentShortSecretInProd] as $incident) {
        $attempt = SosDeliveryAttempt::query()
            ->where('sos_incident_id', $incident->id)
            ->where('channel', 'webhook')
            ->where('target_id', (string) $contact->id)
            ->sole();

        expect($attempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Skipped)
            ->and($attempt->failure_code)->toBe('provider_not_configured')
            ->and($attempt->retry_count)->toBe(0);
    }
});

it('refuses to run webhook escalation delivery inside an open database transaction', function (): void {
    Http::fake();

    config([
        'sos.webhook_url' => 'https://alerts.example.test/hooks/sos',
        'sos.webhook_secret' => 'valid-long-secret-0123456789',
    ]);

    $worker = sosHardeningUser(RoleName::CraneOperator);
    $incident = SosIncident::factory()->create(['reporter_id' => $worker->id]);
    sosHardeningContact('+15550004009', order: 1);

    $delivery = app(WebhookSosEscalationDelivery::class);

    DB::transaction(function () use ($delivery, $incident): void {
        expect(fn () => $delivery->deliver($incident))
            ->toThrow(LogicException::class, 'SOS escalation webhook delivery must occur outside database transactions.');
    });

    Http::assertNothingSent();
});

it('fails open during implicit SOS context resolution while preserving 404 for explicit unauthorized dispatch_job_id', function (): void {
    Queue::fake();

    $manager = sosHardeningUser(RoleName::OperationsManager, 'Duty Manager');
    $worker = sosHardeningUser(RoleName::CraneOperator, 'Field Operator');
    $otherWorker = sosHardeningUser(RoleName::CraneOperator, 'Other Operator');

    $otherJob = DispatchJob::query()->create([
        'reference' => 'SOS-UNAUTH-001',
        'client' => 'Synthetic Client',
        'title' => 'Other Worker Job',
        'site' => 'South Yard',
        'priority' => DispatchPriority::Routine,
        'status' => DispatchStatus::Accepted,
        'version' => 1,
        'created_by' => $manager->id,
    ]);
    DispatchPersonnelAssignment::query()->create([
        'dispatch_job_id' => $otherJob->id,
        'user_id' => $otherWorker->id,
        'assignment_type' => 'driver',
        'response_status' => 'accepted',
        'assigned_by' => $manager->id,
        'active_from' => now()->subMinute(),
    ]);

    // Explicit unauthorized dispatch_job_id MUST still fail closed with 404.
    expect(fn () => app(SosIncidentContextResolver::class)->resolve($worker, $otherJob->id))
        ->toThrow(ModelNotFoundException::class);

    $token = $worker->createToken('SOS Hardening Device')->plainTextToken;
    $unauthCommandId = (string) Str::uuid();
    $this->withToken($token)
        ->withHeader('Idempotency-Key', $unauthCommandId)
        ->postJson('/api/v1/sos-incidents', [
            'command_id' => $unauthCommandId,
            'dispatch_job_id' => $otherJob->id,
        ])
        ->assertNotFound();

    expect(SosIncident::query()->count())->toBe(0);

    // Simulate a transient query failure during implicit assignment lookup ($jobId === null).
    $simulateFailure = true;
    DB::beforeExecuting(function (string &$query) use (&$simulateFailure): void {
        if ($simulateFailure && str_contains($query, 'dispatch_personnel_assignments')) {
            throw new RuntimeException('Transient assignment lookup failure');
        }
    });

    /** @var list<array<string, mixed>> $warningContexts */
    $warningContexts = [];
    Log::shouldReceive('warning')
        ->twice()
        ->withArgs(function (string $message, array $context) use (&$warningContexts): bool {
            expect($message)->toContain('SOS implicit context resolution failed');
            $warningContexts[] = $context;

            return true;
        });

    $resolved = app(SosIncidentContextResolver::class)->resolve($worker, null, null);
    expect($resolved)->toBe(['job' => null, 'asset' => null]);

    // End-to-end trigger must still capture the SOS incident cleanly without dispatch context.
    $failOpenCommandId = (string) Str::uuid();
    $this->withToken($token)
        ->withHeader('Idempotency-Key', $failOpenCommandId)
        ->postJson('/api/v1/sos-incidents', [
            'command_id' => $failOpenCommandId,
            'latitude' => 14.5995,
            'longitude' => 120.9842,
            'accuracy_metres' => 10,
        ])
        ->assertCreated()
        ->assertJsonPath('data.status', 'active')
        ->assertJsonPath('data.dispatch', null);

    $simulateFailure = false;

    expect(SosIncident::query()->count())->toBe(1)
        ->and($warningContexts)->toHaveCount(2);

    foreach ($warningContexts as $context) {
        expect($context)->toBe([
            'worker_id' => $worker->id,
            'exception' => RuntimeException::class,
        ]);
    }
});

it('blocks SSRF targets, embedded credentials, internal hosts, DNS rebinding, and redirects in webhook escalation delivery', function (): void {
    Http::fake();

    $contact = sosHardeningContact('+15550004101', order: 1);
    $delivery = app(WebhookSosEscalationDelivery::class);

    $blockedUrls = [
        'https://169.254.169.254/latest/meta-data/',
        'https://127.0.0.1/hooks/sos',
        'https://[::1]/hooks/sos',
        'https://10.0.0.5/hooks/sos',
        'https://192.168.1.25/hooks/sos',
        'https://localhost/hooks/sos',
        'https://tracking/internal/sos',
        'https://alerts.internal/hooks/sos',
        'https://user:pass@alerts.example.com/hooks/sos',
    ];

    foreach ($blockedUrls as $blockedUrl) {
        config([
            'sos.webhook_url' => $blockedUrl,
            'sos.webhook_secret' => 'valid-long-secret-0123456789',
        ]);

        $incident = SosIncident::factory()->create(['reporter_id' => sosHardeningUser(RoleName::CraneOperator)->id]);
        $delivery->deliver($incident);

        $attempt = SosDeliveryAttempt::query()
            ->where('sos_incident_id', $incident->id)
            ->where('channel', 'webhook')
            ->where('target_id', (string) $contact->id)
            ->sole();

        expect($attempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Skipped)
            ->and($attempt->failure_code)->toBe('provider_not_configured');
    }

    // DNS resolving to a private IP must also be rejected even for an external-looking hostname.
    config([
        'sos.webhook_url' => 'https://rebind.example.com/hooks/sos',
        'sos.webhook_secret' => 'valid-long-secret-0123456789',
    ]);
    $rebindIncident = SosIncident::factory()->create(['reporter_id' => sosHardeningUser(RoleName::CraneOperator)->id]);
    (new WebhookSosEscalationDelivery(static fn (string $host): array => ['10.20.30.40']))->deliver($rebindIncident);

    expect(
        SosDeliveryAttempt::query()
            ->where('sos_incident_id', $rebindIncident->id)
            ->where('channel', 'webhook')
            ->sole()
            ->attempt_status
    )->toBe(SosDeliveryAttemptStatus::Skipped);

    Http::assertNothingSent();
});

it('disables HTTP redirects during webhook escalation delivery and records 3xx as failed', function (): void {
    config([
        'sos.webhook_url' => 'https://alerts.example.test/hooks/sos',
        'sos.webhook_secret' => 'valid-long-secret-0123456789',
    ]);

    $worker = sosHardeningUser(RoleName::CraneOperator);
    $contact = sosHardeningContact('+15550004102', order: 1);

    Http::fake([
        'https://alerts.example.test/hooks/sos' => Http::response('', 302, ['Location' => 'http://169.254.169.254/latest']),
    ]);

    $redirectIncident = SosIncident::factory()->create(['reporter_id' => $worker->id]);
    app(WebhookSosEscalationDelivery::class)->deliver($redirectIncident);

    $redirectAttempt = SosDeliveryAttempt::query()
        ->where('sos_incident_id', $redirectIncident->id)
        ->where('channel', 'webhook')
        ->where('target_id', (string) $contact->id)
        ->sole();

    expect($redirectAttempt->attempt_status)->toBe(SosDeliveryAttemptStatus::Failed)
        ->and($redirectAttempt->failure_code)->toBe('http_302');

    Http::assertSentCount(1);
});

it('still queues emergency responder push when realtime Reverb broadcast fails', function (): void {
    Queue::fake();
    Log::spy();

    $worker = sosHardeningUser(RoleName::CraneOperator, 'Field Operator');
    $responder = sosHardeningUser(RoleName::OperationsManager, 'Duty Manager');

    $incident = SosIncident::factory()->create([
        'reporter_id' => $worker->id,
        'status' => SosIncidentStatus::Active,
        'category' => SosIncidentCategory::Unclassified,
    ]);

    $recipient = SosIncidentRecipient::query()->create([
        'sos_incident_id' => $incident->id,
        'user_id' => $responder->id,
        'role_at_alert' => RoleName::OperationsManager->value,
        'resolution_reason' => 'operations_manager',
    ]);

    Event::listen(WorkspaceUpdated::class, static function (): void {
        throw new RuntimeException('Simulated Reverb outage');
    });

    app(DatabaseSosResponderDelivery::class)->deliver($recipient);

    Queue::assertPushedOn('emergency', SendPushNotificationJob::class);

    Log::shouldHaveReceived('warning')
        ->once()
        ->withArgs(static fn (string $message, array $context): bool => str_contains($message, 'realtime broadcast failed')
            && ($context['incident_id'] ?? null) === $incident->id
            && ($context['recipient_id'] ?? null) === $responder->id
            && ($context['exception'] ?? null) === RuntimeException::class);
});

it('isolates per-incident failures during SOS escalation sweeps so remaining overdue incidents still escalate', function (): void {
    Queue::fake();

    $workerA = sosHardeningUser(RoleName::CraneOperator, 'Worker A');
    $workerB = sosHardeningUser(RoleName::CraneOperator, 'Worker B');

    $incidentA = SosIncident::factory()->create([
        'reporter_id' => $workerA->id,
        'status' => SosIncidentStatus::Active,
        'escalation_due_at' => now()->subMinutes(2),
    ]);
    $incidentB = SosIncident::factory()->create([
        'reporter_id' => $workerB->id,
        'status' => SosIncidentStatus::Active,
        'escalation_due_at' => now()->subMinute(),
    ]);

    $failOnce = true;
    DB::beforeExecuting(function (string &$query, array $bindings) use (&$failOnce, $incidentA): void {
        if ($failOnce && str_contains($query, 'sos_incidents') && in_array($incidentA->id, $bindings, true)) {
            $failOnce = false;
            throw new RuntimeException('Simulated poison incident failure');
        }
    });

    Log::shouldReceive('error')
        ->once()
        ->withArgs(static fn (string $message, array $context): bool => str_contains($message, 'Failed to escalate overdue SOS incident')
            && ($context['incident_id'] ?? null) === $incidentA->id
            && ($context['exception'] ?? null) === RuntimeException::class);

    (new SweepSosEscalationsJob)->handle(app(EscalateUnacknowledgedSosIncident::class));

    expect($incidentA->fresh()->status)->toBe(SosIncidentStatus::Active)
        ->and($incidentB->fresh()->status)->toBe(SosIncidentStatus::Escalated);
});
