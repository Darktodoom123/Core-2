<?php

namespace App\Platform\Workspace\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Dispatch\Planning\Queries\ProjectPlanningQuery;
use App\Modules\Fleet\Services\AssetPreventiveMaintenance;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Data\LatestLocationDto;
use App\Platform\Workspace\Queries\DispatchDeskIncomingQuery;
use App\Platform\Workspace\Queries\DispatchDeskJobsQuery;
use App\Platform\Workspace\Queries\WorkspaceArchivedJobsQuery;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\Queries\WorkspaceBadgesQuery;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use App\Platform\Workspace\Queries\WorkspaceJobReportsQuery;
use App\Platform\Workspace\Support\ActiveSosIncidents;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetCategory;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

final class OperationsWorkspaceController extends Controller
{
    private const int WORKSPACE_STALE_AFTER_SECONDS = 120;

    public function __construct(
        private readonly TrackingClientInterface $trackingClient,
    ) {}

    /** @var array<string, list<string>> */
    private const SECTION_PROPS = [
        'overview' => ['jobs', 'clients', 'serviceRequests', 'assets', 'assets_total', 'fuelRequests', 'locations', 'approvals', 'users', 'gptRecommendations', 'handledToday'],
        'dispatch' => ['jobs', 'clients', 'serviceRequests', 'rentalHandoffs', 'incoming_total', 'dispatch_desk_counts', 'assets', 'assets_total', 'approvals', 'dispatchResourceUsers', 'gptRecommendations', 'projectPlanning'],
        // Assign: People & assets for a day (FR-DSP-051) and coverage plans (FR-PLN-001).
        'assign' => ['jobs', 'assets', 'assets_total', 'dispatchResourceUsers', 'projectPlanning'],
        'assets' => ['assets', 'assets_total', 'assets_pagination', 'selectedAsset', 'locations'],
        'tracking' => ['assets', 'assets_total', 'assets_pagination', 'selectedAsset', 'locations'],
        'fuel' => ['fuelRequests', 'fuelRequests_total', 'fuelRequests_stats', 'fuelRequests_pagination', 'fuel_config', 'assets', 'assets_total', 'reportExports'],
        'approvals' => ['approvals'],
        'reports' => ['jobReports', 'jobReports_total', 'jobReports_pagination', 'reportExports', 'jobs', 'sosHistory'],
        'notifications' => ['notifications', 'notifications_total', 'notifications_has_more'],
        'archive' => ['archivedJobs', 'archivedJobs_total', 'archivedJobs_pagination'],
        'gpt-recommendations' => ['gptRecommendations', 'gptRecommendationHistory_pagination', 'gptSelectedRecommendation', 'jobs'],
        'users' => ['users'],
        // The audit trail pages its own events from /operations/audit-events;
        // the export list is where administrators collect audit exports.
        'audit' => ['reportExports'],
        'sos' => ['sosHistory', 'sosEmergencyContacts'],
    ];

    /** @var array<string, bool> */
    private static array $sosTableExistsCache = [];

