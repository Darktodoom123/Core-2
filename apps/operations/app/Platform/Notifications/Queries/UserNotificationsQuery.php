<?php

namespace App\Platform\Notifications\Queries;

use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Enums\NotificationCategory;
use App\Platform\Notifications\Models\Notification;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * One person's notifications, with the category rule in SQL so the counts and
 * the category filter cover every row and not only the page being shown.
 */
final class UserNotificationsQuery
{
    /** @return Builder<Notification> */
    public function for(User $user, ?NotificationCategory $category = null): Builder
    {
        $query = Notification::query()
            ->where('notifiable_type', $user->getMorphClass())
            ->where('notifiable_id', $user->id);

        if ($category !== null) {
            $query->whereRaw("{$this->categorySql()} = ?", [$category->value]);
        }

        return $query;
    }

    /** @return array{safety: int, dispatch: int, fuel: int, system: int} */
    public function categoryCounts(User $user): array
    {
        $rows = $this->for($user)
            ->toBase()
            ->selectRaw("{$this->categorySql()} as category, COUNT(*) as aggregate")
            ->groupBy('category')
            ->pluck('aggregate', 'category');

        return [
            'safety' => (int) ($rows['safety'] ?? 0),
            'dispatch' => (int) ($rows['dispatch'] ?? 0),
            'fuel' => (int) ($rows['fuel'] ?? 0),
            'system' => (int) ($rows['system'] ?? 0),
        ];
    }

    /**
     * An explicit category wins, then the event prefix, then "system": the same
     * order the web client uses for the icon and group of a single row. `data`
     * is a text column, so PostgreSQL needs the cast before reading a key.
     *
     * @return literal-string
     */
    private function categorySql(): string
    {
        $isPostgres = DB::getDriverName() === 'pgsql';
        $category = $isPostgres ? "(data::jsonb ->> 'category')" : "json_extract(data, '$.category')";
        $event = $isPostgres
            ? "COALESCE(data::jsonb ->> 'event', type)"
            : "COALESCE(json_extract(data, '$.event'), type)";

        return "(CASE WHEN {$category} IN ('safety', 'dispatch', 'fuel', 'system') THEN {$category}"
            ." WHEN {$event} LIKE 'dispatch.%' OR {$event} LIKE 'assignment.%' OR {$event} LIKE 'schedule.%' THEN 'dispatch'"
            ." WHEN {$event} LIKE 'sos.%' OR {$event} LIKE 'safety.%' OR {$event} LIKE 'inspection.%'"
            ." OR {$event} LIKE 'maintenance.%' OR {$event} LIKE 'incident.%' THEN 'safety'"
            ." WHEN {$event} LIKE 'fuel.%' THEN 'fuel' ELSE 'system' END)";
    }
}
