import { Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/ui';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import { ScheduleBoardTable } from '@/components/workspace/live-dispatch/schedule-board-table';
import type { DispatchJobViewModel } from '@/types/workspace';
import type { DispatchDeskMode, DispatchDeskProps } from '../types';

/** Resource coverage, or the day board. Week and Month have their own boards. */
export function ScheduleSurface({
    mode,
    jobs,
    matchingJobIds,
    assets,
    users,
    conflicts,
    date,
    resourceCoverage,
    onSelectJob,
}: {
    mode: DispatchDeskMode;
    jobs: DispatchJobViewModel[];
    matchingJobIds: ReadonlySet<number> | null;
    assets: DispatchDeskProps['assets'];
    users: DispatchDeskProps['users'];
    conflicts: DerivedConflict[];
    date: string;
    resourceCoverage?: ReactNode;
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
                        title="Resource coverage is not available"
                        message="Open Dispatch again to load it. If it stays missing, ask an administrator to check your access."
                    />
                )}
            </>
        );
    }

    return (
        <div className="space-y-3 border-b border-line bg-canvas p-4 lg:p-6">
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
                <ScheduleBoardTable
                    jobs={jobs}
                    matchingJobIds={matchingJobIds}
                    assets={safeAssets}
                    users={safeUsers}
                    derivedConflicts={conflicts}
                    category="all"
                    conflictsOnly={false}
                    selectedDate={date}
                    onSelectJob={onSelectJob}
                />
            </div>
        </div>
    );
}
