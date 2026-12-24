import { usePage } from '@inertiajs/react';
import {
    CalendarDays,
    ChevronLeft,
    FileText,
    Inbox,
    Plus,
    Truck,
    Users,
    X,
} from 'lucide-react';
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import {
    Button,
    DestructiveDialog,
    EmptyState,
    SegmentedTabs,
} from '@/components/ui';
import { DIRECT_DISPATCH_DISCARD_EVENT } from '@/components/workspace/direct-dispatch';
import { IncomingWork } from '@/components/workspace/incoming-work/incoming-work';
import { LiveDispatchIntake } from '@/components/workspace/live-dispatch-intake';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch-workspace';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { ScheduleBoardMonthView } from '@/components/workspace/schedule-board-month-view';
import { ScheduleBoardWeekView } from '@/components/workspace/schedule-board-week-view';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { localDateKey } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import { DeskEmptyState, DeskJobTable, DeskPager } from './desk-job-table';
import type { DeskEmptyCause } from './desk-job-table';
import { DeskToolbar, hasActiveFilters, ScheduleDisplay } from './desk-toolbar';
import {
    deriveDispatchDeskConflicts,
    EXECUTION_STATUSES,
    formatDeskDate,
    HISTORY_STATUSES,
    jobNeedsAssignment,
    jobOverlapsPeriod,
    PREPARATION_STATUSES,
    sourceMatches,
} from './dispatch-desk-helpers';
import { DispatchReviewPanel } from './dispatch-review-panel';
import { MonthBoard } from './month-board';
import type {
    DispatchDeskMode,
    DispatchDeskPeriod,
    DispatchDeskProps,
    DispatchDeskView,
    DispatchProgressStage,
} from './types';
import { useDispatchDeskState } from './use-dispatch-desk-state';
import { useDispatchSearch } from './use-dispatch-search';
import { WeekBoard } from './week-board';

const VIEW_ITEMS: Array<{
    value: DispatchDeskView;
    label: string;
    shortLabel: string;
    icon: typeof Inbox;
}> = [
    {
        value: 'incoming',
        label: 'Incoming',
        shortLabel: 'Incoming',
        icon: Inbox,
    },
    {
        value: 'schedule',
        label: 'Schedule',
        shortLabel: 'Schedule',
        icon: CalendarDays,
    },
    {
        value: 'in-progress',
        label: 'In progress',
        shortLabel: 'In progress',
        icon: Truck,
    },
    {
        value: 'history',
        label: 'History',
        shortLabel: 'History',
        icon: FileText,
    },
];

const DESKTOP_QUERY = '(min-width: 1024px)';

/** v3 M02 group heading: "Today · Tue 10 Nov", or the day itself. */
function deskGroupLabel(date: string, today: string): string {
    const day = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(new Date(`${date}T00:00:00`));

    return date === today ? `Today · ${day}` : day;
}

function subscribeToDesktop(onChange: () => void): () => void {
    if (typeof window.matchMedia !== 'function') {
        return () => {};
    }

    const query = window.matchMedia(DESKTOP_QUERY);
    query.addEventListener('change', onChange);

    return () => query.removeEventListener('change', onChange);
}

/** Calendar and coverage are desktop views; phones always get the list. */
function useIsDesktop(): boolean {
    return useSyncExternalStore(
        subscribeToDesktop,
        () =>
            typeof window.matchMedia !== 'function' ||
            window.matchMedia(DESKTOP_QUERY).matches,
        () => true,
    );
}

function matchesStatus(
    job: DispatchJobViewModel,
    view: DispatchDeskView,
): boolean {
    const status = job.status.value;

    if (view === 'incoming') {
        return false;
    }

    if (view === 'in-progress') {
        return EXECUTION_STATUSES.includes(
            status as (typeof EXECUTION_STATUSES)[number],
        );
    }

    if (view === 'history') {
        return HISTORY_STATUSES.includes(
            status as (typeof HISTORY_STATUSES)[number],
        );
    }

    return (
        PREPARATION_STATUSES.includes(
            status as (typeof PREPARATION_STATUSES)[number],
        ) ||
        EXECUTION_STATUSES.includes(
            status as (typeof EXECUTION_STATUSES)[number],
        )
    );
}

