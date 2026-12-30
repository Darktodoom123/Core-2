<?php

namespace App\Platform\Audit\ViewModels;

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Audit\Support\DispatchJobSubject;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Collection;

final class AuditWorkspaceViewModel
{
    private const string TIMEZONE = 'Asia/Manila';

    /** Sign-in and session audit actions that "Handled today" leaves out. */
    private const HANDLED_TODAY_SESSION_ACTIONS = [
        'user.login',
        'user.logout',
        'user.session_revoked',
        'user.other_sessions_revoked',
        'user.trusted_device_revoked',
        'user.all_trusted_devices_revoked',
    ];

    /**
     * @param  Collection<int, AuditEvent>  $events
     * @return array<int, array<string, mixed>>
     */
    public static function auditEvents(Collection $events): array
    {
        $references = DispatchJobSubject::references($events);

        return $events->map(static fn (AuditEvent $event): array => [
            'id' => (int) $event->getKey(),
            'action' => $event->action,
            'actor' => $event->actor === null ? null : [
                'id' => (int) $event->actor->getKey(),
                'name' => $event->actor->name,
            ],
            'occurred_at' => $event->occurred_at?->toIso8601String(),
            'reason' => $event->reason,
            'subject_type' => $event->subject_type,
            'subject_id' => $event->subject_id,
            'subject_reference' => in_array($event->subject_type, DispatchJobSubject::TYPES, true)
                ? $references->get((string) $event->subject_id)
                : null,
            'before' => $event->before,
            'after' => $event->after,
            'ip_address' => $event->ip_address,
            'request_id' => $event->request_id,
        ])->values()->all();
    }

    /**
     * Build the signed-in user's own "Handled today" list (IF-UI-005).
     * Strictly self-scoped to `actor_id = $user->id` and today's operational
     * day; omits raw audit payloads, IP addresses, request IDs, and PII.
     *
     * @return list<array{
     *     id: int,
     *     action: string,
     *     label: string,
     *     subject_type: string|null,
     *     subject_id: int|string|null,
     *     summary: string,
     *     occurred_at: string|null
     * }>
     */
    public static function handledToday(User $user): array
    {
        return array_values(AuditEvent::query()
            ->where('actor_id', $user->id)
            // The operational day is Manila's; stored times are UTC.
            ->where('occurred_at', '>=', now(self::TIMEZONE)->startOfDay()->utc())
            // Signing in and session housekeeping are not operations work.
            ->whereNotIn('action', self::HANDLED_TODAY_SESSION_ACTIONS)
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->limit(12)
            ->get(['id', 'action', 'subject_type', 'subject_id', 'after', 'reason', 'occurred_at'])
            ->map(static function (AuditEvent $event): array {
                $subjectType = is_string($event->subject_type) && $event->subject_type !== ''
                    ? $event->subject_type
                    : null;
                $rawSubjectId = $event->getAttribute('subject_id');
                $subjectId = is_int($rawSubjectId)
                    ? $rawSubjectId
                    : (is_string($rawSubjectId) && $rawSubjectId !== ''
                        ? (ctype_digit($rawSubjectId) ? (int) $rawSubjectId : $rawSubjectId)
                        : null);
                $action = (string) $event->action;

                return [
                    'id' => (int) $event->getKey(),
                    'action' => $action,
                    'label' => self::handledTodayActionLabel($action),
                    'subject_type' => $subjectType,
                    'subject_id' => $subjectId,
                    'summary' => self::handledTodaySummary($event, $subjectType, $subjectId),
                    'occurred_at' => $event->occurred_at?->toIso8601String(),
                ];
            })
            ->all());
    }