    public function __invoke(Request $request): Response
    {
        $user = $request->user();
        $canCreateDispatch = $user->can(PermissionName::DispatchCreate->value);
        $canViewRentalHandoffs = $canCreateDispatch && $user->can(PermissionName::RentalView->value);
        $canViewAllAssignments = $user->can(PermissionName::AssignmentsViewAll->value);
        $refreshedAt = now();
        $navigation = OperationsWorkspaceViewModel::navigation($user);
        $requestedProps = $this->requestedPartialProps($request);

        $activeSosCache = null;
        $resolveActiveSos = function () use (&$activeSosCache, $user): array {
            return $activeSosCache ??= $this->fetchActiveSosIncidents($user);
        };

        $initialSection = $this->initialSection($request, $navigation, $user, $resolveActiveSos);

        /** @var array{search?: string|null, category?: string|null, scope?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null} $assetFilters */
        $assetFilters = [
            'scope' => WorkspaceAssetsQuery::scope($request->query('asset_scope')),
            'search' => $request->query('asset_search') ?? ($initialSection === 'assets' ? ($request->query('search') ?? $request->query('q')) : null),
            'category' => $request->query('asset_category') ?? ($initialSection === 'assets' ? $request->query('category') : null),
            'free_from' => $request->query('asset_free_from'),
            'free_until' => $request->query('asset_free_until'),
            'page' => $request->integer('asset_page') ?: ($initialSection === 'assets' ? $request->integer('page', 1) : 1),
            'per_page' => $request->integer('asset_per_page') ?: 50,
            'selected_id' => $request->integer('asset') ?: null,
        ];

        $fuelTab = $request->query('fuel_tab');
        $explicitFuelStatus = $request->query('fuel_status') ?? ($initialSection === 'fuel' ? $request->query('status') : null);
        $defaultFuelStatus = $initialSection === 'fuel' && in_array($fuelTab, ['logs', 'consumption'], true)
            ? 'logged'
            : null;

        /** @var array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null} $fuelFilters */
        $fuelFilters = [
            'search' => $request->query('fuel_search') ?? ($initialSection === 'fuel' ? ($request->query('search') ?? $request->query('q')) : null),
            'status' => is_string($explicitFuelStatus) && trim($explicitFuelStatus) !== '' ? $explicitFuelStatus : $defaultFuelStatus,
            'fuel_source' => $request->query('fuel_source') ?? ($initialSection === 'fuel' ? $request->query('source') : null),
            'page' => $request->integer('fuel_page') ?: ($initialSection === 'fuel' ? $request->integer('page', 1) : 1),
            'per_page' => $request->integer('fuel_per_page') ?: 25,
            'selected_id' => $request->integer('fuel_request') ?: null,
        ];

        /** @var array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, page?: int|null, per_page?: int|null, selected_id?: int|null} $reportFilters */
        $reportFilters = [
            'search' => $request->query('report_search') ?? ($initialSection === 'reports' ? ($request->query('search') ?? $request->query('q')) : null),
            'job_id' => $request->integer('job_id') ?: ($request->integer('dispatch_id') ?: null),
            'meter_flagged' => $request->boolean('report_meter_flagged') || $request->boolean('meter_flagged'),
            'page' => $request->integer('report_page') ?: ($initialSection === 'reports' ? $request->integer('page', 1) : 1),
            'per_page' => $request->integer('report_per_page') ?: 25,
            'selected_id' => $request->integer('job_report') ?: null,
        ];

        $rawSosIncidentId = $request->query('sos_incident');
        $requestedSosIncidentId = is_string($rawSosIncidentId) && trim($rawSosIncidentId) !== ''
            ? trim($rawSosIncidentId)
            : null;

        /** @var array{search?: string|null, page?: int|null, per_page?: int|null} $archiveFilters */
        $archiveFilters = [
            'search' => $request->query('archive_search') ?? ($initialSection === 'archive' ? ($request->query('search') ?? $request->query('q')) : null),
            'page' => $request->integer('archive_page') ?: ($initialSection === 'archive' ? $request->integer('page', 1) : 1),
            'per_page' => $request->integer('archive_per_page') ?: 25,
        ];

        $sectionCache = null;
        $loadSection = function () use (&$sectionCache, $initialSection, $user, $canCreateDispatch, $canViewRentalHandoffs, $canViewAllAssignments, $assetFilters, $fuelFilters, $reportFilters, $archiveFilters, $requestedSosIncidentId, $requestedProps): array {
            request()->attributes->set('workspace_inertia_mode', 'deferred');

            return $sectionCache ??= $this->loadSection(
                $initialSection,
                $user,
                $canCreateDispatch,
                $canViewRentalHandoffs,
                $canViewAllAssignments,
                $assetFilters,
                $fuelFilters,
                $reportFilters,
                $requestedProps,
                $requestedSosIncidentId,
                $archiveFilters,
            );
        };

        $buildWorkspace = fn (): array => [
            'refreshed_at' => $refreshedAt->toIso8601String(),
            'stale_after_seconds' => self::WORKSPACE_STALE_AFTER_SECONDS,
            'tracking' => $this->trackingFreshness($user, $refreshedAt),
        ];

        $props = [
            'navigation' => $navigation,
            'initial_section' => $initialSection,
            'capabilities' => OperationsWorkspaceViewModel::capabilities($user),
            'badges' => $requestedProps === null
                ? $this->fetchBadges($user, count($resolveActiveSos()))
                : fn (): array => $this->fetchBadges($user, count($resolveActiveSos())),
            'workspace' => $requestedProps === null
                ? $buildWorkspace()
                : $buildWorkspace,
            // SOS is intentionally eager on initial shell loads. Responders must see a
            // current emergency regardless of the selected deferred workspace section.
            'activeSosIncidents' => $requestedProps === null
                ? $resolveActiveSos()
                : $resolveActiveSos,
        ];

        $hasErrors = $request->session()->has('errors');

        foreach ($this->allSectionProps() as $prop) {
            $resolver = fn (): mixed => $this->resolveSectionProp($prop, $loadSection, $user, $canCreateDispatch, $canViewRentalHandoffs, $canViewAllAssignments, $assetFilters, $fuelFilters, $reportFilters, $requestedSosIncidentId, $archiveFilters);
            $belongsToInitialSection = in_array($prop, self::SECTION_PROPS[$initialSection] ?? [], true);
            $isNotificationSectionProp = $initialSection === 'notifications'
                && in_array($prop, ['notifications', 'notifications_total', 'notifications_has_more'], true);
            $isSosSectionProp = $initialSection === 'sos'
                && in_array($prop, ['sosHistory', 'sosEmergencyContacts'], true);
            $props[$prop] = $belongsToInitialSection
                ? ($hasErrors || $isNotificationSectionProp || $isSosSectionProp
                    ? $resolver()
                    : Inertia::defer($resolver, 'workspace-'.($initialSection ?? 'none')))
                : Inertia::optional($resolver);
        }

        $props['projectPlanning'] = in_array('projectPlanning', self::SECTION_PROPS[$initialSection] ?? [], true)
            ? ($hasErrors ? app(ProjectPlanningQuery::class)->make($user) : Inertia::defer(fn () => app(ProjectPlanningQuery::class)->make($user), 'workspace-'.($initialSection ?? 'none')))
            : Inertia::optional(fn () => app(ProjectPlanningQuery::class)->make($user));

        return Inertia::render('workspace', $props);
    }

    /** @return list<string> */
    private function allSectionProps(): array
    {
        return array_values(array_unique(array_merge(...array_values(self::SECTION_PROPS))));
    }

