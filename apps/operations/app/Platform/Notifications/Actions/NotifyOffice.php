<?php

namespace App\Platform\Notifications\Actions;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Platform\Notifications\OfficeAlertNotification;
use Illuminate\Support\Facades\DB;

/**
 * Queues an office alert to every active user holding any of the given
 * permissions, only after the surrounding transaction commits, so a rolled
 * back field action never notifies anyone.
 */
final class NotifyOffice
{
    /**
     * @param  list<PermissionName>  $permissions
     */
    public function afterCommit(
        array $permissions,
        OfficeAlertNotification $notification,
        string $deduplicationKey,
        ?int $exceptUserId = null,
    ): void {
        $permissionNames = array_map(static fn (PermissionName $p): string => $p->value, $permissions);

        DB::afterCommit(function () use ($permissionNames, $notification, $deduplicationKey, $exceptUserId): void {
            $recipients = User::query()
                ->where('is_active', true)
                ->when($exceptUserId !== null, fn ($q) => $q->whereKeyNot($exceptUserId))
                ->permission($permissionNames)
                ->get();

            foreach ($recipients as $recipient) {
                SendQueuedNotificationJob::dispatch(
                    $recipient,
                    $notification,
                    "{$deduplicationKey}:{$recipient->id}",
                );
            }
        });
    }
}
