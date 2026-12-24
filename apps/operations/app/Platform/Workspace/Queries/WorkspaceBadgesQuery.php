<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fleet\Enums\AssetDocumentStatus;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;

/**
 * Shared sidebar badge counts for the workspace shell and standalone subpages
 * (Dispatch Detail, Account) so navigation counts stay consistent everywhere.
 */
final class WorkspaceBadgesQuery
{
    /**
     * @return array{
     *     jobs: int,
     *     pending_approvals: int,
     *     unread_notifications: int,
     *     blocking_assets: int,
     *     blocking_assets_by_scope: array<string, int>,
     *     pending_fuel: int,
     *     active_sos: int
     * }
     */
    public function forUser(User $user, ?int $activeSosCount = null): array
    {
        $jobs = Gate::forUser($user)->allows('viewAny', DispatchJob::class)
            ? DispatchJob::query()->visibleTo($user)->count()
            : 0;

        $approvalKinds = ApprovalRequest::pendingDispatchKindsFor($user);
        $pendingApprovals = $approvalKinds === []
            ? 0
            : ApprovalRequest::query()
                ->whereIn('kind', $approvalKinds)
                ->where('status', 'pending')
                ->where('subject_type', (new DispatchJob)->getMorphClass())
                ->whereIn('subject_id', DispatchJob::query()
                    ->visibleTo($user)
                    ->whereNotIn('status', [DispatchStatus::Completed->value, DispatchStatus::Cancelled->value])
                    ->select('id'))
                ->count();

        $unreadNotifications = Notification::query()
            ->where('notifiable_type', $user->getMorphClass())
            ->where('notifiable_id', $user->id)
            ->where('status', '!=', 'read')
            ->whereNull('read_at')
            ->count();

        // Blocked (non-dispatchable) assets per sidebar page, aligned with WorkspaceAssetsViewModel in one query.
        $blockingKinds = Gate::forUser($user)->allows('viewAny', OperationalAsset::class)
            ? $this->applyNonDispatchableFilter(OperationalAsset::query()->visibleTo($user))
                ->toBase()
                ->selectRaw('kind, count(*) as aggregate')
                ->groupBy('kind')
                ->pluck('aggregate', 'kind')
                ->map(static fn (mixed $count): int => (int) $count)
            : collect();
        $blockingAssets = (int) $blockingKinds->sum();
        $blockingAssetsByScope = collect(WorkspaceAssetsQuery::SCOPE_KINDS)
            ->map(static fn (array $kinds): int => (int) $blockingKinds->only($kinds)->sum())
            ->all();

        $pendingFuel = Gate::forUser($user)->allows('viewAny', FuelRequest::class)
            ? FuelRequest::query()->visibleTo($user)->whereIn('status', ['forwarded', 'submitted'])->count()
            : 0;

        $resolvedActiveSos = $activeSosCount ?? $this->countActiveSos($user);

        return [
            'jobs' => $jobs,
            'pending_approvals' => $pendingApprovals,
            'unread_notifications' => $unreadNotifications,
            'blocking_assets' => $blockingAssets,
            'blocking_assets_by_scope' => $blockingAssetsByScope,
            'pending_fuel' => $pendingFuel,
            'active_sos' => $resolvedActiveSos,
        ];
    }

