<?php

declare(strict_types=1);

namespace App\Modules\Dispatch\Support;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Str;

/**
 * The dispatch detail "Timeline & audit" card (v3 M14): the most recent
 * recorded events for one job, oldest first, in plain words.
 */
final class DispatchTimeline
{
    private const int LIMIT = 8;

    /** Plain labels for the dispatch audit actions people see most often. */
    private const array LABELS = [
        'dispatch.created' => 'Dispatch created',
        'dispatch.resource_requirements_updated' => 'Requirements edited',
        'dispatch.activated' => 'Activated',
        'dispatch.activation_attempted' => 'Activation checked',
        'dispatch.assignment_accepted' => 'Crew accepted',
        'dispatch.assignment_response' => 'Crew responded',
        'dispatch.cancelled' => 'Cancelled',
        'dispatch.reopened' => 'Reopened as draft',
        'dispatch.rescheduled' => 'Rescheduled',
        'dispatch.status_transition' => 'Status changed',
        'dispatch.status_updated' => 'Status changed',
        'dispatch.delay_reported' => 'Delay reported',
        'dispatch.crane_type_confirmed' => 'Crane certificate checked',
        'dispatch.crane_type_unconfirmed' => 'Crane certificate not checked',
        'dispatch.archived' => 'Archived',
        'dispatch.restored' => 'Restored',
        'service_request.converted' => 'Created from Core 1 handoff',
        'assignment.resources_assigned' => 'Crew & equipment saved',
        'assignment.resources_reassigned' => 'Crew or unit reassigned',
    ];

    /** Only these show their reason: others may hold another module's private notes. */
    private const array REASON_ACTIONS = [
        'dispatch.cancelled',
        'dispatch.reopened',
        'dispatch.rescheduled',
        'dispatch.delay_reported',
    ];

    /** @return array<int, array{id: int, label: string, occurred_at: string|null, actor: string, reason: string|null, moved: array{from: string, to: string}|null}> */
    public static function for(DispatchJob $job): array
    {
        return AuditEvent::query()
            ->with('actor:id,name')
            ->where('subject_type', $job->getMorphClass())
            ->where('subject_id', $job->getKey())
            ->latest('occurred_at')
            ->latest('id')
            ->limit(self::LIMIT)
            ->get()
            ->reverse()
            ->map(static fn (AuditEvent $event): array => [
                'id' => $event->id,
                'label' => self::LABELS[$event->action] ?? self::humanize($event->action),
                'occurred_at' => $event->occurred_at?->toIso8601String(),
                // System events (Core 1 handoff, schedulers) have no actor.
                'actor' => $event->getRelation('actor') instanceof User
                    ? $event->getRelation('actor')->name
                    : 'system',
                'reason' => self::reason($event),
                'moved' => self::moved($event),
            ])
            ->values()
            ->all();
    }

    private static function reason(AuditEvent $event): ?string
    {
        if (! in_array($event->action, self::REASON_ACTIONS, true)) {
            return null;
        }

        // A delay keeps its reason with the delay facts, not in the reason column.
        $reason = $event->action === 'dispatch.delay_reported'
            ? ($event->after['reason_label'] ?? null)
            : $event->reason;

        return is_string($reason) && $reason !== '' ? $reason : null;
    }

    /** @return array{from: string, to: string, from_end: string|null, to_end: string|null}|null */
    private static function moved(AuditEvent $event): ?array
    {
        $from = $event->before['scheduled_start'] ?? null;
        $to = $event->after['scheduled_start'] ?? null;
        $fromEnd = $event->before['scheduled_end'] ?? null;
        $toEnd = $event->after['scheduled_end'] ?? null;

        return $event->action === 'dispatch.rescheduled' && is_string($from) && is_string($to)
            ? [
                'from' => $from,
                'to' => $to,
                'from_end' => is_string($fromEnd) ? $fromEnd : null,
                'to_end' => is_string($toEnd) ? $toEnd : null,
            ]
            : null;
    }

    private static function humanize(string $action): string
    {
        $last = Str::afterLast($action, '.');

        return Str::ucfirst(str_replace('_', ' ', $last));
    }
}
