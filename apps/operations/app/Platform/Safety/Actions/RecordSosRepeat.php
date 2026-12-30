<?php

declare(strict_types=1);

namespace App\Platform\Safety\Actions;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Events\SosIncidentChanged;
use App\Platform\Safety\Jobs\DeliverSosEscalationJob;
use App\Platform\Safety\Jobs\DeliverSosRepeatAlertJob;
use App\Platform\Safety\Jobs\DeliverSosResponderNotificationsJob;
use App\Platform\Safety\Jobs\EscalateSosIncidentJob;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRecipient;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Platform\Safety\Services\SosIncidentContextResolver;
use App\Platform\Safety\Services\SosRecipientResolver;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/** Another press of SOS while the operator's incident is open adds to that incident (BR-SOS-009). */
final class RecordSosRepeat
{
    private const int ALERT_INTERVAL_SECONDS = 60;

    public function __construct(
        private readonly SosIncidentContextResolver $context,
        private readonly SosRecipientResolver $recipients,
        private readonly RecordAuditEvent $audit,
    ) {}

    /**
     * Runs inside the caller's transaction, with the operator and the incident locked.
     *
     * @param  array<string, mixed>  $data
     */
    public function handle(User $worker, SosIncident $incident, array $data, string $commandId): SosIncidentRepeat
    {
        $receivedAt = now();
        $isReopening = $incident->status === SosIncidentStatus::Acknowledged;
        $isAlertDue = $isReopening || $this->isAlertDue($incident);
        ['job' => $job, 'asset' => $asset] = $this->resolveContext($worker, $data);
        $hasLocation = ($data['latitude'] ?? null) !== null && ($data['longitude'] ?? null) !== null;

        $canAnyoneRespond = $this->addRecipients($worker, $incident, $job ?? $incident->dispatchJob);

        $repeat = $incident->repeats()->make([
            'command_id' => $commandId,
            'dispatch_job_id' => $job?->id,
            'operational_asset_id' => $asset?->id,
            'category' => $data['category'] ?? SosIncidentCategory::Unclassified,
            'worker_note' => $data['worker_note'] ?? null,
            'device_activated_at' => isset($data['device_activated_at']) ? CarbonImmutable::parse((string) $data['device_activated_at']) : $receivedAt,
            'received_at' => $receivedAt,
            'latitude' => $hasLocation ? $data['latitude'] : null,
            'longitude' => $hasLocation ? $data['longitude'] : null,
            'accuracy_metres' => $hasLocation ? ($data['accuracy_metres'] ?? null) : null,
            'location_captured_at' => $hasLocation ? $receivedAt : null,
            'reopened_incident' => $isReopening,
            'alerts_responders' => $isAlertDue && $incident->recipients()->exists(),
        ]);
        $this->store($repeat);

        $before = [
            ...$incident->auditSnapshot(),
            ...($isReopening ? ['acknowledged_by' => $incident->acknowledged_by, 'acknowledged_at' => $incident->acknowledged_at?->toIso8601String()] : []),
        ];
        if ($isReopening) {
            $this->reopen($incident);
        }
        $this->audit->handle(
            $worker,
            $incident,
            'safety.sos_repeated',
            $before,
            [
                ...$incident->auditSnapshot(),
                'command_id' => $commandId,
                'repeat_has_location' => $hasLocation,
                'responders_alerted' => $repeat->alerts_responders,
            ],
            $isReopening
                ? 'SOS pressed again after it was acknowledged. The incident is active again with a new deadline.'
                : 'SOS pressed again while the incident was open.',
        );

        if ($isReopening && ! $canAnyoneRespond) {
            $this->escalateNow($worker, $incident);
        }

        return $repeat;
    }

    /** Queues the alerts first, then the live update of the screens. */
    public function announce(SosIncident $incident, SosIncidentRepeat $repeat): void
    {
        $this->queueAlerts($incident, $repeat);

        SosIncidentChanged::dispatch($incident, 'repeated');
    }

    /** Safe to call again: a repeat alerts each responder once, and a contact already reached is skipped. */
    public function queueAlerts(SosIncident $incident, SosIncidentRepeat $repeat): void
    {
        if ($repeat->alerts_responders && $repeat->alerted_at === null) {
            DeliverSosRepeatAlertJob::dispatchFor($repeat);
            if ($repeat->reopened_incident && $incident->status === SosIncidentStatus::Active) {
                EscalateSosIncidentJob::dispatchAtDeadline($incident);
            }
        } else {
            $this->tellThoseMissed($incident);
        }

        if ($incident->status === SosIncidentStatus::Escalated && ($repeat->reopened_incident || ! $incident->recipients()->exists())) {
            DeliverSosEscalationJob::dispatch($incident->id);
        }
    }

