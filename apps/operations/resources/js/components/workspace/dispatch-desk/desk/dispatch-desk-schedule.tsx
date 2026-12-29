import { cn } from '@/lib/utils';
import { ScheduleSurface } from './schedule-surface';
import type { DispatchDeskViewState } from './use-dispatch-desk';

export function DispatchDeskSchedule({
    desk,
}: {
    desk: DispatchDeskViewState;
}) {
    // Split out of DispatchDesk, which React Compiler cannot compile (useDispatchDesk has value blocks inside try), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        assets,
        users,
        resourceCoverage,
        state,
        mode,
        conflicts,
        boardJobs,
        matchingJobIds,
        boardNote,
        panelOpen,
        selectJob,
        isSchedule,
        isBoard,
        hideForReview,
        review,
    } = desk;

    return (
        <>
            {isSchedule && mode !== 'list' && !isBoard && (
                <>
                    {boardNote && (
                        <p
                            className="mb-3 rounded-xl border border-info bg-info-soft px-5 py-3 text-sm text-ink"
                            role="status"
                        >
                            {boardNote}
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
                        <div className={cn('min-w-0', hideForReview)}>
                            <ScheduleSurface
                                mode={mode}
                                jobs={boardJobs}
                                matchingJobIds={matchingJobIds}
                                assets={assets}
                                users={users.filter(
                                    (user) =>
                                        user.role === 'driver' ||
                                        user.role === 'crane_operator',
                                )}
                                conflicts={conflicts}
                                date={state.date}
                                resourceCoverage={resourceCoverage}
                                onSelectJob={selectJob}
                            />
                        </div>
                        {mode === 'calendar' && panelOpen && (
                            <div className="min-w-0">{review}</div>
                        )}
                    </div>
                </>
            )}
        </>
    );
}
