import { AlertTriangle, Clock, SearchX, Siren } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useSosJobIds } from '@/components/sos/active-sos';
import { EmptyState, Panel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import {
    currentDelay,
    declinedNames,
    lateReason,
    missingTag,
    notSentTag,
} from '@/components/workspace/dispatch-desk/dispatch-attention';
import {
    contradictsReadiness,
    getFleetReadiness,
} from '@/components/workspace/fleet/fleet-readiness';
import { getScheduleAwareStatus } from '@/components/workspace/resource-schedule-status';
import { localDateKey } from '@/lib/date-utils';
import { clockTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';
import { getAssetStatusTone } from './live-dispatch-helpers';
import type { BoardCategory, DerivedConflict } from './live-dispatch-helpers';
import {
    calculateBoardTimeWindow,
    calculateTimeSpan,
    formatHourLabel,
} from './schedule-board-time';

/** Whether a problem is about this unit or person, not just their dispatch. */
function isAbout(conflict: DerivedConflict, name: string): boolean {
    return (
        `${conflict.title} `.startsWith(`${name} `) ||
        `${conflict.title} `.startsWith(`Unit ${name} `) ||
        conflict.description.includes(name)
    );
}

export function ScheduleBoardTable({
    jobs,
    matchingJobIds = null,
    assets,
    users,
    derivedConflicts,
    category,
    conflictsOnly,
    selectedDate,
    onSelectJob,
}: {
    /** Every dispatch of the day: a row's state is read from all of them. */
    jobs: DispatchJobViewModel[];
    /** What the filters leave; the rest stays on its row, drawn quietly. */
    matchingJobIds?: ReadonlySet<number> | null;
    assets: AssetViewModel[];
    users: DispatchResourceUserViewModel[];
    derivedConflicts: DerivedConflict[];
    category: BoardCategory;
    conflictsOnly: boolean;
    selectedDate: string;
    onSelectJob: (jobId: number) => void;
}) {
    const sosJobIds = useSosJobIds();
    const timeWindow = useMemo(
        () => calculateBoardTimeWindow(jobs, selectedDate),
        [jobs, selectedDate],
    );

    const { startHour, endHour, totalSlots, hours, isExpanded, label } =
        timeWindow;

    // Compile rows from server assets and assigned personnel
    const rows = useMemo(() => {
        const resourceRows: Array<{
            id: string;
            code: string;
            name: string;
            /** Null on another day: what is true now says nothing about it. */
            statusLabel: string | null;
            statusTone?:
                'success' | 'warning' | 'error' | 'brand' | 'info' | 'neutral';
            jobAssignments: Array<{
                job: DispatchJobViewModel;
                startCol: number;
                colSpan: number;
            }>;
            hasConflict: boolean;
        }> = [];

        const isToday = selectedDate === localDateKey(new Date());

        // Without this lane a dispatch that has no unit is nowhere on the board.
        const withoutUnit = jobs.flatMap((job) => {
            const span =
                category === 'all' && job.asset_assignments.length === 0
                    ? calculateTimeSpan(
                          job.scheduled_start,
                          job.scheduled_end,
                          selectedDate,
                          startHour,
                          endHour,
                          totalSlots,
                      )
                    : null;

            return span === null ? [] : [{ job, ...span }];
        });
        const isWithoutUnitInConflict = withoutUnit.some(({ job }) =>
            derivedConflicts.some((conflict) => conflict.jobId === job.id),
        );

        if (
            withoutUnit.length > 0 &&
            (!conflictsOnly || isWithoutUnitInConflict)
        ) {
            resourceRows.push({
                id: 'no-unit',
                code: `${withoutUnit.length} ${withoutUnit.length === 1 ? 'job' : 'jobs'}`,
                name: 'No unit',
                statusLabel: null,
                jobAssignments: withoutUnit,
                hasConflict: isWithoutUnitInConflict,
            });
        }

        // Add Asset Rows
        for (const asset of assets) {
            const kindLower = (asset.kind || '').toLowerCase();
            let cat: 'cranes' | 'trucks' | 'equipment' = 'equipment';

            if (kindLower.includes('crane')) {
                cat = 'cranes';
            } else if (
                kindLower.includes('truck') ||
                kindLower.includes('vehicle')
            ) {
                cat = 'trucks';
            }

            if (category !== 'all' && category !== cat) {
                continue;
            }

            const assignedJobsForAsset: Array<{
                job: DispatchJobViewModel;
                startCol: number;
                colSpan: number;
            }> = [];

            for (const job of jobs) {
                const assigned = job.asset_assignments.some(
                    (a) =>
                        a.operational_asset_id === asset.id ||
                        a.code === asset.code,
                );

                if (assigned) {
                    const span = calculateTimeSpan(
                        job.scheduled_start,
                        job.scheduled_end,
                        selectedDate,
                        startHour,
                        endHour,
                        totalSlots,
                    );

                    if (span !== null) {
                        assignedJobsForAsset.push({ job, ...span });
                    }
                }
            }

            const assetConflicts = derivedConflicts.filter(
                (c) =>
                    isAbout(c, asset.code) ||
                    assignedJobsForAsset.some((aj) => aj.job.id === c.jobId),
            );
            const hasConflict = assetConflicts.length > 0;

            if (conflictsOnly && !hasConflict) {
                continue;
            }

            const assetStatus = contradictsReadiness(
                getFleetReadiness(asset),
                asset.status.value,
            )
                ? {
                      label: "Can't be dispatched",
                      tone: 'error' as const,
                  }
                : getScheduleAwareStatus(
                      asset.status.label,
                      getAssetStatusTone(
                          asset.status.value,
                          asset.blocking_work_orders_count,
                      ),
                      assignedJobsForAsset.map((aj) => aj.job),
                  );

            resourceRows.push({
                id: `asset-${asset.id}`,
                code: asset.code,
                name: asset.name,
                statusLabel: isToday ? assetStatus.label : null,
                statusTone: assetStatus.tone,
                jobAssignments: assignedJobsForAsset,
                hasConflict,
            });
        }

        // Add Personnel Rows
        if (category === 'all' || category === 'personnel') {
            for (const user of users) {
                const assignedJobsForUser: Array<{
                    job: DispatchJobViewModel;
                    startCol: number;
                    colSpan: number;
                }> = [];

                for (const job of jobs) {
                    const assigned = job.personnel_assignments.some(
                        (p) => p.user_id === user.id,
                    );

                    if (assigned) {
                        const span = calculateTimeSpan(
                            job.scheduled_start,
                            job.scheduled_end,
                            selectedDate,
                            startHour,
                            endHour,
                            totalSlots,
                        );

                        if (span !== null) {
                            assignedJobsForUser.push({ job, ...span });
                        }
                    }
                }

                const userConflicts = derivedConflicts.filter(
                    (c) =>
                        isAbout(c, user.name) ||
                        assignedJobsForUser.some((uj) => uj.job.id === c.jobId),
                );
                const hasConflict = userConflicts.length > 0;

                if (conflictsOnly && !hasConflict) {
                    continue;
                }

                if (
                    assignedJobsForUser.length > 0 ||
                    category === 'personnel'
                ) {
                    const userStatus = getScheduleAwareStatus(
                        user.is_active ? 'Active' : 'Inactive',
                        user.is_active ? 'success' : 'error',
                        assignedJobsForUser.map((uj) => uj.job),
                    );

                    resourceRows.push({
                        id: `user-${user.id}`,
                        code: user.role_label ?? 'Personnel',
                        name: user.name,
                        statusLabel: isToday ? userStatus.label : null,
                        statusTone: userStatus.tone,
                        jobAssignments: assignedJobsForUser,
                        hasConflict,
                    });
                }
            }
        }

        return resourceRows;
    }, [
        assets,
        users,
        jobs,
        category,
        conflictsOnly,
        derivedConflicts,
        selectedDate,
        startHour,
        endHour,
        totalSlots,
    ]);

    const minWidthRem = Math.max(64, 16 + totalSlots * 4.5);
    const now = new Date();
    const nowHour = selectedDate === localDateKey(now) ? now.getHours() : null;
    const scrollRef = useRef<HTMLDivElement>(null);
    const hasRows = rows.length > 0;

    // Today's board opens with the current hour in view.
    useEffect(() => {
        const region = scrollRef.current;
        const cell = region?.querySelector('[aria-current="time"]');

        if (!region || !cell) {
            return;
        }

        const cellBox = cell.getBoundingClientRect();
        const offset =
            cellBox.left -
            region.getBoundingClientRect().left +
            region.scrollLeft;

        // The unit names stay on the left, so centre in the room beside them.
        const names =
            region.querySelector('[data-board-names]')?.getBoundingClientRect()
                .width ?? 0;

        region.scrollLeft =
            offset - (region.clientWidth + names - cellBox.width) / 2;
    }, [selectedDate, hasRows]);

    return (
        <Panel className="overflow-hidden">
            {isExpanded && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-brand-soft/40 px-4 py-2 text-xs text-brand-strong">
                    <div className="flex items-center gap-2">
                        <Clock
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span>
                            Showing {label}, because a dispatch runs outside
                            07:00 – 18:00.
                        </span>
                    </div>
                </div>
            )}
            <div
                ref={scrollRef}
                className="workspace-scroll-region"
                role="region"
                aria-label={`Daily schedule for ${label}`}
                tabIndex={0}
            >
                <div
                    className="[--board-label:16rem] max-sm:[--board-label:9rem]"
                    style={{ minWidth: `${minWidthRem}rem` }}
                >
                    {/* Header */}
                    <div className="grid grid-cols-[var(--board-label)_minmax(0,1fr)] border-b border-line bg-surface-subtle text-xs font-semibold">
                        <div
                            data-board-names
                            className="sticky left-0 z-20 border-r border-line bg-surface-subtle px-4 py-3 text-ink"
                        >
                            Unit or person
                        </div>
                        <div
                            className="grid divide-x divide-line"
                            style={{
                                gridTemplateColumns: `repeat(${totalSlots}, minmax(4.5rem, 1fr))`,
                            }}
                        >
                            {hours.map((h) => (
                                <div
                                    key={h}
                                    aria-current={
                                        h === nowHour ? 'time' : undefined
                                    }
                                    className={cn(
                                        'px-2 py-3 text-center tabular-nums',
                                        h === nowHour
                                            ? 'bg-ink font-bold text-surface'
                                            : 'text-ink-soft',
                                    )}
                                >
                                    {formatHourLabel(h)}
                                    {h === nowHour && (
                                        <span className="block">
                                            Now {clockTime(now)}
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Rows */}
                    {rows.length === 0 ? (
                        <EmptyState
                            compact
                            icon={SearchX}
                            title="No units or people to show"
                            message={
                                conflictsOnly
                                    ? 'Nothing here has a problem to fix.'
                                    : 'Units and booked crew appear here.'
                            }
                        />
                    ) : (
                        <div className="divide-y divide-line">
                            {rows.map((row) => (
                                <div
                                    key={row.id}
                                    data-board-row={row.id}
                                    className="grid grid-cols-[var(--board-label)_minmax(0,1fr)] items-stretch hover:bg-surface-subtle/50"
                                >
                                    <div className="sticky left-0 z-20 flex items-center justify-between border-r border-line bg-surface px-4 py-3 max-sm:flex-col max-sm:items-start max-sm:justify-center max-sm:gap-1 max-sm:px-3">
                                        <div className="min-w-0 flex-1 pr-2 max-sm:w-full max-sm:flex-none max-sm:pr-0">
                                            <div className="flex items-center gap-1.5">
                                                <p className="truncate text-xs font-semibold text-ink">
                                                    {row.name}
                                                </p>
                                                {row.hasConflict && (
                                                    <AlertTriangle
                                                        className="h-3.5 w-3.5 shrink-0 text-danger"
                                                        aria-label="Has a problem to fix"
                                                    />
                                                )}
                                            </div>
                                            <p className="mt-0.5 text-xs text-ink-soft">
                                                {row.code}
                                            </p>
                                        </div>
                                        {row.statusLabel !== null && (
                                            <span
                                                className={cn(
                                                    'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tracking-wide transition-colors',
                                                    row.statusTone ===
                                                        'success' &&
                                                        'border border-success/25 bg-success-soft text-success-strong',
                                                    row.statusTone ===
                                                        'brand' &&
                                                        'border border-brand-strong/25 bg-brand-soft text-brand-strong',
                                                    row.statusTone === 'info' &&
                                                        'border border-info/25 bg-info-soft text-info-strong',
                                                    row.statusTone ===
                                                        'warning' &&
                                                        'border border-warning/30 bg-warning-soft text-warning-strong',
                                                    row.statusTone ===
                                                        'error' &&
                                                        'border border-danger/25 bg-danger-soft text-danger',
                                                    row.statusTone ===
                                                        'neutral' &&
                                                        'border border-line-strong bg-surface-subtle text-ink-soft',
                                                )}
                                            >
                                                {row.statusLabel}
                                            </span>
                                        )}
                                    </div>

                                    <div
                                        className="relative grid divide-x divide-line bg-canvas/30 p-1"
                                        style={{
                                            gridTemplateColumns: `repeat(${totalSlots}, minmax(4.5rem, 1fr))`,
                                        }}
                                    >
                                        {row.jobAssignments.map(
                                            ({ job, startCol, colSpan }) => {
                                                const hasOpenSos =
                                                    sosJobIds.has(job.id);
                                                const isFilteredOut =
                                                    matchingJobIds !== null &&
                                                    !matchingJobIds.has(job.id);
                                                const hasDeclined =
                                                    declinedNames(job) !== null;
                                                const late = lateReason(job);
                                                const unsent = notSentTag(job);
                                                const hasJobConflict =
                                                    hasOpenSos ||
                                                    hasDeclined ||
                                                    currentDelay(job) !==
                                                        null ||
                                                    derivedConflicts.some(
                                                        (conflict) =>
                                                            conflict.jobId ===
                                                                job.id &&
                                                            conflict.type !==
                                                                'unassigned',
                                                    ) ||
                                                    job.priority.value ===
                                                        'emergency';
                                                const dayJobClass =
                                                    isFilteredOut
                                                        ? 'border-dashed border-line-strong bg-surface text-muted'
                                                        : hasJobConflict
                                                          ? 'border-danger/60 bg-danger-soft text-danger-strong ring-1 ring-danger/20'
                                                          : late !== null ||
                                                              job.priority
                                                                  .value ===
                                                                  'priority'
                                                            ? 'border-warning/60 bg-warning-soft text-warning-strong'
                                                            : job.status
                                                                    .value ===
                                                                'completed'
                                                              ? 'border-success/30 bg-success-soft/30 text-ink'
                                                              : [
                                                                      'working',
                                                                      'active',
                                                                      'en_route',
                                                                      'dispatched',
                                                                  ].includes(
                                                                      job.status
                                                                          .value,
                                                                  )
                                                                ? 'border-brand-strong bg-brand-soft text-brand-strong'
                                                                : 'border-line bg-surface text-ink hover:border-brand-strong hover:bg-surface-subtle';

                                                return (
                                                    <button
                                                        key={`${row.id}-job-${job.id}`}
                                                        type="button"
                                                        onClick={() =>
                                                            onSelectJob(job.id)
                                                        }
                                                        style={{
                                                            gridColumnStart:
                                                                startCol,
                                                            gridColumnEnd: `span ${colSpan}`,
                                                        }}
                                                        className={cn(
                                                            'z-10 flex flex-col items-start justify-center rounded-lg border px-2 py-1.5 text-left shadow-xs transition-all hover:scale-[1.01] hover:shadow-md',
                                                            dayJobClass,
                                                        )}
                                                        title={`${job.reference}: ${job.title} (${job.client}) · ${[late && `Late: ${late}`, missingTag(job), unsent, job.status.label].filter(Boolean).join(' · ')}${isFilteredOut ? ' · does not match the filter' : ''}`}
                                                    >
                                                        {/* Narrower than a long bar, so it can slide along it to stay in view. */}
                                                        <span
                                                            data-bar-label
                                                            className="sticky left-[calc(var(--board-label)+0.5rem)] block w-fit max-w-[min(100%,12rem)] sm:max-w-[min(100%,18rem)]"
                                                        >
                                                            <div className="flex flex-wrap items-center justify-between gap-x-1">
                                                                <span className="text-xs font-bold tracking-tight break-words">
                                                                    {
                                                                        job.reference
                                                                    }
                                                                </span>
                                                                {hasOpenSos ? (
                                                                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-danger-strong">
                                                                        <Siren
                                                                            className="size-3"
                                                                            aria-hidden="true"
                                                                        />
                                                                        SOS
                                                                        active
                                                                    </span>
                                                                ) : hasDeclined ? (
                                                                    <span className="shrink-0 text-xs font-bold">
                                                                        Crew
                                                                        declined
                                                                    </span>
                                                                ) : currentDelay(
                                                                      job,
                                                                  ) !== null ? (
                                                                    <span className="shrink-0 text-xs font-bold">
                                                                        Delayed
                                                                    </span>
                                                                ) : late !==
                                                                  null ? (
                                                                    <span className="shrink-0 text-xs font-bold">
                                                                        {unsent
                                                                            ? `Late · ${unsent}`
                                                                            : 'Late'}
                                                                    </span>
                                                                ) : hasJobConflict ? (
                                                                    <AlertTriangle
                                                                        className="h-3 w-3 shrink-0 text-danger"
                                                                        aria-hidden="true"
                                                                    />
                                                                ) : missingTag(
                                                                      job,
                                                                  ) !== null ? (
                                                                    <span className="text-xs font-bold">
                                                                        {missingTag(
                                                                            job,
                                                                        )}
                                                                    </span>
                                                                ) : unsent ? (
                                                                    <span className="shrink-0 text-xs font-bold">
                                                                        {unsent}
                                                                    </span>
                                                                ) : (
                                                                    <CanonicalStatusBadge
                                                                        status={
                                                                            job.status
                                                                        }
                                                                    />
                                                                )}
                                                            </div>
                                                            <p className="truncate text-xs leading-tight font-medium">
                                                                {job.title}
                                                            </p>
                                                            {late !== null && (
                                                                <p className="text-xs leading-tight break-words">
                                                                    {late}
                                                                </p>
                                                            )}
                                                        </span>
                                                    </button>
                                                );
                                            },
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </Panel>
    );
}
