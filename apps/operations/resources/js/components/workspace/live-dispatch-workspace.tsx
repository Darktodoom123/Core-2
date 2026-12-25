import { usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Package,
    Plus,
    Search,
    SearchX,
    Truck,
    Users,
    X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, PageHeading, Panel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DIRECT_DISPATCH_DISCARD_EVENT } from '@/components/workspace/direct-dispatch';
import { LiveDispatchIntake } from '@/components/workspace/live-dispatch-intake';
import { ScheduleBoardMonthView } from '@/components/workspace/schedule-board-month-view';
import { ScheduleBoardWeekView } from '@/components/workspace/schedule-board-week-view';
import { localDateKey, shiftLocalDate } from '@/lib/date-utils';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    ApprovalViewModel,
    AssetViewModel,
    ClientViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
    GptRecommendationViewModel,
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { ConflictReviewList } from './live-dispatch/conflict-review';
import {
    DispatchDetails,
    DispatchListSkeleton,
} from './live-dispatch/dispatch-details';
import { DispatchSourceBadge } from './live-dispatch/dispatch-source-badge';
import {
    ATTENTION_FILTERS,
    compareAttention,
    conflictFilterForType,
    conflictFilterLabels,
    isFieldUser,
    unassignedSeverity,
} from './live-dispatch/live-dispatch-helpers';
import type {
    BoardCategory,
    BoardPeriod,
    ConflictTypeFilter,
    DerivedConflict,
    ViewMode,
} from './live-dispatch/live-dispatch-helpers';
import { ScheduleBoardTable } from './live-dispatch/schedule-board-table';
import {
    formatBoardDate,
    formatBoardMonth,
    formatBoardWeek,
    isOverlapping,
    jobOverlapsLocalDate,
} from './live-dispatch/schedule-board-time';
export type { DerivedConflict } from './live-dispatch/live-dispatch-helpers';
export { ScheduleBoardTable } from './live-dispatch/schedule-board-table';

export interface LiveDispatchWorkspaceProps {
    jobs: DispatchJobViewModel[];
    clients: ClientViewModel[];
    serviceRequests: ServiceRequestViewModel[];
    rentalHandoffs: RentalDispatchHandoffViewModel[];
    assets?: AssetViewModel[];
    approvals?: ApprovalViewModel[];
    users?: DispatchResourceUserViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
    canCreate: boolean;
    refreshing: boolean;
    initialServiceRequestId?: number | null;
}

