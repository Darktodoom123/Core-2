<?php

namespace App\Platform\Workspace\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Data\OperatorRosterFilters;
use App\Modules\Assignment\Queries\OperatorRosterQuery;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Planning\Queries\ProjectPlanningQuery;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Queries\UserNotificationsQuery;
use App\Platform\Reporting\Http\Requests\ReportPeriodRequest;
use App\Platform\Reporting\Support\ReportPeriod;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Workspace\Queries\DispatchDeskIncomingQuery;
use App\Platform\Workspace\Queries\DispatchDeskJobsQuery;
use App\Platform\Workspace\Queries\WorkspaceArchivedJobsQuery;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\Queries\WorkspaceFuelRequestsQuery;
use App\Platform\Workspace\Queries\WorkspaceJobReportsQuery;
use App\Platform\Workspace\Support\WorkspaceAssetData;
use App\Platform\Workspace\Support\WorkspaceRecordData;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

final class OperationsWorkspaceController extends Controller
{
    private const int WORKSPACE_STALE_AFTER_SECONDS = 120;

    public function __construct(
        private readonly TrackingClientInterface $trackingClient,
        private readonly WorkspaceAssetData $assetData,
        private readonly WorkspaceRecordData $recordData,
    ) {}

    /** @var array<string, list<string>> */
    private const SECTION_PROPS = [
        'overview' => ['jobs', 'clients', 'serviceRequests', 'assets', 'assets_total', 'assets_pagination', 'fuelRequests', 'fuelRequests_stats', 'locations', 'approvals', 'users', 'gptRecommendations', 'handledToday', 'crewStanding'],
        'dispatch' => ['jobs', 'clients', 'serviceRequests', 'rentalHandoffs', 'incoming_total', 'dispatch_desk_counts', 'assets', 'assets_total', 'approvals', 'dispatchResourceUsers', 'gptRecommendations', 'projectPlanning'],
        // Assign: People & assets for a day (FR-DSP-051) and coverage plans (FR-PLN-001).
        'assign' => ['operators', 'jobs', 'assets', 'assets_total', 'projectPlanning'],
        'assets' => ['assets', 'assets_total', 'assets_pagination', 'selectedAsset', 'locations'],
        'tracking' => ['assets', 'assets_total', 'assets_pagination', 'selectedAsset', 'locations'],
        'fuel' => ['fuelRequests', 'fuelRequests_total', 'fuelRequests_stats', 'fuelRequests_pagination', 'fuel_config', 'assets', 'assets_total', 'reportExports'],
        'approvals' => ['approvals'],
        'reports' => ['jobReports', 'jobReports_total', 'jobReports_pagination', 'reportExports', 'jobs', 'sosHistory'],
        'notifications' => ['notifications', 'notifications_total', 'notifications_has_more', 'notifications_category_counts'],
        'archive' => ['archivedJobs', 'archivedJobs_total', 'archivedJobs_pagination'],
        'gpt-recommendations' => ['gptRecommendations', 'gptRecommendationHistory_pagination', 'gptSelectedRecommendation', 'jobs'],
        'users' => ['users'],
        // The audit trail pages its own events from /operations/audit-events;
        // the export list is where administrators collect audit exports.
        'audit' => ['reportExports'],
        'sos' => ['sosHistory', 'sosEmergencyContacts'],
    ];

