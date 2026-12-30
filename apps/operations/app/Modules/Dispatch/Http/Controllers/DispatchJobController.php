<?php

namespace App\Modules\Dispatch\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Data\CandidatePage;
use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Queries\AssetCandidateQuery;
use App\Modules\Assignment\Queries\DispatchActivationReadinessQuery;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Assignment\Queries\PersonnelPrefill;
use App\Modules\Assignment\Queries\SavedCrewCautions;
use App\Modules\Assignment\Support\ExtraResourceCautions;
use App\Modules\Dispatch\Actions\ConvertServiceRequestToDispatch;
use App\Modules\Dispatch\Actions\CreateManualDispatchHandoff;
use App\Modules\Dispatch\Actions\RescheduleDispatchJob;
use App\Modules\Dispatch\Actions\UpdateDispatchResourceRequirements;
use App\Modules\Dispatch\Enums\ApprovalStatus;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Http\Requests\RescheduleDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\StoreDispatchJobRequest;
use App\Modules\Dispatch\Http\Requests\UpdateDispatchResourceRequirementsRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dispatch\Planning\Services\PlanningAccess;
use App\Modules\Dispatch\Support\DispatchAssignmentActivity;
use App\Modules\Dispatch\Support\DispatchScheduleUrl;
use App\Modules\Dispatch\Support\DispatchTimeline;
use App\Modules\Dispatch\ViewModels\DispatchExecutionViewModel;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BlockerAdviceReview;
use App\Platform\Gpt\Services\SuggestionReview;
use App\Platform\Idempotency\Services\IdempotentCommandService;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Workspace\Queries\DispatchAttentionRules;
use App\Platform\Workspace\Queries\WorkspaceBadgesQuery;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Http\Exceptions\VersionConflictException;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;
use Throwable;

