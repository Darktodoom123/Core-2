<?php

declare(strict_types=1);

namespace App\Shared\Assets\Support;

use App\Platform\Audit\Models\AuditEvent;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use Illuminate\Support\Carbon;

/**
 * When the server first recorded a repair as finished (BR-AST-005). The finish time
 * itself comes from the client and may lie before an inspection already made.
 */
final class RepairRecord
{
    /**
     * @param  list<int>  $orderIds
     * @return array<int, Carbon> keyed by work order id; an order without a record is left out
     */
    public static function firstRecordedAt(array $orderIds): array
    {
        if ($orderIds === []) {
            return [];
        }

        $recordedAt = [];
        $events = AuditEvent::query()
            ->where('subject_type', (new MaintenanceWorkOrder)->getMorphClass())
            ->whereIn('subject_id', array_map(strval(...), $orderIds))
            ->where('action', 'maintenance.completed')
            ->oldest('id')
            ->get(['id', 'subject_id', 'occurred_at']);

        foreach ($events as $event) {
            if ($event->occurred_at !== null) {
                $recordedAt[(int) $event->getAttribute('subject_id')] ??= $event->occurred_at;
            }
        }

        return $recordedAt;
    }
}
