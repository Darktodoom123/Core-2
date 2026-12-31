<?php

namespace App\Platform\Workspace\ViewModels;

use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Dispatch\Planning\Services\PlanningAccess;
use App\Modules\Dispatch\ViewModels\DispatchWorkspaceViewModel;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelStationCatalog;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Modules\Rental\Models\RentalReservation;
use App\Modules\Rental\ViewModels\RentalHandoffViewModel;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Audit\ViewModels\AuditWorkspaceViewModel;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\ViewModels\GptWorkspaceViewModel;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\ViewModels\IdentityWorkspaceViewModel;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\Reports\DispatchOutcomeReport;
use App\Platform\Reporting\Reports\OperatorSummaryReport;
use App\Platform\Reporting\ViewModels\ReportingWorkspaceViewModel;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\ViewModels\SafetyWorkspaceViewModel;
use App\Platform\Tracking\Data\LatestLocationDto;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Platform\Tracking\ViewModels\TrackingWorkspaceViewModel;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

final class OperationsWorkspaceViewModel
{
    /**
     * @param  Collection<int, Client>  $clients
     * @return array<int, array<string, mixed>>
     */
    public static function clients(Collection $clients): array
    {
        return DispatchWorkspaceViewModel::clients($clients);
    }

    /**
     * @param  Collection<int, ServiceRequest>  $requests
     * @return array<int, array<string, mixed>>
     */
    public static function serviceRequests(Collection $requests): array
    {
        return DispatchWorkspaceViewModel::serviceRequests($requests);
    }

    /**
     * @param  Collection<int, RentalReservation>  $reservations
     * @return array<int, array<string, mixed>>
     */
    public static function rentalHandoffs(Collection $reservations): array
    {
        return RentalHandoffViewModel::collection($reservations);
    }

    /**
     * @param  Collection<int, DispatchJob>  $jobs
     * @return array<int, array<string, mixed>>
     */
    public static function jobs(Collection $jobs): array
    {
        return DispatchWorkspaceViewModel::jobs($jobs);
    }

    /** @return array<string, mixed> */
    public static function job(DispatchJob $job): array
    {
        return DispatchWorkspaceViewModel::job($job);
    }

    /**
     * @param  Collection<int, OperationalAsset>  $assets
     * @return Collection<int, OperationalAsset>
     */
    public static function loadDispatchOccupancies(Collection $assets): Collection
    {
        return WorkspaceAssetsViewModel::loadDispatchOccupancies($assets);
    }

    /**
     * @param  Collection<int, OperationalAsset>  $assets
     * @return array<int, array<string, mixed>>
     */
    public static function assets(Collection $assets, ?User $actor = null): array
    {
        return WorkspaceAssetsViewModel::assets($assets, $actor);
    }

    /**
     * @param  Collection<int, FuelRequest>  $requests
     * @return array<int, array<string, mixed>>
     */
    public static function fuelRequests(Collection $requests): array
    {
        return FuelWorkspaceViewModel::collection($requests);
    }

    /**
     * @return array<string, mixed>
     */
    public static function fuelConfig(): array
    {
        return app(FuelStationCatalog::class)->configPayload();
    }

    /**
     * @param  Collection<int, ApprovalRequest>  $approvals
     * @return array<int, array<string, mixed>>
     */
    public static function approvals(Collection $approvals, User $user): array
    {
        return DispatchWorkspaceViewModel::approvals($approvals, $user);
    }

    /**
     * @param  Collection<int, User>  $users
     * @return array<int, array<string, mixed>>
     */
    public static function users(Collection $users): array
    {
        return IdentityWorkspaceViewModel::users($users);
    }

    /**
     * Personnel fields required by dispatch resource discovery. Contact details,
     * employee numbers, and credential identifiers stay out of the browser payload.
     *
     * @param  Collection<int, User>  $users
     * @return array<int, array<string, mixed>>
     */
    public static function dispatchResourceUsers(Collection $users): array
    {
        return IdentityWorkspaceViewModel::dispatchResourceUsers($users);
    }

    /**
     * @param  Collection<int, User>  $users
     * @return array{total: int, held: list<array{id: int, name: string, state: string, reason: string|null}>}|null
     */
    public static function crewStanding(Collection $users): ?array
    {
        return IdentityWorkspaceViewModel::crewStanding($users);
    }

