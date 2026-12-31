<?php

namespace App\Platform\Workspace\Queries;

use App\Modules\Fuel\Enums\FuelNoReceiptReason;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Gate;

final class WorkspaceFuelRequestsQuery
{
    /**
     * @param  array{
     *     search?: string|null,
     *     status?: string|null,
     *     fuel_source?: string|null,
     *     page?: int|null,
     *     per_page?: int|null,
     * }  $filters
     * @return LengthAwarePaginator<int, FuelRequest>
     */
    public function paginate(User $user, array $filters = []): LengthAwarePaginator
    {
        if (! Gate::forUser($user)->allows('viewAny', FuelRequest::class)) {
            /** @var LengthAwarePaginator<int, FuelRequest> $emptyPaginator */
            $emptyPaginator = new LengthAwarePaginator([], 0, 25, 1, ['path' => request()->url()]);

            return $emptyPaginator;
        }

        $query = FuelRequest::query()->visibleTo($user);
        $nowSql = now()->toDateTimeString();

        $status = $filters['status'] ?? 'all';
        if ($status === 'pending') {
            $query->whereIn('status', [FuelRequestStatus::Submitted->value, FuelRequestStatus::Forwarded->value])
                ->orderByRaw("CASE urgency WHEN 'critical' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END");
        } elseif ($status === 'anomalies') {
            $query->whereHas('logs', fn (Builder $q) => $q->where('is_anomaly', true)->whereNull('anomaly_reviewed_at'));
        } elseif ($status === 'receipt_review') {
            $query->whereExists(function ($sub): void {
                $sub->selectRaw('1')
                    ->from('fuel_logs')
                    ->whereColumn('fuel_logs.fuel_request_id', 'fuel_requests.id')
                    ->whereNull('fuel_logs.receipt_path')
                    ->whereNotNull('fuel_logs.no_receipt_reason')
                    ->whereNull('fuel_logs.receipt_reviewed_at')
                    ->whereRaw("NOT (COALESCE(fuel_requests.fuel_source, '') = ? AND fuel_logs.no_receipt_reason = ?)", [
                        FuelSource::OnSiteBowser->value,
                        FuelNoReceiptReason::OnSiteBowser->value,
                    ]);
            });
        } elseif ($status === 'active_po') {
            $query->where('status', FuelRequestStatus::Verified->value)
                ->where('fuel_source', FuelSource::PetronPartner->value)
                ->whereNotNull('po_number')
                ->where(fn (Builder $q) => $q->whereNull('po_expires_at')->orWhere('po_expires_at', '>', $nowSql));
        } elseif ($status === 'expired_po') {
            $query->where('status', FuelRequestStatus::Verified->value)
                ->where('fuel_source', FuelSource::PetronPartner->value)
                ->whereNotNull('po_number')
                ->whereNotNull('po_expires_at')
                ->where('po_expires_at', '<=', $nowSql);
        } elseif (in_array($status, ['submitted', 'forwarded', 'approved', 'verified', 'logged', 'rejected', 'withdrawn', 'cancelled'], true)) {
            $query->where('status', $status);
        }

        $fuelSource = FuelSource::tryFrom(QueryText::from($filters['fuel_source'] ?? null));
        if ($fuelSource !== null) {
            $query->where('fuel_source', $fuelSource->value);
        }

        $search = QueryText::from($filters['search'] ?? null);
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
            $query->where(function (Builder $q) use ($pattern): void {
                $q->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(purpose) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(fuel_type) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(COALESCE(po_number, '')) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(COALESCE(external_po_number, '')) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(COALESCE(authorized_station_name, '')) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereHas('requester', fn ($u) => $u->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern]))
                    ->orWhereHas('asset', fn ($a) => $a->whereRaw("LOWER(code) LIKE ? ESCAPE '!'", [$pattern])
                        ->orWhereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern])
                        ->orWhereRaw("LOWER(COALESCE(registration_number, '')) LIKE ? ESCAPE '!'", [$pattern]))
                    ->orWhereHas('job', fn ($j) => $j->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern])
                        ->orWhereRaw("LOWER(title) LIKE ? ESCAPE '!'", [$pattern]))
                    ->orWhereHas('logs', fn ($l) => $l->whereRaw("LOWER(COALESCE(receipt_number, '')) LIKE ? ESCAPE '!'", [$pattern]));
            });
        }

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $pageNumber = max(1, (int) ($filters['page'] ?? 1));

        /** @var LengthAwarePaginator<int, FuelRequest> $paginator */
        $paginator = $this->withWorkspaceRelations($query)
            ->latest('created_at')
            ->latest('id')
            ->paginate($perPage, ['*'], 'fuel_page', $pageNumber);

        return $paginator;
    }

    public function findVisibleById(User $user, int $id): ?FuelRequest
    {
        if ($id <= 0 || ! Gate::forUser($user)->allows('viewAny', FuelRequest::class)) {
            return null;
        }

        /** @var FuelRequest|null $request */
        $request = $this->withWorkspaceRelations(
            FuelRequest::query()->visibleTo($user)->whereKey($id),
        )->first();

        return $request;
    }

    /**
     * @param  Builder<FuelRequest>  $query
     * @return Builder<FuelRequest>
     */
    private function withWorkspaceRelations(Builder $query): Builder
    {
        return $query->with([
            'requester:id,name',
            'approver:id,name',
            'verifier:id,name',
            'poIssuer:id,name',
            'supersededFrom:id,reference,po_number,client_request_id',
            'supersededBy:id,superseded_from_request_id,reference,po_number',
            'job:id,reference,title',
            'asset:id,code,name,kind,subtype,registration_number,manufacturer,model,meter_type,meter_value,baseline_burn_rate,burn_rate_unit',
            'shift.user:id,name',
            'logs.recorder:id,name',
            'logs.anomalyReviewer:id,name',
            'logs.attachments',
        ]);
    }

    /**
     * @return array{
     *     total: int,
     *     pending: int,
     *     approved: int,
     *     verified: int,
     *     logged: int,
     *     rejected: int,
     *     withdrawn: int,
     *     cancelled: int,
     *     anomalies: int,
     *     receipt_review: int,
     *     active_po: int,
     *     expired_po: int
     * }
     */
    public function counts(User $user): array
    {
        if (! Gate::forUser($user)->allows('viewAny', FuelRequest::class)) {
            return [
                'total' => 0,
                'pending' => 0,
                'approved' => 0,
                'verified' => 0,
                'logged' => 0,
                'rejected' => 0,
                'withdrawn' => 0,
                'cancelled' => 0,
                'anomalies' => 0,
                'receipt_review' => 0,
                'active_po' => 0,
                'expired_po' => 0,
            ];
        }

        $nowSql = now()->toDateTimeString();

        /** @var object{
         *     total?: int|string|null,
         *     pending?: int|string|null,
         *     approved?: int|string|null,
         *     verified?: int|string|null,
         *     logged?: int|string|null,
         *     rejected?: int|string|null,
         *     withdrawn?: int|string|null,
         *     cancelled?: int|string|null,
         *     anomalies?: int|string|null,
         *     receipt_review?: int|string|null,
         *     active_po?: int|string|null,
         *     expired_po?: int|string|null
         * }|null $stats
         */
        $stats = FuelRequest::query()
            ->visibleTo($user)
            ->toBase()
            ->selectRaw("
                COUNT(*) AS total,
                COUNT(CASE WHEN status IN ('submitted', 'forwarded') THEN 1 END) AS pending,
                COUNT(CASE WHEN status = 'approved' THEN 1 END) AS approved,
                COUNT(CASE WHEN status = 'verified' THEN 1 END) AS verified,
                COUNT(CASE WHEN status = 'logged' THEN 1 END) AS logged,
                COUNT(CASE WHEN status = 'rejected' THEN 1 END) AS rejected,
                COUNT(CASE WHEN status = 'withdrawn' THEN 1 END) AS withdrawn,
                COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled,
                COUNT(CASE WHEN EXISTS (
                    SELECT 1 FROM fuel_logs
                    WHERE fuel_logs.fuel_request_id = fuel_requests.id
                      AND fuel_logs.is_anomaly = ?
                      AND fuel_logs.anomaly_reviewed_at IS NULL
                ) THEN 1 END) AS anomalies,
                COUNT(CASE WHEN EXISTS (
                    SELECT 1 FROM fuel_logs
                    WHERE fuel_logs.fuel_request_id = fuel_requests.id
                      AND fuel_logs.receipt_path IS NULL
                      AND fuel_logs.no_receipt_reason IS NOT NULL
                      AND fuel_logs.receipt_reviewed_at IS NULL
                      AND NOT (
                          COALESCE(fuel_requests.fuel_source, '') = ?
                          AND fuel_logs.no_receipt_reason = ?
                      )
                ) THEN 1 END) AS receipt_review,
                COUNT(CASE WHEN status = 'verified'
                    AND fuel_source = ?
                    AND po_number IS NOT NULL
                    AND (po_expires_at IS NULL OR po_expires_at > ?)
                THEN 1 END) AS active_po,
                COUNT(CASE WHEN status = 'verified'
                    AND fuel_source = ?
                    AND po_number IS NOT NULL
                    AND po_expires_at IS NOT NULL
                    AND po_expires_at <= ?
                THEN 1 END) AS expired_po
            ", [
                true,
                FuelSource::OnSiteBowser->value,
                FuelNoReceiptReason::OnSiteBowser->value,
                FuelSource::PetronPartner->value,
                $nowSql,
                FuelSource::PetronPartner->value,
                $nowSql,
            ])
            ->first();

        return [
            'total' => (int) ($stats->total ?? 0),
            'pending' => (int) ($stats->pending ?? 0),
            'approved' => (int) ($stats->approved ?? 0),
            'verified' => (int) ($stats->verified ?? 0),
            'logged' => (int) ($stats->logged ?? 0),
            'rejected' => (int) ($stats->rejected ?? 0),
            'withdrawn' => (int) ($stats->withdrawn ?? 0),
            'cancelled' => (int) ($stats->cancelled ?? 0),
            'anomalies' => (int) ($stats->anomalies ?? 0),
            'receipt_review' => (int) ($stats->receipt_review ?? 0),
            'active_po' => (int) ($stats->active_po ?? 0),
            'expired_po' => (int) ($stats->expired_po ?? 0),
        ];
    }
}
