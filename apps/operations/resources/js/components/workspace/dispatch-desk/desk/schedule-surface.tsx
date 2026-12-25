import { Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/ui';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch-workspace';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import { ScheduleBoardMonthView } from '@/components/workspace/schedule-board-month-view';
import { ScheduleBoardWeekView } from '@/components/workspace/schedule-board-week-view';
import type { DispatchJobViewModel } from '@/types/workspace';
import type {
    DispatchDeskMode,
    DispatchDeskPeriod,
    DispatchDeskProps,
} from '../types';

export function ScheduleSurface({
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