    /**
     * @param  Collection<int, AuditEvent>  $events
     * @return array<int, array<string, mixed>>
     */
    public static function auditEvents(Collection $events): array
    {
        return AuditWorkspaceViewModel::auditEvents($events);
    }

    /**
     * @param  Collection<int, LatestLocationDto>|Collection<int, LocationUpdate>|Collection<int, mixed>  $locations
     * @return array<int, array<string, mixed>>
     */
    public static function locations(Collection $locations): array
    {
        return TrackingWorkspaceViewModel::locations($locations);
    }

    /**
     * Unified Penpot Pages 2–4 sidebar navigation.
     *
     * `id` is the workspace section the item opens, so every existing
     * "can this user open section X" check keeps working. `Fleet` unifies
     * vehicles and cranes/equipment under one section with scope tabs;
     * `Reports` unifies Job reports, Asset weekly, Fuel summary, and Exports;
     * `SOS incidents` stays under Records beside Reports for both managers and admins.
     *
     * @return list<array{id: string, key: string, label: string, group: string|null, params: array<string, string>}>
     */
    public static function navigation(User $user): array
    {
        $items = [
            [
                'id' => 'overview',
                'key' => 'overview',
                'label' => 'Today',
                'permissions' => [
                    PermissionName::DispatchViewAll,
                    PermissionName::FleetViewAll,
                    PermissionName::EquipmentViewAll,
                    PermissionName::FuelViewAll,
                    PermissionName::TrackingViewAll,
                    PermissionName::AssignmentsApprove,
                    PermissionName::DispatchApprovePriority,
                    PermissionName::UsersManage,
                    PermissionName::AuditView,
                ],
            ],
            [
                'id' => 'dispatch',
                'key' => 'dispatch',
                'label' => 'Dispatch',
                'group' => 'operations',
                'permissions' => [PermissionName::DispatchViewAll],
            ],
            [
                // People & assets for a day and the coverage plans (FR-DSP-051, FR-PLN-001).
                'id' => 'assign',
                'key' => 'assign',
                'label' => 'Assign',
                'group' => 'operations',
                'permissions' => [PermissionName::AssignmentsCreate],
                'requires' => [PermissionName::DispatchViewAll],
                // Day-to-day assigning is the manager's work; administrators assign from a dispatch.
                'hidden_for' => [RoleName::SystemAdministrator],
            ],
            [
                // Unified Fleet: vehicles, trucks, cranes, and lifting equipment (M3/M4 / BR-AST-001).
                'id' => 'assets',
                'key' => 'fleet',
                'label' => 'Fleet',
                'group' => 'operations',
                'permissions' => [
                    PermissionName::FleetViewAll,
                    PermissionName::EquipmentViewAll,
                ],
            ],
            [
                'id' => 'fuel',
                'key' => 'fuel',
                'label' => 'Fuel',
                'group' => 'operations',
                'permissions' => [PermissionName::FuelViewAll],
            ],
            [
                // Unified Reports hub: Job reports, Asset weekly, Fuel summary, and 7-dataset Exports.
                'id' => 'reports',
                'key' => 'reports',
                'label' => 'Reports',
                'group' => 'records',
                'permissions' => [
                    PermissionName::ReportsViewAll,
                    PermissionName::ReportsViewDispatch,
                    PermissionName::FleetViewAll,
                    PermissionName::EquipmentViewAll,
                ],
                // Field completion and operational reports are for operations; administrators stay out of them.
                'hidden_for' => [RoleName::SystemAdministrator],
            ],
            [
                'id' => 'archive',
                'key' => 'archive',
                'label' => 'Archived dispatches',
                'group' => 'records',
                'permissions' => [PermissionName::ArchiveManage],
            ],
            [
                // Live SOS triage and web-only resolved/cancelled incident history (FR-SOS-002, BR-SOS-006).
                'id' => 'sos',
                'key' => 'sos',
                'label' => 'SOS incidents',
                'group' => 'records',
                'permissions' => [PermissionName::SosView],
            ],
            [
                'id' => 'users',
                'key' => 'users',
                'label' => 'Users & access',
                'group' => 'administration',
                'permissions' => [PermissionName::UsersManage],
            ],
            [
                'id' => 'gpt-recommendations',
                'key' => 'gpt-recommendations',
                'label' => 'AI advice',
                'group' => 'administration',
                'permissions' => [PermissionName::GptConfigure],
            ],
            [
                'id' => 'audit',
                'key' => 'audit',
                'label' => 'Audit trail',
                'group' => 'administration',
                'permissions' => [PermissionName::AuditView],
            ],
        ];

        return array_values(collect($items)
            ->filter(static function (array $item) use ($user): bool {
                if (collect($item['hidden_for'] ?? [])->contains(static fn (RoleName $role): bool => $user->hasRole($role->value))) {
                    return false;
                }

                if (collect($item['requires'] ?? [])->contains(static fn (PermissionName $permission): bool => ! $user->can($permission->value))) {
                    return false;
                }

                return collect($item['permissions'])
                    ->contains(static fn (PermissionName $permission): bool => $user->can($permission->value));
            })
            ->map(static fn (array $item): array => [
                'id' => $item['id'],
                'key' => $item['key'],
                'label' => $item['label'],
                'group' => $item['group'] ?? null,
                'params' => [],
            ])->all());
    }