    private static function handledTodayActionLabel(string $action): string
    {
        $known = [
            'dispatch.created' => 'Dispatch created',
            'dispatch.activated' => 'Dispatch activated',
            'dispatch.status_updated' => 'Dispatch status changed',
            'dispatch.resources_assigned' => 'Crew and equipment assigned',
            'dispatch.resource_requirements_updated' => 'Resource needs changed',
            'dispatch.crane_type_confirmed' => 'Crane certificate checked',
            'dispatch.crane_type_unconfirmed' => 'Crane certificate not checked',
            'dispatch.cancelled' => 'Dispatch cancelled',
            'dispatch.reopened' => 'Dispatch reopened',
            'dispatch.archived' => 'Dispatch archived',
            'dispatch.restored' => 'Dispatch restored',
            'dispatch.emergency_abort' => 'Dispatch emergency abort',
            'approval.decided' => 'Approval decided',
            'fuel.forwarded' => 'Fuel request forwarded',
            'fuel.approved' => 'Fuel request approved',
            'fuel.rejected' => 'Fuel request rejected',
            'fuel.verified' => 'Fuel request released',
            'fuel.cancelled' => 'Fuel authorization cancelled',
            'fuel.po_extended' => 'Fuel PO extended',
            'fuel.reissued' => 'Fuel PO reissued',
            'fuel.po_slip_downloaded' => 'Fuel PO slip downloaded',
            'fuel.proxy_logged' => 'Fuel refuel logged by office proxy',
            'safety.sos_triggered' => 'SOS raised',
            'safety.sos_repeated' => 'SOS pressed again',
            'safety.sos_acknowledged' => 'SOS acknowledged',
            'safety.sos_resolved' => 'SOS resolved',
            'safety.sos_cancelled' => 'SOS cancelled',
            'asset.safety_lockdown' => 'Unit safety lockdown',
            'fleet.unit_link_force_released' => 'Unit link force-released',
            'asset.status_updated' => 'Unit status changed',
            'asset.registered' => 'Unit registered',
            'asset.inspected' => 'Unit inspected',
            'maintenance.opened' => 'Maintenance opened',
            'maintenance.completed' => 'Maintenance completed',
            'maintenance.released' => 'Maintenance released',
            'gpt.recommendation_accepted' => 'AI advice accepted',
            'gpt.recommendation_rejected' => 'AI advice rejected',
            'rental_reservation.approved' => 'Rental approved',
            'rental_reservation.checked_out' => 'Rental checked out',
            'rental_reservation.returned' => 'Rental returned',
        ];

        if (isset($known[$action])) {
            return $known[$action];
        }

        $parts = explode('.', $action, 2);
        $domain = $parts[0];
        $verb = isset($parts[1]) ? trim(str_replace(['.', '_'], ' ', $parts[1])) : '';
        $domainLabels = [
            'user' => 'Account',
            'personnel' => 'Personnel',
            'dispatch' => 'Dispatch',
            'dispatch_job' => 'Dispatch',
            'project_plan' => 'Project plan',
            'project_shift' => 'Project shift',
            'project_phase' => 'Project phase',
            'project_allocation' => 'Project allocation',
            'asset' => 'Unit',
            'operational_asset' => 'Unit',
            'maintenance' => 'Maintenance',
            'fuel' => 'Fuel',
            'fuel_request' => 'Fuel',
            'safety' => 'Safety',
            'sos_incident' => 'SOS',
            'gpt' => 'AI advice',
            'job_report' => 'Job report',
            'rental_reservation' => 'Rental',
            'service_request' => 'Service request',
            'approval' => 'Approval',
        ];
        $domainLabel = $domainLabels[$domain] ?? ucfirst(str_replace('_', ' ', $domain));

        return $verb !== '' ? "{$domainLabel} · {$verb}" : $domainLabel;
    }

    private static function handledTodaySummary(
        AuditEvent $event,
        ?string $subjectType,
        int|string|null $subjectId,
    ): string {
        $parts = [];

        $subjectLabel = self::handledTodaySubjectLabel($subjectType, $subjectId);
        if ($subjectLabel !== null) {
            $parts[] = $subjectLabel;
        }

        $after = is_array($event->after) ? $event->after : [];
        foreach (['reference', 'code'] as $identifierKey) {
            $val = $after[$identifierKey] ?? null;
            if (is_string($val) && trim($val) !== '') {
                $parts[] = trim($val);
                break;
            }
        }

        $outcome = $after['decision'] ?? $after['status'] ?? null;
        if (is_string($outcome) && trim($outcome) !== '') {
            $parts[] = ucfirst(str_replace('_', ' ', trim($outcome)));
        }

        $reason = is_string($event->reason) ? trim($event->reason) : '';
        if ($reason !== '') {
            $parts[] = mb_strimwidth($reason, 0, 80, '…');
        }

        return $parts !== [] ? implode(' · ', $parts) : 'Recorded action';
    }

    private static function handledTodaySubjectLabel(?string $subjectType, int|string|null $subjectId): ?string
    {
        if ($subjectType === null) {
            return null;
        }

        $segments = explode('\\', $subjectType);
        $base = (string) end($segments);
        $words = strtolower(trim((string) preg_replace('/([a-z])([A-Z])/', '$1 $2', str_replace('_', ' ', $base))));
        $label = ucfirst($words);

        return $subjectId === null ? $label : "{$label} #{$subjectId}";
    }
}