    /** The minute between two alerts never hides one that did not go out, or a responder who was added since. */
    private function tellThoseMissed(SosIncident $incident): void
    {
        $lastAlert = $this->lastAlertingRepeat($incident);
        if ($lastAlert !== null && $lastAlert->alerted_at === null) {
            DeliverSosRepeatAlertJob::dispatchFor($lastAlert);
        } elseif ($incident->recipients()->whereNull('notified_at')->exists()) {
            DeliverSosResponderNotificationsJob::dispatch($incident->id);
        }
    }

    /** Without the table the press is still audited, reopens the incident and alerts. */
    private function store(SosIncidentRepeat $repeat): void
    {
        if (SosIncidentRepeat::isReady()) {
            $repeat->save();

            return;
        }

        Log::critical('A repeated SOS could not be stored: run the sos_incident_repeats migration.', ['incident_id' => $repeat->sos_incident_id]);
    }

    private function lastAlertingRepeat(SosIncident $incident): ?SosIncidentRepeat
    {
        return SosIncidentRepeat::isReady()
            ? $incident->repeats()->where('alerts_responders', true)->latest('id')->first()
            : null;
    }

    private function isAlertDue(SosIncident $incident): bool
    {
        $lastAlertAt = $this->lastAlertingRepeat($incident)->received_at
            ?? (SosIncidentRepeat::isReady() ? null : Notification::query()->where('sos_incident_id', $incident->id)->latest()->first()?->created_at)
            ?? ($incident->recipients()->whereNotNull('notified_at')->exists() ? $incident->received_at : null);

        return $lastAlertAt === null || $lastAlertAt->lessThanOrEqualTo(now()->subSeconds(self::ALERT_INTERVAL_SECONDS));
    }

    /**
     * A job or unit that cannot be matched is left empty: it never stops a call for help.
     *
     * @param  array<string, mixed>  $data
     * @return array{job: DispatchJob|null, asset: OperationalAsset|null}
     */
    private function resolveContext(User $worker, array $data): array
    {
        $jobId = $data['dispatch_job_id'] ?? null;
        $assetId = $data['operational_asset_id'] ?? null;

        foreach ($assetId === null ? [null] : [$assetId, null] as $candidate) {
            try {
                return DB::transaction(fn (): array => $this->context->resolve($worker, $jobId, $candidate));
            } catch (Throwable $exception) {
                Log::warning('The job or unit sent with a repeated SOS could not be matched.', [
                    'worker_id' => $worker->id,
                    'exception' => $exception::class,
                ]);
            }
        }

        return ['job' => null, 'asset' => null];
    }

    /** Adds responders who were not told before. False when nobody can respond now. */
    private function addRecipients(User $worker, SosIncident $incident, ?DispatchJob $job): bool
    {
        $resolved = $this->recipients->resolve($worker, $job);

        foreach ($resolved as $recipient) {
            SosIncidentRecipient::query()->firstOrCreate(
                ['sos_incident_id' => $incident->id, 'user_id' => $recipient['user']->id],
                ['role_at_alert' => $recipient['role_at_alert'], 'resolution_reason' => $recipient['resolution_reason']],
            );
        }

        return $resolved->isNotEmpty();
    }

    private function reopen(SosIncident $incident): void
    {
        $incident->forceFill([
            'status' => SosIncidentStatus::Active,
            'escalation_due_at' => now()->addSeconds((int) config('sos.acknowledgement_deadline_seconds', 180)),
            'acknowledged_by' => null,
            'acknowledged_at' => null,
            'escalated_at' => null,
            'version' => $incident->version + 1,
        ])->save();
    }

    private function escalateNow(User $worker, SosIncident $incident): void
    {
        $before = $incident->auditSnapshot();
        $incident->forceFill([
            'status' => SosIncidentStatus::Escalated,
            'escalated_at' => now(),
            'version' => $incident->version + 1,
        ])->save();
        $this->audit->handle($worker, $incident, 'safety.sos_escalated', $before, $incident->auditSnapshot(), 'No active Core 2 responders were resolvable.');
        Log::critical('Repeated SOS has no resolved Core 2 responders.', ['incident_id' => $incident->id]);
    }
}
