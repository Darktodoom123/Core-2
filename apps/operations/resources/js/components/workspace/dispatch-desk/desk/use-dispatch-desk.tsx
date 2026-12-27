import { usePage } from '@inertiajs/react';
import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { DeskEmptyCause } from '../desk-job-table';
import { hasActiveFilters } from '../desk-toolbar';
import {
    deriveDispatchDeskConflicts,
    jobNeedsAssignment,
    jobOverlapsPeriod,
    sourceMatches,
} from '../dispatch-desk-helpers';
import { DispatchReviewPanel } from '../dispatch-review-panel';
import { MonthBoard } from '../month-board';
import type {
    DispatchDeskMode,
    DispatchDeskProps,
    DispatchDeskView,
    DispatchProgressStage,
} from '../types';
import { useDispatchDeskState } from '../use-dispatch-desk-state';
import {
    attentionSpansAllDates,
    useDispatchSearch,
} from '../use-dispatch-search';
import { WeekBoard } from '../week-board';
import { isUndatedPreparation, matchesStatus } from './desk-view-items';
import { useIsDesktop } from './use-is-desktop';

export function useDispatchDesk({
    jobs: initialJobs,
    clients,
    serviceRequests,
    rentalHandoffs,
    incomingTotal = 0,
    deskCounts,
    assets = [],
    approvals = [],
    users = [],
    gptRecommendations = [],
    capabilities,
    canCreate,
    headerCreateHandled = false,
    refreshing,
    initialServiceRequestId,
    pendingViewSwitch,
    onConsumePendingViewSwitch,
    onDetailOpenChange,
    resourceCoverage,
}: DispatchDeskProps) {
    // React Compiler cannot compile the value blocks inside try below, so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const { url: currentWorkspaceUrl } = usePage();
    const returnTo =
        typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}${window.location.hash}`
            : currentWorkspaceUrl || '/?view=dispatch';
    const [incomingCountState, setIncomingCountState] = useState(() => ({
        sourceTotal: incomingTotal,
        count: incomingTotal,
    }));

    if (incomingCountState.sourceTotal !== incomingTotal) {
        setIncomingCountState({
            sourceTotal: incomingTotal,
            count: incomingTotal,
        });
    }

    const incomingCount = incomingCountState.count;
    const setIncomingCount = useCallback((count: number) => {
        setIncomingCountState((current) => ({ ...current, count }));
    }, []);

    const {
        state,
        updateState,
        setMode,
        setPeriod,
        setDate,
        setQuery,
        setSource,
        setAttentionOnly,
        setDelayedOnly,
        setStage,
        setOutcome,
        setNeedsAssignmentOnly,
        setSelectedJobId,
        setIntakeMode,
        setPage,
    } = useDispatchDeskState(initialServiceRequestId, currentWorkspaceUrl);
    const isDesktop = useIsDesktop();
    const mode: DispatchDeskMode = isDesktop ? state.mode : 'list';
    const search = useDispatchSearch(
        // A phone always shows the list, so it must ask for the list's scope.
        { ...state, mode },
        initialJobs,
        refreshing,
    );
    const allDates = attentionSpansAllDates({ ...state, mode });
    const { jobs, contextJobs } = search;
    const [directIntakeDirty, setDirectIntakeDirty] = useState(false);
    const [mobileReview, setMobileReview] = useState(
        state.selectedJobId !== null,
    );
    const listPosition = useRef(0);
    const selectedRow = useRef<HTMLElement | null>(null);
    const reviewRef = useRef<HTMLDivElement>(null);
    const listStorageKey = `dispatch-list:${state.view}:${state.mode}:${state.period}:${state.date}:${state.query}:${state.source}:${state.attentionOnly}:${state.delayedOnly}:${state.stage ?? ''}:${state.outcome}:${state.needsAssignmentOnly}:${state.page}`;
    const intakeRequestId = useMemo(() => {
        if (initialServiceRequestId) {
            return initialServiceRequestId;
        }

        const params = new URLSearchParams(
            typeof window !== 'undefined'
                ? window.location.search
                : (currentWorkspaceUrl?.split('?')[1]?.split('#')[0] ?? ''),
        );
        const value = Number.parseInt(params.get('serviceRequestId') ?? '', 10);

        return Number.isFinite(value) && value > 0 ? value : null;
    }, [currentWorkspaceUrl, initialServiceRequestId]);

    const conflicts = useMemo(
        () =>
            deriveDispatchDeskConflicts({
                jobs: contextJobs,
                assets,
                approvals,
                gptRecommendations,
            }),
        [approvals, assets, gptRecommendations, contextJobs],
    );
    const assignmentCount =
        search.page?.needs_assignment_total ??
        jobs.filter((job) => jobNeedsAssignment(job)).length;
    // The list's filter spans all dates, so it shows the header's number; the
    // board only draws one period and names it in the label. A search or source
    // filter also narrows the list, so then no number is shown.
    const isNarrowed =
        mode === 'list' &&
        (state.query.trim() !== '' || state.source !== 'all');
    const loadedAttentionCount =
        (mode === 'list'
            ? (search.page?.desk_counts?.needs_attention ??
              deskCounts?.needs_attention)
            : search.page?.attention_total) ??
        jobs.filter((job) =>
            conflicts.some((conflict) => conflict.jobId === job.id),
        ).length;
    const attentionCount = isNarrowed ? null : loadedAttentionCount;
    const filteredJobs = useMemo(() => {
        const normalizedQuery = state.query.trim().toLowerCase();
        const schedulePeriod = mode === 'list' ? 'day' : state.period;

        return jobs.filter((job) => {
            if (!matchesStatus(job, state.view)) {
                return false;
            }

            if (
                state.view === 'schedule' &&
                !allDates &&
                !jobOverlapsPeriod(job, state.date, schedulePeriod) &&
                !isUndatedPreparation(job)
            ) {
                return false;
            }

            // A complete server search has already applied these filters.
            if (search.page) {
                return true;
            }

            if (!sourceMatches(job.source, state.source)) {
                return false;
            }

            if (
                state.attentionOnly &&
                state.view === 'schedule' &&
                !conflicts.some((conflict) => conflict.jobId === job.id)
            ) {
                return false;
            }

            if (
                state.delayedOnly &&
                state.view === 'in-progress' &&
                !job.latest_delay
            ) {
                return false;
            }

            if (state.stage !== null && state.view === 'in-progress') {
                const matchesStage =
                    state.stage === 'dispatched'
                        ? ['dispatched', 'accepted'].includes(job.status.value)
                        : job.status.value === state.stage;

                if (!matchesStage) {
                    return false;
                }
            }

            if (
                state.outcome !== 'all' &&
                state.view === 'history' &&
                job.status.value !== state.outcome
            ) {
                return false;
            }

            if (
                state.needsAssignmentOnly &&
                state.view === 'schedule' &&
                !jobNeedsAssignment(job)
            ) {
                return false;
            }

            return (
                normalizedQuery === '' ||
                `${job.reference} ${job.title} ${job.client} ${job.site} ${job.source?.reference ?? ''}`
                    .toLowerCase()
                    .includes(normalizedQuery)
            );
        });
    }, [allDates, conflicts, jobs, state, search.page, mode]);

    const stageCounts = useMemo(() => {
        const stages: ReadonlyArray<[DispatchProgressStage, string]> = [
            ['dispatched', 'Dispatched'],
            ['en_route', 'En route'],
            ['arrived', 'Arrived'],
            ['working', 'Working'],
        ];

        if (search.page?.stage_counts) {
            const counts = search.page.stage_counts;

            return stages.map(([value, label]) => ({
                value,
                label,
                count: counts[value] ?? 0,
            }));
        }

        const snapshotInProgress = jobs.filter(
            (job) =>
                matchesStatus(job, 'in-progress') &&
                (!state.delayedOnly || Boolean(job.latest_delay)),
        );

        return stages.map(([value, label]) => ({
            value,
            label,
            count: snapshotInProgress.filter((job) =>
                value === 'dispatched'
                    ? ['dispatched', 'accepted'].includes(job.status.value)
                    : job.status.value === value,
            ).length,
        }));
    }, [jobs, search.page, state.delayedOnly]);
    const viewJobs = filteredJobs;

    const upcomingJobs = useMemo(() => {
        if (
            state.view !== 'schedule' ||
            mode !== 'list' ||
            hasActiveFilters(state.view, {
                query: state.query,
                source: state.source,
                attentionOnly: state.attentionOnly,
                needsAssignmentOnly: state.needsAssignmentOnly,
            })
        ) {
            return [];
        }

        const shownIds = new Set(filteredJobs.map((job) => job.id));
        // The day search only returns the selected day; later dispatches come
        // from the page snapshot so "Coming up" stays filled (v3 M02).
        const candidates = [
            ...new Map(
                [...initialJobs, ...jobs].map((job) => [job.id, job]),
            ).values(),
        ];

        return candidates
            .filter((job) => {
                if (shownIds.has(job.id) || !matchesStatus(job, 'schedule')) {
                    return false;
                }

                if (!job.scheduled_start) {
                    return false;
                }

                const startDate = new Date(job.scheduled_start);

                if (Number.isNaN(startDate.getTime())) {
                    return false;
                }

                return localDateKey(startDate) > state.date;
            })
            .sort(
                (a, b) =>
                    new Date(a.scheduled_start!).getTime() -
                    new Date(b.scheduled_start!).getTime(),
            )
            .slice(0, 5);
    }, [
        filteredJobs,
        initialJobs,
        jobs,
        mode,
        state.attentionOnly,
        state.date,
        state.needsAssignmentOnly,
        state.query,
        state.source,
        state.view,
    ]);

    const selectedJob = useMemo(
        () =>
            state.selectedJobId === null
                ? null
                : (filteredJobs.find((job) => job.id === state.selectedJobId) ??
                  null),
        [filteredJobs, state.selectedJobId],
    );
    const panelOpen = state.selectedJobId !== null;

    useEffect(() => {
        onDetailOpenChange?.(panelOpen);

        return () => onDetailOpenChange?.(false);
    }, [onDetailOpenChange, panelOpen]);
    const selectedConflicts = useMemo(
        () =>
            selectedJob
                ? conflicts.filter(
                      (conflict) => conflict.jobId === selectedJob.id,
                  )
                : [],
        [conflicts, selectedJob],
    );
    const pendingDeskPatchRef = useRef<(() => void) | null>(null);
    const [discardDraftDialogOpen, setDiscardDraftDialogOpen] = useState(false);

    const changeDesk = (patch: () => void) => {
        if (directIntakeDirty) {
            pendingDeskPatchRef.current = patch;
            setDiscardDraftDialogOpen(true);

            return false;
        }

        patch();

        return true;
    };

    const selectJob = (jobId: number) => {
        listPosition.current = window.scrollY;

        try {
            sessionStorage.setItem(listStorageKey, String(window.scrollY));
        } catch {
            // In-memory restoration still works when browser storage is disabled.
        }

        selectedRow.current =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
        setSelectedJobId(jobId);
        setMobileReview(true);

        if (window.innerWidth < 1024) {
            requestAnimationFrame(() => {
                reviewRef.current?.focus({ preventScroll: true });
                reviewRef.current?.scrollIntoView({ block: 'start' });
            });
        }
    };

    const focusSelectedRow = (jobId: number | null) => {
        const row = selectedRow.current?.isConnected
            ? selectedRow.current
            : document.getElementById(`dispatch-row-${jobId}`);
        row?.focus({ preventScroll: true });
    };

    const backToResults = () => {
        setMobileReview(false);

        try {
            const saved = sessionStorage.getItem(listStorageKey);

            if (saved !== null && Number.isFinite(Number(saved))) {
                listPosition.current = Math.max(0, Number(saved));
            }
        } catch {
            // Use the position captured in this mounted desk.
        }

        requestAnimationFrame(() => {
            focusSelectedRow(state.selectedJobId);
            window.scrollTo({ top: listPosition.current, behavior: 'instant' });
        });
    };

    const closeReview = () => {
        const jobId = state.selectedJobId;

        setSelectedJobId(null);
        setMobileReview(false);
        requestAnimationFrame(() => focusSelectedRow(jobId));
    };

    useEscapeClose(panelOpen && !discardDraftDialogOpen, closeReview);

    const switchView = (value: DispatchDeskView) =>
        changeDesk(() => {
            setMobileReview(false);
            updateState({
                view: value,
                showIntake: value === 'incoming',
                intakeMode: null,
            });
        });

    const toggleIntake = () =>
        switchView(state.view === 'incoming' ? 'schedule' : 'incoming');
    const switchViewRef = useRef(switchView);
    const toggleIntakeRef = useRef(toggleIntake);

    const createDirectRef = useRef(() => setIntakeMode('manual'));

    useEffect(() => {
        switchViewRef.current = switchView;
        toggleIntakeRef.current = toggleIntake;
        createDirectRef.current = () => setIntakeMode('manual');
    });

    useEffect(() => {
        if (!pendingViewSwitch) {
            return;
        }

        onConsumePendingViewSwitch?.();
        switchViewRef.current(pendingViewSwitch);
    }, [onConsumePendingViewSwitch, pendingViewSwitch]);

    useEffect(() => {
        const handleToggleIntake = (event: Event) => {
            event.preventDefault();
            toggleIntakeRef.current();
        };

        const handleCreateDirect = () => createDirectRef.current();

        window.addEventListener(
            'core2:toggle-dispatch-intake',
            handleToggleIntake,
        );
        window.addEventListener(
            'core2:dispatch-create-direct',
            handleCreateDirect,
        );

        return () => {
            window.removeEventListener(
                'core2:toggle-dispatch-intake',
                handleToggleIntake,
            );
            window.removeEventListener(
                'core2:dispatch-create-direct',
                handleCreateDirect,
            );
        };
    }, []);

    const resetFilters = () =>
        changeDesk(() => {
            updateState({
                query: '',
                source: 'all',
                attentionOnly: false,
                delayedOnly: false,
                stage: null,
                outcome: 'all',
                needsAssignmentOnly: false,
            });
        });

    const today = localDateKey(new Date());
    const isSchedule = state.view === 'schedule';
    // v3 T01: the week is a units × days board in one card with the toolbar.
    const isWeekBoard =
        isSchedule && mode === 'calendar' && state.period === 'week';
    // v3 T02: the month is a Mon–Sun calendar in one full-width card.
    const isMonthBoard =
        isSchedule && mode === 'calendar' && state.period === 'month';
    const isBoard = isWeekBoard || isMonthBoard;
    const Board = isMonthBoard ? MonthBoard : WeekBoard;
    const showList =
        state.view !== 'incoming' && (!isSchedule || mode === 'list');
    const filters = {
        query: state.query,
        source: state.source,
        attentionOnly: state.attentionOnly,
        delayedOnly: state.delayedOnly,
        stage: state.stage,
        outcome: state.outcome,
        needsAssignmentOnly: state.needsAssignmentOnly,
    };
    const emptyCause: DeskEmptyCause = hasActiveFilters(state.view, filters)
        ? 'filters'
        : state.view === 'in-progress'
          ? 'in-progress'
          : state.view === 'history'
            ? 'history'
            : 'day';
    const isMobileReviewOpen = panelOpen && mobileReview;
    const hideForReview = isMobileReviewOpen && 'hidden lg:block';

    const review = (
        <div
            ref={reviewRef}
            tabIndex={-1}
            className={cn(
                'min-w-0 scroll-mt-20 outline-none',
                !isMobileReviewOpen && 'hidden lg:block',
            )}
        >
            <Button
                variant="secondary"
                className="m-4 mb-0 lg:hidden"
                onClick={backToResults}
            >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Back to results
            </Button>
            <DispatchReviewPanel
                key={selectedJob?.id ?? 'none'}
                job={selectedJob}
                selectionUnavailable={panelOpen && selectedJob === null}
                conflicts={selectedConflicts}
                returnTo={returnTo}
                recommendations={gptRecommendations}
                capabilities={capabilities}
                onClose={closeReview}
            />
        </div>
    );

    return {
        initialJobs,
        clients,
        serviceRequests,
        rentalHandoffs,
        incomingTotal,
        deskCounts,
        assets,
        approvals,
        users,
        gptRecommendations,
        capabilities,
        canCreate,
        headerCreateHandled,
        refreshing,
        initialServiceRequestId,
        pendingViewSwitch,
        onConsumePendingViewSwitch,
        onDetailOpenChange,
        resourceCoverage,
        currentWorkspaceUrl,
        returnTo,
        incomingCountState,
        setIncomingCountState,
        incomingCount,
        setIncomingCount,
        state,
        updateState,
        setMode,
        setPeriod,
        setDate,
        setQuery,
        setSource,
        setAttentionOnly,
        setDelayedOnly,
        setStage,
        setOutcome,
        setNeedsAssignmentOnly,
        setSelectedJobId,
        setIntakeMode,
        setPage,
        isDesktop,
        mode,
        search,
        jobs,
        contextJobs,
        directIntakeDirty,
        setDirectIntakeDirty,
        mobileReview,
        setMobileReview,
        listPosition,
        selectedRow,
        reviewRef,
        listStorageKey,
        intakeRequestId,
        conflicts,
        assignmentCount,
        attentionCount,
        allDates,
        filteredJobs,
        stageCounts,
        viewJobs,
        upcomingJobs,
        selectedJob,
        panelOpen,
        selectedConflicts,
        pendingDeskPatchRef,
        discardDraftDialogOpen,
        setDiscardDraftDialogOpen,
        changeDesk,
        selectJob,
        focusSelectedRow,
        backToResults,
        closeReview,
        switchView,
        toggleIntake,
        switchViewRef,
        toggleIntakeRef,
        createDirectRef,
        resetFilters,
        today,
        isSchedule,
        isWeekBoard,
        isMonthBoard,
        isBoard,
        Board,
        showList,
        filters,
        emptyCause,
        isMobileReviewOpen,
        hideForReview,
        review,
    };
}

export type DispatchDeskViewState = ReturnType<typeof useDispatchDesk>;
