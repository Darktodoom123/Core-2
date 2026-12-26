import { usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { localDateKey } from '@/lib/date-utils';
import { humanize } from '@/lib/formatters';
import type { DispatchJobViewModel } from '@/types/workspace';
import {
    compareAttention,
    conflictFilterForType,
    isFieldUser,
    unassignedSeverity,
} from './live-dispatch-helpers';
import type {
    BoardCategory,
    BoardPeriod,
    ConflictTypeFilter,
    DerivedConflict,
    ViewMode,
} from './live-dispatch-helpers';
import type { LiveDispatchWorkspaceProps } from './live-dispatch-workspace-types';
import { isOverlapping, jobOverlapsLocalDate } from './schedule-board-time';

export function useLiveDispatchWorkspace({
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
        ? 'bg-danger text-surface'
        : derivedConflicts.some((conflict) => conflict.severity === 'warning')
          ? 'bg-warning text-surface'
          : 'bg-info text-surface';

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

    return {
        jobs,
        clients,
        serviceRequests,
        rentalHandoffs,
        assets,
        approvals,
        users,
        gptRecommendations,
        capabilities,
        canCreate,
        refreshing,
        initialServiceRequestId,
        currentWorkspaceUrl,
        returnTo,
        query,
        setQuery,
        sourceFilter,
        setSourceFilter,
        statusFilter,
        setStatusFilter,
        selectedJobId,
        setSelectedJobId,
        incomingHandoffKey,
        incomingWorkCount,
        showIntake,
        setShowIntake,
        directIntakeDirty,
        setDirectIntakeDirty,
        intakePanelRef,
        wasIntakeOpen,
        viewMode,
        setViewMode,
        boardPeriod,
        setBoardPeriod,
        conflictsOnly,
        setConflictsOnly,
        boardCategory,
        setBoardCategory,
        selectedBoardDate,
        setSelectedBoardDate,
        conflictFilter,
        setConflictFilter,
        conflictTabRefs,
        scheduleBoardUsers,
        derivedConflicts,
        conflictCounts,
        conflictBadgeClass,
        readyAssetsCount,
        statusCounts,
        filteredJobs,
        boardJobs,
        selectedJob,
        selectedJobRecommendations,
    };
}

export type LiveDispatchWorkspaceState = ReturnType<
    typeof useLiveDispatchWorkspace
>;