    /** @return list<string>|null */
    private function requestedPartialProps(Request $request): ?array
    {
        if (! $request->header('X-Inertia') || $request->header('X-Inertia-Partial-Component') !== 'workspace') {
            return null;
        }

        $header = $request->header('X-Inertia-Partial-Data');
        if (! is_string($header) || trim($header) === '') {
            return null;
        }

        $props = array_values(array_filter(
            array_map('trim', explode(',', $header)),
            static fn (string $prop): bool => $prop !== '',
        ));

        return $props === [] ? null : $props;
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $fuelFilters
     * @param  array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $reportFilters
     * @param  list<string>|null  $requestedProps
     * @param  array{search?: string|null, page?: int|null, per_page?: int|null}  $archiveFilters
     * @return array<string, mixed>
     */
    private function loadSection(
        ?string $section,
        User $user,
        bool $canCreateDispatch,
        bool $canViewRentalHandoffs,
        bool $canViewAllAssignments,
        array $assetFilters = [],
        array $fuelFilters = [],
        array $reportFilters = [],
        ?array $requestedProps = null,
        ?string $requestedSosIncidentId = null,
        array $archiveFilters = [],
    ): array {
        $wants = static fn (string $prop): bool => $requestedProps === null || in_array($prop, $requestedProps, true);

        return match ($section) {
            'overview' => (function () use ($user, $canViewAllAssignments, $canCreateDispatch, $wants): array {
                $data = [];
                $overviewAssets = null;
                $overviewAssetsTotal = null;

                if ($wants('assets')) {
                    [$overviewAssets, $overviewAssetsTotal] = $this->fetchAssetsWithTotal($user, 50);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($overviewAssets);
                    $data['assets_total'] = $overviewAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->fetchAssetsTotal($user);
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->fetchJobs($user, $canViewAllAssignments, 6));
                }
                if ($wants('clients')) {
                    $data['clients'] = OperationsWorkspaceViewModel::clients($this->fetchClients($canCreateDispatch));
                }
                if ($wants('serviceRequests')) {
                    $data['serviceRequests'] = OperationsWorkspaceViewModel::serviceRequests($this->fetchServiceRequests($canCreateDispatch));
                }
                if ($wants('fuelRequests')) {
                    $data['fuelRequests'] = OperationsWorkspaceViewModel::fuelRequests($this->fetchFuelRequests($user));
                }
                if ($wants('locations')) {
                    $data['locations'] = OperationsWorkspaceViewModel::locations($this->fetchLocations($user, $overviewAssets, $overviewAssetsTotal));
                }
                if ($wants('approvals')) {
                    $data['approvals'] = OperationsWorkspaceViewModel::approvals($this->fetchApprovals($user), $user);
                }
                if ($wants('users')) {
                    $data['users'] = OperationsWorkspaceViewModel::users($this->fetchUsers($user));
                }
                if ($wants('gptRecommendations')) {
                    $data['gptRecommendations'] = OperationsWorkspaceViewModel::gptRecommendations($this->fetchGptRecommendations($user));
                }
                if ($wants('handledToday')) {
                    $data['handledToday'] = OperationsWorkspaceViewModel::handledToday($user);
                }

                return $data;
            })(),
            'dispatch' => (function () use ($user, $canViewAllAssignments, $canCreateDispatch, $canViewRentalHandoffs, $wants): array {
                $data = [];

                if ($wants('assets')) {
                    [$defaultAssets, $defaultAssetsTotal] = $this->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($defaultAssets);
                    $data['assets_total'] = $defaultAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->fetchAssetsTotal($user);
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->fetchJobs($user, $canViewAllAssignments));
                }
                if ($wants('clients')) {
                    $data['clients'] = OperationsWorkspaceViewModel::clients($this->fetchClients($canCreateDispatch));
                }
                if ($wants('serviceRequests')) {
                    $data['serviceRequests'] = OperationsWorkspaceViewModel::serviceRequests($this->fetchServiceRequests($canCreateDispatch));
                }
                if ($wants('rentalHandoffs')) {
                    $data['rentalHandoffs'] = OperationsWorkspaceViewModel::rentalHandoffs($this->fetchRentalHandoffs($canViewRentalHandoffs));
                }
                if ($wants('incoming_total')) {
                    $data['incoming_total'] = app(DispatchDeskIncomingQuery::class)->counts($user)['total'];
                }
                if ($wants('dispatch_desk_counts')) {
                    $data['dispatch_desk_counts'] = app(DispatchDeskJobsQuery::class)->counts($user);
                }
                if ($wants('approvals')) {
                    $data['approvals'] = OperationsWorkspaceViewModel::approvals($this->fetchApprovals($user), $user);
                }
                if ($wants('dispatchResourceUsers')) {
                    $data['dispatchResourceUsers'] = OperationsWorkspaceViewModel::dispatchResourceUsers($this->fetchDispatchResourceUsers($user));
                }
                if ($wants('gptRecommendations')) {
                    $data['gptRecommendations'] = OperationsWorkspaceViewModel::gptRecommendations($this->fetchGptRecommendations($user));
                }
                if ($wants('handledToday')) {
                    $data['handledToday'] = OperationsWorkspaceViewModel::handledToday($user);
                }

                return $data;
            })(),
            'assign' => (function () use ($user, $canViewAllAssignments, $wants): array {
                $data = [];

                if ($wants('assets')) {
                    [$assets, $assetsTotal] = $this->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($assets);
                    $data['assets_total'] = $assetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->fetchAssetsTotal($user);
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->fetchJobs($user, $canViewAllAssignments));
                }
                if ($wants('dispatchResourceUsers')) {
                    $data['dispatchResourceUsers'] = OperationsWorkspaceViewModel::dispatchResourceUsers($this->fetchDispatchResourceUsers($user));
                }

                return $data;
            })(),
            'assets' => $this->loadPaginatedAssetsSection($user, $assetFilters, $wants),
            'tracking' => (function () use ($user, $assetFilters, $wants): array {
                if (request()->query('asset_view') === 'list') {
                    return $this->loadPaginatedAssetsSection($user, $assetFilters, $wants);
                }

                $data = [];
                $defaultAssets = null;
                $defaultAssetsTotal = null;

                if ($wants('assets')) {
                    [$defaultAssets, $defaultAssetsTotal] = $this->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($defaultAssets, $user);
                    $data['assets_total'] = $defaultAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->fetchAssetsTotal($user);
                }

                if ($wants('assets_pagination')) {
                    $data['assets_pagination'] = null;
                }

                if ($wants('selectedAsset')) {
                    $data['selectedAsset'] = null;
                }

                if ($wants('locations')) {
                    $data['locations'] = OperationsWorkspaceViewModel::locations($this->fetchLocations($user, $defaultAssets, $defaultAssetsTotal));
                }

                return $data;
            })(),
            'fuel' => (function () use ($user, $fuelFilters, $wants): array {
                $data = [];

                if ($wants('fuelRequests') || $wants('fuelRequests_total') || $wants('fuelRequests_pagination')) {
                    $fuelQuery = app(WorkspaceFuelRequestsQuery::class);
                    $fuelPaginator = $fuelQuery->paginate($user, $fuelFilters);
                    if ($wants('fuelRequests')) {
                        $fuelCollection = $fuelPaginator->getCollection();
                        $selectedFuelId = $fuelFilters['selected_id'] ?? null;
                        if ($selectedFuelId !== null && ! $fuelCollection->contains('id', $selectedFuelId)) {
                            $deepLinkedFuel = $fuelQuery->findVisibleById($user, $selectedFuelId);
                            if ($deepLinkedFuel !== null) {
                                $fuelCollection = $fuelCollection->push($deepLinkedFuel);
                            }
                        }
                        $data['fuelRequests'] = OperationsWorkspaceViewModel::fuelRequests($fuelCollection);
                    }
                    $data['fuelRequests_total'] = $fuelPaginator->total();
                    if ($wants('fuelRequests_pagination')) {
                        $data['fuelRequests_pagination'] = [
                            'current_page' => $fuelPaginator->currentPage(),
                            'last_page' => $fuelPaginator->lastPage(),
                            'per_page' => $fuelPaginator->perPage(),
                            'total' => $fuelPaginator->total(),
                        ];
                    }
                }

                if ($wants('fuelRequests_stats')) {
                    $data['fuelRequests_stats'] = app(WorkspaceFuelRequestsQuery::class)->counts($user);
                }

                if ($wants('fuel_config')) {
                    $data['fuel_config'] = OperationsWorkspaceViewModel::fuelConfig();
                }

                if ($wants('assets')) {
                    [$defaultAssets, $defaultAssetsTotal] = $this->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($defaultAssets, $user);
                    $data['assets_total'] = $defaultAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->fetchAssetsTotal($user);
                }

                if ($wants('reportExports')) {
                    $data['reportExports'] = OperationsWorkspaceViewModel::reportExports($this->fetchFuelReportExports($user), $user);
                }

                return $data;
            })(),
            'approvals' => $wants('approvals')
                ? ['approvals' => OperationsWorkspaceViewModel::approvals($this->fetchApprovals($user), $user)]
                : [],
            'reports' => (function () use ($user, $reportFilters, $canViewAllAssignments, $requestedSosIncidentId, $wants): array {
                $data = [];

                if ($wants('jobReports') || $wants('jobReports_total') || $wants('jobReports_pagination')) {
                    $reportQuery = app(WorkspaceJobReportsQuery::class);
                    $reportPaginator = $reportQuery->paginate($user, $reportFilters);
                    if ($wants('jobReports')) {
                        $reportCollection = $reportPaginator->getCollection();
                        $selectedReportId = $reportFilters['selected_id'] ?? null;
                        if ($selectedReportId !== null && ! $reportCollection->contains('id', $selectedReportId)) {
                            $deepLinkedReport = $reportQuery->findVisibleById($user, $selectedReportId);
                            if ($deepLinkedReport !== null) {
                                $reportCollection = $reportCollection->push($deepLinkedReport);
                            }
                        }
                        $data['jobReports'] = OperationsWorkspaceViewModel::jobReports($reportCollection);
                    }
                    $data['jobReports_total'] = $reportPaginator->total();
                    if ($wants('jobReports_pagination')) {
                        $data['jobReports_pagination'] = [
                            'current_page' => $reportPaginator->currentPage(),
                            'last_page' => $reportPaginator->lastPage(),
                            'per_page' => $reportPaginator->perPage(),
                            'total' => $reportPaginator->total(),
                        ];
                    }
                }

                if ($wants('reportExports')) {
                    $data['reportExports'] = OperationsWorkspaceViewModel::reportExports($this->fetchReportExports($user), $user);
                }
                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->fetchJobs($user, $canViewAllAssignments));
                }
                if ($wants('sosHistory')) {
                    $data['sosHistory'] = $this->fetchSosHistory($user, $requestedSosIncidentId);
                }