    /**
     * Mirror WorkspaceAssetsViewModel / AssetInspectionReadiness / AssetPermitCompliance
     * non-dispatchable conditions inside a single SQL query (status, open blocking
     * work orders, missing/invalidated workshop inspection, or blocking permit).
     *
     * @param  Builder<OperationalAsset>  $query
     * @return Builder<OperationalAsset>
     */
    private function applyNonDispatchableFilter(Builder $query): Builder
    {
        $today = CarbonImmutable::now('Asia/Manila')->toDateString();
        $requiredPermits = (array) config('fleet.required_permits', []);
        $blockMissingPermits = (bool) config('fleet.block_missing_permits', false);

        return $query->where(static function (Builder $blocked) use ($today, $requiredPermits, $blockMissingPermits): void {
            // 1. Operational status prevents dispatch.
            $blocked->whereNotIn('operational_assets.status', [
                AssetStatus::Available->value,
                AssetStatus::ReadyForService->value,
            ]);

            // 2. Open dispatch-blocking maintenance work order.
            $blocked->orWhereHas('maintenanceWorkOrders', static function (Builder $orders): void {
                $orders->where('dispatch_blocking', true)->whereNull('released_at');
            });

            // 3. Missing or invalidated workshop inspection clearance (BR-AST-007).
            $blocked->orWhereNotExists(static function (QueryBuilder $passing): void {
                $passing->selectRaw('1')
                    ->from('inspections as p')
                    ->whereColumn('p.operational_asset_id', 'operational_assets.id')
                    ->where('p.result', 'passed')
                    ->whereNotNull('p.completed_at')
                    ->whereNotExists(static function (QueryBuilder $newerInspection): void {
                        $newerInspection->selectRaw('1')
                            ->from('inspections as later_i')
                            ->whereColumn('later_i.operational_asset_id', 'p.operational_asset_id')
                            ->whereNotNull('later_i.completed_at')
                            ->where(static function (QueryBuilder $tieBreak): void {
                                $tieBreak->whereColumn('later_i.completed_at', '>', 'p.completed_at')
                                    ->orWhere(static function (QueryBuilder $sameTime): void {
                                        $sameTime->whereColumn('later_i.completed_at', '=', 'p.completed_at')
                                            ->whereColumn('later_i.id', '>', 'p.id');
                                    });
                            });
                    })
                    ->whereNotExists(static function (QueryBuilder $defectiveDvir): void {
                        $defectiveDvir->selectRaw('1')
                            ->from('dvir_inspections as d')
                            ->whereColumn('d.operational_asset_id', 'p.operational_asset_id')
                            ->whereColumn('d.completed_at', '>', 'p.completed_at')
                            ->where(static function (QueryBuilder $defectFlag): void {
                                $defectFlag->where('d.has_defects', true)
                                    ->orWhere('d.critical_defects_count', '>', 0);
                            })
                            ->whereNotExists(static function (QueryBuilder $newerDvir): void {
                                $newerDvir->selectRaw('1')
                                    ->from('dvir_inspections as later_d')
                                    ->whereColumn('later_d.operational_asset_id', 'd.operational_asset_id')
                                    ->where(static function (QueryBuilder $tieBreak): void {
                                        $tieBreak->whereColumn('later_d.completed_at', '>', 'd.completed_at')
                                            ->orWhere(static function (QueryBuilder $sameTime): void {
                                                $sameTime->whereColumn('later_d.completed_at', '=', 'd.completed_at')
                                                    ->whereColumn('later_d.id', '>', 'd.id');
                                            });
                                    });
                            });
                    });
            });

            // 4. Required permit expired/revoked (or missing when FLEET_BLOCK_MISSING_PERMITS is enabled).
            foreach ($requiredPermits as $kind => $categories) {
                $categoryList = is_array($categories) ? array_values(array_filter($categories, 'is_string')) : [];
                if ($categoryList === []) {
                    continue;
                }

                $blocked->orWhere(static function (Builder $kindGroup) use ($kind, $categoryList, $today, $blockMissingPermits): void {
                    $kindGroup->whereRaw('LOWER(operational_assets.kind) = ?', [strtolower((string) $kind)])
                        ->where(static function (Builder $categoryGroup) use ($categoryList, $today, $blockMissingPermits): void {
                            foreach ($categoryList as $category) {
                                $categoryGroup->orWhere(static function (Builder $permitCheck) use ($category, $today, $blockMissingPermits): void {
                                    if (! $blockMissingPermits) {
                                        $permitCheck->whereExists(static function (QueryBuilder $existing) use ($category): void {
                                            $existing->selectRaw('1')
                                                ->from('asset_documents as ad_any')
                                                ->whereColumn('ad_any.operational_asset_id', 'operational_assets.id')
                                                ->whereNull('ad_any.deleted_at')
                                                ->where('ad_any.category', $category)
                                                ->where('ad_any.status', '!=', AssetDocumentStatus::Superseded->value);
                                        });
                                    }

                                    $permitCheck->whereNotExists(static function (QueryBuilder $valid) use ($category, $today): void {
                                        $valid->selectRaw('1')
                                            ->from('asset_documents as ad_valid')
                                            ->whereColumn('ad_valid.operational_asset_id', 'operational_assets.id')
                                            ->whereNull('ad_valid.deleted_at')
                                            ->where('ad_valid.category', $category)
                                            ->where('ad_valid.status', AssetDocumentStatus::Active->value)
                                            ->where(static function (QueryBuilder $expiry) use ($today): void {
                                                $expiry->whereNull('ad_valid.expires_at')
                                                    ->orWhereDate('ad_valid.expires_at', '>=', $today);
                                            });
                                    });
                                });
                            }
                        });
                });
            }
        });
    }

    private function countActiveSos(User $user): int
    {
        if (! $user->can(PermissionName::SosView->value) && ! $user->can(PermissionName::SosRespond->value)) {
            return 0;
        }

        if (! Schema::hasTable('sos_incidents')) {
            return 0;
        }

        return SosIncident::query()
            ->whereIn('status', [
                SosIncidentStatus::Active->value,
                SosIncidentStatus::Acknowledged->value,
                SosIncidentStatus::Escalated->value,
            ])
            ->count();
    }
}
