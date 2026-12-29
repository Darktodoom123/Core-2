<?php

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Models\RentalReservation;
use App\Modules\Rental\ViewModels\RentalHandoffViewModel;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

final class DispatchDeskIncomingQuery
{
    private const int PER_PAGE = 25;

    /**
     * @param  'all'|'service'|'rental'  $type
     * @return array{
     *     items: list<array{key: string, mode: 'service'|'rental', sourceLabel: string, reference: string, client: string, detail: string, status: string, sourceId: int, dispatch_jobs_count?: int, hasEvidence?: bool, evidenceSignee?: string|null}>,
     *     service_requests: list<array<string, mixed>>,
     *     rental_handoffs: list<array<string, mixed>>,
     *     total: int,
     *     counts: array{total: int, service: int, rental: int},
     *     current_page: int,
     *     last_page: int,
     *     per_page: int
     * }
     */
    public function paginate(
        User $user,
        int $page,
        ?int $focusServiceRequestId = null,
        string $type = 'all',
        ?string $search = null,
        bool $includeDispatched = false,
    ): array {
        $unfilteredCounts = $this->counts($user);
        $sources = $this->sourceQueries($user, $type, $search, $includeDispatched);
        $union = $this->union($sources);
        $base = DB::query()->fromSub($union, 'incoming_handoffs');
        $total = ($type === 'all' && ($search === null || trim($search) === '') && ! $includeDispatched)
            ? $unfilteredCounts['total']
            : (int) (clone $base)->count();
        $lastPage = max(1, (int) ceil($total / self::PER_PAGE));
        $currentPage = min($page, $lastPage);
        $rows = $base
            ->orderBy('priority_rank')
            ->orderBy('requested_is_null')
            ->orderBy('requested_at')
            ->orderByDesc('created_at')
            ->orderBy('source_type')
            ->orderBy('id')
            ->offset(($currentPage - 1) * self::PER_PAGE)
            ->limit(self::PER_PAGE)
            ->get();

        $idsBySource = $rows->groupBy('source_type')->map(
            static fn (Collection $sourceRows): array => array_values($sourceRows->pluck('id')->map(static fn (mixed $id): int => (int) $id)->all()),
        );

        $serviceIds = $idsBySource->get('service', []);
        $serviceRequests = $this->serviceRequests($serviceIds);
        $unfilteredServiceQuery = $this->sourceQueries($user, includeDispatched: $includeDispatched)['service'] ?? null;
        if ($focusServiceRequestId !== null && $unfilteredServiceQuery !== null && ! in_array($focusServiceRequestId, $serviceIds, true)) {
            $focusExists = (clone $unfilteredServiceQuery)
                ->where('incoming.id', $focusServiceRequestId)
                ->exists();

            if ($focusExists) {
                $serviceRequests = [...$serviceRequests, ...$this->serviceRequests([$focusServiceRequestId])];
            }
        }
        $rentalHandoffs = $this->rentalHandoffs($idsBySource->get('rental', []));
        $serviceById = collect($serviceRequests)->keyBy('id');
        $rentalById = collect($rentalHandoffs)->keyBy('id');

        $items = [];
        foreach ($rows as $row) {
            $id = (int) $row->id;
            $item = match ($row->source_type) {
                'service' => $this->serviceItem($serviceById->get($id)),
                'rental' => $this->rentalItem($rentalById->get($id)),
                default => null,
            };

            if ($item !== null) {
                $items[] = $item;
            }
        }

        return [
            'items' => $items,
            'service_requests' => $serviceRequests,
            'rental_handoffs' => $rentalHandoffs,
            'total' => $total,
            'counts' => [
                'total' => $unfilteredCounts['total'],
                'service' => $unfilteredCounts['by_source']['service'],
                'rental' => $unfilteredCounts['by_source']['rental'],
            ],
            'current_page' => $currentPage,
            'last_page' => $lastPage,
            'per_page' => self::PER_PAGE,
        ];
    }

    /** @return array{total: int, by_source: array{service: int, rental: int}} */
    public function counts(User $user): array
    {
        $counts = ['service' => 0, 'rental' => 0];
        $sources = $this->sourceQueries($user);
        if ($sources !== []) {
            $bySource = DB::query()->fromSub($this->union($sources), 'incoming_sources')
                ->selectRaw('source_type, COUNT(*) as aggregate')
                ->groupBy('source_type')
                ->pluck('aggregate', 'source_type');
            $counts = [
                'service' => (int) ($bySource['service'] ?? 0),
                'rental' => (int) ($bySource['rental'] ?? 0),
            ];
        }

        return [
            'total' => array_sum($counts),
            'by_source' => $counts,
        ];
    }

    /**
     * The same total as counts(), as one query to combine with others; null when the user has no incoming work.
     */
    public function totalQuery(User $user): ?Builder
    {
        $sources = $this->sourceQueries($user);

        return $sources === [] ? null : DB::query()->fromSub($this->union($sources), 'incoming_sources');
    }