final class DispatchJobController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('viewAny', DispatchJob::class);
        $user = request()->user();
        $canViewAllAssignments = $user->can(PermissionName::AssignmentsViewAll->value);
        $jobs = DispatchJob::query()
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
                    ->with('asset:id,code,name,kind,subtype,specifications,rated_capacity,capacity_unit,status,deleted_at'),
                'source',
                'serviceRequest' => fn ($query) => $query->select(['id', 'reference', 'status'])->withCount('dispatchJobs'),
            ])
            ->latest('scheduled_start')
            ->paginate(25)
            ->through(static fn (DispatchJob $job): array => OperationsWorkspaceViewModel::job($job));

        return response()->json(['data' => $jobs]);
    }

    public function store(
        StoreDispatchJobRequest $request,
        ConvertServiceRequestToDispatch $convert,
        CreateManualDispatchHandoff $manual,
        IdempotentCommandService $commands,
    ): SymfonyResponse {
        $booking = $request->safe()->except('command_id');
        $commandId = $commands->resolveCommandId($request);
        $create = fn (): RedirectResponse => $this->createBooking($request, $booking, $convert, $manual);

        if ($commandId === null) {
            return $create();
        }

        // A save that was interrupted is sent again: same id, same dispatch.
        try {
            return $commands->process($request->user(), $commandId, 'dispatch.book', null, $create, $booking);
        } catch (ValidationException $exception) {
            if (! array_key_exists('command_id', $exception->errors())) {
                throw $exception;
            }

            throw ValidationException::withMessages([
                'command_id' => 'This booking was already saved before your last changes. Find it in the list, or start over to book another one.',
            ]);
        }
    }

    /** @param  array<string, mixed>  $validated */
    private function createBooking(
        StoreDispatchJobRequest $request,
        array $validated,
        ConvertServiceRequestToDispatch $convert,
        CreateManualDispatchHandoff $manual,
    ): RedirectResponse {
        $scheduleDate = $validated['schedule_date'] ?? null;
        unset($validated['open_schedule'], $validated['schedule_date']);

        if (isset($validated['service_request_id'])) {
            $job = $convert->handle(
                (int) $validated['service_request_id'],
                $request->user(),
                [
                    'reference' => $validated['reference'] ?? null,
                    'scheduled_start' => $validated['scheduled_start'],
                    'scheduled_end' => $validated['scheduled_end'],
                ],
            );
        } else {
            $job = $manual->handle($request->user(), $validated);
        }

        $flash = [
            'tone' => 'success',
            'message' => "Dispatch {$job->reference} was created.",
        ];

        if ($request->boolean('open_schedule')) {
            return redirect(DispatchScheduleUrl::for($job, $scheduleDate))->with('flash', $flash);
        }

        return back()->with('flash', $flash);
    }

    public function show(
        int $dispatchJob,
        ListDispatchCandidatesRequest $filters,
        DispatchActivationReadinessQuery $readiness,
        SavedCrewCautions $cautions,
        PersonnelCandidateQuery $personnelCandidates,
        AssetCandidateQuery $assetCandidates,
        BlockerAdviceReview $adviceReview,
        SuggestionReview $suggestionReview,
    ): Response {
        $user = request()->user();
        $canViewCandidates = $user->can(PermissionName::AssignmentsViewAll->value);
        $completedAt = DispatchJob::query()
            ->whereKey($dispatchJob)
            ->where('status', DispatchStatus::Completed->value)
            ->first(['id', 'completed_at'])?->completed_at;
        $onTheJob = static fn (Builder $query) => self::onTheJob(
            $query,
            $completedAt === null ? null : DispatchAssignmentActivity::closedWithTheJobFrom($completedAt),
        );
        $job = DispatchJob::query()
            ->visibleTo($user)
            ->with([
                'personnelAssignments' => fn ($query) => $query
                    ->tap($onTheJob)
                    ->when(
                        ! $canViewCandidates,
                        fn ($assignment) => $assignment->where('user_id', $user->id),
                    )
                    ->with([
                        'user.roles:id,name',
                        'user.personnelProfile',
                        'user.personnelCredentials',
                        'user.dispatchAssignments' => fn ($query) => $query
                            ->where(function ($assignment): void {
                                $assignment->whereNull('active_until')->orWhere('active_until', '>', now());
                            })
                            ->whereHas('job', fn ($jobQuery) => $jobQuery->whereNotIn('status', [
                                DispatchStatus::Completed->value,
                                DispatchStatus::Cancelled->value,
                            ]))
                            ->with('job:id,reference,status,scheduled_start,scheduled_end'),
                        'user.rentalOperatorAssignments' => fn ($query) => $query
                            ->where(fn ($rental) => $rental->whereNull('active_until')->orWhere('active_until', '>', now()))
                            ->with('reservation:id,reference,status,dispatch_job_id'),
                    ]),
                ...DispatchJob::declinesVisibleTo($user),
                'assetAssignments' => fn ($query) => $query
                    ->tap($onTheJob)
                    ->with(['asset' => fn ($asset) => $asset->withTrashed()
                        ->select(['id', 'code', 'name', 'kind', 'subtype', 'specifications', 'rated_capacity', 'capacity_unit', 'status', 'deleted_at'])]),
                'source',
                'serviceRequest' => fn ($query) => $query->select(['id', 'reference', 'status'])->withCount('dispatchJobs'),
            ])
            ->findOrFail($dispatchJob);
        Gate::authorize('view', $job);

        $projectShift = ProjectShift::query()->with('phase.plan')->where('dispatch_job_id', $job->id)->first();

        $canAssignResources = Gate::forUser($user)->allows('assignResources', $job)
            && $projectShift === null
            && $job->scheduled_start !== null
            && $job->scheduled_end !== null
            && $job->status->acceptsNewAssignments();
        $isOfficeExecution = DispatchExecutionViewModel::appliesTo($job);

        $adviceId = request()->integer('advice_id');
        $optionId = request()->integer('option_id');
        $advicePrefill = $adviceId > 0 && $optionId > 0 && (bool) config('services.openai.blocker_resolution_enabled', false)
            ? $adviceReview->prefill($user, $job, $adviceId, $optionId)
            : null;
        $suggestionPrefill = $adviceId > 0 && $optionId <= 0 && $canAssignResources
            ? $suggestionReview->prefill($user, $job, $adviceId, $this->tickedIds('advice_personnel', 'personnel'), $this->tickedIds('advice_assets', 'assets'))
            : null;
        $adviceNotice = match (true) {
            $adviceId <= 0 || $advicePrefill !== null || $suggestionPrefill !== null => null,
            $optionId <= 0 && ! $canAssignResources => 'Resources cannot be added to this dispatch from a suggestion now. Review its current assignments instead.',
            default => 'That suggestion is no longer current. Review available resources manually.',
        };
        $navigation = OperationsWorkspaceViewModel::navigation($user);
        $canOpenAssign = collect($navigation)->contains(static fn (array $item): bool => $item['id'] === 'assign');
        $pendingApprovalModel = $job->approvals()
            ->where('status', ApprovalStatus::Pending)
            ->latest('id')
            ->first();
        $pendingApproval = $pendingApprovalModel !== null ? [
            'id' => (int) $pendingApprovalModel->id,
            'kind' => $pendingApprovalModel->kind,
            'can_decide' => Gate::forUser($user)->allows('decide', $pendingApprovalModel),
            'review_url' => '/?view=approvals',
        ] : null;
        // A suggestion can only be applied while resources can still be added.
        $canRequestLegacyGpt = $job->status->acceptsNewAssignments()
            && ! config('services.openai.blocker_resolution_enabled', false)
            && ($user->can(PermissionName::GptUseDispatch->value) || $user->can(PermissionName::GptUseOperations->value));
        $latestGptModel = $canRequestLegacyGpt
            ? GptRecommendation::query()
                ->where('subject_type', $job->getMorphClass())
                ->where('subject_id', $job->id)
                ->where('purpose', 'dispatch_assignment')
                ->with(['requestedBy:id,name', 'decidedBy:id,name'])
                ->latest('id')
                ->first()
            : null;
        $latestGptRecommendation = $latestGptModel !== null
            ? OperationsWorkspaceViewModel::gptRecommendations(collect([$latestGptModel]))[0]
            : null;

        return Inertia::render('dispatch-detail', [
            'advice_prefill' => $advicePrefill,
            'suggestion_prefill' => $suggestionPrefill,
            'advice_notice' => $adviceNotice,
            'personnel_prefill' => fn (): ?array => app(PersonnelPrefill::class)->for($job, request(), $canAssignResources),
            'pending_approval' => $pendingApproval,
            'latest_gpt_recommendation' => $latestGptRecommendation,
            'project_context' => $projectShift !== null && PlanningAccess::view($user) ? [
                'name' => $projectShift->phase->plan->name,
                'phase' => $projectShift->phase->name,
                'return_url' => $canOpenAssign
                    ? '/?view=assign&assign_tab=coverage&project='.$projectShift->phase->project_plan_id.'&phase='.$projectShift->project_phase_id.'&crew_week='.$job->scheduled_start?->toDateString()
                    : null,
            ] : null,
            'job' => [
                ...OperationsWorkspaceViewModel::job($job),
                'attention_causes' => app(DispatchAttentionRules::class)->causesFor($user, [$job->id])[$job->id] ?? [],
            ],
            // v3 M14 "Timeline & audit": the job's latest recorded events, oldest first.
            'timeline' => fn (): array => DispatchTimeline::for($job),
            // A running job carries the same entries in execution.activity.
            'assignment_activity' => fn (): array => $isOfficeExecution ? [] : app(DispatchAssignmentActivity::class)->for($job, $user),
            'personnel_candidates' => $canViewCandidates
                ? ($isOfficeExecution
                    ? $this->rescueCandidatePage(
                        fn (): CandidatePage => $personnelCandidates->page($job, $filters),
                        $job,
                        'personnel',
                    )
                    : Inertia::defer(fn (): array => $this->rescueCandidatePage(
                        fn (): CandidatePage => $personnelCandidates->page($job, $filters),
                        $job,
                        'personnel',
                    ), 'dispatch-candidates'))
                : [],
            'asset_candidates' => $canViewCandidates
                ? ($isOfficeExecution
                    ? $this->rescueCandidatePage(
                        fn (): CandidatePage => $assetCandidates->page($job, $filters),
                        $job,
                        'assets',
                    )
                    : Inertia::defer(fn (): array => $this->rescueCandidatePage(
                        fn (): CandidatePage => $assetCandidates->page($job, $filters),
                        $job,
                        'assets',
                    ), 'dispatch-candidates'))
                : [],
            'activation' => [...$readiness->make($job), 'warnings' => [...$cautions->for($job, $user), ...($projectShift === null ? ExtraResourceCautions::for($job) : [])]],
            'execution' => $isOfficeExecution
                ? DispatchExecutionViewModel::make($job, $user)
                : null,
            'capabilities' => [
                'assign_resources' => $canAssignResources,
                'reassign_resources' => $projectShift === null && Gate::forUser($user)->allows('reassignResources', $job),
                'view_assignment_candidates' => $canViewCandidates,
                'activate' => Gate::forUser($user)->allows('activate', $job),
                'update_dispatch' => Gate::forUser($user)->allows('update', $job),
                'reschedule' => $projectShift === null && Gate::forUser($user)->allows('update', $job),
                'update_requirements' => $projectShift === null && $job->source_type === null && Gate::forUser($user)->allows('update', $job),
                'cancel' => Gate::forUser($user)->allows('cancel', $job),
                'reopen' => Gate::forUser($user)->allows('reopen', $job),
                'archive' => Gate::forUser($user)->allows('archive', $job),
                'restore' => Gate::forUser($user)->allows('restore', $job),
                'emergency_abort' => $user->hasRole(RoleName::SystemAdministrator->value)
                    || $user->can(PermissionName::SystemConfigure->value),
                'request_gpt_assistance' => $canRequestLegacyGpt,
                'decide_gpt_recommendation' => $canRequestLegacyGpt,
                'retry_gpt_recommendation' => $canRequestLegacyGpt,
                'view_gpt_governance' => $user->can(PermissionName::GptConfigure->value),
                'view_reports' => collect($navigation)->contains(static fn (array $item): bool => $item['id'] === 'reports'),
                'blocker_resolution_enabled' => (bool) config('services.openai.blocker_resolution_enabled', false),
            ],
            'navigation' => $navigation,
            'badges' => app(WorkspaceBadgesQuery::class)->forUser($user),
        ]);
    }

    /**
     * Who is on the job now. A completed job also lists those whose assignment lasted to
     * its end, by the same few seconds as the timeline. Replaced and declined ones stay out.
     *
     * @param  Builder<DispatchPersonnelAssignment>|Builder<DispatchAssetAssignment>  $query
     */
    private static function onTheJob(Builder $query, ?CarbonInterface $lastedFrom): void
    {
        $table = $query->getModel()->getTable();

        $query->where(function (Builder $assignment) use ($table, $lastedFrom): void {
            $assignment->whereNull("{$table}.active_until");
            if ($lastedFrom !== null) {
                $assignment->orWhere("{$table}.active_until", '>=', $lastedFrom);
            }
        })->when(
            $table === 'dispatch_personnel_assignments',
            fn (Builder $personnel) => $personnel->where(fn (Builder $kept) => $kept
                ->whereNull("{$table}.active_until")
                ->orWhere("{$table}.response_status", '<>', AssignmentResponse::Rejected->value)),
        );
    }

    /**
     * Suggested resources the manager left ticked, or null when all were kept.
     *
     * @return list<int>|null
     */
    private function tickedIds(string $key, string $group): ?array
    {
        if (in_array($group, (array) request()->query('advice_none', []), true)) {
            return [];
        }
        $ids = request()->query($key);

        return is_array($ids)
            ? array_values(array_map(intval(...), array_filter($ids, is_numeric(...))))
            : null;
    }

    /** @return array<string, mixed> */
    private function rescueCandidatePage(callable $query, DispatchJob $job, string $resource): array
    {
        request()->attributes->set('workspace_inertia_mode', 'deferred');

        try {
            /** @var CandidatePage<array<string, mixed>> $page */
            $page = $query();

            request()->attributes->set('candidate_page_size', $page->pagination['per_page']);
            request()->attributes->set('candidate_result_count', count($page->data));
            request()->attributes->set('candidate_resource', $resource);

            return $page->toArray();
        } catch (Throwable $exception) {
            Log::warning('dispatch.candidate_deferred_failed', [
                'resource' => $resource,
                'exception' => $exception::class,
            ]);

            return CandidatePage::error($job, 'Candidate data is temporarily unavailable. Retry to evaluate it again.')->toArray();
        }
    }

    public function reschedule(
        RescheduleDispatchJobRequest $request,
        DispatchJob $dispatchJob,
        RescheduleDispatchJob $action,
    ): RedirectResponse {
        $validated = $request->validated();
        $rawReason = $validated['reason'] ?? null;
        $reason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;

        $job = $action->handle(
            $request->user(),
            $dispatchJob,
            (string) $validated['scheduled_start'],
            (string) $validated['scheduled_end'],
            $reason,
            (int) $validated['version'],
        );

        return to_route('dispatch-jobs.show', $job)->with('flash', [
            'tone' => 'success',
            'message' => "Dispatch {$job->reference} was rescheduled.",
        ]);
    }

    public function updateSiteCoordinates(Request $request, DispatchJob $dispatchJob, RecordAuditEvent $audit): RedirectResponse
    {
        Gate::authorize('update', $dispatchJob);

        $validated = $request->validate([
            'version' => ['required', 'integer', 'min:1'],
            'site_latitude' => ['required', 'numeric', 'between:-90,90'],
            'site_longitude' => ['required', 'numeric', 'between:-180,180'],
        ]);
        $expectedVersion = (int) $validated['version'];

        DB::transaction(function () use ($request, $dispatchJob, $validated, $expectedVersion, $audit): void {
            /** @var DispatchJob $lockedJob */
            $lockedJob = DispatchJob::query()->lockForUpdate()->findOrFail($dispatchJob->id);
            Gate::forUser($request->user())->authorize('update', $lockedJob);

            if ($lockedJob->version !== $expectedVersion) {
                throw new VersionConflictException(
                    'This dispatch changed on another device. Refresh and review it again.',
                    $lockedJob->version,
                );
            }

            $before = $lockedJob->only(['site_latitude', 'site_longitude', 'version']);
            $lockedJob->update([
                'site_latitude' => $validated['site_latitude'],
                'site_longitude' => $validated['site_longitude'],
                'version' => $lockedJob->version + 1,
            ]);

            $audit->handle(
                $request->user(),
                $lockedJob,
                'dispatch.site_coordinates_updated',
                $before,
                $lockedJob->only(['site_latitude', 'site_longitude', 'version']),
            );
        });

        return back()->with('flash', [
            'tone' => 'success',
            'message' => 'Project site coordinates updated successfully.',
        ]);
    }

    public function updateResourceRequirements(
        UpdateDispatchResourceRequirementsRequest $request,
        DispatchJob $dispatchJob,
        UpdateDispatchResourceRequirements $update,
    ): RedirectResponse {
        $validated = $request->validated();
        $update->handle(
            $request->user(),
            $dispatchJob,
            (int) $validated['version'],
            $validated['resource_requirements'],
        );

        return back()->with('flash', [
            'tone' => 'success',
            'message' => 'Required crew and equipment were updated.',
        ]);
    }

    public function updatePlannedCraneSlots(Request $request, DispatchJob $dispatchJob, RecordAuditEvent $audit): RedirectResponse
    {
        Gate::authorize('update', $dispatchJob);

        $validated = $request->validate([
            'version' => ['required', 'integer', 'min:1'],
            'planned_crane_slots' => ['required', 'array'],
            'planned_crane_slots.*.slot_key' => ['required', 'string', 'max:50', 'regex:/^[A-Za-z0-9_-]+$/', 'distinct'],
            'planned_crane_slots.*.name' => ['required', 'string', 'max:100'],
            'planned_crane_slots.*.required_type' => ['nullable', 'string', 'max:50'],
            'planned_crane_slots.*.jib_radius_meters' => ['required', 'numeric', 'min:10', 'max:150'],
            'planned_crane_slots.*.site_latitude' => ['nullable', 'required_with:planned_crane_slots.*.site_longitude', 'numeric', 'between:-90,90'],
            'planned_crane_slots.*.site_longitude' => ['nullable', 'required_with:planned_crane_slots.*.site_latitude', 'numeric', 'between:-180,180'],
        ]);

        /** @var list<array<string, mixed>> $slots */
        $slots = $validated['planned_crane_slots'];
        $this->assertCraneSlotsDoNotOverlap($slots);

        $expectedVersion = (int) $validated['version'];

        /** @var array<string, mixed>|null $firstSlotWithCoords */
        $firstSlotWithCoords = collect($slots)->first(static fn (array $s): bool => isset($s['site_latitude'], $s['site_longitude']) && is_numeric($s['site_latitude']) && is_numeric($s['site_longitude']));

        DB::transaction(function () use ($request, $dispatchJob, $slots, $firstSlotWithCoords, $expectedVersion, $audit): void {
            /** @var DispatchJob $lockedJob */
            $lockedJob = DispatchJob::query()->lockForUpdate()->findOrFail($dispatchJob->id);
            Gate::forUser($request->user())->authorize('update', $lockedJob);

            if ($lockedJob->version !== $expectedVersion) {
                throw new VersionConflictException(
                    'This dispatch changed on another device. Refresh and review it again.',
                    $lockedJob->version,
                );
            }

            $before = $lockedJob->only(['planned_crane_slots', 'site_latitude', 'site_longitude', 'version']);
            $updates = [
                'planned_crane_slots' => $slots,
                'version' => $lockedJob->version + 1,
            ];
            if ($firstSlotWithCoords !== null && ($lockedJob->site_latitude === null || $lockedJob->site_longitude === null)) {
                $updates['site_latitude'] = $firstSlotWithCoords['site_latitude'];
                $updates['site_longitude'] = $firstSlotWithCoords['site_longitude'];
            }

            $lockedJob->update($updates);

            $audit->handle(
                $request->user(),
                $lockedJob,
                'dispatch.crane_slots_updated',
                $before,
                $lockedJob->only(['planned_crane_slots', 'site_latitude', 'site_longitude', 'version']),
            );
        });

        return back()->with('flash', [
            'tone' => 'success',
            'message' => 'Planned crane positions and site layout updated successfully.',
        ]);
    }

    public function updateAssetSiteCoordinates(Request $request, DispatchJob $dispatchJob, DispatchAssetAssignment $assetAssignment, RecordAuditEvent $audit): RedirectResponse
    {
        Gate::authorize('update', $dispatchJob);

        $validated = $request->validate([
            'version' => ['required', 'integer', 'min:1'],
            'site_latitude' => ['required', 'numeric', 'between:-90,90'],
            'site_longitude' => ['required', 'numeric', 'between:-180,180'],
        ]);
        $expectedVersion = (int) $validated['version'];

        DB::transaction(function () use ($request, $dispatchJob, $assetAssignment, $validated, $expectedVersion, $audit): void {
            /** @var DispatchJob $lockedJob */
            $lockedJob = DispatchJob::query()->lockForUpdate()->findOrFail($dispatchJob->id);
            Gate::forUser($request->user())->authorize('update', $lockedJob);

            if ($lockedJob->version !== $expectedVersion) {
                throw new VersionConflictException(
                    'This dispatch changed on another device. Refresh and review it again.',
                    $lockedJob->version,
                );
            }

            /** @var DispatchAssetAssignment $lockedAssignment */
            $lockedAssignment = DispatchAssetAssignment::query()
                ->whereKey($assetAssignment->id)
                ->lockForUpdate()
                ->firstOrFail();
            abort_unless($lockedAssignment->dispatch_job_id === $lockedJob->id, 404);

            if ($lockedAssignment->active_until !== null) {
                throw ValidationException::withMessages([
                    'asset_assignment' => 'Only active asset assignments can have site coordinates updated.',
                ]);
            }

            $before = [
                'asset_assignment_id' => $lockedAssignment->id,
                'operational_asset_id' => $lockedAssignment->operational_asset_id,
                'site_latitude' => $lockedAssignment->site_latitude,
                'site_longitude' => $lockedAssignment->site_longitude,
                'version' => $lockedJob->version,
            ];

            $lockedAssignment->update([
                'site_latitude' => $validated['site_latitude'],
                'site_longitude' => $validated['site_longitude'],
            ]);
            $lockedJob->update(['version' => $lockedJob->version + 1]);

            $audit->handle(
                $request->user(),
                $lockedJob,
                'dispatch.asset_site_coordinates_updated',
                $before,
                [
                    'asset_assignment_id' => $lockedAssignment->id,
                    'operational_asset_id' => $lockedAssignment->operational_asset_id,
                    'site_latitude' => $lockedAssignment->site_latitude,
                    'site_longitude' => $lockedAssignment->site_longitude,
                    'version' => $lockedJob->version,
                ],
            );
        });

        return back()->with('flash', [
            'tone' => 'success',
            'message' => 'Asset crane anchor coordinates updated successfully.',
        ]);
    }

    /** @param list<array<string, mixed>> $slots */
    private function assertCraneSlotsDoNotOverlap(array $slots): void
    {
        $located = array_values(array_filter(
            $slots,
            static fn (array $slot): bool => isset($slot['site_latitude'], $slot['site_longitude'])
                && is_numeric($slot['site_latitude'])
                && is_numeric($slot['site_longitude']),
        ));

        $count = count($located);
        for ($i = 0; $i < $count; $i++) {
            for ($j = $i + 1; $j < $count; $j++) {
                $slotA = $located[$i];
                $slotB = $located[$j];
                $distance = $this->distanceMeters(
                    (float) $slotA['site_latitude'],
                    (float) $slotA['site_longitude'],
                    (float) $slotB['site_latitude'],
                    (float) $slotB['site_longitude'],
                );
                $combinedRadius = (float) $slotA['jib_radius_meters'] + (float) $slotB['jib_radius_meters'];
                if ($distance < $combinedRadius) {
                    throw ValidationException::withMessages([
                        'planned_crane_slots' => sprintf(
                            'Crane slots %s and %s overlap (%.1fm apart; combined jib radius is %.1fm).',
                            (string) $slotA['slot_key'],
                            (string) $slotB['slot_key'],
                            $distance,
                            $combinedRadius,
                        ),
                    ]);
                }
            }
        }
    }

    private function distanceMeters(float $lat1, float $lon1, float $lat2, float $lon2): float
    {
        $earthRadius = 6371000.0;
        $dLat = deg2rad($lat2 - $lat1);
        $dLon = deg2rad($lon2 - $lon1);
        $a = sin($dLat / 2) ** 2
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLon / 2) ** 2;
        $c = 2 * atan2(sqrt($a), sqrt(max(0.0, 1 - $a)));

        return $earthRadius * $c;
    }
}