function isUndatedPreparation(job: DispatchJobViewModel): boolean {
    return (
        PREPARATION_STATUSES.includes(
            job.status.value as (typeof PREPARATION_STATUSES)[number],
        ) &&
        job.scheduled_start === null &&
        job.scheduled_end === null
    );
}

export function DispatchDesk({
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
    const search = useDispatchSearch(state, initialJobs, refreshing);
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
    const attentionCount =
        search.page?.attention_total ??
        jobs.filter((job) =>
            conflicts.some((conflict) => conflict.jobId === job.id),
        ).length;
    const filteredJobs = useMemo(() => {
        const normalizedQuery = state.query.trim().toLowerCase();
        const schedulePeriod = mode === 'list' ? 'day' : state.period;

        return jobs.filter((job) => {
            if (!matchesStatus(job, state.view)) {
                return false;
            }

            if (
                state.view === 'schedule' &&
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
    }, [conflicts, jobs, state, search.page, mode]);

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

    return (
        <div className="workspace-width-contained space-y-4 px-4 pb-6 md:-mt-1 md:pr-6 md:pl-8">
            <div
                className={cn(
                    'flex flex-wrap items-center justify-between gap-3',
                    // v3 F01: the direct dispatch form is its own page.
                    state.view === 'incoming' &&
                        state.intakeMode === 'manual' &&
                        'hidden',
                )}
            >
                {/* The shell header already says "Dispatch". */}
                <h2 className="sr-only">Dispatch desk</h2>
                <nav aria-label="Dispatch work views" className="min-w-0">
                    <SegmentedTabs
                        label="Dispatch work views"
                        role="group"
                        value={state.view}
                        onChange={switchView}
                        items={VIEW_ITEMS.map(({ value, label }) => ({
                            // v3 M02: plain text tabs with counts, no icons.
                            id: value,
                            label,
                            count:
                                value === 'incoming'
                                    ? incomingCount
                                    : value === 'in-progress'
                                      ? (search.page?.desk_counts
                                            ?.in_progress ??
                                            deskCounts?.in_progress ??
                                            initialJobs.filter((job) =>
                                                EXECUTION_STATUSES.includes(
                                                    job.status
                                                        .value as (typeof EXECUTION_STATUSES)[number],
                                                ),
                                            ).length) ||
                                        undefined
                                      : undefined,
                        }))}
                    />
                </nav>
                <div className="flex items-center gap-2">
                    {isSchedule && (
                        <ScheduleDisplay
                            mode={mode}
                            period={state.period}
                            onMode={(value) => changeDesk(() => setMode(value))}
                            onPeriod={(value) =>
                                changeDesk(() => setPeriod(value))
                            }
                        />
                    )}
                    {!headerCreateHandled &&
                        (canCreate || incomingCount > 0) && (
                            <Button
                                id="new-dispatch-trigger"
                                variant={
                                    state.view === 'incoming'
                                        ? 'secondary'
                                        : 'primary'
                                }
                                size="sm"
                                onClick={toggleIntake}
                                aria-expanded={state.view === 'incoming'}
                                aria-controls={
                                    state.view === 'incoming'
                                        ? 'incoming-work-panel'
                                        : undefined
                                }
                            >
                                {state.view === 'incoming' ? (
                                    <X className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                    <Plus
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="sr-only sm:not-sr-only">
                                    {state.view === 'incoming'
                                        ? 'Back to schedule'
                                        : 'New dispatch'}
                                </span>
                                {incomingCount > 0 &&
                                    state.view !== 'incoming' && (
                                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-ink/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                                            {incomingCount}
                                        </span>
                                    )}
                            </Button>
                        )}
                </div>
            </div>

            <div className="grid min-w-0 items-start gap-4">
                <div className="min-w-0">
                    {state.view !== 'incoming' && !showList && !isBoard && (
                        <div
                            className={cn(
                                'mb-3 overflow-clip rounded-xl border border-border-raised bg-surface',
                                hideForReview,
                            )}
                        >
                            <DeskToolbar
                                view={state.view}
                                mode={mode}
                                period={state.period}
                                date={state.date}
                                filters={filters}
                                attentionCount={attentionCount}
                                assignmentCount={assignmentCount}
                                completeSearch={Boolean(search.page)}
                                refreshing={refreshing || search.pending}
                                onQuery={(value) =>
                                    changeDesk(() => setQuery(value))
                                }
                                onSource={(value) =>
                                    changeDesk(() => setSource(value))
                                }
                                onAttention={(value) =>
                                    changeDesk(() => setAttentionOnly(value))
                                }
                                onNeedsAssignment={(value) =>
                                    changeDesk(() =>
                                        setNeedsAssignmentOnly(value),
                                    )
                                }
                                onReset={resetFilters}
                                onDate={(value) =>
                                    changeDesk(() => setDate(value))
                                }
                                onMode={(value) =>
                                    changeDesk(() => setMode(value))
                                }
                                onPeriod={(value) =>
                                    changeDesk(() => setPeriod(value))
                                }
                            />
                        </div>
                    )}
                    {search.error && state.view !== 'incoming' && (
                        <div
                            role="alert"
                            className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink"
                        >
                            {search.error}
                            <Button variant="secondary" onClick={search.retry}>
                                Retry search
                            </Button>
                        </div>
                    )}
                    {search.page &&
                        state.view !== 'incoming' &&
                        state.page > search.page.last_page && (
                            <Button
                                variant="secondary"
                                className="mb-3"
                                onClick={() => {
                                    setMobileReview(false);
                                    setPage(1);
                                }}
                            >
                                Back to first page
                            </Button>
                        )}

                    {state.view === 'incoming' &&
                    state.intakeMode === 'manual' ? (
                        <section
                            id="incoming-work-panel"
                            className="bg-canvas"
                            aria-label="Direct dispatch"
                        >
                            <LiveDispatchIntake
                                clients={clients}
                                serviceRequests={serviceRequests}
                                rentalHandoffs={rentalHandoffs}
                                incomingTotal={incomingTotal}
                                capabilities={capabilities}
                                initialMode="manual"
                                onDirtyChange={setDirectIntakeDirty}
                                onBackToQueue={() => setIntakeMode(null)}
                                onClose={() => {
                                    setDirectIntakeDirty(false);
                                    updateState({
                                        showIntake: false,
                                        intakeMode: null,
                                        view: 'schedule',
                                    });
                                }}
                            />
                        </section>
                    ) : state.view === 'incoming' ? (
                        <IncomingWork
                            clients={clients}
                            assets={assets}
                            serviceRequests={serviceRequests}
                            rentalHandoffs={rentalHandoffs}
                            capabilities={capabilities}
                            initialRequestId={intakeRequestId}
                            onIncomingTotalChange={setIncomingCount}
                            onCreateDirect={() => setIntakeMode('manual')}
                        />
                    ) : null}

                    {isBoard && (
                        <div
                            className={cn(
                                'grid min-w-0 items-start gap-4',
                                panelOpen
                                    ? 'lg:grid-cols-[minmax(0,1fr)_25rem]'
                                    : isMonthBoard
                                      ? undefined
                                      : 'xl:grid-cols-[minmax(0,1fr)_25rem]',
                            )}
                        >
                            <div className={cn('min-w-0', hideForReview)}>
                                <Board
                                    jobs={filteredJobs}
                                    assets={assets ?? []}
                                    conflicts={conflicts}
                                    date={state.date}
                                    selectedJobId={state.selectedJobId}
                                    onSelectJob={selectJob}
                                    pageNote={
                                        search.page && search.page.last_page > 1
                                            ? `Showing page ${search.page.current_page} of ${search.page.last_page}. More jobs this week are on later pages — empty slots do not mean a unit is free.`
                                            : null
                                    }
                                    toolbar={
                                        <DeskToolbar
                                            view={state.view}
                                            mode={mode}
                                            period={state.period}
                                            date={state.date}
                                            filters={filters}
                                            attentionCount={attentionCount}
                                            assignmentCount={assignmentCount}
                                            completeSearch={Boolean(
                                                search.page,
                                            )}
                                            refreshing={
                                                refreshing || search.pending
                                            }
                                            onQuery={(value) =>
                                                changeDesk(() =>
                                                    setQuery(value),
                                                )
                                            }
                                            onSource={(value) =>
                                                changeDesk(() =>
                                                    setSource(value),
                                                )
                                            }
                                            onAttention={(value) =>
                                                changeDesk(() =>
                                                    setAttentionOnly(value),
                                                )
                                            }
                                            onNeedsAssignment={(value) =>
                                                changeDesk(() =>
                                                    setNeedsAssignmentOnly(
                                                        value,
                                                    ),
                                                )
                                            }
                                            onReset={resetFilters}
                                            onDate={(value) =>
                                                changeDesk(() => setDate(value))
                                            }
                                            onMode={(value) =>
                                                changeDesk(() => setMode(value))
                                            }
                                            onPeriod={(value) =>
                                                changeDesk(() =>
                                                    setPeriod(value),
                                                )
                                            }
                                        />
                                    }
                                />
                            </div>
                            {panelOpen ? (
                                <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
                                    {review}
                                </div>
                            ) : isMonthBoard ? null : (
                                <aside
                                    aria-label="Dispatch detail"
                                    className="detail-panel-docked hidden flex-col items-center justify-center rounded-xl border border-line bg-surface px-10 py-16 text-center xl:flex"
                                >
                                    <p className="text-base font-bold text-ink">
                                        Select a dispatch
                                    </p>
                                    <p className="mt-2 text-[13px] text-ink-soft">
                                        Pick a row or a board bar to see
                                        readiness, crew and the next step.
                                    </p>
                                </aside>
                            )}
                        </div>
                    )}

                    {isSchedule && mode !== 'list' && !isBoard && (
                        <>
                            {mode === 'calendar' &&
                                search.page &&
                                search.page.last_page > 1 && (
                                    <p
                                        className="mb-3 rounded-xl border border-warning/40 bg-warning-soft px-5 py-3 text-sm text-warning-strong"
                                        role="status"
                                    >
                                        Calendar shows page{' '}
                                        {search.page.current_page} of{' '}
                                        {search.page.last_page} for this period.
                                        Other dispatches are on later pages.
                                    </p>
                                )}
                            <div
                                className={cn(
                                    'grid min-w-0 items-start gap-4',
                                    mode === 'calendar' &&
                                        panelOpen &&
                                        'lg:grid-cols-[minmax(0,1fr)_25rem]',
                                )}
                            >
                                <div className="min-w-0">
                                    <ScheduleSurface
                                        mode={mode}
                                        jobs={filteredJobs}
                                        assets={assets}
                                        users={users.filter(
                                            (user) =>
                                                user.role === 'driver' ||
                                                user.role === 'crane_operator',
                                        )}
                                        conflicts={conflicts}
                                        date={state.date}
                                        period={state.period}
                                        resourceCoverage={resourceCoverage}
                                        onDate={(value) =>
                                            changeDesk(() => setDate(value))
                                        }
                                        onSelectJob={selectJob}
                                    />
                                </div>
                                {mode === 'calendar' && panelOpen && (
                                    <div className="min-w-0">{review}</div>
                                )}
                            </div>
                        </>
                    )}

                    {showList && (
                        <div
                            className={cn(
                                'grid min-w-0 items-start gap-4',
                                panelOpen
                                    ? 'lg:grid-cols-[minmax(0,1fr)_25rem]'
                                    : 'xl:grid-cols-[minmax(0,1fr)_25rem]',
                            )}
                        >
                            <div
                                className={cn(
                                    'min-w-0 space-y-4',
                                    hideForReview,
                                )}
                            >
                                <div
                                    data-surface-card=""
                                    data-elevation="1"
                                    className="elevation-1 flex min-w-0 flex-col overflow-clip rounded-xl border border-line bg-surface"
                                >
                                    <DeskToolbar
                                        view={state.view}
                                        mode={mode}
                                        period={state.period}
                                        date={state.date}
                                        filters={filters}
                                        attentionCount={attentionCount}
                                        assignmentCount={assignmentCount}
                                        completeSearch={Boolean(search.page)}
                                        refreshing={
                                            refreshing || search.pending
                                        }
                                        onQuery={(value) =>
                                            changeDesk(() => setQuery(value))
                                        }
                                        onSource={(value) =>
                                            changeDesk(() => setSource(value))
                                        }
                                        onAttention={(value) =>
                                            changeDesk(() =>
                                                setAttentionOnly(value),
                                            )
                                        }
                                        onDelayed={(value) =>
                                            changeDesk(() =>
                                                setDelayedOnly(value),
                                            )
                                        }
                                        onNeedsAssignment={(value) =>
                                            changeDesk(() =>
                                                setNeedsAssignmentOnly(value),
                                            )
                                        }
                                        onReset={resetFilters}
                                        onDate={(value) =>
                                            changeDesk(() => setDate(value))
                                        }
                                        onMode={(value) =>
                                            changeDesk(() => setMode(value))
                                        }
                                        onPeriod={(value) =>
                                            changeDesk(() => setPeriod(value))
                                        }
                                        stageCounts={stageCounts}
                                        stage={state.stage}
                                        onStage={(value) =>
                                            changeDesk(() => setStage(value))
                                        }
                                        outcome={state.outcome}
                                        onOutcome={(value) =>
                                            changeDesk(() => setOutcome(value))
                                        }
                                        recordCount={
                                            search.page?.total ??
                                            viewJobs.length
                                        }
                                    />
                                    <DeskJobTable
                                        jobs={viewJobs}
                                        conflicts={conflicts}
                                        selectedJobId={state.selectedJobId}
                                        dateKey={isSchedule ? state.date : null}
                                        refreshing={refreshing}
                                        returnTo={returnTo}
                                        onSelectJob={selectJob}
                                        variant={
                                            state.view === 'in-progress'
                                                ? 'in-progress'
                                                : state.view === 'history'
                                                  ? 'history'
                                                  : 'schedule'
                                        }
                                        groupLabel={
                                            isSchedule
                                                ? deskGroupLabel(
                                                      state.date,
                                                      today,
                                                  )
                                                : null
                                        }
                                        upcoming={upcomingJobs}
                                        onSelectUpcoming={(job) => {
                                            const startDateKey =
                                                job.scheduled_start
                                                    ? localDateKey(
                                                          new Date(
                                                              job.scheduled_start,
                                                          ),
                                                      )
                                                    : null;

                                            changeDesk(() => {
                                                if (startDateKey) {
                                                    setDate(startDateKey);
                                                }

                                                selectJob(job.id);
                                            });
                                        }}
                                        empty={
                                            <DeskEmptyState
                                                cause={emptyCause}
                                                dayLabel={formatDeskDate(
                                                    state.date,
                                                )}
                                                isToday={state.date === today}
                                                incomingCount={incomingCount}
                                                onClearFilters={resetFilters}
                                                onIncoming={() =>
                                                    switchView('incoming')
                                                }
                                                onToday={() =>
                                                    changeDesk(() =>
                                                        setDate(today),
                                                    )
                                                }
                                                onSchedule={() =>
                                                    switchView('schedule')
                                                }
                                            />
                                        }
                                    />
                                    {viewJobs.length > 0 && (
                                        <DeskPager
                                            page={search.page ?? null}
                                            shown={viewJobs.length}
                                            pending={search.pending}
                                            snapshotNote={
                                                search.page
                                                    ? null
                                                    : search.error
                                                      ? 'Limited snapshot; complete search is unavailable.'
                                                      : 'Complete results are still loading.'
                                            }
                                            onPage={(page) => {
                                                setMobileReview(false);
                                                setPage(page);
                                            }}
                                        />
                                    )}
                                </div>
                            </div>
                            {panelOpen ? (
                                <div className="min-w-0 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
                                    {review}
                                </div>
                            ) : (
                                // v3 M02b: the docked panel stays, waiting for a selection.
                                <aside
                                    aria-label="Dispatch detail"
                                    className="detail-panel-docked hidden flex-col items-center justify-center rounded-xl border border-line bg-surface px-10 py-16 text-center xl:flex"
                                >
                                    <p className="text-base font-bold text-ink">
                                        Select a dispatch
                                    </p>
                                    <p className="mt-2 text-[13px] text-ink-soft">
                                        Pick a row or a board bar to see
                                        readiness, crew and the next step.
                                    </p>
                                </aside>
                            )}
                        </div>
                    )}
                </div>
            </div>
            <DestructiveDialog
                open={discardDraftDialogOpen}
                onClose={() => {
                    pendingDeskPatchRef.current = null;
                    setDiscardDraftDialogOpen(false);
                }}
                title="Discard direct dispatch draft?"
                consequence="Discard this direct dispatch draft? Unsaved details will be lost."
                safeLabel="Keep editing"
                confirmLabel="Discard draft"
                onConfirm={() => {
                    const patch = pendingDeskPatchRef.current;
                    pendingDeskPatchRef.current = null;
                    setDiscardDraftDialogOpen(false);
                    window.dispatchEvent(
                        new Event(DIRECT_DISPATCH_DISCARD_EVENT),
                    );
                    setDirectIntakeDirty(false);
                    patch?.();
                }}
            />
        </div>
    );
}

function ScheduleSurface({
    mode,
    jobs,
    assets,
    users,
    conflicts,
    date,
    period,
    resourceCoverage,
    onDate,
    onSelectJob,
}: {
    mode: DispatchDeskMode;
    jobs: DispatchJobViewModel[];
    assets: DispatchDeskProps['assets'];
    users: DispatchDeskProps['users'];
    conflicts: DerivedConflict[];
    date: string;
    period: DispatchDeskPeriod;
    resourceCoverage?: ReactNode;
    onDate: (value: string) => void;
    onSelectJob: (id: number) => void;
}) {
    const safeAssets = assets ?? [];
    const safeUsers = users ?? [];

    if (mode === 'resources') {
        return (
            <>
                {resourceCoverage ?? (
                    <EmptyState
                        icon={Users}
                        title="Resource coverage unavailable"
                        message="This workspace did not provide an operational coverage surface for the selected planning context."
                    />
                )}
            </>
        );
    }

    return (
        <div className="space-y-3 border-b border-line bg-canvas p-4 lg:p-6">
            {period === 'day' ? (
                <div className="overflow-hidden rounded-xl border border-line bg-surface">
                    <ScheduleBoardTable
                        jobs={jobs}
                        assets={safeAssets}
                        users={safeUsers}
                        derivedConflicts={conflicts}
                        category="all"
                        conflictsOnly={false}
                        selectedDate={date}
                        onSelectJob={onSelectJob}
                    />
                </div>
            ) : period === 'week' ? (
                <ScheduleBoardWeekView
                    jobs={jobs}
                    assets={safeAssets}
                    users={safeUsers}
                    selectedDate={date}
                    onSelectDate={onDate}
                    onSelectJob={onSelectJob}
                    category="all"
                    conflictsOnly={false}
                    derivedConflicts={conflicts}
                />
            ) : (
                <ScheduleBoardMonthView
                    jobs={jobs}
                    assets={safeAssets}
                    selectedDate={date}
                    onSelectDate={onDate}
                    onSelectJob={onSelectJob}
                    category="all"
                    conflictsOnly={false}
                    derivedConflicts={conflicts}
                    users={safeUsers}
                />
            )}
        </div>
    );
}