    public function __invoke(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        $canCreateDispatch = $user->can(PermissionName::DispatchCreate->value);
        $canViewRentalHandoffs = $canCreateDispatch && $user->can(PermissionName::RentalView->value);
        $canViewAllAssignments = $user->can(PermissionName::AssignmentsViewAll->value);
        $refreshedAt = now();
        $navigation = OperationsWorkspaceViewModel::navigation($user);
        $hoursUrl = $this->hoursReportUrl($request, $navigation);
        if ($hoursUrl !== null) {
            return redirect($hoursUrl);
        }
        $requestedProps = $this->requestedPartialProps($request);

        $activeSosCache = null;
        $resolveActiveSos = function () use (&$activeSosCache, $user): array {
            return $activeSosCache ??= $this->recordData->fetchActiveSosIncidents($user);
        };

        $initialSection = $this->initialSection($request, $navigation, $user, $resolveActiveSos);

        /** @var array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null} $assetFilters */
        $assetFilters = [
            'scope' => WorkspaceAssetsQuery::scope($request->query('asset_scope')),
            'search' => self::text($request->query('asset_search') ?? ($initialSection === 'assets' ? ($request->query('search') ?? $request->query('q')) : null)),
            'category' => self::text($request->query('asset_category') ?? ($initialSection === 'assets' ? $request->query('category') : null)),
            'attention' => WorkspaceAssetsQuery::attention($request->query('asset_attention')),
            'free_from' => self::text($request->query('asset_free_from')),
            'free_until' => self::text($request->query('asset_free_until')),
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

        // On the hours report `search` is an operator's name, not a job report search.
        $isHoursReport = $request->query('report') === 'hours';

        /** @var array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, period?: ReportPeriod|null, page?: int|null, per_page?: int|null, selected_id?: int|null} $reportFilters */
        $reportFilters = [
            'search' => $request->query('report_search') ?? ($initialSection === 'reports' && ! $isHoursReport ? ($request->query('search') ?? $request->query('q')) : null),
            'job_id' => $request->integer('job_id') ?: ($request->integer('dispatch_id') ?: null),
            'meter_flagged' => $request->boolean('report_meter_flagged') || $request->boolean('meter_flagged'),
            'period' => self::completionRecordDays($request),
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
                ? $this->recordData->fetchBadges($user, count($resolveActiveSos()))
                : fn (): array => $this->recordData->fetchBadges($user, count($resolveActiveSos())),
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
                && in_array($prop, self::SECTION_PROPS['notifications'], true);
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

    /**
     * The days of the completion record list. The report itself starts on this week, as
     * every report does; `days=all`, one job's records and other pages list every date.
     */
    private static function completionRecordDays(Request $request): ?ReportPeriod
    {
        if ($request->query('days') === 'all') {
            return null;
        }

        $opensReport = $request->query('report') === 'jobs' && ! $request->query('job_id') && ! $request->query('dispatch_id');

        return ReportPeriodRequest::fromAddress($request, 'from', 'to')
            ?? ReportPeriodRequest::fromAddress($request, 'report_from', 'report_to')
            ?? ($opensReport ? ReportPeriod::thisWeek() : null);
    }

    /** A query value like `?search[]=x` arrives as a list; treat it as absent. */
    private static function text(mixed $value): ?string
    {
        return is_string($value) ? $value : null;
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
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $fuelFilters
     * @param  array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, period?: ReportPeriod|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $reportFilters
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
                    [$overviewAssets, $overviewAssetsTotal] = $this->assetData->fetchAssetsWithTotal($user, 50);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($overviewAssets);
                    $data['assets_total'] = $overviewAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->assetData->fetchAssetsTotal($user);
                }
                if ($wants('assets_pagination')) {
                    // Clears what Fleet left behind, so Today never counts a filtered list.
                    $data['assets_pagination'] = null;
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->recordData->fetchJobs($user, $canViewAllAssignments, 6));
                }
                if ($wants('clients')) {
                    $data['clients'] = OperationsWorkspaceViewModel::clients($this->recordData->fetchClients($canCreateDispatch));
                }
                if ($wants('serviceRequests')) {
                    $data['serviceRequests'] = OperationsWorkspaceViewModel::serviceRequests($this->recordData->fetchServiceRequests($canCreateDispatch));
                }
                if ($wants('fuelRequests')) {
                    $data['fuelRequests'] = OperationsWorkspaceViewModel::fuelRequests($this->recordData->fetchFuelRequests($user));
                }
                if ($wants('fuelRequests_stats')) {
                    // The list above is the newest requests only; Today's flagged count covers them all.
                    $data['fuelRequests_stats'] = app(WorkspaceFuelRequestsQuery::class)->counts($user);
                }
                if ($wants('locations')) {
                    $data['locations'] = OperationsWorkspaceViewModel::locations($this->assetData->fetchLocations($user, $overviewAssets, $overviewAssetsTotal, $data['assets'] ?? []));
                }
                if ($wants('approvals')) {
                    $data['approvals'] = OperationsWorkspaceViewModel::approvals($this->recordData->fetchApprovals($user), $user);
                }
                if ($wants('users')) {
                    $data['users'] = OperationsWorkspaceViewModel::users($this->recordData->fetchUsers($user));
                }
                if ($wants('gptRecommendations')) {
                    $data['gptRecommendations'] = OperationsWorkspaceViewModel::gptRecommendations($this->recordData->fetchGptRecommendations($user));
                }
                if ($wants('handledToday')) {
                    $data['handledToday'] = OperationsWorkspaceViewModel::handledToday($user);
                }
                if ($wants('crewStanding')) {
                    $data['crewStanding'] = OperationsWorkspaceViewModel::crewStanding($this->recordData->fetchDispatchResourceUsers($user));
                }

                return $data;
            })(),
            'dispatch' => (function () use ($user, $canViewAllAssignments, $canCreateDispatch, $canViewRentalHandoffs, $wants): array {
                $data = [];

                if ($wants('assets')) {
                    [$defaultAssets, $defaultAssetsTotal] = $this->assetData->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($defaultAssets);
                    $data['assets_total'] = $defaultAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->assetData->fetchAssetsTotal($user);
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->recordData->fetchJobs($user, $canViewAllAssignments));
                }
                if ($wants('clients')) {
                    $data['clients'] = OperationsWorkspaceViewModel::clients($this->recordData->fetchClients($canCreateDispatch));
                }
                if ($wants('serviceRequests')) {
                    $data['serviceRequests'] = OperationsWorkspaceViewModel::serviceRequests($this->recordData->fetchServiceRequests($canCreateDispatch));
                }
                if ($wants('rentalHandoffs')) {
                    $data['rentalHandoffs'] = OperationsWorkspaceViewModel::rentalHandoffs($this->recordData->fetchRentalHandoffs($canViewRentalHandoffs));
                }
                if ($wants('incoming_total')) {
                    $data['incoming_total'] = app(DispatchDeskIncomingQuery::class)->counts($user)['total'];
                }
                if ($wants('dispatch_desk_counts')) {
                    $data['dispatch_desk_counts'] = app(DispatchDeskJobsQuery::class)->counts($user);
                }
                if ($wants('approvals')) {
                    $data['approvals'] = OperationsWorkspaceViewModel::approvals($this->recordData->fetchApprovals($user), $user);
                }
                if ($wants('dispatchResourceUsers')) {
                    $data['dispatchResourceUsers'] = OperationsWorkspaceViewModel::dispatchResourceUsers($this->recordData->fetchDispatchResourceUsers($user));
                }
                if ($wants('gptRecommendations')) {
                    $data['gptRecommendations'] = OperationsWorkspaceViewModel::gptRecommendations($this->recordData->fetchGptRecommendations($user));
                }
                if ($wants('handledToday')) {
                    $data['handledToday'] = OperationsWorkspaceViewModel::handledToday($user);
                }

                return $data;
            })(),
            'assign' => (function () use ($user, $canViewAllAssignments, $wants): array {
                $data = [];

                if ($wants('operators')) {
                    $data['operators'] = $this->operatorRoster($user);
                }

                if ($wants('assets')) {
                    [$assets, $assetsTotal] = $this->assetData->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($assets);
                    $data['assets_total'] = $assetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->assetData->fetchAssetsTotal($user);
                }

                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->recordData->fetchJobs($user, $canViewAllAssignments));
                }

                return $data;
            })(),
            'assets' => $this->assetData->loadPaginatedAssetsSection($user, $assetFilters, $wants),
            'tracking' => (function () use ($user, $assetFilters, $wants): array {
                if (request()->query('asset_view') === 'list') {
                    return $this->assetData->loadPaginatedAssetsSection($user, $assetFilters, $wants);
                }

                $data = [];
                $defaultAssets = null;
                $defaultAssetsTotal = null;

                if ($wants('assets')) {
                    [$defaultAssets, $defaultAssetsTotal] = $this->assetData->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($defaultAssets, $user);
                    $data['assets_total'] = $defaultAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->assetData->fetchAssetsTotal($user);
                }

                if ($wants('assets_pagination')) {
                    $data['assets_pagination'] = null;
                }

                if ($wants('selectedAsset')) {
                    $data['selectedAsset'] = null;
                }

                if ($wants('locations')) {
                    $data['locations'] = OperationsWorkspaceViewModel::locations($this->assetData->fetchLocations($user, $defaultAssets, $defaultAssetsTotal, $data['assets'] ?? []));
                }

                return $data;
            })(),
            'fuel' => (function () use ($user, $fuelFilters, $wants): array {
                $data = [];

                if ($wants('fuelRequests') || $wants('fuelRequests_total') || $wants('fuelRequests_pagination')) {
                    $fuelQuery = app(WorkspaceFuelRequestsQuery::class);
                    $fuelPaginator = $fuelQuery->paginate($user, $fuelFilters);
                    $keptOpenId = null;
                    if ($wants('fuelRequests')) {
                        $fuelCollection = $fuelPaginator->getCollection();
                        $selectedFuelId = $fuelFilters['selected_id'] ?? null;
                        if ($selectedFuelId !== null && ! $fuelCollection->contains('id', $selectedFuelId)) {
                            $deepLinkedFuel = $fuelQuery->findVisibleById($user, $selectedFuelId);
                            if ($deepLinkedFuel !== null) {
                                $fuelCollection = $fuelCollection->push($deepLinkedFuel);
                                $keptOpenId = (int) $deepLinkedFuel->id;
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
                            // A row the filtered total does not count, shown because it is open.
                            ...($keptOpenId === null ? [] : ['kept_open_id' => $keptOpenId]),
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
                    [$defaultAssets, $defaultAssetsTotal] = $this->assetData->fetchAssetsWithTotal($user);
                    $data['assets'] = OperationsWorkspaceViewModel::assets($defaultAssets, $user);
                    $data['assets_total'] = $defaultAssetsTotal;
                } elseif ($wants('assets_total')) {
                    $data['assets_total'] = $this->assetData->fetchAssetsTotal($user);
                }

                if ($wants('reportExports')) {
                    $data['reportExports'] = OperationsWorkspaceViewModel::reportExports($this->recordData->fetchFuelReportExports($user), $user);
                }

                return $data;
            })(),
            'approvals' => $wants('approvals')
                ? ['approvals' => OperationsWorkspaceViewModel::approvals($this->recordData->fetchApprovals($user), $user)]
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
                    $data['reportExports'] = OperationsWorkspaceViewModel::reportExports($this->recordData->fetchReportExports($user), $user);
                }
                if ($wants('jobs')) {
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->recordData->fetchJobs($user, $canViewAllAssignments));
                }
                if ($wants('sosHistory')) {
                    $data['sosHistory'] = $this->recordData->fetchSosHistory($user, $requestedSosIncidentId);
                }

                return $data;
            })(),
            'notifications' => (function () use ($user, $wants): array {
                if (! $wants('notifications')) {
                    $total = $this->recordData->countNotifications($user);

                    return [
                        'notifications_total' => $total,
                        'notifications_has_more' => $total > 100,
                        'notifications_category_counts' => app(UserNotificationsQuery::class)->categoryCounts($user),
                    ];
                }

                $notifications = $this->recordData->fetchNotifications($user);
                $total = $notifications->count() < 100
                    ? $notifications->count()
                    : $this->recordData->countNotifications($user);

                return [
                    'notifications' => OperationsWorkspaceViewModel::notifications($notifications),
                    'notifications_total' => $total,
                    'notifications_has_more' => $total > 100,
                    'notifications_category_counts' => app(UserNotificationsQuery::class)->categoryCounts($user),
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
                    [$recommendations, $history, $selected] = $this->recordData->fetchGptRecommendationsForGovernance(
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
                    $data['jobs'] = OperationsWorkspaceViewModel::jobs($this->recordData->fetchJobs($user, $canViewAllAssignments));
                }

                return $data;
            })(),
            'users' => $wants('users')
                ? ['users' => OperationsWorkspaceViewModel::users($this->recordData->fetchUsers($user))]
                : [],
            'audit' => $wants('reportExports')
                ? ['reportExports' => OperationsWorkspaceViewModel::reportExports($this->recordData->fetchReportExports($user), $user)]
                : [],
            'sos' => (function () use ($user, $requestedSosIncidentId, $wants): array {
                $data = [];

                if ($wants('sosHistory')) {
                    $data['sosHistory'] = $this->recordData->fetchSosHistory($user, $requestedSosIncidentId);
                }

                if ($wants('sosEmergencyContacts')) {
                    $data['sosEmergencyContacts'] = $this->recordData->fetchSosEmergencyContacts($user);
                }

                return $data;
            })(),
            default => [],
        };
    }

    /**
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $fuelFilters
     * @param  array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, period?: ReportPeriod|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $reportFilters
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
     * @param  array{search?: string|null, category?: string|null, scope?: string|null, attention?: string|null, free_from?: string|null, free_until?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $assetFilters
     * @param  array{search?: string|null, status?: string|null, fuel_source?: string|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $fuelFilters
     * @param  array{search?: string|null, job_id?: int|null, meter_flagged?: bool|null, period?: ReportPeriod|null, page?: int|null, per_page?: int|null, selected_id?: int|null}  $reportFilters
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
            'jobs' => OperationsWorkspaceViewModel::jobs($this->recordData->fetchJobs($user, $canViewAllAssignments)),
            'clients' => OperationsWorkspaceViewModel::clients($this->recordData->fetchClients($canCreateDispatch)),
            'serviceRequests' => OperationsWorkspaceViewModel::serviceRequests($this->recordData->fetchServiceRequests($canCreateDispatch)),
            'rentalHandoffs' => OperationsWorkspaceViewModel::rentalHandoffs($this->recordData->fetchRentalHandoffs($canViewRentalHandoffs)),
            'incoming_total' => app(DispatchDeskIncomingQuery::class)->counts($user)['total'],
            'dispatch_desk_counts' => app(DispatchDeskJobsQuery::class)->counts($user),
            'assets' => OperationsWorkspaceViewModel::assets($this->assetData->fetchAssets($user), $user),
            'assets_total' => $this->assetData->fetchAssetsTotal($user),
            'assets_pagination' => [
                'current_page' => 1,
                'last_page' => 1,
                'per_page' => 50,
                'total' => $this->assetData->fetchAssetsTotal($user),
            ],
            'selectedAsset' => null,
            'fuelRequests' => OperationsWorkspaceViewModel::fuelRequests($this->recordData->fetchFuelRequests($user)),
            'fuelRequests_total' => app(WorkspaceFuelRequestsQuery::class)->counts($user)['total'],
            'fuelRequests_stats' => app(WorkspaceFuelRequestsQuery::class)->counts($user),
            'fuelRequests_pagination' => [
                'current_page' => 1,
                'last_page' => 1,
                'per_page' => 25,
                'total' => app(WorkspaceFuelRequestsQuery::class)->counts($user)['total'],
            ],
            'fuel_config' => OperationsWorkspaceViewModel::fuelConfig(),
            'locations' => OperationsWorkspaceViewModel::locations($this->assetData->fetchLocations($user)),
            'approvals' => OperationsWorkspaceViewModel::approvals($this->recordData->fetchApprovals($user), $user),
            'operators' => $this->operatorRoster($user),
            'dispatchResourceUsers' => OperationsWorkspaceViewModel::dispatchResourceUsers($this->recordData->fetchDispatchResourceUsers($user)),
            'users' => OperationsWorkspaceViewModel::users($this->recordData->fetchUsers($user)),
            'gptRecommendations' => OperationsWorkspaceViewModel::gptRecommendations($this->recordData->fetchGptRecommendations($user)),
            'handledToday' => OperationsWorkspaceViewModel::handledToday($user),
            'crewStanding' => OperationsWorkspaceViewModel::crewStanding($this->recordData->fetchDispatchResourceUsers($user)),
            'jobReports' => OperationsWorkspaceViewModel::jobReports(app(WorkspaceJobReportsQuery::class)->paginate($user, $reportFilters)->getCollection()),
            'jobReports_total' => app(WorkspaceJobReportsQuery::class)->paginate($user, $reportFilters)->total(),
            'jobReports_pagination' => (static function () use ($user, $reportFilters): array {
                $paginator = app(WorkspaceJobReportsQuery::class)->paginate($user, $reportFilters);

                return [
                    'current_page' => $paginator->currentPage(),
                    'last_page' => $paginator->lastPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                ];
            })(),
            'reportExports' => OperationsWorkspaceViewModel::reportExports($this->recordData->fetchReportExports($user), $user),
            'notifications' => OperationsWorkspaceViewModel::notifications($this->recordData->fetchNotifications($user)),
            'notifications_total' => $this->recordData->countNotifications($user),
            'notifications_has_more' => $this->recordData->countNotifications($user) > 100,
            'notifications_category_counts' => app(UserNotificationsQuery::class)->categoryCounts($user),
            'archivedJobs' => OperationsWorkspaceViewModel::archivedJobs(app(WorkspaceArchivedJobsQuery::class)->paginate($user, $archiveFilters)->getCollection()),
            'archivedJobs_total' => app(WorkspaceArchivedJobsQuery::class)->count($user, $archiveFilters),
            'archivedJobs_pagination' => (static function () use ($user, $archiveFilters): array {
                $paginator = app(WorkspaceArchivedJobsQuery::class)->paginate($user, $archiveFilters);

                return [
                    'current_page' => $paginator->currentPage(),
                    'last_page' => $paginator->lastPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                ];
            })(),
            'sosHistory' => $this->recordData->fetchSosHistory($user, $requestedSosIncidentId),
            'sosEmergencyContacts' => $this->recordData->fetchSosEmergencyContacts($user),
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

    /**
     * The first load of the Assign roster; null when the viewer may not see it.
     *
     * @return array<string, mixed>|null
     */
    private function operatorRoster(User $user): ?array
    {
        return OperatorRosterQuery::canView($user)
            ? app(OperatorRosterQuery::class)->page(OperatorRosterFilters::fromAddress(request()))
            : null;
    }

    /**
     * The hours log left Assign for Reports; old links follow it with their filters.
     *
     * @param  list<array{id: string, key: string, label: string, group: string|null, params: array<string, string>}>  $navigation
     */
    private function hoursReportUrl(Request $request, array $navigation): ?string
    {
        if ($request->query('assign_tab') !== 'hours' || ! collect($navigation)->contains('id', 'reports')) {
            return null;
        }

        $filters = array_filter(
            $request->only(['operator_id', 'flag', 'days', 'search']),
            static fn (mixed $value): bool => is_string($value) && $value !== '',
        );

        return '/?'.http_build_query(['view' => 'reports', 'report' => 'hours', ...$filters], '', '&', PHP_QUERY_RFC3986);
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
}
