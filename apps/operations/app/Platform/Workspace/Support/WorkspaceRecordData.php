<?php

namespace App\Platform\Workspace\Support;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Workspace\Queries\WorkspaceBadgesQuery;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * The record lists the operations workspace shows besides assets: jobs, fuel requests,
 * approvals, users, clients, service requests, rental handoffs, GPT recommendations,
 * job reports, notifications, active SOS incidents, SOS history and contacts, report
 * exports, and the sidebar badge counts. Moved out of OperationsWorkspaceController,
 * which decides which sections to load.
 */
final class WorkspaceRecordData
{
    /** @var array<string, bool> */
    private static array $sosTableExistsCache = [];

    /** @return Collection<int, DispatchJob> */
    public function fetchJobs(User $user, bool $canViewAllAssignments, int $limit = 100): Collection
    {
        if (! Gate::forUser($user)->allows('viewAny', DispatchJob::class)) {
            return collect();
        }

        return DispatchJob::query()
            ->visibleTo($user)
            ->with([
                'personnelAssignments' => fn ($query) => $query
                    ->whereNull('active_until')
                    ->when(
                        ! $canViewAllAssignments,
                        fn ($assignment) => $assignment->where('user_id', $user->id),
                    )
                    ->with('user:id,name'),
                ...DispatchJob::declinesVisibleTo($user),
                'assetAssignments' => fn ($query) => $query
                    ->whereNull('active_until')
                    ->with('asset:id,code,name'),
                'source',
                'serviceRequest' => fn ($query) => $query->select(['id', 'reference', 'status'])->withCount('dispatchJobs'),
                'canonicalHandoff',
                'projectShift.phase',
                'latestDelay.reporter:id,name',
                'latestDelay.operationalAsset:id,code,name',
            ])
            // Rank before limiting so historical rows cannot crowd out active work.
            ->orderByRaw("CASE WHEN status IN ('dispatched', 'accepted', 'en_route', 'arrived', 'working') THEN 0 WHEN status IN ('draft', 'pending_approval', 'scheduled') THEN 1 ELSE 2 END")
            ->orderByRaw("CASE WHEN status NOT IN ('completed', 'cancelled') AND scheduled_start IS NULL THEN 0 ELSE 1 END")
            ->orderByRaw("CASE WHEN status NOT IN ('completed', 'cancelled') THEN scheduled_start END ASC")
            ->orderByRaw("CASE WHEN status IN ('completed', 'cancelled') THEN updated_at END DESC")
            ->orderByDesc('id')
            ->limit($limit)
            ->get()
            ->values();
    }

    /** @return Collection<int, FuelRequest> */
    public function fetchFuelRequests(User $user): Collection
    {
        if (! Gate::forUser($user)->allows('viewAny', FuelRequest::class)) {
            return collect();
        }

        return FuelRequest::query()
            ->visibleTo($user)
            ->with([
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
            ])
            ->latest()
            ->limit(100)
            ->get();
    }

    /** @return Collection<int, ApprovalRequest> */
    public function fetchApprovals(User $user): Collection
    {
        $approvalKinds = ApprovalRequest::pendingDispatchKindsFor($user);

        if ($approvalKinds === []) {
            return collect();
        }

        $dispatchMorphClass = (new DispatchJob)->getMorphClass();

        return ApprovalRequest::query()
            ->with([
                'requester:id,name',
                'subject',
            ])
            ->whereIn('kind', $approvalKinds)
            ->where('subject_type', $dispatchMorphClass)
            ->whereIn('subject_id', DispatchJob::query()
                ->visibleTo($user)
                ->whereNotIn('status', [DispatchStatus::Completed->value, DispatchStatus::Cancelled->value])
                ->select('id'))
            ->where('status', 'pending')
            ->latest()
            ->limit(100)
            ->get()
            ->loadMorph('subject', [
                DispatchJob::class => [
                    'personnelAssignments.user:id,name',
                    'assetAssignments.asset:id,code,name',
                ],
            ]);
    }

    /** @return Collection<int, User> */
    public function fetchUsers(User $user, int $limit = 200): Collection
    {
        if (! $user->can(PermissionName::UsersManage->value)) {
            return collect();
        }

        return User::query()
            ->with(['roles:id,name', 'personnelProfile', 'personnelCredentials.latestAttachment'])
            ->orderBy('name')
            ->limit($limit)
            ->get();
    }

    /** @return Collection<int, User> */
    public function fetchDispatchResourceUsers(User $user, int $limit = 200): Collection
    {
        if (
            ! $user->can(PermissionName::UsersManage->value) &&
            ! $user->can(PermissionName::AssignmentsViewAll->value) &&
            ! $user->can(PermissionName::DispatchViewAll->value)
        ) {
            return collect();
        }

        return User::query()
            ->role(RoleName::CraneOperator->value)
            ->select(['id', 'name', 'is_active', 'suspended_at'])
            ->with([
                'roles:id,name',
                'personnelProfile:id,user_id,availability_status',
                'personnelCredentials:id,user_id,kind,credential_type,status,issued_at,expires_at,verified_at',
            ])
            ->orderBy('name')
            ->limit($limit)
            ->get();
    }

