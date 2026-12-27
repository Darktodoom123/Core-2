import { AlertTriangle, Clock, SearchX, Siren } from 'lucide-react';
import { useMemo } from 'react';
import { useSosJobIds } from '@/components/sos/active-sos';
import { EmptyState, Panel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import {
    contradictsReadiness,
    getFleetReadiness,
} from '@/components/workspace/fleet/fleet-readiness';
import { getScheduleAwareStatus } from '@/components/workspace/resource-schedule-status';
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

export function ScheduleBoardTable({
    jobs,
    assets,
    users,
    derivedConflicts,
    category,
    conflictsOnly,
    selectedDate,
    onSelectJob,
}: {
    jobs: DispatchJobViewModel[];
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
            category: 'cranes' | 'trucks' | 'equipment' | 'personnel';
            statusLabel: string;
            statusTone?:
                'success' | 'warning' | 'error' | 'brand' | 'info' | 'neutral';
            jobAssignments: Array<{
                job: DispatchJobViewModel;
                startCol: number;
                colSpan: number;
            }>;
            hasConflict: boolean;
        }> = [];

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
                    c.description.includes(asset.code) ||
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
                category: cat,
                statusLabel: assetStatus.label,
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
                        c.description.includes(user.name) ||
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
                        category: 'personnel',
                        statusLabel: userStatus.label,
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

    return (
        <Panel className="overflow-hidden">
            {isExpanded && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-brand-soft/40 px-4 py-2 text-xs text-brand-strong">
                    <div className="flex items-center gap-2">
                        <Clock
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="font-semibold">
                            Auto-Expanded Schedule:
                        </span>
                        <span>
                            Active operating window {label} (Extended beyond
                            standard 7 AM – 5 PM for early/late operations)
                        </span>
                    </div>
                </div>
            )}
            <div
                className="workspace-scroll-region"
                role="region"
                aria-label={`Daily schedule for ${label}`}
                tabIndex={0}
            >
                <div style={{ minWidth: `${minWidthRem}rem` }}>
                    {/* Header */}
                    <div className="grid grid-cols-[16rem_minmax(0,1fr)] border-b border-line bg-surface-subtle text-xs font-semibold">
                        <div className="border-r border-line px-4 py-3 text-ink">
                            Resource & Status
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
                                    className="px-2 py-3 text-center text-ink-soft"
                                >
                                    {formatHourLabel(h)}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Rows */}
                    {rows.length === 0 ? (
                        <EmptyState
                            compact
                            icon={SearchX}
                            title="No scheduled resources found"
                            message={
                                conflictsOnly
                                    ? 'No resources have active conflict warnings.'
                                    : 'Try adjusting the search query or category filter.'
                            }
                        />
                    ) : (
                        <div className="divide-y divide-line">
                            {rows.map((row) => (
                                <div
                                    key={row.id}
                                    className="grid grid-cols-[16rem_minmax(0,1fr)] items-stretch hover:bg-surface-subtle/50"
                                >
                                    <div className="flex items-center justify-between border-r border-line px-4 py-3">
                                        <div className="min-w-0 flex-1 pr-2">
                                            <div className="flex items-center gap-1.5">
                                                <p className="truncate text-xs font-semibold text-ink">
                                                    {row.name}
                                                </p>
                                                {row.hasConflict && (
                                                    <AlertTriangle
                                                        className="h-3.5 w-3.5 shrink-0 text-danger"
                                                        aria-label="Conflict on resource"
                                                    />
                                                )}
                                            </div>
                                            <p className="mt-0.5 text-[11px] text-ink-soft">
                                                {row.code}
                                            </p>
                                        </div>
                                        <span
                                            className={cn(
                                                'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide transition-colors',
                                                row.statusTone === 'success' &&
                                                    'border border-success/25 bg-success-soft text-success-strong',
                                                row.statusTone === 'brand' &&
                                                    'border border-brand-strong/25 bg-brand-soft text-brand-strong',
                                                row.statusTone === 'info' &&
                                                    'border border-info/25 bg-info-soft text-info-strong',
                                                row.statusTone === 'warning' &&
                                                    'border border-warning/30 bg-warning-soft text-warning-strong',
                                                row.statusTone === 'error' &&
                                                    'border border-danger/25 bg-danger-soft text-danger',
                                                row.statusTone === 'neutral' &&
                                                    'border border-line-strong bg-surface-subtle text-ink-soft',
                                            )}
                                        >
                                            {row.statusLabel}
                                        </span>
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
                                                const hasJobConflict =
                                                    hasOpenSos ||
                                                    row.hasConflict ||
                                                    job.priority.value ===
                                                        'emergency';
                                                const dayJobClass =
                                                    hasJobConflict
                                                        ? 'border-danger/60 bg-danger-soft text-danger-strong ring-1 ring-danger/20'
                                                        : job.priority.value ===
                                                            'priority'
                                                          ? 'border-warning/60 bg-warning-soft text-warning-strong'
                                                          : job.status.value ===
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
                                                            'z-10 flex flex-col justify-center rounded-lg border px-2 py-1.5 text-left shadow-xs transition-all hover:scale-[1.01] hover:shadow-md',
                                                            dayJobClass,
                                                        )}
                                                        title={`${job.reference}: ${job.title} (${job.client})`}
                                                    >
                                                        <div className="flex items-center justify-between gap-1">
                                                            <span className="truncate text-[11px] font-bold tracking-tight">
                                                                {job.reference}
                                                            </span>
                                                            {hasOpenSos ? (
                                                                <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold text-danger-strong">
                                                                    <Siren
                                                                        className="size-3"
                                                                        aria-hidden="true"
                                                                    />
                                                                    Open SOS
                                                                </span>
                                                            ) : hasJobConflict ? (
                                                                <AlertTriangle
                                                                    className="h-3 w-3 shrink-0 text-danger"
                                                                    aria-hidden="true"
                                                                />
                                                            ) : (
                                                                <CanonicalStatusBadge
                                                                    status={
                                                                        job.status
                                                                    }
                                                                />
                                                            )}
                                                        </div>
                                                        <p className="truncate text-[10px] leading-tight font-medium">
                                                            {job.title}
                                                        </p>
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
