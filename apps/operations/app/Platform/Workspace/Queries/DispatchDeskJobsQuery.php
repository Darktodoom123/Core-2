<?php

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;

final class DispatchDeskJobsQuery
{
    private const array PREPARATION = DispatchAttentionRules::PREPARATION;

    private const array EXECUTION = DispatchAttentionRules::EXECUTION;

    private const int PER_PAGE = 25;

    /** The most jobs one calendar answer carries; `truncated` says when there are more. */
    public const int CALENDAR_LIMIT = 500;

    public function __construct(private readonly DispatchAttentionRules $attention) {}

    /**
     * @param  array{view: string, q?: string|null, source?: string, page?: int|string, ends_after?: string|null, starts_before?: string|null, attention?: bool, delayed?: bool, stage?: string|null, outcome?: string|null, needs_assignment?: bool, calendar?: bool}  $filters
     * @return LengthAwarePaginator<int, DispatchJob>
     */
    public function paginate(User $user, array $filters): LengthAwarePaginator
    {
        $query = $this->query($user, $filters);

        return $query
            ->orderByRaw("CASE WHEN status IN ('dispatched', 'accepted', 'en_route', 'arrived', 'working') THEN 0 WHEN status IN ('draft', 'pending_approval', 'scheduled') THEN 1 ELSE 2 END")
            ->orderByRaw("CASE WHEN status NOT IN ('completed', 'cancelled') AND scheduled_start IS NULL THEN 0 ELSE 1 END")
            ->orderByRaw("CASE WHEN status NOT IN ('completed', 'cancelled') THEN scheduled_start END ASC")
            ->orderByRaw("CASE WHEN status IN ('completed', 'cancelled') THEN COALESCE(completed_at, cancelled_at, updated_at) END DESC")
            ->orderByDesc('id')
            ->paginate(
                ($filters['calendar'] ?? false) ? self::CALENDAR_LIMIT : self::PER_PAGE,
                ['*'],
                'page',
                ($filters['calendar'] ?? false) ? 1 : (int) ($filters['page'] ?? 1),
            );
    }

    /**
     * Unpaginated server counts for the Dispatch Desk header subtitle and
     * "In progress" scope tab so counts stay accurate across >100 jobs and
     * include 'accepted' jobs.
     *
     * @return array{in_progress: int, needs_attention: int, needs_assignment: int}
     */
    public function counts(User $user): array
    {
        return [
            'in_progress' => $this->query($user, ['view' => 'in-progress'])->count(),
            'needs_attention' => $this->attentionCount($user, ['view' => 'schedule']),
            'needs_assignment' => $this->query($user, ['view' => 'schedule'])
                ->where(fn (Builder $jobs) => $this->attention->incomplete($jobs))->count(),
        ];
    }

    /**
     * @param  array{view: string, q?: string|null, source?: string, page?: int|string, ends_after?: string|null, starts_before?: string|null, attention?: bool, delayed?: bool, stage?: string|null, outcome?: string|null, needs_assignment?: bool, calendar?: bool}  $filters
     */
    public function attentionCount(User $user, array $filters): int
    {
        if ($filters['view'] === 'history') {
            return 0;
        }

        $filters['attention'] = true;
        $filters['delayed'] = false;
        $filters['stage'] = null;
        $filters['needs_assignment'] = false;

        return $this->query($user, $filters)->count();
    }

    /**
     * @param  array{view: string, q?: string|null, source?: string, page?: int|string, ends_after?: string|null, starts_before?: string|null, attention?: bool, delayed?: bool, stage?: string|null, outcome?: string|null, needs_assignment?: bool, calendar?: bool}  $filters
     */
    public function needsAssignmentCount(User $user, array $filters): int
    {
        if ($filters['view'] !== 'schedule') {
            return 0;
        }

        $filters['attention'] = false;
        $filters['delayed'] = false;
        $filters['stage'] = null;
        $filters['needs_assignment'] = true;

        return $this->query($user, $filters)->count();
    }

    /**
     * Unpaginated server-side counts for In progress stage chips so counts stay
     * accurate across >25 jobs and remain visible when a single stage chip is active.
     *
     * @param  array{view: string, q?: string|null, source?: string, page?: int|string, ends_after?: string|null, starts_before?: string|null, attention?: bool, delayed?: bool, stage?: string|null, outcome?: string|null, needs_assignment?: bool, calendar?: bool}  $filters
     * @return array{dispatched: int, en_route: int, arrived: int, working: int}
     */
    public function stageCounts(User $user, array $filters): array
    {
        if ($filters['view'] !== 'in-progress') {
            return [
                'dispatched' => 0,
                'en_route' => 0,
                'arrived' => 0,
                'working' => 0,
            ];
        }

        $filters['stage'] = null;
        $rows = $this->query($user, $filters)
            ->reorder()
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        return [
            'dispatched' => (int) ($rows['dispatched'] ?? 0) + (int) ($rows['accepted'] ?? 0),
            'en_route' => (int) ($rows['en_route'] ?? 0),
            'arrived' => (int) ($rows['arrived'] ?? 0),
            'working' => (int) ($rows['working'] ?? 0),
        ];
    }