    /** @return array{jobs: int, dispatch_needs_action: array{total: int, incoming: int, declined: int, delayed: int, ready_to_send: int, plan_missing: int}, pending_approvals: int, unread_notifications: int, blocking_assets: int, blocking_assets_by_scope: array<string, int>, pending_fuel: int, active_sos: int} */
    public function fetchBadges(User $user, int $activeSosCount = 0): array
    {
        return app(WorkspaceBadgesQuery::class)->forUser($user, $activeSosCount);
    }

    /** @return Collection<int, Client> */
    public function fetchClients(bool $canCreateDispatch): Collection
    {
        if (! $canCreateDispatch) {
            return collect();
        }

        return Client::query()->where('status', 'active')->orderBy('company_name')->limit(200)->get();
    }

    /** @return Collection<int, ServiceRequest> */
    public function fetchServiceRequests(bool $canCreateDispatch): Collection
    {
        if (! $canCreateDispatch) {
            return collect();
        }

        return ServiceRequest::query()
            ->with('client:id,code,company_name')
            ->withCount('dispatchJobs')
            ->whereIn('status', ['submitted', 'dispatching'])
            ->orderByRaw('scheduled_date is null')
            ->orderBy('scheduled_date')
            ->latest('created_at')
            ->limit(100)
            ->get();
    }

    /** @return Collection<int, RentalReservation> */
    public function fetchRentalHandoffs(bool $canView): Collection
    {
        if (! $canView) {
            return collect();
        }

        return RentalReservation::query()
            ->with('client:id,code,company_name')
            ->where('status', 'reserved')
            ->where('fulfillment_mode', RentalFulfillmentMode::Delivery->value)
            ->whereNull('dispatch_job_id')
            ->orderBy('start_date')
            ->latest('id')
            ->limit(100)
            ->get();
    }

    /**
     * The newest advice of each kind for every open dispatch the user can see,
     * so a busy dispatch cannot push another one's advice off the board.
     *
     * @return Collection<int, GptRecommendation>
     */
    public function fetchGptRecommendations(User $user): Collection
    {
        if (! Gate::forUser($user)->allows('viewAny', GptRecommendation::class)) {
            return collect();
        }

        $latestIds = $this->gptRecommendationQuery($user)
            ->whereIn('subject_id', DispatchJob::query()
                ->whereNotIn('status', [DispatchStatus::Completed->value, DispatchStatus::Cancelled->value])
                ->select('id'))
            ->groupBy('subject_id', 'purpose')
            ->selectRaw('max(id)');

        return GptRecommendation::query()
            ->whereIn('id', $latestIds)
            ->with(['requestedBy:id,name', 'decidedBy:id,name'])
            ->latest()
            ->orderByDesc('id')
            ->get();
    }

    /**
     * @return array{0: Collection<int, GptRecommendation>, 1: LengthAwarePaginator<int, GptRecommendation>, 2: GptRecommendation|null}
     */
    public function fetchGptRecommendationsForGovernance(User $user, int $historyPage, ?int $selectedId): array
    {
        $base = $this->gptRecommendationQuery($user)
            ->with(['requestedBy:id,name', 'decidedBy:id,name']);

        $active = (clone $base)
            ->where(function (Builder $query): void {
                $query->whereIn('status', ['draft', 'processing'])
                    ->orWhere(function (Builder $pending): void {
                        $pending->where('status', 'pending_review')
                            ->where(function (Builder $expiry): void {
                                $expiry->whereNull('expires_at')->orWhere('expires_at', '>', now());
                            });
                    });
            })
            ->latest()
            ->orderByDesc('id')
            ->get();

        $history = (clone $base)
            ->where(function (Builder $query): void {
                $query->whereNotIn('status', ['draft', 'processing', 'pending_review'])
                    ->orWhere(function (Builder $pending): void {
                        $pending->where('status', 'pending_review')
                            ->whereNotNull('expires_at')
                            ->where('expires_at', '<=', now());
                    });
            })
            ->latest()
            ->orderByDesc('id')
            ->paginate(25, ['*'], 'gpt_history_page', $historyPage);

        $recommendations = $active->merge($history->getCollection());

        $selected = $selectedId === null
            ? null
            : (clone $base)->whereKey($selectedId)->first();

        return [$recommendations->unique('id')->values(), $history, $selected];
    }

    /** @return Builder<GptRecommendation> */
    private function gptRecommendationQuery(User $user): Builder
    {
        $purposes = array_values(array_filter([
            $user->can(PermissionName::GptUseDispatch->value) ? 'dispatch_assignment' : null,
            $user->can(PermissionName::GptUseDispatch->value) ? 'dispatch_blocker_resolution' : null,
            $user->can(PermissionName::GptUseOperations->value) ? 'operations_review' : null,
            $user->can(PermissionName::GptUseMaintenance->value) ? 'maintenance_advice' : null,
        ]));

        $query = GptRecommendation::query()
            ->whereIn('purpose', $purposes)
            ->where('subject_type', (new DispatchJob)->getMorphClass())
            ->whereIn('subject_id', DispatchJob::query()->visibleTo($user)->select('id'));

        if (! Gate::forUser($user)->allows('viewAny', GptRecommendation::class)) {
            $query->whereRaw('1 = 0');
        }

        return $query;
    }

