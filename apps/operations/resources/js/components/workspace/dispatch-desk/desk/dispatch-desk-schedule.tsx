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
        setDate,
        mode,
        search,
        conflicts,
        filteredJobs,
        panelOpen,
        changeDesk,
        selectJob,
        isSchedule,
        isBoard,
        review,
    } = desk;

    return (
        <>
            {isSchedule && mode !== 'list' && !isBoard && (
                <>
                    {mode === 'calendar' &&
                        search.page &&
                        search.page.last_page > 1 && (
                            <p
                                className="mb-3 rounded-xl border border-warning/40 bg-warning-soft px-5 py-3 text-sm text-warning-strong"
                                role="status"
                            >
                                Calendar shows page {search.page.current_page}{' '}
                                of {search.page.last_page} for this period.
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
        </>
    );
}
