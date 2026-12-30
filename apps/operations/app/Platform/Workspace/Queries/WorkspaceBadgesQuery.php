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
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;

/**
 * Shared sidebar badge counts for the workspace shell and standalone subpages
 * (Dispatch Detail, Account) so navigation counts stay consistent everywhere.
 */
final class WorkspaceBadgesQuery
{
    public function __construct(
        private readonly DispatchAttentionRules $attention,
        private readonly DispatchDeskIncomingQuery $incoming,
    ) {}

    /**
     * @return array{
     *     jobs: int,
     *     dispatch_needs_action: array{total: int, incoming: int, declined: int, delayed: int, ready_to_send: int, plan_missing: int},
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
        $dispatch = $this->dispatchCounts($user);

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

        // An approved request still waits for whoever may release it, as on Today.
        $waitingFuel = ['forwarded', 'submitted', ...($user->can(PermissionName::FuelVerify->value) ? ['approved'] : [])];
        $pendingFuel = Gate::forUser($user)->allows('viewAny', FuelRequest::class)
            ? FuelRequest::query()->visibleTo($user)->whereIn('status', $waitingFuel)->count()
            : 0;

        $resolvedActiveSos = $activeSosCount ?? $this->countActiveSos($user);

        return [
            'jobs' => $dispatch['jobs'],
            'dispatch_needs_action' => [
                'total' => $dispatch['incoming'] + $dispatch['open_needing_action'],
                // `delayed` counts jobs that are late or delayed (FR-DSP-054).
                'incoming' => $dispatch['incoming'],
                'declined' => $dispatch['declined'],
                'delayed' => $dispatch['delayed'],
                'ready_to_send' => $dispatch['ready_to_send'],
                'plan_missing' => $dispatch['plan_missing'],
            ],
            'pending_approvals' => $pendingApprovals,
            'unread_notifications' => $unreadNotifications,
            'blocking_assets' => $blockingAssets,
            'blocking_assets_by_scope' => $blockingAssetsByScope,
            'pending_fuel' => $pendingFuel,
            'active_sos' => $resolvedActiveSos,
        ];
    }

    /**
     * One query for every dispatch count, so the shell stays within its query budget.
     *
     * @return array{jobs: int, declined: int, delayed: int, ready_to_send: int, plan_missing: int, open_needing_action: int, incoming: int}
     */
    private function dispatchCounts(User $user): array
    {
        $queries = array_filter(['incoming' => $this->incoming->totalQuery($user)]);
        if (Gate::forUser($user)->allows('viewAny', DispatchJob::class)) {
            $declined = fn (Builder $job) => $this->attention->declined($job, $user);
            $delayed = fn (Builder $job) => $this->attention->lateOrDelayed($job);
            $visible = static fn (): Builder => DispatchJob::query()->visibleTo($user);
            $waiting = [$declined, $delayed];
            // Same permission as the desk's cause (DispatchAttentionRules).
            if ($user->can(PermissionName::DispatchActivate->value)) {
                $ready = fn (Builder $job) => $this->attention->readyToSend($job);
                $unplanned = fn (Builder $job) => $this->attention->unsentWithoutPlan($job);
                $queries['ready_to_send'] = $visible()->where($ready)->toBase();
                $queries['plan_missing'] = $visible()->where($unplanned)->toBase();
                array_push($waiting, $ready, $unplanned);
            }
            $queries += [
                'jobs' => $visible()->toBase(),
                'declined' => $visible()->where($declined)->toBase(),
                'delayed' => $visible()->where($delayed)->toBase(),
                'open_needing_action' => $visible()
                    ->where(static function (Builder $any) use ($waiting): void {
                        foreach ($waiting as $reason) {
                            $any->orWhere($reason);
                        }
                    })
                    ->toBase(),
            ];
        }

        $combined = null;
        foreach ($queries as $name => $query) {
            $query->selectRaw("'{$name}' as name, COUNT(*) as aggregate");
            $combined = $combined === null ? $query : $combined->unionAll($query);
        }
        $counts = $combined?->pluck('aggregate', 'name') ?? collect();

        return [
            'jobs' => (int) $counts->get('jobs', 0),
            'declined' => (int) $counts->get('declined', 0),
            'delayed' => (int) $counts->get('delayed', 0),
            'ready_to_send' => (int) $counts->get('ready_to_send', 0),
            'plan_missing' => (int) $counts->get('plan_missing', 0),
            'open_needing_action' => (int) $counts->get('open_needing_action', 0),
            'incoming' => (int) $counts->get('incoming', 0),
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