    /** @return Collection<int, JobReport> */
    public function fetchJobReports(User $user): Collection
    {
        if (! $user->can(PermissionName::ReportsViewAll->value)
            && ! $user->can(PermissionName::ReportsViewDispatch->value)
            && ! $user->can(PermissionName::ReportsViewOwn->value)) {
            return collect();
        }

        return JobReport::query()
            ->visibleTo($user)
            ->with([
                'job:id,reference,title',
                'job.dvirInspections:id,dispatch_job_id,inspection_type,has_defects,critical_defects_count',
                'job.fuelRequests:id,dispatch_job_id,reference,quantity_litres',
                'author:id,name',
                'attachments',
            ])
            ->latest('submitted_at')
            ->limit(100)
            ->get();
    }

    /** @return Collection<int, Notification> */
    public function fetchNotifications(User $user): Collection
    {
        return Notification::query()
            ->where('notifiable_type', $user->getMorphClass())
            ->where('notifiable_id', $user->id)
            ->with(['dispatchJob:id,reference,title'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(100)
            ->get();
    }

    public function countNotifications(User $user): int
    {
        return Notification::query()
            ->where('notifiable_type', $user->getMorphClass())
            ->where('notifiable_id', $user->id)
            ->count();
    }

    private function hasSosIncidentsTable(): bool
    {
        $connection = Schema::getConnection();
        $sosTableCacheKey = $connection->getName().':'.(string) $connection->getDatabaseName();

        if (! (self::$sosTableExistsCache[$sosTableCacheKey] ?? false)) {
            if (! Schema::hasTable('sos_incidents')) {
                return false;
            }

            self::$sosTableExistsCache[$sosTableCacheKey] = true;
        }

        return true;
    }

    /** @return array<int, array<string, mixed>> */
    public function fetchActiveSosIncidents(User $user): array
    {
        return ActiveSosIncidents::for($user);
    }

    /** @return array<int, array<string, mixed>> */
    public function fetchSosHistory(User $user, ?string $requestedIncidentId = null): array
    {
        if (! $user->can('sos.view')) {
            return [];
        }

        $modelClass = 'App\\Platform\\Safety\\Models\\SosIncident';

        if (! class_exists($modelClass) || ! $this->hasSosIncidentsTable()) {
            return [];
        }

        $relations = [
            'reporter:id,name,phone',
            'dispatchJob:id,reference,title,site',
            'operationalAsset:id,code,name',
            'acknowledgedBy:id,name,phone',
            'resolvedBy:id,name,phone',
            'cancelledBy:id,name,phone',
            'deliveryAttempts',
        ];

        /** @var Collection<int, Model> $incidents */
        $incidents = $modelClass::query()
            ->whereIn('status', ['resolved', 'cancelled'])
            ->with($relations)
            ->orderByRaw('COALESCE(resolved_at, cancelled_at, received_at) DESC')
            ->limit(100)
            ->get();

        if (
            $requestedIncidentId !== null
            && Str::isUuid($requestedIncidentId)
            && ! $incidents->contains(static fn (Model $incident): bool => (string) $incident->getKey() === $requestedIncidentId)
        ) {
            /** @var Model|null $deepLinkedIncident */
            $deepLinkedIncident = $modelClass::query()
                ->whereKey($requestedIncidentId)
                ->whereIn('status', ['resolved', 'cancelled'])
                ->with($relations)
                ->first();

            if ($deepLinkedIncident !== null) {
                $incidents->push($deepLinkedIncident);
            }
        }

        return OperationsWorkspaceViewModel::activeSosIncidents($incidents, false);
    }

    /** @return list<array{id: int, name: string, role_label: string, escalation_order: int}> */
    public function fetchSosEmergencyContacts(User $user): array
    {
        if (! $user->can('sos.view') || ! Schema::hasTable('sos_emergency_contacts')) {
            return [];
        }

        $contacts = SosEmergencyContact::query()
            ->active()
            ->get(['id', 'name', 'role_label', 'escalation_order']);

        return OperationsWorkspaceViewModel::sosEmergencyContacts($contacts);
    }

    /** @return Collection<int, ReportExport> */
    public function fetchReportExports(User $user): Collection
    {
        if (! Gate::forUser($user)->allows('viewAny', ReportExport::class)) {
            return collect();
        }

        return ReportExport::query()
            ->visibleTo($user)
            ->latest()
            ->limit(50)
            ->get();
    }

    /** @return Collection<int, ReportExport> */
    public function fetchFuelReportExports(User $user): Collection
    {
        if (! Gate::forUser($user)->allows('viewAny', ReportExport::class)) {
            return collect();
        }

        return ReportExport::query()
            ->visibleTo($user)
            ->whereIn('export_type', ['fuel_logs', 'weekly_fuel_consumption'])
            ->latest()
            ->limit(25)
            ->get();
    }
}
