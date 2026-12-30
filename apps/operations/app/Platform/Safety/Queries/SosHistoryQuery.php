<?php

declare(strict_types=1);

namespace App\Platform\Safety\Queries;

use App\Platform\Safety\Data\SosHistoryFilters;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\ViewModels\SafetyWorkspaceViewModel;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Pagination\LengthAwarePaginator;

/** The SOS history list: closed incidents, or every incident for the Reports log. */
final class SosHistoryQuery
{
    public const int PER_PAGE = 25;

    private const string TIMEZONE = 'Asia/Manila';

    private const array CLOSED = [SosIncidentStatus::Resolved->value, SosIncidentStatus::Cancelled->value];

    private const array RELATIONS = [
        'reporter:id,name',
        'dispatchJob:id,reference,title,site',
        'operationalAsset:id,code,name',
        'acknowledgedBy:id,name',
        'resolvedBy:id,name',
        'cancelledBy:id,name',
        'deliveryAttempts',
    ];

    public function __construct(private readonly SosRowSearch $search) {}

    /** @return LengthAwarePaginator<int, SosIncident> */
    public function paginate(SosHistoryFilters $filters): LengthAwarePaginator
    {
        $query = $this->scoped($filters)->with(self::RELATIONS);

        match ($filters->outcome) {
            'resolved', 'cancelled' => $query->where('status', $filters->outcome),
            'active' => $query->unresolved(),
            default => $query,
        };
        $filters->includeOpen
            ? $query->orderByDesc('received_at')
            : $query->orderByRaw('COALESCE(resolved_at, cancelled_at, received_at) DESC');

        return $query->orderByDesc('id')->paginate(self::PER_PAGE, ['*'], 'page', $filters->page);
    }

    /**
     * Every outcome within the same search and days, whichever one is shown.
     *
     * @return array{all: int, active: int, resolved: int, cancelled: int}
     */
    public function counts(SosHistoryFilters $filters): array
    {
        $totals = $this->scoped($filters)->toBase()
            ->select('status')->selectRaw('COUNT(*) AS total')->groupBy('status')
            ->pluck('total', 'status');
        $resolved = (int) ($totals[SosIncidentStatus::Resolved->value] ?? 0);
        $cancelled = (int) ($totals[SosIncidentStatus::Cancelled->value] ?? 0);
        $all = (int) $totals->sum();

        return ['all' => $all, 'active' => $all - $resolved - $cancelled, 'resolved' => $resolved, 'cancelled' => $cancelled];
    }

    /**
     * The rows as the history has always been shown, read only.
     *
     * @param  Collection<int, SosIncident>  $incidents
     * @return list<array<string, mixed>>
     */
    public function rows(Collection $incidents): array
    {
        $cutoff = CarbonImmutable::now()->subDays((int) config('sos.coordinate_retention_days', 30));

        return array_values(array_map(
            fn (array $row): array => $this->withinRetention($row, $cutoff),
            SafetyWorkspaceViewModel::activeSosIncidents($incidents, false),
        ));
    }

    /**
     * A position older than the window is withheld even before the pruning job reaches it (BR-SOS-008).
     *
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function withinRetention(array $row, CarbonImmutable $cutoff): array
    {
        $capturedAt = $row['location']['captured_at'] ?? null;
        if ($capturedAt === null || CarbonImmutable::parse($capturedAt)->greaterThan($cutoff)) {
            return $row;
        }

        $ended = CarbonImmutable::parse($capturedAt)->addDays((int) config('sos.coordinate_retention_days', 30));

        return [...$row, 'location' => null, 'location_pruned_at' => $row['location_pruned_at'] ?? $ended->toIso8601String()];
    }

    /** @return Builder<SosIncident> */
    private function scoped(SosHistoryFilters $filters): Builder
    {
        $query = SosIncident::query();

        if (! $filters->includeOpen) {
            $query->whereIn('status', self::CLOSED);
        }
        if ($filters->from !== null) {
            $query->where('received_at', '>=', $this->startOfDay($filters->from));
        }
        if ($filters->to !== null) {
            $query->where('received_at', '<', $this->startOfDay($filters->to)->addDay());
        }
        if ($filters->search !== null) {
            $this->search->apply($query, $filters->search);
        }

        return $query;
    }

    private function startOfDay(string $day): CarbonImmutable
    {
        return CarbonImmutable::parse($day, self::TIMEZONE)->startOfDay()->utc();
    }
}