    /**
     * @param  'all'|'service'|'rental'  $type
     * @return array<string, Builder>
     */
    private function sourceQueries(User $user, string $type = 'all', ?string $search = null, bool $includeDispatched = false): array
    {
        if (! $user->can(PermissionName::DispatchCreate->value)) {
            return [];
        }

        $needle = $search !== null && trim($search) !== ''
            ? '%'.mb_strtolower(trim($search)).'%'
            : null;

        $queries = [];

        if ($type === 'all' || $type === 'service') {
            $service = DB::table('service_requests as incoming')
                ->join('clients as client', 'client.id', '=', 'incoming.client_id')
                ->whereNull('client.deleted_at')
                ->whereNull('incoming.deleted_at')
                ->whereIn('incoming.status', ['submitted', 'dispatching'])
                ->when(! $includeDispatched, static fn (Builder $query) => $query->whereNotExists(static fn (Builder $jobs) => $jobs
                    ->selectRaw('1')
                    ->from('dispatch_jobs')
                    ->whereColumn('dispatch_jobs.service_request_id', 'incoming.id')
                    ->whereNull('dispatch_jobs.deleted_at')))
                ->selectRaw(
                    "'service' as source_type, incoming.id, incoming.created_at, ".
                    "CASE incoming.priority WHEN 'emergency' THEN 1 WHEN 'priority' THEN 2 ELSE 3 END as priority_rank, ".
                    'CASE WHEN incoming.scheduled_date IS NULL THEN 1 ELSE 0 END as requested_is_null, '.
                    'CAST(incoming.scheduled_date AS VARCHAR(32)) as requested_at',
                );

            if ($needle !== null) {
                $service->where(static function (Builder $query) use ($needle): void {
                    $query->whereRaw("LOWER(COALESCE(incoming.reference, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(client.company_name, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(incoming.project_name, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(incoming.service_type, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(incoming.location, '')) LIKE ?", [$needle]);
                });
            }

            $queries['service'] = $service;
        }

        if (($type === 'all' || $type === 'rental') && $user->can(PermissionName::RentalView->value)) {
            $rental = DB::table('rental_reservations as incoming')
                ->join('clients as client', 'client.id', '=', 'incoming.client_id')
                ->whereNull('client.deleted_at')
                ->whereNull('incoming.deleted_at')
                ->where('incoming.status', 'reserved')
                ->where('incoming.fulfillment_mode', RentalFulfillmentMode::Delivery->value)
                ->whereNull('incoming.dispatch_job_id')
                ->selectRaw(
                    "'rental' as source_type, incoming.id, incoming.created_at, ".
                    '3 as priority_rank, '.
                    'CASE WHEN incoming.start_date IS NULL THEN 1 ELSE 0 END as requested_is_null, '.
                    'CAST(incoming.start_date AS VARCHAR(32)) as requested_at',
                );

            if ($needle !== null) {
                $rental->where(static function (Builder $query) use ($needle): void {
                    $query->whereRaw("LOWER(COALESCE(incoming.reference, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(client.company_name, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(incoming.delivery_location, '')) LIKE ?", [$needle])
                        ->orWhereRaw("LOWER(COALESCE(incoming.notes, '')) LIKE ?", [$needle]);
                });
            }

            $queries['rental'] = $rental;
        }

        return $queries;
    }

    /** @param array<string, Builder> $sources */
    private function union(array $sources): Builder
    {
        $queries = array_values($sources);
        $union = array_shift($queries) ?? DB::query()
            ->selectRaw(
                'CAST(NULL AS VARCHAR(16)) as source_type, '.
                'CAST(NULL AS BIGINT) as id, '.
                'CAST(NULL AS TIMESTAMP) as created_at, '.
                'CAST(NULL AS INTEGER) as priority_rank, '.
                'CAST(NULL AS INTEGER) as requested_is_null, '.
                'CAST(NULL AS VARCHAR(32)) as requested_at',
            )
            ->whereRaw('1 = 0');

        foreach ($queries as $query) {
            $union->unionAll($query);
        }

        return $union;
    }

    /** @param list<int> $ids
     * @return list<array<string, mixed>>
     */
    private function serviceRequests(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        $requests = ServiceRequest::query()
            ->with('client:id,code,company_name')
            ->withCount('dispatchJobs')
            ->whereKey($ids)
            ->get()
            ->keyBy('id');

        return array_values(OperationsWorkspaceViewModel::serviceRequests($requests->values()));
    }

    /** @param list<int> $ids
     * @return list<array<string, mixed>>
     */
    private function rentalHandoffs(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        $reservations = RentalReservation::query()
            ->with(['client:id,code,company_name', 'latestHandoverEvidence', 'items.asset:id,code,name,kind'])
            ->whereKey($ids)
            ->get();

        return array_values(RentalHandoffViewModel::collection($reservations));
    }

    /** @param array<string, mixed>|null $request
     * @return array{key: string, mode: 'service', sourceLabel: string, reference: string, client: string, detail: string, status: string, sourceId: int, dispatch_jobs_count?: int}|null
     */
    private function serviceItem(?array $request): ?array
    {
        if ($request === null) {
            return null;
        }

        return [
            'key' => 'service-'.$request['id'],
            'mode' => 'service',
            'sourceLabel' => 'Service request',
            'reference' => $request['reference'],
            'client' => $request['client']['company_name'],
            'detail' => $request['project_name'] ?: ($request['service_type'] ?: ($request['location'] ?: 'Service demand awaiting dispatch')),
            'status' => $request['status']['label'],
            'sourceId' => $request['id'],
            'dispatch_jobs_count' => (int) ($request['dispatch_jobs_count'] ?? 0),
        ];
    }

    /** @param array<string, mixed>|null $handoff
     * @return array{key: string, mode: 'rental', sourceLabel: string, reference: string, client: string, detail: string, status: string, sourceId: int, hasEvidence: bool, evidenceSignee: string|null}|null
     */
    private function rentalItem(?array $handoff): ?array
    {
        if ($handoff === null) {
            return null;
        }

        return [
            'key' => 'rental-'.$handoff['id'],
            'mode' => 'rental',
            'sourceLabel' => 'Rental delivery',
            'reference' => $handoff['reference'],
            'client' => $handoff['client']['company_name'],
            'detail' => $handoff['location'] ?: 'Delivery location needs review',
            'status' => $handoff['status']['label'],
            'sourceId' => $handoff['id'],
            'hasEvidence' => $handoff['has_evidence'],
            'evidenceSignee' => $handoff['evidence_signee'],
        ];
    }
}