export function LiveDispatchWorkspace({
    jobs,
    clients,
    serviceRequests,
    rentalHandoffs,
    assets = [],
    approvals = [],
    users = [],
    gptRecommendations = [],
    capabilities,
    canCreate,
    refreshing,
    initialServiceRequestId,
}: LiveDispatchWorkspaceProps) {
    const { url: currentWorkspaceUrl } = usePage();
    const returnTo = currentWorkspaceUrl || '/?view=dispatch';
    const [query, setQuery] = useState('');
    const [sourceFilter, setSourceFilter] = useState<
        'all' | 'service_request' | 'rental_reservation' | 'manual'
    >('all');
    const [statusFilter, setStatusFilter] = useState<
        'all' | 'draft' | 'scheduled' | 'active' | 'completed'
    >('all');
    const [selectedJobId, setSelectedJobId] = useState<number | null>(
        jobs[0]?.id ?? null,
    );
    const incomingHandoffKey = useMemo(
        () =>
            [
                ...(capabilities.convert_service_request
                    ? serviceRequests
                          .filter(
                              (request) => request.dispatch_jobs_count === 0,
                          )
                          .map((request) => `service:${request.id}`)
                    : []),
                ...(capabilities.create_rental_dispatch
                    ? rentalHandoffs
                          .filter((handoff) => !handoff.dispatch_job_id)
                          .map((handoff) => `rental:${handoff.id}`)
                    : []),
            ]
                .filter(Boolean)
                .filter(
                    (value, index, values) => values.indexOf(value) === index,
                )
                .sort()
                .join('|'),
        [
            rentalHandoffs,
            serviceRequests,
            capabilities.convert_service_request,
            capabilities.create_rental_dispatch,
        ],
    );
    const incomingWorkCount = incomingHandoffKey
        ? incomingHandoffKey.split('|').length
        : 0;
    const [showIntake, setShowIntake] = useState(
        Boolean(initialServiceRequestId),
    );
    const [directIntakeDirty, setDirectIntakeDirty] = useState(false);
    const intakePanelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!showIntake) {
            return;
        }

        const frame = window.requestAnimationFrame(() => {
            intakePanelRef.current?.focus({ preventScroll: true });
        });

        return () => window.cancelAnimationFrame(frame);
    }, [showIntake]);

    const wasIntakeOpen = useRef(false);

    useEffect(() => {
        if (wasIntakeOpen.current && !showIntake) {
            window.requestAnimationFrame(() => {
                document.getElementById('new-dispatch-trigger')?.focus();
            });
        }

        wasIntakeOpen.current = showIntake;
    }, [showIntake]);

    useEffect(() => {
        if (initialServiceRequestId && showIntake) {
            const timer = setTimeout(() => {
                const el = document.getElementById('new-dispatch-panel');

                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }
            }, 100);

            return () => clearTimeout(timer);
        }
    }, [initialServiceRequestId, showIntake]);

    const [viewMode, setViewMode] = useState<ViewMode>('list');
    const [boardPeriod, setBoardPeriod] = useState<BoardPeriod>('day');
    const [conflictsOnly, setConflictsOnly] = useState(false);
    const [boardCategory, setBoardCategory] = useState<BoardCategory>('all');
    const [selectedBoardDate, setSelectedBoardDate] = useState(() =>
        localDateKey(new Date()),
    );
    const [conflictFilter, setConflictFilter] =
        useState<ConflictTypeFilter>('all');
    const conflictTabRefs = useRef<
        Partial<Record<ConflictTypeFilter, HTMLButtonElement>>
    >({});

    const scheduleBoardUsers = useMemo(
        () => users.filter(isFieldUser),
        [users],
    );

    // Derive a client-side conflict summary from bounded server data.
    const derivedConflicts = useMemo(() => {
        const conflicts: DerivedConflict[] = [];

        // 1. Overlapping personnel schedule conflicts
        const userAssignmentsMap = new Map<
            number,
            Array<{
                job: DispatchJobViewModel;
                user_id: number;
                userName: string;
            }>
        >();

        for (const job of jobs) {
            for (const p of job.personnel_assignments) {
                const existing = userAssignmentsMap.get(p.user_id) ?? [];
                existing.push({ job, user_id: p.user_id, userName: p.name });
                userAssignmentsMap.set(p.user_id, existing);
            }
        }

        for (const [userId, userJobs] of userAssignmentsMap.entries()) {
            if (userJobs.length < 2) {
                continue;
            }

            for (let i = 0; i < userJobs.length; i++) {
                for (let j = i + 1; j < userJobs.length; j++) {
                    const a = userJobs[i].job;
                    const b = userJobs[j].job;

                    if (
                        isOverlapping(
                            a.scheduled_start,
                            a.scheduled_end,
                            b.scheduled_start,
                            b.scheduled_end,
                        )
                    ) {
                        conflicts.push({
                            id: `overlap-user-${userId}-${a.id}-${b.id}`,
                            type: 'overlap',
                            severity: 'danger',
                            title: 'Personnel schedule overlap',
                            description: `${userJobs[i].userName} is assigned to overlapping schedules: ${a.reference} (${a.title}) and ${b.reference} (${b.title}).`,
                            actionRequired: `Open job ${a.reference} or ${b.reference} to reassign personnel or adjust scheduled times.`,
                            jobId: a.id,
                            jobReference: a.reference,
                        });
                    }
                }
            }
        }

        // 2. Overlapping asset schedule conflicts
        const assetAssignmentsMap = new Map<
            number,
            Array<{
                job: DispatchJobViewModel;
                assetCode: string;
                assetName: string;
                assetId?: number;
            }>
        >();

        for (const job of jobs) {
            for (const a of job.asset_assignments) {
                const id = a.operational_asset_id;
                const existing = assetAssignmentsMap.get(id) ?? [];
                existing.push({
                    job,
                    assetCode: a.code,
                    assetName: a.name,
                    assetId: id,
                });
                assetAssignmentsMap.set(id, existing);
            }
        }

        for (const [assetId, assetJobs] of assetAssignmentsMap.entries()) {
            if (assetJobs.length < 2) {
                continue;
            }

            for (let i = 0; i < assetJobs.length; i++) {
                for (let j = i + 1; j < assetJobs.length; j++) {
                    const a = assetJobs[i].job;
                    const b = assetJobs[j].job;

                    if (
                        isOverlapping(
                            a.scheduled_start,
                            a.scheduled_end,
                            b.scheduled_start,
                            b.scheduled_end,
                        )
                    ) {
                        conflicts.push({
                            id: `overlap-asset-${assetId}-${a.id}-${b.id}`,
                            type: 'overlap',
                            severity: 'danger',
                            title: 'Asset schedule overlap',
                            description: `Asset ${assetJobs[i].assetCode} (${assetJobs[i].assetName}) is assigned to overlapping schedules: ${a.reference} and ${b.reference}.`,
                            actionRequired: `Open job ${a.reference} or ${b.reference} to reassign asset.`,
                            jobId: a.id,
                            jobReference: a.reference,
                        });
                    }
                }
            }
        }

        // 3. Maintenance & inspection blockers on assigned assets
        for (const job of jobs) {
            for (const assetAssign of job.asset_assignments) {
                const assetId = assetAssign.operational_asset_id;
                const realAsset = assets.find(
                    (ast) =>
                        ast.id === assetId || ast.code === assetAssign.code,
                );

                if (
                    realAsset &&
                    (realAsset.blocking_work_orders_count > 0 ||
                        !realAsset.is_dispatchable ||
                        realAsset.status.value === 'under_maintenance' ||
                        realAsset.status.value === 'under_inspection')
                ) {
                    conflicts.push({
                        id: `maint-asset-${job.id}-${assetAssign.code}`,
                        type: 'maintenance',
                        severity: 'danger',
                        title: 'Blocked asset assigned',
                        description: `Job ${job.reference} is assigned asset ${assetAssign.code} (${assetAssign.name}), which is blocked by maintenance (${realAsset.blocking_work_orders_count} work order) or unpassed inspection.`,
                        actionRequired: `Release maintenance work order or replace assigned asset on ${job.reference}.`,
                        jobId: job.id,
                        jobReference: job.reference,
                    });
                }
            }
        }

        // 4. Pending approval requests
        for (const approval of approvals) {
            if (approval.status.value === 'pending') {
                conflicts.push({
                    id: `approval-${approval.id}`,
                    type: 'approval',
                    severity: 'warning',
                    title: `Pending Approval: ${humanize(approval.kind)}`,
                    description: `Approval request for ${approval.subject.reference} (${approval.subject.title ?? 'Dispatch'}) submitted by ${approval.requester.name}.`,
                    actionRequired: approval.can_decide
                        ? 'Review requested resource changes and decide approval below.'
                        : (approval.decision_blocker ??
                          'Your operational role cannot decide this approval request.'),
                    approvalId: approval.id,
                    canDecide: approval.can_decide,
                    decisionBlocker: approval.decision_blocker,
                    jobId:
                        typeof approval.subject.id === 'number'
                            ? approval.subject.id
                            : undefined,
                    jobReference: approval.subject.reference,
                });
            }
        }

        // 5. Rejected personnel assignment responses
        for (const job of jobs) {
            for (const assignment of job.personnel_assignments) {
                if (assignment.response_status.value === 'rejected') {
                    conflicts.push({
                        id: `response-rejected-${job.id}-${assignment.id}`,
                        type: 'response',
                        severity: 'danger',
                        title: 'Assignment response rejected',
                        description: `${assignment.name} rejected assignment on ${job.reference}. Reason: "${assignment.response_reason || 'No reason specified'}"`,
                        actionRequired: `Reassign role in job assignment workspace.`,
                        jobId: job.id,
                        jobReference: job.reference,
                    });
                }
            }
        }

        // 6. Unassigned required jobs
        for (const job of jobs) {
            if (
                (job.status.value === 'draft' ||
                    job.status.value === 'pending_approval') &&
                job.personnel_assignments.length === 0 &&
                job.asset_assignments.length === 0
            ) {
                conflicts.push({
                    id: `unassigned-${job.id}`,
                    type: 'unassigned',
                    severity: unassignedSeverity(job),
                    title: 'Resource assignment needed',
                    description: `Job ${job.reference} · ${job.title} has no personnel or assets assigned yet.`,
                    actionRequired:
                        'Assign qualified personnel and assets before activation.',
                    jobId: job.id,
                    jobReference: job.reference,
                });
            }
        }

        // 7. GPT Advisory Recommendations
        for (const rec of gptRecommendations) {
            if (
                rec.status === 'pending_review' &&
                !rec.is_expired &&
                rec.conflicts.length > 0
            ) {
                conflicts.push({
                    id: `gpt-rec-${rec.id}`,
                    type: 'advisory',
                    severity: 'info',
                    title: 'GPT Recommendation Advisory Note',
                    description: `AI dispatch recommendation #${rec.id} reported ${rec.conflicts.length} potential constraint note(s).`,
                    actionRequired:
                        'Review advisory recommendation notes in dispatch workflow.',
                    jobId: rec.subject_id,
                });
            }
        }

        const jobsById = new Map(jobs.map((job) => [job.id, job]));
        const approvalsById = new Map(
            approvals.map((approval) => [approval.id, approval]),
        );

        return conflicts
            .map((conflict) => {
                const job = conflict.jobId
                    ? jobsById.get(conflict.jobId)
                    : undefined;
                const approval = conflict.approvalId
                    ? approvalsById.get(conflict.approvalId)
                    : undefined;
                const subject = job ?? approval?.subject;
                const personnel = job?.personnel_assignments ?? [];
                const assetsForJob = job?.asset_assignments ?? [];
                const missingResourceTypes = job
                    ? [
                          personnel.length === 0 ? 'Personnel' : null,
                          assetsForJob.length === 0 ? 'Assets' : null,
                      ].filter((value): value is string => value !== null)
                    : [];
                const assignedResources = [
                    ...personnel.map((person) => person.name),
                    ...assetsForJob.map((asset) => asset.code),
                ];

                return {
                    ...conflict,
                    jobTitle: subject?.title ?? undefined,
                    client: job?.client,
                    source: job
                        ? (job.source?.label ?? 'Direct intake')
                        : undefined,
                    site: subject?.site ?? undefined,
                    priority: subject?.priority?.label ?? undefined,
                    priorityValue: subject?.priority?.value ?? undefined,
                    missingResourceTypes,
                    assignedResources,
                    freshness:
                        job?.updated_at ?? approval?.created_at ?? undefined,
                    scheduledAt: subject?.scheduled_start,
                    scheduledEnd: subject?.scheduled_end,
                };
            })
            .sort(compareAttention);
    }, [jobs, assets, approvals, gptRecommendations]);

    const conflictCounts = useMemo<Record<ConflictTypeFilter, number>>(() => {
        const counts: Record<ConflictTypeFilter, number> = {
            all: derivedConflicts.length,
            overlaps: 0,
            maintenance: 0,
            approvals: 0,
            responses: 0,
            unassigned: 0,
            advisories: 0,
        };

        for (const conflict of derivedConflicts) {
            counts[conflictFilterForType(conflict.type)] += 1;
        }

        return counts;
    }, [derivedConflicts]);

    const conflictBadgeClass = derivedConflicts.some(
        (conflict) => conflict.severity === 'danger',
    )
        ? 'bg-danger text-white'
        : derivedConflicts.some((conflict) => conflict.severity === 'warning')
          ? 'bg-warning text-ink'
          : 'bg-info text-white';

    const readyAssetsCount = useMemo(
        () =>
            assets.filter(
                (a) =>
                    a.status?.value === 'available' ||
                    a.status?.value === 'ready_for_service' ||
                    (a.blocking_work_orders_count === 0 &&
                        a.status?.value !== 'maintenance' &&
                        a.status?.value !== 'out_of_service' &&
                        a.status?.value !== 'under_maintenance' &&
                        a.status?.value !== 'awaiting_parts' &&
                        a.status?.value !== 'unavailable'),
            ).length,
        [assets],
    );

    const statusCounts = useMemo(() => {
        const counts = {
            all: jobs.length,
            draft: 0,
            scheduled: 0,
            active: 0,
            completed: 0,
        };

        for (const job of jobs) {
            const v = job.status?.value;

            if (v === 'draft' || v === 'pending_approval') {
                counts.draft += 1;
            } else if (v === 'scheduled' || v === 'dispatched') {
                counts.scheduled += 1;
            } else if (
                v === 'accepted' ||
                v === 'en_route' ||
                v === 'arrived' ||
                v === 'working'
            ) {
                counts.active += 1;
            } else if (v === 'completed') {
                counts.completed += 1;
            }
        }

        return counts;
    }, [jobs]);

    const filteredJobs = useMemo(() => {
        const normalized = query.trim().toLowerCase();

        return jobs.filter((job) => {
            const matchesSource =
                sourceFilter === 'all'
                    ? true
                    : sourceFilter === 'manual'
                      ? job.source === null ||
                        job.source.type === 'direct' ||
                        job.source.type === 'manual' ||
                        Boolean(job.source.manual_intake)
                      : job.source?.type === sourceFilter;

            const matchesStatus =
                statusFilter === 'all'
                    ? true
                    : statusFilter === 'draft'
                      ? job.status?.value === 'draft' ||
                        job.status?.value === 'pending_approval'
                      : statusFilter === 'scheduled'
                        ? job.status?.value === 'scheduled' ||
                          job.status?.value === 'dispatched'
                        : statusFilter === 'active'
                          ? job.status?.value === 'accepted' ||
                            job.status?.value === 'en_route' ||
                            job.status?.value === 'arrived' ||
                            job.status?.value === 'working'
                          : statusFilter === 'completed'
                            ? job.status?.value === 'completed'
                            : true;

            const matchesQuery =
                normalized === '' ||
                `${job.reference} ${job.client} ${job.title} ${job.site} ${job.source?.reference ?? ''}`
                    .toLowerCase()
                    .includes(normalized);

            return matchesSource && matchesStatus && matchesQuery;
        });
    }, [jobs, query, sourceFilter, statusFilter]);

    const boardJobs = useMemo(
        () =>
            filteredJobs.filter((job) =>
                jobOverlapsLocalDate(job, selectedBoardDate),
            ),
        [filteredJobs, selectedBoardDate],
    );

    const selectedJob =
        jobs.find((job) => job.id === selectedJobId) ?? jobs[0] ?? null;
    const selectedJobRecommendations = useMemo(
        () =>
            selectedJob === null
                ? []
                : gptRecommendations.filter(
                      (recommendation) =>
                          recommendation.subject_id === selectedJob.id,
                  ),
        [gptRecommendations, selectedJob],
    );

    return (
        <div className="workspace-width-contained">
            <PageHeading
                title={'Dispatch workspace'}
                description={
                    'Review live jobs, schedule board, and operational conflicts in real time.'
                }
                actions={
                    <div className="flex flex-wrap items-center gap-2">
                        <div
                            className="flex max-w-full flex-wrap rounded-lg border border-line bg-surface p-1"
                            role="group"
                            aria-label="Workspace views"
                        >
                            <button
                                type="button"
                                aria-pressed={viewMode === 'list'}
                                onClick={() => setViewMode('list')}
                                className={cn(
                                    'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                    viewMode === 'list'
                                        ? 'bg-brand-soft text-brand-strong shadow-xs'
                                        : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                <ClipboardList
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Dispatches
                            </button>
                            <button
                                type="button"
                                aria-pressed={viewMode === 'board'}
                                onClick={() => setViewMode('board')}
                                className={cn(
                                    'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                    viewMode === 'board'
                                        ? 'bg-brand-soft text-brand-strong shadow-xs'
                                        : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                <CalendarDays
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Schedule board
                            </button>
                            <button
                                type="button"
                                aria-pressed={viewMode === 'conflicts'}
                                onClick={() => setViewMode('conflicts')}
                                className={cn(
                                    'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                    viewMode === 'conflicts'
                                        ? 'bg-brand-soft text-brand-strong shadow-xs'
                                        : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                <AlertTriangle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Operational attention
                                {derivedConflicts.length > 0 && (
                                    <span
                                        className={cn(
                                            'ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold',
                                            conflictBadgeClass,
                                        )}
                                        aria-label={`${derivedConflicts.length} operational attention items`}
                                    >
                                        {derivedConflicts.length}
                                    </span>
                                )}
                            </button>
                        </div>

                        {canCreate && (
                            <Button
                                id="new-dispatch-trigger"
                                variant={showIntake ? 'secondary' : 'primary'}
                                onClick={() => {
                                    if (showIntake) {
                                        if (
                                            directIntakeDirty &&
                                            !window.confirm(
                                                'Discard this direct dispatch draft? Unsaved details will be lost.',
                                            )
                                        ) {
                                            return;
                                        }

                                        window.dispatchEvent(
                                            new Event(
                                                DIRECT_DISPATCH_DISCARD_EVENT,
                                            ),
                                        );
                                        setDirectIntakeDirty(false);
                                    }

                                    setShowIntake((value) => !value);
                                }}
                                aria-expanded={showIntake}
                                aria-controls="new-dispatch-panel"
                            >
                                {showIntake ? (
                                    <X className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Plus
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                )}
                                {showIntake
                                    ? 'Close new dispatch'
                                    : 'New dispatch'}
                                {!showIntake && incomingWorkCount > 0 && (
                                    <span
                                        className="inline-flex min-w-5 items-center justify-center rounded-full bg-ink/10 px-1.5 py-0.5 text-[10px] leading-none font-bold"
                                        aria-label={`${incomingWorkCount} incoming handoffs need review`}
                                    >
                                        {incomingWorkCount}
                                    </span>
                                )}
                            </Button>
                        )}
                    </div>
                }
            />

            <AnimatePresence>
                {showIntake && canCreate && (
                    <motion.div
                        ref={intakePanelRef}
                        id="new-dispatch-panel"
                        tabIndex={-1}
                        role="region"
                        aria-label="New dispatch intake"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="overflow-hidden"
                    >
                        <LiveDispatchIntake
                            clients={clients}
                            serviceRequests={serviceRequests}
                            rentalHandoffs={rentalHandoffs}
                            capabilities={capabilities}
                            initialRequestId={initialServiceRequestId}
                            initialMode={
                                initialServiceRequestId ? 'service' : null
                            }
                            onDirtyChange={setDirectIntakeDirty}
                            onClose={() => {
                                setDirectIntakeDirty(false);
                                setShowIntake(false);
                            }}
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* VIEW MODE: BOARD */}
            {viewMode === 'board' && (
                <section
                    className="min-w-0 p-4 md:p-6"
                    aria-label="Schedule board section"
                >
                    <div className="mb-4 flex flex-col items-start gap-3 border-b border-line pb-4 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                            <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                {boardPeriod === 'day'
                                    ? 'Day view'
                                    : boardPeriod === 'week'
                                      ? 'Week view'
                                      : 'Month view'}
                            </p>
                            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-ink">
                                {boardPeriod === 'day'
                                    ? formatBoardDate(selectedBoardDate)
                                    : boardPeriod === 'week'
                                      ? formatBoardWeek(selectedBoardDate)
                                      : formatBoardMonth(selectedBoardDate)}
                            </h2>
                            <p
                                className="mt-1 text-xs text-ink-soft"
                                role="status"
                            >
                                {boardPeriod === 'day' ? (
                                    <>
                                        {boardJobs.length} scheduled job
                                        {boardJobs.length === 1 ? '' : 's'}
                                    </>
                                ) : (
                                    `Use the ${boardPeriod} planning view to review scheduled work`
                                )}
                            </p>
                        </div>
                        {boardPeriod === 'day' && (
                            <div
                                className="flex min-h-11 flex-wrap items-center gap-1"
                                role="group"
                                aria-label="Schedule board day navigation"
                            >
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label="Show previous day"
                                    onClick={() =>
                                        setSelectedBoardDate(
                                            shiftLocalDate(
                                                selectedBoardDate,
                                                -1,
                                            ),
                                        )
                                    }
                                >
                                    <ChevronLeft
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                    Previous day
                                </Button>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label="Show today"
                                    onClick={() =>
                                        setSelectedBoardDate(
                                            localDateKey(new Date()),
                                        )
                                    }
                                >
                                    Today
                                </Button>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label="Show next day"
                                    onClick={() =>
                                        setSelectedBoardDate(
                                            shiftLocalDate(
                                                selectedBoardDate,
                                                1,
                                            ),
                                        )
                                    }
                                >
                                    Next day
                                    <ChevronRight
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                </Button>
                            </div>
                        )}
                    </div>
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                        <div
                            className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
                            role="group"
                            aria-label="Schedule board period"
                        >
                            {(['day', 'week', 'month'] as BoardPeriod[]).map(
                                (period) => (
                                    <button
                                        key={period}
                                        type="button"
                                        aria-pressed={boardPeriod === period}
                                        onClick={() => setBoardPeriod(period)}
                                        className={cn(
                                            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors',
                                            boardPeriod === period
                                                ? 'bg-brand-soft font-semibold text-brand-strong'
                                                : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                        )}
                                    >
                                        {period}
                                    </button>
                                ),
                            )}
                        </div>
                    </div>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="relative block">
                                <span className="sr-only">Filter board</span>
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(event) =>
                                        setQuery(event.target.value)
                                    }
                                    placeholder="Filter jobs or resources"
                                    className="h-11 w-full max-w-full rounded-lg border border-line-strong bg-surface pr-3 pl-9 text-xs placeholder:text-ink-soft sm:w-64"
                                />
                            </label>

                            <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1">
                                {(
                                    [
                                        'all',
                                        'cranes',
                                        'trucks',
                                        'equipment',
                                        'personnel',
                                    ] as BoardCategory[]
                                ).map((cat) => (
                                    <button
                                        key={cat}
                                        type="button"
                                        onClick={() => setBoardCategory(cat)}
                                        className={cn(
                                            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors',
                                            boardCategory === cat
                                                ? 'bg-brand-soft font-semibold text-brand-strong'
                                                : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                        )}
                                    >
                                        {cat}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                            <Button
                                size="sm"
                                variant={
                                    conflictsOnly ? 'primary' : 'secondary'
                                }
                                onClick={() =>
                                    setConflictsOnly((prev) => !prev)
                                }
                                aria-pressed={conflictsOnly}
                            >
                                <AlertTriangle
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                                Conflicts only
                            </Button>
                        </div>
                    </div>

                    {boardPeriod === 'day' ? (
                        <ScheduleBoardTable
                            jobs={boardJobs}
                            assets={assets}
                            users={scheduleBoardUsers}
                            derivedConflicts={derivedConflicts}
                            category={boardCategory}
                            conflictsOnly={conflictsOnly}
                            selectedDate={selectedBoardDate}
                            onSelectJob={(id) => {
                                setSelectedJobId(id);
                                setViewMode('list');
                            }}
                        />
                    ) : boardPeriod === 'week' ? (
                        <ScheduleBoardWeekView
                            jobs={filteredJobs}
                            assets={assets}
                            users={scheduleBoardUsers}
                            derivedConflicts={derivedConflicts}
                            category={boardCategory}
                            conflictsOnly={conflictsOnly}
                            selectedDate={selectedBoardDate}
                            onSelectDate={setSelectedBoardDate}
                            onSelectJob={(id) => {
                                setSelectedJobId(id);
                                setViewMode('list');
                            }}
                        />
                    ) : (
                        <ScheduleBoardMonthView
                            jobs={filteredJobs}
                            assets={assets}
                            users={users}
                            derivedConflicts={derivedConflicts}
                            category={boardCategory}
                            conflictsOnly={conflictsOnly}
                            selectedDate={selectedBoardDate}
                            onSelectDate={setSelectedBoardDate}
                            onSelectJob={(id) => {
                                setSelectedJobId(id);
                                setViewMode('list');
                            }}
                        />
                    )}
                </section>
            )}

            {/* VIEW MODE: CONFLICTS */}
            {viewMode === 'conflicts' && (
                <section
                    className="min-w-0 p-4 md:p-6"
                    aria-label="Operational attention section"
                >
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-lg font-semibold tracking-[-0.02em]">
                                    Operational attention
                                </h2>
                                <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold tracking-normal text-ink normal-case">
                                    {derivedConflicts.length}{' '}
                                    {derivedConflicts.length === 1
                                        ? 'active item'
                                        : 'active items'}
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                A prioritized queue of blockers, approvals,
                                rejected responses, and assignment gaps.
                            </p>
                        </div>

                        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-xs text-ink-soft">
                            <span
                                className={cn(
                                    'h-2 w-2 rounded-full',
                                    derivedConflicts.some(
                                        (conflict) =>
                                            conflict.severity === 'danger',
                                    )
                                        ? 'bg-danger'
                                        : derivedConflicts.some(
                                                (conflict) =>
                                                    conflict.severity ===
                                                    'warning',
                                            )
                                          ? 'bg-warning'
                                          : 'bg-info',
                                )}
                                aria-hidden="true"
                            />
                            <span>
                                {derivedConflicts.some(
                                    (conflict) =>
                                        conflict.severity === 'danger',
                                )
                                    ? 'Resolve blocking items before activation'
                                    : derivedConflicts.length > 0
                                      ? 'Review the next operational decision'
                                      : 'No action required'}
                            </span>
                        </div>
                    </div>

                    <div
                        className="mb-5 flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
                        role="tablist"
                        aria-label="Operational attention filters"
                    >
                        {ATTENTION_FILTERS.map((filter) => (
                            <button
                                key={filter}
                                type="button"
                                id={`conflict-tab-${filter}`}
                                role="tab"
                                aria-selected={conflictFilter === filter}
                                tabIndex={conflictFilter === filter ? 0 : -1}
                                aria-controls="conflict-results"
                                ref={(element) => {
                                    conflictTabRefs.current[filter] =
                                        element ?? undefined;
                                }}
                                onKeyDown={(event) => {
                                    if (
                                        ![
                                            'ArrowRight',
                                            'ArrowDown',
                                            'ArrowLeft',
                                            'ArrowUp',
                                            'Home',
                                            'End',
                                        ].includes(event.key)
                                    ) {
                                        return;
                                    }

                                    event.preventDefault();
                                    const filters = ATTENTION_FILTERS;
                                    const currentIndex =
                                        filters.indexOf(filter);
                                    const nextIndex =
                                        event.key === 'Home'
                                            ? 0
                                            : event.key === 'End'
                                              ? filters.length - 1
                                              : (currentIndex +
                                                    (event.key ===
                                                        'ArrowLeft' ||
                                                    event.key === 'ArrowUp'
                                                        ? -1
                                                        : 1) +
                                                    filters.length) %
                                                filters.length;
                                    const next = filters[nextIndex];
                                    setConflictFilter(next);
                                    requestAnimationFrame(() =>
                                        conflictTabRefs.current[next]?.focus(),
                                    );
                                }}
                                onClick={() => setConflictFilter(filter)}
                                className={cn(
                                    'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-3 py-1 text-xs font-medium transition-colors',
                                    conflictFilter === filter
                                        ? 'bg-brand-soft font-semibold text-brand-strong'
                                        : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                )}
                            >
                                <span>{conflictFilterLabels[filter]}</span>
                                <span
                                    className={cn(
                                        'inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold',
                                        conflictFilter === filter
                                            ? 'bg-brand text-ink'
                                            : 'bg-surface-subtle text-ink-soft',
                                    )}
                                >
                                    {conflictCounts[filter]}
                                </span>
                            </button>
                        ))}
                    </div>

                    <div
                        className="sr-only"
                        aria-live="polite"
                        aria-atomic="true"
                        aria-label="Operational attention status"
                    >
                        {conflictCounts.all} operational attention{' '}
                        {conflictCounts.all === 1 ? 'item' : 'items'};{' '}
                        {conflictCounts[conflictFilter]} shown.
                    </div>

                    <ConflictReviewList
                        conflicts={derivedConflicts}
                        filter={conflictFilter}
                        returnTo={returnTo}
                        onOpenDispatch={(jobId) => {
                            setSelectedJobId(jobId);
                            setViewMode('list');
                        }}
                    />
                </section>
            )}

            {/* VIEW MODE: LIST (DEFAULT) */}
            {viewMode === 'list' && (
                <>
                    {/* ZERO-STATE: UNIFIED FLEET OPERATIONS HUB */}
                    {jobs.length === 0 &&
                    !refreshing &&
                    query.trim() === '' &&
                    sourceFilter === 'all' &&
                    statusFilter === 'all' ? (
                        <div className="workspace-width-contained p-4 md:p-6">
                            <Panel className="overflow-hidden border border-line bg-surface shadow-xs">
                                {/* Header Banner */}
                                <div className="border-b border-line bg-surface-subtle px-6 py-6 text-center md:px-8">
                                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand-strong">
                                        <ClipboardList className="h-6 w-6" />
                                    </div>
                                    <h2 className="mt-3 text-xl font-bold tracking-tight text-ink">
                                        Fleet Operations Hub
                                    </h2>
                                    <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-ink-soft">
                                        No active dispatches are currently
                                        running. Review fleet availability
                                        below, stage incoming commercial orders,
                                        or create an ad-hoc direct dispatch to
                                        mobilize equipment.
                                    </p>
                                </div>

                                {/* Fleet Readiness KPIs */}
                                <div className="grid divide-y divide-line border-b border-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                                    <div className="p-5 text-center sm:p-6">
                                        <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-success-soft text-success-strong">
                                            <Truck className="h-4 w-4" />
                                        </div>
                                        <p className="mt-2 text-2xl font-bold text-ink">
                                            {readyAssetsCount}{' '}
                                            <span className="text-sm font-normal text-ink-soft">
                                                / {assets.length}
                                            </span>
                                        </p>
                                        <p className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                                            Fleet Units Ready
                                        </p>
                                        <p className="mt-1 text-[11px] text-ink-soft">
                                            Cranes, boom trucks &amp; transport
                                            ready
                                        </p>
                                    </div>

                                    <div className="p-5 text-center sm:p-6">
                                        <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft text-brand-strong">
                                            <Users className="h-4 w-4" />
                                        </div>
                                        <p className="mt-2 text-2xl font-bold text-ink">
                                            {scheduleBoardUsers.length}
                                        </p>
                                        <p className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                                            Crew On Duty
                                        </p>
                                        <p className="mt-1 text-[11px] text-ink-soft">
                                            Qualified operators available
                                        </p>
                                    </div>

                                    <div className="p-5 text-center sm:p-6">
                                        <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-warning-soft text-warning-strong">
                                            <Package className="h-4 w-4" />
                                        </div>
                                        <p className="mt-2 text-2xl font-bold text-ink">
                                            {incomingWorkCount}
                                        </p>
                                        <p className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                                            Pending Orders
                                        </p>
                                        <p className="mt-1 text-[11px] text-ink-soft">
                                            Incoming commercial requests to
                                            stage
                                        </p>
                                    </div>
                                </div>

                                {/* Action Triggers */}
                                <div className="flex flex-col items-center justify-center gap-3 bg-surface p-6 sm:flex-row">
                                    {canCreate && (
                                        <>
                                            {incomingWorkCount > 0 && (
                                                <Button
                                                    variant="primary"
                                                    onClick={() =>
                                                        setShowIntake(true)
                                                    }
                                                    className="w-full sm:w-auto"
                                                >
                                                    <Package className="mr-2 h-4 w-4" />
                                                    Review &amp; Stage Incoming
                                                    Orders ({incomingWorkCount})
                                                </Button>
                                            )}
                                            <Button
                                                variant={
                                                    incomingWorkCount > 0
                                                        ? 'secondary'
                                                        : 'primary'
                                                }
                                                onClick={() =>
                                                    setShowIntake(true)
                                                }
                                                className="w-full sm:w-auto"
                                            >
                                                <Plus className="mr-2 h-4 w-4" />
                                                Create Direct Dispatch
                                            </Button>
                                        </>
                                    )}
                                </div>
                            </Panel>
                        </div>
                    ) : (
                        <div
                            className={cn(
                                'workspace-width-contained min-h-[calc(100vh-9rem)]',
                                'grid lg:grid-cols-[22rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]',
                            )}
                        >
                            <aside
                                className={cn(
                                    'min-w-0 border-b border-line bg-surface',
                                    'lg:border-r lg:border-b-0',
                                )}
                            >
                                <div className="border-b border-line p-4">
                                    <label className="relative block">
                                        <span className="sr-only">
                                            {'Search live dispatches'}
                                        </span>
                                        <Search
                                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                            aria-hidden="true"
                                        />
                                        <input
                                            type="search"
                                            value={query}
                                            onChange={(event) =>
                                                setQuery(event.target.value)
                                            }
                                            placeholder={
                                                'Search jobs, clients, sites'
                                            }
                                            className="h-11 w-full rounded-lg border border-line-strong bg-surface-subtle pr-3 pl-9 text-sm placeholder:text-ink-soft"
                                        />
                                    </label>

                                    <label className="mt-3 block">
                                        <span className="sr-only">
                                            Filter dispatch source
                                        </span>
                                        <select
                                            value={sourceFilter}
                                            onChange={(event) =>
                                                setSourceFilter(
                                                    event.target
                                                        .value as typeof sourceFilter,
                                                )
                                            }
                                            className="h-11 w-full rounded-lg border border-line-strong bg-surface-subtle px-3 text-xs font-medium text-ink"
                                        >
                                            <option value="all">
                                                All operational sources
                                            </option>
                                            <option value="service_request">
                                                Service requests
                                            </option>
                                            <option value="rental_reservation">
                                                Rental reservations
                                            </option>
                                            <option value="manual">
                                                Manual source · manual_intake
                                            </option>
                                        </select>
                                    </label>

                                    {/* 1-Click Quick Status Filter Chips */}
                                    {jobs.length > 0 && (
                                        <div
                                            className="mt-3 flex flex-wrap gap-1"
                                            role="group"
                                            aria-label="Filter dispatches by status"
                                        >
                                            <button
                                                type="button"
                                                aria-pressed={
                                                    statusFilter === 'all'
                                                }
                                                onClick={() =>
                                                    setStatusFilter('all')
                                                }
                                                className={cn(
                                                    'inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                    statusFilter === 'all'
                                                        ? 'bg-ink font-semibold text-canvas'
                                                        : 'border border-line bg-surface-subtle text-ink-soft hover:bg-surface hover:text-ink',
                                                )}
                                            >
                                                All
                                                <span className="py-0.2 ml-1 rounded-full bg-surface/20 px-1 text-[10px]">
                                                    {statusCounts.all}
                                                </span>
                                            </button>
                                            <button
                                                type="button"
                                                aria-pressed={
                                                    statusFilter === 'draft'
                                                }
                                                onClick={() =>
                                                    setStatusFilter('draft')
                                                }
                                                className={cn(
                                                    'inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                    statusFilter === 'draft'
                                                        ? 'border border-warning/40 bg-warning-soft font-semibold text-warning-strong'
                                                        : 'border border-line bg-surface-subtle text-ink-soft hover:bg-surface hover:text-ink',
                                                )}
                                            >
                                                Drafts
                                                {statusCounts.draft > 0 && (
                                                    <span className="py-0.2 ml-1 rounded-full bg-warning/20 px-1.5 text-[10px] font-bold text-warning-strong">
                                                        {statusCounts.draft}
                                                    </span>
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                aria-pressed={
                                                    statusFilter === 'scheduled'
                                                }
                                                onClick={() =>
                                                    setStatusFilter('scheduled')
                                                }
                                                className={cn(
                                                    'inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                    statusFilter === 'scheduled'
                                                        ? 'border border-brand-strong/40 bg-brand-soft font-semibold text-brand-strong'
                                                        : 'border border-line bg-surface-subtle text-ink-soft hover:bg-surface hover:text-ink',
                                                )}
                                            >
                                                Scheduled
                                                {statusCounts.scheduled > 0 && (
                                                    <span className="py-0.2 ml-1 rounded-full bg-brand/20 px-1.5 text-[10px] font-bold text-brand-strong">
                                                        {statusCounts.scheduled}
                                                    </span>
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                aria-pressed={
                                                    statusFilter === 'active'
                                                }
                                                onClick={() =>
                                                    setStatusFilter('active')
                                                }
                                                className={cn(
                                                    'inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                    statusFilter === 'active'
                                                        ? 'border border-success/40 bg-success-soft font-semibold text-success-strong'
                                                        : 'border border-line bg-surface-subtle text-ink-soft hover:bg-surface hover:text-ink',
                                                )}
                                            >
                                                Active
                                                {statusCounts.active > 0 && (
                                                    <span className="py-0.2 ml-1 rounded-full bg-success/20 px-1.5 text-[10px] font-bold text-success-strong">
                                                        {statusCounts.active}
                                                    </span>
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                aria-pressed={
                                                    statusFilter === 'completed'
                                                }
                                                onClick={() =>
                                                    setStatusFilter('completed')
                                                }
                                                className={cn(
                                                    'inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                    statusFilter === 'completed'
                                                        ? 'border border-line-strong bg-surface-subtle font-semibold text-ink'
                                                        : 'border border-line bg-surface-subtle text-ink-soft hover:bg-surface hover:text-ink',
                                                )}
                                            >
                                                Done
                                                {statusCounts.completed > 0 && (
                                                    <span className="ml-1 text-[10px] text-ink-soft">
                                                        {statusCounts.completed}
                                                    </span>
                                                )}
                                            </button>
                                        </div>
                                    )}

                                    <p
                                        className="mt-2 text-xs text-ink-soft"
                                        role="status"
                                    >
                                        {refreshing
                                            ? 'Refreshing live jobs…'
                                            : `${filteredJobs.length} of ${jobs.length} jobs`}
                                    </p>
                                </div>

                                {/* Incoming Commercial Handoffs Notice */}
                                {incomingWorkCount > 0 && jobs.length > 0 && (
                                    <div className="flex items-center justify-between border-b border-brand-strong/20 bg-brand-soft/40 px-4 py-2.5 text-xs text-brand-strong">
                                        <div className="flex items-center gap-2">
                                            <Package className="h-3.5 w-3.5 shrink-0 text-brand-strong" />
                                            <span className="font-semibold">
                                                {incomingWorkCount} incoming
                                                order
                                                {incomingWorkCount > 1
                                                    ? 's'
                                                    : ''}{' '}
                                                ready to stage
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setShowIntake(true)}
                                            className="inline-flex min-h-7 items-center rounded-xs font-bold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                        >
                                            Stage drafts →
                                        </button>
                                    </div>
                                )}

                                {refreshing ? (
                                    <DispatchListSkeleton />
                                ) : filteredJobs.length === 0 ? (
                                    query.trim() === '' &&
                                    sourceFilter === 'all' &&
                                    statusFilter === 'all' ? (
                                        <EmptyState
                                            compact
                                            icon={ClipboardList}
                                            title={'No dispatch jobs available'}
                                            message={
                                                canCreate
                                                    ? 'Create a live draft to begin the dispatch workflow.'
                                                    : 'Jobs assigned or visible to your account will appear here.'
                                            }
                                            primaryAction={
                                                canCreate ? (
                                                    <Button
                                                        variant="primary"
                                                        onClick={() =>
                                                            setShowIntake(true)
                                                        }
                                                    >
                                                        New dispatch
                                                    </Button>
                                                ) : undefined
                                            }
                                        />
                                    ) : (
                                        <EmptyState
                                            compact
                                            icon={SearchX}
                                            title="No matching dispatches"
                                            message="Try another reference, client, site, or operational status."
                                            primaryAction={
                                                <Button
                                                    variant="secondary"
                                                    onClick={() => {
                                                        setQuery('');
                                                        setSourceFilter('all');
                                                        setStatusFilter('all');
                                                    }}
                                                >
                                                    Clear filters
                                                </Button>
                                            }
                                        />
                                    )
                                ) : (
                                    <ul className="divide-y divide-line">
                                        {filteredJobs.map((job) => {
                                            const jobConflicts =
                                                derivedConflicts.filter(
                                                    (c) => c.jobId === job.id,
                                                );
                                            const hasConflict =
                                                jobConflicts.length > 0;

                                            return (
                                                <li key={job.id}>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setSelectedJobId(
                                                                job.id,
                                                            )
                                                        }
                                                        className={cn(
                                                            'flex min-h-[72px] w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-subtle',
                                                            job.id ===
                                                                selectedJob?.id &&
                                                                'bg-brand-soft/60 ring-1 ring-brand-strong/30',
                                                        )}
                                                        aria-current={
                                                            job.id ===
                                                            selectedJob?.id
                                                                ? 'true'
                                                                : undefined
                                                        }
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-start justify-between gap-1.5">
                                                                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                                                    <p className="text-xs font-bold text-ink">
                                                                        {
                                                                            job.reference
                                                                        }
                                                                    </p>
                                                                    {job.priority &&
                                                                        job
                                                                            .priority
                                                                            .value !==
                                                                            'routine' && (
                                                                            <span
                                                                                className={cn(
                                                                                    'py-0.2 inline-flex items-center rounded px-1 text-[9px] font-bold tracking-wider uppercase',
                                                                                    job
                                                                                        .priority
                                                                                        .value ===
                                                                                        'emergency'
                                                                                        ? 'border border-danger/30 bg-danger-soft text-danger-strong'
                                                                                        : 'border border-warning/30 bg-warning-soft text-warning-strong',
                                                                                )}
                                                                            >
                                                                                {
                                                                                    job
                                                                                        .priority
                                                                                        .label
                                                                                }
                                                                            </span>
                                                                        )}
                                                                    {job.source && (
                                                                        <DispatchSourceBadge
                                                                            source={
                                                                                job.source
                                                                            }
                                                                        />
                                                                    )}
                                                                    {hasConflict && (
                                                                        <AlertTriangle
                                                                            className="h-3.5 w-3.5 shrink-0 text-danger"
                                                                            aria-label="Job has active operational conflict"
                                                                        />
                                                                    )}
                                                                </div>
                                                                <CanonicalStatusBadge
                                                                    status={
                                                                        job.status
                                                                    }
                                                                />
                                                            </div>
                                                            <p className="mt-0.5 truncate text-xs font-semibold text-ink">
                                                                {job.title}
                                                            </p>
                                                            <div className="mt-1 flex items-center justify-between gap-1 text-[11px] text-ink-soft">
                                                                <span className="truncate">
                                                                    {job.client}
                                                                    {job
                                                                        .asset_assignments
                                                                        .length >
                                                                        0 &&
                                                                        ` · ${job.asset_assignments[0].code}`}
                                                                </span>
                                                                <span className="shrink-0 text-[10px]">
                                                                    {formatDateTime(
                                                                        job.scheduled_start,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <ChevronRight
                                                            className="mt-2 h-3.5 w-3.5 shrink-0 text-ink-soft"
                                                            aria-hidden="true"
                                                        />
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </aside>

                            <section className="min-w-0 bg-canvas p-4 md:p-6">
                                {selectedJob ? (
                                    <DispatchDetails
                                        job={selectedJob}
                                        conflicts={derivedConflicts.filter(
                                            (c) => c.jobId === selectedJob.id,
                                        )}
                                        recommendations={
                                            selectedJobRecommendations
                                        }
                                        capabilities={capabilities}
                                        returnTo={returnTo}
                                    />
                                ) : (
                                    <Panel>
                                        <EmptyState
                                            icon={ClipboardList}
                                            title="Select a dispatch"
                                            message="Choose a live job from the list to review its schedule, site, and assignments."
                                        />
                                    </Panel>
                                )}
                            </section>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}