    /** @param array{view: string, q?: string|null, page?: int|string, source?: string, ends_after?: string|null, starts_before?: string|null, attention?: bool, delayed?: bool, stage?: string|null, outcome?: string|null, needs_assignment?: bool, calendar?: bool} $filters
     * @return Builder<DispatchJob>
     */
    private function query(User $user, array $filters): Builder
    {
        $canViewAllAssignments = $user->can(PermissionName::AssignmentsViewAll->value);
        $query = DispatchJob::query()->visibleTo($user)->with([
            'personnelAssignments' => fn ($assignment) => $assignment->whereNull('active_until')
                ->when(! $canViewAllAssignments, fn ($assignment) => $assignment->where('user_id', $user->id))
                ->with('user:id,name'),
            ...DispatchJob::declinesVisibleTo($user),
            'assetAssignments' => fn ($assignment) => $assignment->whereNull('active_until')->with('asset:id,code,name'),
            'source', 'serviceRequest' => fn ($query) => $query->select(['id', 'reference', 'status'])->withCount('dispatchJobs'), 'canonicalHandoff',
            'latestDelay.reporter:id,name', 'latestDelay.operationalAsset:id,code,name',
        ])->whereIn('status', match ($filters['view']) {
            'history' => ['completed', 'cancelled'],
            'in-progress' => self::EXECUTION,
            default => [...self::PREPARATION, ...self::EXECUTION],
        });

        if ($filters['view'] === 'schedule' && isset($filters['starts_before'], $filters['ends_after'])) {
            $startsBefore = CarbonImmutable::parse($filters['starts_before'])->utc();
            $endsAfter = CarbonImmutable::parse($filters['ends_after'])->utc();
            $query->where(function (Builder $interval) use ($startsBefore, $endsAfter): void {
                $interval->where(function (Builder $dated) use ($startsBefore, $endsAfter): void {
                    $dated->where('scheduled_start', '<', $startsBefore)
                        ->where('scheduled_end', '>', $endsAfter)
                        ->whereColumn('scheduled_end', '>', 'scheduled_start');
                })->orWhere(fn (Builder $undated) => $undated->whereIn('status', self::PREPARATION)
                    ->whereNull('scheduled_start')->whereNull('scheduled_end'));
            });
        }

        if (($filters['attention'] ?? false) && $filters['view'] !== 'history') {
            $this->attention->apply($query, $user);
        }

        if (($filters['delayed'] ?? false) && $filters['view'] === 'in-progress') {
            $query->where(fn (Builder $job) => $this->attention->lateOrDelayed($job));
        }

        $stage = $filters['stage'] ?? null;
        if ($filters['view'] === 'in-progress' && is_string($stage) && $stage !== '') {
            if ($stage === 'dispatched') {
                $query->whereIn('status', ['dispatched', 'accepted']);
            } else {
                $query->where('status', $stage);
            }
        }

        $outcome = $filters['outcome'] ?? 'all';
        if ($filters['view'] === 'history' && in_array($outcome, ['completed', 'cancelled'], true)) {
            $query->where('status', $outcome);
        }

        if (($filters['needs_assignment'] ?? false) && $filters['view'] === 'schedule') {
            $query->whereIn('status', self::PREPARATION)->where(fn (Builder $jobs) => $this->attention->incomplete($jobs));
        }

        $source = $filters['source'] ?? 'all';
        if ($source !== 'all') {
            $this->filterSource($query, $source);
        }

        $search = trim($filters['q'] ?? '');
        if ($search !== '') {
            // Escape LIKE wildcards so a typed reference is a literal substring.
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
            $query->where(function (Builder $matching) use ($pattern): void {
                foreach (['reference', 'title', 'client', 'site', 'source_reference'] as $column) {
                    $matching->orWhereRaw("LOWER({$column}) LIKE ? ESCAPE '!'", [$pattern]);
                }
                $matching->orWhereHasMorph('source', [ServiceRequest::class, RentalReservation::class],
                    fn (Builder $source) => $source->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern]))
                    ->orWhereHas('serviceRequest', fn (Builder $source) => $source->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern]))
                    ->orWhereHas('canonicalHandoff', fn (Builder $handoff) => $handoff
                        ->whereRaw("LOWER(external_reference) LIKE ? ESCAPE '!'", [$pattern])
                        ->orWhereRaw("LOWER(source_reference) LIKE ? ESCAPE '!'", [$pattern]));
            });
        }

        return $query;
    }

    /** @param Builder<DispatchJob> $query */
    private function filterSource(Builder $query, string $source): void
    {
        // Match the view model's explicit source, legacy service, then canonical fallback.
        $query->where(function (Builder $matching) use ($source): void {
            $matching->where('source_type', $source)->orWhere(function (Builder $legacy) use ($source): void {
                $legacy->whereNull('source_type')->where(function (Builder $fallback) use ($source): void {
                    if ($source === 'service_request') {
                        $fallback->whereNotNull('service_request_id')->orWhere(fn (Builder $canonical) => $canonical
                            ->whereNull('service_request_id')
                            ->whereHas('canonicalHandoff', fn (Builder $handoff) => $handoff->where('source_type', $source)));

                        return;
                    }
                    $fallback->whereNull('service_request_id')->where(function (Builder $canonical) use ($source): void {
                        $canonical->whereHas('canonicalHandoff', fn (Builder $handoff) => $handoff->where('source_type', $source));
                        if ($source === 'manual') {
                            $canonical->orWhereDoesntHave('canonicalHandoff');
                        }
                    });
                });
            });
        });
    }
}
