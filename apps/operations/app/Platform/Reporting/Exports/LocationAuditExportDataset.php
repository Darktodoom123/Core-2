<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Data\LocationSampleDto;
use Generator;
use Illuminate\Support\Collection;

final class LocationAuditExportDataset extends AbstractReportExportDataset
{
    private const PAGE_SIZE = 1000;

    private const DATE_FORMAT = 'Y-m-d H:i:s';

    public function type(): ReportExportType
    {
        return ReportExportType::LocationAudit;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::TrackingViewAll->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Time the location was captured';
    }

    public function headers(): array
    {
        return ['Update ID', 'User ID', 'Asset ID', 'Dispatch ID', 'Sharing Enabled', 'Captured At (Manila)', 'Received At (Manila)'];
    }

    public function count(User $actor, array $filters): int
    {
        $count = 0;
        foreach ($this->pages($actor, $filters) as $page) {
            $count += $page->count();
            if ($count > ReportExportLimits::CSV_ROWS) {
                break;
            }
        }

        return $count;
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->pages($actor, $filters) as $page) {
            foreach ($page as $update) {
                yield [
                    $update->id,
                    $update->userId,
                    $update->operationalAssetId,
                    $update->dispatchJobId,
                    $update->sharingEnabled ? 'yes' : 'no',
                    self::manila($update->capturedAt),
                    self::manila($update->receivedAt),
                ];
            }
        }
    }

    /**
     * The tracking service answers at most PAGE_SIZE records at a time. Its bounds are stored
     * UTC times, so the chosen Manila days are sent as their first and last second.
     *
     * @param  array<string, mixed>  $filters
     * @return Generator<int, Collection<int, LocationSampleDto>>
     */
    private function pages(User $actor, array $filters): Generator
    {
        /** @var TrackingClientInterface $trackingClient */
        $trackingClient = app(TrackingClientInterface::class);

        $query = [
            ...$filters,
            'order_by' => $filters['order_by'] ?? 'id',
            'order_direction' => $filters['order_direction'] ?? 'asc',
            'limit' => self::PAGE_SIZE,
        ];
        if (is_string($filters['date_from'] ?? null)) {
            $query['date_from'] = ReportPeriod::day($filters['date_from'])->utc()->format(self::DATE_FORMAT);
        }
        if (is_string($filters['date_to'] ?? null)) {
            $query['date_to'] = ReportPeriod::day($filters['date_to'])->endOfDay()->utc()->format(self::DATE_FORMAT);
        }
        if (! $actor->can(PermissionName::TrackingViewAll->value)) {
            $query['user_id'] = $actor->id;
        }

        $number = 1;
        do {
            $page = $trackingClient->queryLocationHistory([...$query, 'page' => $number++]);
            yield $page;
        } while ($page->count() === self::PAGE_SIZE);
    }
}