    /** @return array<string, mixed> */
    public static function capabilities(User $user): array
    {
        return [
            'create_dispatch' => $user->can(PermissionName::DispatchCreate->value),
            'convert_service_request' => $user->can(PermissionName::DispatchCreate->value),
            'create_rental_dispatch' => $user->can(PermissionName::DispatchCreate->value)
                && $user->can(PermissionName::RentalView->value),
            'view_tracking' => $user->can(PermissionName::TrackingViewAll->value),
            'forward_fuel' => $user->can(PermissionName::FuelForward->value),
            'approve_fuel' => $user->can(PermissionName::FuelApprove->value),
            'verify_fuel' => $user->can(PermissionName::FuelVerify->value),
            'record_proxy_fuel' => $user->can(PermissionName::FuelRecordProxy->value),
            'decide_approval' => $user->can(PermissionName::AssignmentsApprove->value)
                || $user->can(PermissionName::DispatchApprovePriority->value),
            'update_asset_status' => $user->can(PermissionName::FleetUpdateStatus->value) || $user->can(PermissionName::EquipmentUpdateStatus->value),
            'safety_lockdown_asset' => $user->hasRole(RoleName::SystemAdministrator->value)
                || $user->hasRole(RoleName::OperationsManager->value)
                || $user->can(PermissionName::SystemConfigure->value),
            'release_unit_link' => $user->hasRole(RoleName::SystemAdministrator->value)
                || $user->hasRole(RoleName::OperationsManager->value)
                || $user->can(PermissionName::AssignmentsOverride->value)
                || $user->can(PermissionName::SystemConfigure->value),
            'cancel_rental' => $user->can(PermissionName::RentalCancel->value),
            'inspect_asset' => $user->can(PermissionName::FleetInspect->value) || $user->can(PermissionName::EquipmentInspect->value),
            'maintain_asset' => $user->can(PermissionName::FleetMaintain->value) || $user->can(PermissionName::EquipmentMaintain->value),
            'request_gpt_assistance' => $user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value) || $user->can(PermissionName::GptUseMaintenance->value),
            'view_gpt_governance' => $user->can(PermissionName::GptConfigure->value),
            'proactive_gpt_assistance' => (bool) config('services.openai.proactive_enabled', true),
            'blocker_resolution_enabled' => (bool) config('services.openai.blocker_resolution_enabled', false),
            'edit_project_plan' => PlanningAccess::edit($user) && ! $user->hasRole(RoleName::SystemAdministrator->value),
            'decide_gpt_recommendation' => $user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value),
            'retry_gpt_recommendation' => $user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value),
            'attachment_policy' => [
                'owner_type' => 'job_report',
                'max_bytes' => (int) config('attachments.max_bytes'),
                'max_count' => (int) config('attachments.max_count_per_owner'),
                'accepted_mime_types' => array_keys(config('attachments.mime_extensions', [])),
            ],
            'view_asset_reports' => AssetWeeklyReportBuilder::canView($user),
            'view_fuel_summary' => $user->can(PermissionName::FuelReport->value)
                || $user->can(PermissionName::FuelViewAll->value)
                || $user->can(PermissionName::ReportsViewAll->value),
            'view_dispatch_report' => DispatchOutcomeReport::canView($user),
            'view_operator_report' => OperatorSummaryReport::canView($user),
            'export_reports' => $user->can(PermissionName::ReportsExport->value),
            'manage_notifications' => true,
            'view_archive' => $user->can(PermissionName::ArchiveManage->value),
            'restore_dispatch' => $user->can(PermissionName::ArchiveManage->value),
            'view_sos' => $user->can('sos.view'),
            'respond_sos' => $user->can('sos.respond'),
            'configure_sos' => $user->operationalRole() === RoleName::SystemAdministrator && $user->can(PermissionName::SosConfigure->value),
            'sos_enabled' => (bool) config('sos.enabled', false),
            'manage_users' => $user->can(PermissionName::UsersManage->value),
            'view_audit' => $user->can(PermissionName::AuditView->value),
        ];
    }

    /**
     * @param  Collection<int, Model>  $incidents
     * @return array<int, array<string, mixed>>
     */
    public static function activeSosIncidents(Collection $incidents, bool $canRespond): array
    {
        return SafetyWorkspaceViewModel::activeSosIncidents($incidents, $canRespond);
    }

    /**
     * @param  Collection<int, SosEmergencyContact>  $contacts
     * @return list<array{id: int, name: string, role_label: string, escalation_order: int}>
     */
    public static function sosEmergencyContacts(Collection $contacts): array
    {
        return SafetyWorkspaceViewModel::escalationContacts($contacts);
    }

    /**
     * @param  Collection<int, ReportExport>  $exports
     * @return array<int, array<string, mixed>>
     */
    public static function reportExports(Collection $exports, User $actor): array
    {
        return ReportingWorkspaceViewModel::reportExports($exports, $actor);
    }

    /**
     * @param  Collection<int, GptRecommendation>  $recommendations
     * @return array<int, array<string, mixed>>
     */
    public static function gptRecommendations(Collection $recommendations): array
    {
        return GptWorkspaceViewModel::gptRecommendations($recommendations);
    }

    /**
     * @param  Collection<int, JobReport>  $reports
     * @return array<int, array<string, mixed>>
     */
    public static function jobReports(Collection $reports): array
    {
        return ReportingWorkspaceViewModel::jobReports($reports);
    }

    /**
     * @param  Collection<int, Notification>  $notifications
     * @return array<int, array<string, mixed>>
     */
    public static function notifications(Collection $notifications): array
    {
        return $notifications->map(static fn (Notification $notification): array => [
            'id' => (string) $notification->getKey(),
            'type' => $notification->type,
            'status' => $notification->status,
            'data' => $notification->data,
            'read_at' => $notification->read_at?->toIso8601String(),
            'created_at' => $notification->created_at instanceof CarbonInterface ? $notification->created_at->toIso8601String() : null,
            'dispatch_job' => $notification->dispatchJob !== null ? [
                'id' => (int) $notification->dispatchJob->getKey(),
                'reference' => $notification->dispatchJob->reference,
                'title' => $notification->dispatchJob->title,
            ] : null,
        ])->values()->all();
    }

    /**
     * @param  Collection<int, DispatchJob>  $jobs
     * @return array<int, array<string, mixed>>
     */
    public static function archivedJobs(Collection $jobs): array
    {
        return DispatchWorkspaceViewModel::archivedJobs($jobs);
    }

    /**
     * Build the signed-in user's own "Handled today" list (IF-UI-005).
     * Strictly self-scoped to `actor_id = $user->id` and today's operational
     * day; omits raw audit payloads, IP addresses, request IDs, and PII.
     *
     * @return list<array{
     *     id: int,
     *     action: string,
     *     label: string,
     *     subject_type: string|null,
     *     subject_id: int|string|null,
     *     summary: string,
     *     occurred_at: string|null
     * }>
     */
    public static function handledToday(User $user): array
    {
        return AuditWorkspaceViewModel::handledToday($user);
    }
}