                return $data;
            })(),
            'notifications' => (function () use ($user, $wants): array {
                if (! $wants('notifications')) {
                    $total = $this->countNotifications($user);

                    return [
                        'notifications_total' => $total,
                        'notifications_has_more' => $total > 100,
                    ];
                }

                $notifications = $this->fetchNotifications($user);
                $total = $notifications->count() < 100
                    ? $notifications->count()
                    : $this->countNotifications($user);

                return [
                    'notifications' => OperationsWorkspaceViewModel::notifications($notifications),
                    'notifications_total' => $total,
                    'notifications_has_more' => $total > 100,
                ];
            })(),
            'archive' => (function () use ($user, $archiveFilters, $wants): array {
                $data = [];

                if ($wants('archivedJobs') || $wants('archivedJobs_total') || $wants('archivedJobs_pagination')) {
                    $archivePaginator = app(WorkspaceArchivedJobsQuery::class)->paginate($user, $archiveFilters);
                    if ($wants('archivedJobs')) {
                        $data['archivedJobs'] = OperationsWorkspaceViewModel::archivedJobs($archivePaginator->getCollection());
                    }
                    $data['archivedJobs_total'] = $archivePaginator->total();
                    if ($wants('archivedJobs_pagination')) {
                        $data['archivedJobs_pagination'] = [
                            'current_page' => $archivePaginator->currentPage(),
                            'last_page' => $archivePaginator->lastPage(),
                            'per_page' => $archivePaginator->perPage(),
                            'total' => $archivePaginator->total(),
                        ];
                    }
                }

                return $data;
            })(),
            'gpt-recommendations' => (function () use ($user, $canViewAllAssignments, $wants): array {
                $data = [];

                if ($wants('gptRecommendations') || $wants('gptSelectedRecommendation') || $wants('gptRecommendationHistory_pagination')) {
                    [$recommendations, $history, $selected] = $this->fetchGptRecommendationsForGovernance(
                        $user,
                        max(1, request()->integer('gpt_history_page', 1)),
                        request()->integer('selected') ?: null,
                    );

                    if ($wants('gptRecommendations')) {
                        $data['gptRecommendations'] = OperationsWorkspaceViewModel::gptRecommendations($recommendations);
                    }
                    if ($wants('gptSelectedRecommendation')) {
                        $data['gptSelectedRecommendation'] = $selected === null
                            ? null
                            : (OperationsWorkspaceViewModel::gptRecommendations(collect([$selected]))[0] ?? null);
                    }
                    if ($wants('gptRecommendationHistory_pagination')) {
                        $data['gptRecommendationHistory_pagination'] = [
                            'current_page' => $history->currentPage(),
                            'last_page' => $history->lastPage(),
                            'per_page' => $history->perPage(),
                            'total' => $history->total(),
                            'from' => $history->firstItem(),
                            'to' => $history->lastItem(),
                        ];
                    }
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->fetchJobs($user, $canViewAllAssignments));
                }

                return $data;
            })(),
            'users' => $wants('users')
                ? ['users' => OperationsWorkspaceViewModel::users($this->fetchUsers($user))]
                : [],
            'audit' => $wants('reportExports')
                ? ['reportExports' => OperationsWorkspaceViewModel::reportExports($this->fetchReportExports($user), $user)]
                : [],
            'sos' => (function () use ($user, $requestedSosIncidentId, $wants): array {
                $data = [];

                if ($wants('sosHistory')) {
                    $data['sosHistory'] = $this->fetchSosHistory($user, $requestedSosIncidentId);
                }

                if ($wants('sosEmergencyContacts')) {
                    $data['sosEmergencyContacts'] = $this->fetchSosEmergencyContacts($user);
                }

                return $data;
            })(),
            default => [],
        };
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $fuelFilters
     * @param  array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $reportFilters
     * @param  array{search?: string|null, page?: int|null, per_page?: int|null}  $archiveFilters
     */
    private function resolveSectionProp(
        string $prop,
        callable $loadSection,
        User $user,
        bool $canCreateDispatch,
        bool $canViewRentalHandoffs,
        bool $canViewAllAssignments,
        array $assetFilters = [],
        array $fuelFilters = [],
        array $reportFilters = [],
        ?string $requestedSosIncidentId = null,
        array $archiveFilters = [],
    ): mixed {
        $data = $loadSection();
        if (array_key_exists($prop, $data)) {
            return $data[$prop];
        }

        return $this->standaloneProp($prop, $user, $canCreateDispatch, $canViewRentalHandoffs, $canViewAllAssignments, $assetFilters, $fuelFilters, $reportFilters, $requestedSosIncidentId, $archiveFilters);
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $fuelFilters
     * @param  array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $reportFilters
     * @param  array{search?: string|null, page?: int|null, per_page?: int|null}  $archiveFilters
     */
    private function standaloneProp(
        string $prop,
        User $user,
        bool $canCreateDispatch,
        bool $canViewRentalHandoffs,
        bool $canViewAllAssignments,
        array $assetFilters = [],
        array $fuelFilters = [],
        array $reportFilters = [],
        ?string $requestedSosIncidentId = null,
        array $archiveFilters = [],
    ): mixed {
        return match ($prop) {
            'jobs' => OperationsWorkspaceViewModel::jobs($this->fetchJobs($user, $canViewAllAssignments)),
            'clients' => OperationsWorkspaceViewModel::clients($this->fetchClients($canCreateDispatch)),
            'serviceRequests' => OperationsWorkspaceViewModel::serviceRequests($this->fetchServiceRequests($canCreateDispatch)),
            'rentalHandoffs' => OperationsWorkspaceViewModel::rentalHandoffs($this->fetchRentalHandoffs($canViewRentalHandoffs)),
            'incoming_total' => app(DispatchDeskIncomingQuery::class)->counts($user)['total'],
            'dispatch_desk_counts' => app(DispatchDeskJobsQuery::class)->counts($user),
            'assets' => OperationsWorkspaceViewModel::assets($this->fetchAssets($user), $user),
            'assets_total' => $this->fetchAssetsTotal($user),
            'assets_pagination' => [
                'current_page' => 1,
                'last_page' => 1,
                'per_page' => 50,
                'total' => $this->fetchAssetsTotal($user),
            ],
            'selectedAsset' => null,
            'fuelRequests' => OperationsWorkspaceViewModel::fuelRequests($this->fetchFuelRequests($user)),
            'fuelRequests_total' => app(WorkspaceFuelRequestsQuery::class)->counts($user)['total'],
            'fuelRequests_stats' => app(WorkspaceFuelRequestsQuery::class)->counts($user),
            'fuelRequests_pagination' => [
                'current_page' => 1,
                'last_page' => 1,
                'per_page' => 25,
                'total' => app(WorkspaceFuelRequestsQuery::class)->counts($user)['total'],
            ],
            'fuel_config' => OperationsWorkspaceViewModel::fuelConfig(),
            'locations' => OperationsWorkspaceViewModel::locations($this->fetchLocations($user)),
            'approvals' => OperationsWorkspaceViewModel::approvals($this->fetchApprovals($user), $user),
            'dispatchResourceUsers' => OperationsWorkspaceViewModel::dispatchResourceUsers($this->fetchDispatchResourceUsers($user)),
            'users' => OperationsWorkspaceViewModel::users($this->fetchUsers($user)),
            'gptRecommendations' => OperationsWorkspaceViewModel::gptRecommendations($this->fetchGptRecommendations($user)),
            'handledToday' => OperationsWorkspaceViewModel::handledToday($user),
            'jobReports' => OperationsWorkspaceViewModel::jobReports($this->fetchJobReports($user)),
            'jobReports_total' => app(WorkspaceJobReportsQuery::class)->count($user, $reportFilters),
            'jobReports_pagination' => [
                'current_page' => 1,
                'last_page' => 1,
                'per_page' => 25,
                'total' => app(WorkspaceJobReportsQuery::class)->count($user, $reportFilters),
            ],
            'reportExports' => OperationsWorkspaceViewModel::reportExports($this->fetchReportExports($user), $user),
            'notifications' => OperationsWorkspaceViewModel::notifications($this->fetchNotifications($user)),
            'notifications_total' => $this->countNotifications($user),
            'notifications_has_more' => $this->countNotifications($user) > 100,
            'archivedJobs' => OperationsWorkspaceViewModel::archivedJobs(app(WorkspaceArchivedJobsQuery::class)->paginate($user, $archiveFilters)->getCollection()),
            'archivedJobs_total' => app(WorkspaceArchivedJobsQuery::class)->count($user),
            'archivedJobs_pagination' => (static function () use ($user, $archiveFilters): array {
                $paginator = app(WorkspaceArchivedJobsQuery::class)->paginate($user, $archiveFilters);

                return [
                    'current_page' => $paginator->currentPage(),
                    'last_page' => $paginator->lastPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                ];
            })(),
            'sosHistory' => $this->fetchSosHistory($user, $requestedSosIncidentId),
            'sosEmergencyContacts' => $this->fetchSosEmergencyContacts($user),
            default => [],
        };
    }

    /**
     * @param  list<array{id: string, key: string, label: string, group: string|null, params: array<string, string>}>  $navigation
     * @param  callable(): array<int, mixed>  $resolveActiveSos
     */
    private function initialSection(Request $request, array $navigation, User $user, callable $resolveActiveSos): ?string
    {
        $requested = $request->query('view') ?? $request->query('section');

        if ($requested === 'exports') {
            // Administrators have no Job reports section; their exports are on the audit trail.
            $requested = collect($navigation)->contains('id', 'reports') ? 'reports' : 'audit';
        }

        if ($requested === 'sos' && ($user->can('sos.view') || $user->can('sos.respond') || count($resolveActiveSos()) > 0)) {
            return 'sos';
        }

        if ($requested === 'notifications') {
            return 'notifications';
        }

        if (is_string($requested) && collect($navigation)->contains('id', $requested)) {
            return $requested;
        }

        if ($requested === 'tracking' && ($user->can(PermissionName::TrackingViewAll->value) || $user->can(PermissionName::TrackingShareOwn->value))) {
            return 'tracking';
        }

        if ($requested === 'approvals' && $this->canViewApprovalsSection($user)) {
            return 'approvals';
        }

        return $navigation[0]['id'] ?? null;
    }

    private function canViewApprovalsSection(User $user): bool
    {
        return ApprovalRequest::pendingDispatchKindsFor($user) !== []
            || $user->can(PermissionName::DispatchApprovePriority->value)
            || $user->can(PermissionName::DispatchApproveChange->value)
            || $user->can(PermissionName::DispatchApproveCancel->value);
    }

    /** @return array<string, mixed> */
    private function trackingFreshness(User $user, CarbonImmutable $refreshedAt): array
    {
        return $this->trackingClient->getTrackingFreshness($user, $refreshedAt, self::WORKSPACE_STALE_AFTER_SECONDS);
    }

    /**
     * @param  Collection<int, OperationalAsset>|null  $preloadedAssets
     * @return Collection<int, LatestLocationDto>
     */
    private function fetchLocations(User $user, ?Collection $preloadedAssets = null, ?int $preloadedTotal = null): Collection
    {
        if (! $user->can(PermissionName::TrackingViewAll->value) && ! $user->can(PermissionName::TrackingShareOwn->value)) {
            return collect();
        }

        /** @var Collection<int, LatestLocationDto> $telemetryLocations */
        $telemetryLocations = $this->trackingClient->getLatestLocations($user);

        $telemetryAssetIds = $telemetryLocations
            ->pluck('operationalAssetId')
            ->filter()
            ->unique()
            ->values()
            ->all();

        /** @var Collection<int, OperationalAsset>|null $authorizedAssets */
        $authorizedAssets = null;
        if ($preloadedAssets !== null && $preloadedTotal !== null && $preloadedAssets->count() === $preloadedTotal) {
            $keyedPreloaded = $preloadedAssets->keyBy('id');
            $missingTelemetryAsset = false;
            foreach ($telemetryAssetIds as $telemetryAssetId) {
                if (! $keyedPreloaded->has($telemetryAssetId)) {
                    $missingTelemetryAsset = true;
                    break;
                }
            }
            if (! $missingTelemetryAsset) {
                $authorizedAssets = $keyedPreloaded;
            }
        }

        if ($authorizedAssets === null) {
            $authorizedAssetsQuery = OperationalAsset::query()->visibleTo($user);
            if (! empty($telemetryAssetIds)) {
                $authorizedAssetsQuery->orWhereIn('id', $telemetryAssetIds);
            }

            /** @var Collection<int, OperationalAsset> $authorizedAssets */
            $authorizedAssets = $authorizedAssetsQuery
                ->get(['id', 'code', 'name', 'kind', 'subtype', 'status', 'location'])
                ->keyBy('id');
        }

        if ($authorizedAssets->isEmpty()) {
            return collect();
        }

        $assetIds = $authorizedAssets->keys()->map(fn ($id) => (int) $id)->all();

        /** @var Collection<int, DispatchAssetAssignment> $activeAssignments */
        $activeAssignments = DispatchAssetAssignment::query()
            ->active()
            ->whereIn('operational_asset_id', $assetIds)
            ->with([
                'job:id,reference,title,site',
                'job.personnelAssignments' => fn ($q) => $q->active()->with('user:id,name'),
            ])
            ->get()
            ->keyBy('operational_asset_id');

        // Deduplicate to show exactly one current telemetry record per asset, keeping the newest valid report.
        $latestByAsset = $telemetryLocations
            ->filter(static fn (LatestLocationDto $dto): bool => $dto->operationalAssetId !== null && $authorizedAssets->has($dto->operationalAssetId))
            ->groupBy('operationalAssetId')
            ->map(static function (Collection $assetLocations): LatestLocationDto {
                return $assetLocations
                    ->sortByDesc(static function (LatestLocationDto $dto): string {
                        $time = $dto->capturedAt ?? $dto->receivedAt;
                        $iso = $time ? $time->toIso8601String() : '';

                        return sprintf('%s_%010d', $iso, $dto->id);
                    })
                    ->first();
            });

        $telemetryUserIds = $latestByAsset->pluck('userId')->filter(static fn (mixed $id): bool => (int) $id > 0)->unique()->values()->all();
        $telemetryUsers = ! empty($telemetryUserIds)
            ? User::query()
                ->whereIn('id', $telemetryUserIds)
                ->get(['id', 'name'])
                ->keyBy('id')
            : collect();

        $telemetryJobIds = $latestByAsset->pluck('dispatchJobId')->filter()->unique()->values()->all();
        $telemetryJobs = ! empty($telemetryJobIds)
            ? DispatchJob::query()
                ->whereIn('id', $telemetryJobIds)
                ->get(['id', 'reference', 'title', 'site', 'status'])
                ->keyBy('id')
            : collect();

        $fallbackAssetIds = [];
        $fallbackJobIds = [];
        foreach ($authorizedAssets as $asset) {
            if ($activeAssignments->has($asset->id)) {
                continue;
            }
            $latestDto = $latestByAsset->get($asset->id);
            if ($latestDto?->dispatchJobId === null) {
                continue;
            }
            $jobModel = $telemetryJobs->get($latestDto->dispatchJobId);
            if ($jobModel instanceof DispatchJob && ! in_array($jobModel->status, [DispatchStatus::Completed, DispatchStatus::Cancelled], true)) {
                $fallbackAssetIds[] = (int) $asset->id;
                $fallbackJobIds[] = (int) $jobModel->id;
            }
        }

        /** @var array<string, bool> $endedAssignments */
        $endedAssignments = [];
        if ($fallbackAssetIds !== [] && $fallbackJobIds !== []) {
            $endedRows = DispatchAssetAssignment::query()
                ->whereIn('operational_asset_id', array_values(array_unique($fallbackAssetIds)))
                ->whereIn('dispatch_job_id', array_values(array_unique($fallbackJobIds)))
                ->whereNotNull('active_until')
                ->where('active_until', '<=', now())
                ->get(['operational_asset_id', 'dispatch_job_id']);

            foreach ($endedRows as $endedRow) {
                $endedAssignments[$endedRow->operational_asset_id.':'.$endedRow->dispatch_job_id] = true;
            }
        }

        return $authorizedAssets->map(static function (OperationalAsset $asset) use ($activeAssignments, $latestByAsset, $telemetryUsers, $telemetryJobs, $endedAssignments): LatestLocationDto {
            $assignment = $activeAssignments->get($asset->id);
            $latestDto = $latestByAsset->get($asset->id);

            // A soft-deleted job leaves the relation null despite its non-null PHPDoc type.
            $jobModel = $assignment?->getRelationValue('job');
            if (! $jobModel instanceof DispatchJob && $latestDto?->dispatchJobId !== null) {
                $jobModel = $telemetryJobs->get($latestDto->dispatchJobId);
            }

            $isAssigned = false;
            if ($assignment !== null) {
                $isAssigned = true;
            } elseif ($jobModel instanceof DispatchJob && ! in_array($jobModel->status, [DispatchStatus::Completed, DispatchStatus::Cancelled], true)) {
                $hasEndedAssignment = isset($endedAssignments[$asset->id.':'.$jobModel->id]);
                $isAssigned = ! $hasEndedAssignment;
            }

            $assignmentStatus = $isAssigned ? 'assigned' : 'unassigned';

            $activeOperator = $assignment?->job?->personnelAssignments?->first()?->user;

            $assetPayload = [
                'id' => (int) $asset->id,
                'code' => $asset->code,
                'name' => $asset->name,
                'kind' => $asset->kind,
                'subtype' => $asset->subtype,
                'category' => AssetCategory::fromAsset($asset->kind, $asset->subtype)->value,
                'status' => $asset->status->value,
                'status_label' => $asset->status->label(),
                'location' => $asset->location,
            ];

            $jobPayload = $isAssigned && $jobModel instanceof DispatchJob ? [
                'id' => (int) $jobModel->id,
                'reference' => $jobModel->reference,
                'title' => $jobModel->title,
                'site' => $jobModel->site,
            ] : null;

            if ($latestDto !== null) {
                $telemetryUser = $telemetryUsers->get($latestDto->userId);
                $telemetryUserName = $telemetryUser instanceof User
                    ? $telemetryUser->name
                    : ($latestDto->userId > 0 ? 'Unassigned operator' : 'Unassigned');

                $userPayload = [
                    'id' => $activeOperator !== null ? (int) $activeOperator->id : (int) $latestDto->userId,
                    'name' => $activeOperator !== null ? $activeOperator->name : $telemetryUserName,
                ];

                $hasGps = $latestDto->latitude !== null && $latestDto->longitude !== null;

                return $latestDto->withHydratedEntities(
                    user: $userPayload,
                    asset: $assetPayload,
                    job: $jobPayload,
                    isAssigned: $isAssigned,
                    assignmentStatus: $assignmentStatus,
                    recordedLocation: $asset->location,
                    hasGpsReport: $hasGps,
                );
            }

            $userPayload = $isAssigned && $activeOperator !== null
                ? ['id' => (int) $activeOperator->id, 'name' => $activeOperator->name]
                : ['id' => 0, 'name' => 'Unassigned'];

            return new LatestLocationDto(
                id: -((int) $asset->id),
                userId: $userPayload['id'],
                operationalAssetId: (int) $asset->id,
                dispatchJobId: $jobPayload['id'] ?? null,
                latitude: null,
                longitude: null,
                accuracyMetres: null,
                speed: null,
                remarks: null,
                source: 'recorded',
                sharingEnabled: true,
                capturedAt: null,
                receivedAt: null,
                freshnessStatus: 'offline',
                user: $userPayload,
                asset: $assetPayload,
                job: $jobPayload,
                isAssigned: $isAssigned,
                assignmentStatus: $assignmentStatus,
                recordedLocation: $asset->location,
                hasGpsReport: false,
                freshnessLabel: 'No GPS report',
            );
        })->sortByDesc(static function (LatestLocationDto $dto): string {
            $time = ($dto->receivedAt ?? $dto->capturedAt)?->toIso8601String() ?? '';
            $code = $dto->asset['code'] ?? '';

            return sprintf('%s_%s', $time, $code);
        })->values();
    }

    /** @return Collection<int, DispatchJob> */
    private function fetchJobs(User $user, bool $canViewAllAssignments, int $limit = 100): Collection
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

    /** @return array{0: Collection<int, OperationalAsset>, 1: int} */
    private function fetchAssetsWithTotal(User $user, int $limit = 100): array
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return [collect(), 0];
        }

        $query = OperationalAsset::query()->visibleTo($user);

        $assetsQuery = (clone $query)
            ->withCount(['maintenanceWorkOrders as blocking_work_orders_count' => fn ($query) => $query->where('dispatch_blocking', true)->whereNull('released_at')]);

        $assets = AssetPreventiveMaintenance::addLatestDueAtSelect($assetsQuery)
            ->with([
                'inspections' => fn ($query) => $query->with('technician:id,name')->latest('completed_at')->limit(10),
                'maintenanceWorkOrders' => fn ($query) => $query->with(['technician:id,name', 'releaseVerifier:id,name'])->latest('created_at')->limit(10),
                'activeOperatorShift.user:id,name',
                'activeOperatorShift.activeDutyLog',
                'activeOperatorShift.activeDutyLog.operationalAsset',
                'activeOperatorShift.dutyLogs.operationalAsset',
                'activeOperatorShift.operationalAsset',
                'openUnitLink.user:id,name',
                'openUnitLink.activeShift.user:id,name',
                'openUnitLink.activeShift.activeDutyLog',
                'openUnitLink.activeShift.activeDutyLog.operationalAsset',
                'openUnitLink.activeShift.dutyLogs.operationalAsset',
                'openUnitLink.activeShift.operationalAsset',
                'dvirInspections' => fn ($query) => $query->latest('completed_at')->orderByDesc('id')->limit(15),
                'dvirInspections.photos',
                'dvirInspections.checks',
                'activeBlockingWorkOrder',
                'latestStatusChange.actor:id,name',
            ])
            ->orderBy('code')
            ->limit($limit)
            ->get();

        $total = $assets->count() < $limit
            ? $assets->count()
            : $query->toBase()->count();

        OperationsWorkspaceViewModel::loadDispatchOccupancies($assets);

        return [$assets, $total];
    }

    /** @return Collection<int, OperationalAsset> */
    private function fetchAssets(User $user, int $limit = 100): Collection
    {
        return $this->fetchAssetsWithTotal($user, $limit)[0];
    }

    private function fetchAssetsTotal(User $user): int
    {
        if (! Gate::forUser($user)->allows('viewAny', OperationalAsset::class)) {
            return 0;
        }

        return OperationalAsset::query()->visibleTo($user)->toBase()->count();
    }

    /** @return Collection<int, FuelRequest> */
    private function fetchFuelRequests(User $user): Collection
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
    private function fetchApprovals(User $user): Collection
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
    private function fetchUsers(User $user, int $limit = 200): Collection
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
    private function fetchDispatchResourceUsers(User $user, int $limit = 200): Collection
    {
        if (
            ! $user->can(PermissionName::UsersManage->value) &&
            ! $user->can(PermissionName::AssignmentsViewAll->value) &&
            ! $user->can(PermissionName::DispatchViewAll->value)
        ) {
            return collect();
        }

        return User::query()
            ->select(['id', 'name', 'is_active', 'suspended_at'])
            ->with([
                'roles:id,name',
                'personnelProfile:id,user_id,availability_status',
                'personnelCredentials:id,user_id,kind,credential_type,status,expires_at,verified_at',
            ])
            ->orderBy('name')
            ->limit($limit)
            ->get();
    }

    /** @return array{jobs: int, pending_approvals: int, unread_notifications: int, blocking_assets: int, blocking_assets_by_scope: array<string, int>, pending_fuel: int, active_sos: int} */
    private function fetchBadges(User $user, int $activeSosCount = 0): array
    {
        return app(WorkspaceBadgesQuery::class)->forUser($user, $activeSosCount);
    }

    /** @return Collection<int, Client> */
    private function fetchClients(bool $canCreateDispatch): Collection
    {
        if (! $canCreateDispatch) {
            return collect();
        }

        return Client::query()->where('status', 'active')->orderBy('company_name')->limit(200)->get();
    }

    /** @return Collection<int, ServiceRequest> */
    private function fetchServiceRequests(bool $canCreateDispatch): Collection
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
    private function fetchRentalHandoffs(bool $canView): Collection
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
    private function fetchGptRecommendations(User $user): Collection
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
    private function fetchGptRecommendationsForGovernance(User $user, int $historyPage, ?int $selectedId): array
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
    private function fetchJobReports(User $user): Collection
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
    private function fetchNotifications(User $user): Collection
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

    private function countNotifications(User $user): int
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
    private function fetchActiveSosIncidents(User $user): array
    {
        return ActiveSosIncidents::for($user);
    }

    /** @return array<int, array<string, mixed>> */
    private function fetchSosHistory(User $user, ?string $requestedIncidentId = null): array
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
    private function fetchSosEmergencyContacts(User $user): array
    {
        if (! $user->can('sos.view') || ! Schema::hasTable('sos_emergency_contacts')) {
            return [];
        }

        $contacts = SosEmergencyContact::query()
            ->active()
            ->get(['id', 'name', 'role_label', 'escalation_order']);

        return OperationsWorkspaceViewModel::sosEmergencyContacts($contacts);
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  callable(string): bool  $wants
     * @return array<string, mixed>
     */
    private function loadPaginatedAssetsSection(User $user, array $assetFilters, callable $wants): array
    {
        $data = [];
        $preloadedAssets = null;
        $preloadedTotal = null;
        $selectedAssetId = $assetFilters['selected_id'] ?? null;

        if ($wants('assets') || $wants('assets_pagination') || $wants('selectedAsset')) {
            $assetPaginator = app(WorkspaceAssetsQuery::class)->paginate($user, $assetFilters);
            $total = $assetPaginator->total();
            $assetsCollection = $assetPaginator->getCollection();
            $data['assets_total'] = $total;

            if ($wants('assets')) {
                $assets = OperationsWorkspaceViewModel::loadDispatchOccupancies($assetsCollection);
                $data['assets'] = OperationsWorkspaceViewModel::assets($assets, $user);

                $isUnfiltered = ($assetFilters['scope'] ?? null) === null
                    && trim((string) ($assetFilters['search'] ?? '')) === ''
                    && trim((string) ($assetFilters['free_from'] ?? '')) === ''
                    && trim((string) ($assetFilters['free_until'] ?? '')) === ''
                    && in_array($assetFilters['category'] ?? 'all', ['all', '', null], true);
                if ($isUnfiltered) {
                    $preloadedAssets = $assets;
                    $preloadedTotal = $total;
                }
            }

            if ($wants('selectedAsset')) {
                if ($selectedAssetId !== null && ! $assetsCollection->contains('id', $selectedAssetId)) {
                    $deepLinkedAsset = app(WorkspaceAssetsQuery::class)->findVisibleById($user, $selectedAssetId);
                    $data['selectedAsset'] = $deepLinkedAsset === null
                        ? null
                        : (OperationsWorkspaceViewModel::assets(
                            OperationsWorkspaceViewModel::loadDispatchOccupancies(collect([$deepLinkedAsset])),
                            $user,
                        )[0] ?? null);
                } else {
                    $data['selectedAsset'] = null;
                }
            }

            if ($wants('assets_pagination')) {
                $data['assets_pagination'] = [
                    'current_page' => $assetPaginator->currentPage(),
                    'last_page' => $assetPaginator->lastPage(),
                    'per_page' => $assetPaginator->perPage(),
                    'total' => $total,
                ];
            }
        } elseif ($wants('assets_total')) {
            $data['assets_total'] = app(WorkspaceAssetsQuery::class)->total($user, $assetFilters);
        }

        if ($wants('locations')) {
            $data['locations'] = OperationsWorkspaceViewModel::locations($this->fetchLocations($user, $preloadedAssets, $preloadedTotal));
        }

        return $data;
    }

    /** @return Collection<int, ReportExport> */
    private function fetchReportExports(User $user): Collection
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
    private function fetchFuelReportExports(User $user): Collection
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
