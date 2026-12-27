<?php

declare(strict_types=1);

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Models\OperationalAsset;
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

        // Assets someone must act on per sidebar page: the same rule as the Fleet "Needs attention" filter.
        $blockingKinds = Gate::forUser($user)->allows('viewAny', OperationalAsset::class)
            ? NonDispatchableAssetFilter::needsAttention(OperationalAsset::query()->visibleTo($user))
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
