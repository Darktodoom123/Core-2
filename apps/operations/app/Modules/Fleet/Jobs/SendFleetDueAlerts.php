<?php

declare(strict_types=1);

namespace App\Modules\Fleet\Jobs;

use App\Modules\Fleet\Services\AssetPermitCompliance;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Actions\NotifyOffice;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Notifications\OfficeAlertNotification;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Tells the people who maintain a unit that its preventive maintenance or a
 * required permit is due soon or overdue (FR-AST-007). The text names the date,
 * never "in N days", so one item, stage and date is only announced once.
 */
final class SendFleetDueAlerts implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    private const int CHUNK_SIZE = 200;

    private const string TIMEZONE = 'Asia/Manila';

    /** @var array<string, list<int>> */
    private array $recipientIds = [];

    public function handle(
        AssetPreventiveMaintenance $maintenance,
        AssetPermitCompliance $permits,
        NotifyOffice $notifyOffice,
    ): void {
        OperationalAsset::query()
            ->select(['id', 'code', 'kind'])
            ->chunkById(self::CHUNK_SIZE, function (Collection $assets) use ($maintenance, $permits, $notifyOffice): void {
                $dueDates = $maintenance->latestDueForAssets(array_values($assets->map(static fn (OperationalAsset $asset): int => (int) $asset->id)->all()));
                $permitItems = $permits->assessMany($assets);

                foreach ($assets as $asset) {
                    try {
                        $alerts = [
                            $this->maintenanceAlert($asset, $dueDates[$asset->id] ?? null),
                            ...array_map(fn (array $item): ?OfficeAlertNotification => $this->permitAlert($asset, $item), $permitItems[$asset->id] ?? []),
                        ];
                        foreach (array_filter($alerts) as $alert) {
                            $this->send($asset, $alert, $notifyOffice);
                        }
                    } catch (Throwable $exception) {
                        Log::error('Failed to send fleet due alerts for an asset.', [
                            'operational_asset_id' => (int) $asset->id,
                            'exception' => $exception::class,
                        ]);
                    }
                }
            });
    }

    private function maintenanceAlert(OperationalAsset $asset, ?CarbonImmutable $dueAt): ?OfficeAlertNotification
    {
        $state = AssetPreventiveMaintenance::state($dueAt);
        if ($dueAt === null || ! in_array($state, ['due_soon', 'overdue'], true)) {
            return null;
        }

        $dueOn = $dueAt->setTimezone(self::TIMEZONE);

        return new OfficeAlertNotification(
            event: "maintenance.pm_{$state}",
            message: $state === 'overdue'
                ? "{$asset->code}: preventive maintenance was due {$dueOn->format('M j, Y')}. It can't be dispatched until maintenance is recorded."
                : "{$asset->code}: preventive maintenance is due {$dueOn->format('M j, Y')}.",
            context: [...$this->assetContext($asset), 'due_on' => $dueOn->toDateString()],
        );
    }

    /** @param array{category: string, label: string, state: string, document_id: int|null, expires_at: string|null, days_left: int|null} $item */
    private function permitAlert(OperationalAsset $asset, array $item): ?OfficeAlertNotification
    {
        $isExpired = $item['state'] === 'expired';
        $isExpiring = $item['state'] === 'valid'
            && $item['days_left'] !== null
            && $item['days_left'] <= (int) config('fleet.permit_warning_days', 30);
        if ($item['expires_at'] === null || (! $isExpired && ! $isExpiring)) {
            return null;
        }

        $date = CarbonImmutable::parse($item['expires_at'], self::TIMEZONE)->format('M j, Y');

        return new OfficeAlertNotification(
            event: $isExpired ? 'maintenance.permit_expired' : 'maintenance.permit_expiring',
            message: $isExpired
                ? "{$asset->code}: {$item['label']} expired {$date}. It can't be dispatched until this is renewed."
                : "{$asset->code}: {$item['label']} expires {$date}.",
            context: [
                ...$this->assetContext($asset),
                'permit_category' => $item['category'],
                'document_id' => $item['document_id'],
                'due_on' => $item['expires_at'],
            ],
        );
    }

    /** @return array{asset_code: string, operational_asset_id: int} */
    private function assetContext(OperationalAsset $asset): array
    {
        return ['asset_code' => $asset->code, 'operational_asset_id' => (int) $asset->id];
    }

    private function send(OperationalAsset $asset, OfficeAlertNotification $alert, NotifyOffice $notifyOffice): void
    {
        $permission = in_array($asset->kind, OperationalAsset::FLEET_KINDS, true)
            ? PermissionName::FleetMaintain
            : PermissionName::EquipmentMaintain;

        if ($this->everyoneHasIt($alert, $permission)) {
            return;
        }

        $notifyOffice->afterCommit(
            [$permission],
            $alert,
            implode(':', array_filter([$alert->event, $asset->id, $alert->context['document_id'] ?? null, $alert->context['due_on'] ?? null])),
        );
    }

    /** Skips the queue for items already announced, so a long overdue list costs nothing each morning. */
    private function everyoneHasIt(OfficeAlertNotification $alert, PermissionName $permission): bool
    {
        $recipients = $this->recipientIds[$permission->value] ??= array_values(User::query()
            ->where('is_active', true)
            ->permission($permission->value)
            ->pluck('id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all());
        $stored = (new Notification(['data' => $alert->toArray(new User)]))->getAttributes()['data'];

        return Notification::query()
            ->where('notifiable_type', (new User)->getMorphClass())
            ->whereIn('notifiable_id', $recipients)
            ->where('type', $alert::class)
            ->where('data', $stored)
            ->distinct()
            ->count('notifiable_id') === count($recipients);
    }
}
