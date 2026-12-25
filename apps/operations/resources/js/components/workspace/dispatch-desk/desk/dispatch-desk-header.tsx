import { Plus, X } from 'lucide-react';
import { Button, SegmentedTabs } from '@/components/ui';
import { cn } from '@/lib/utils';
import { ScheduleDisplay } from '../desk-toolbar';
import { EXECUTION_STATUSES } from '../dispatch-desk-helpers';
import { VIEW_ITEMS } from './desk-view-items';
import type { DispatchDeskViewState } from './use-dispatch-desk';

export function DispatchDeskHeader({ desk }: { desk: DispatchDeskViewState }) {
    // Split out of DispatchDesk, which React Compiler cannot compile (useDispatchDesk has value blocks inside try), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        initialJobs,
        deskCounts,
        canCreate,
        headerCreateHandled,
        incomingCount,
        state,
        setMode,
        setPeriod,
        mode,
        search,
        changeDesk,
        switchView,
        toggleIntake,
        isSchedule,
    } = desk;

    return (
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
                                  ? (search.page?.desk_counts?.in_progress ??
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
                        onPeriod={(value) => changeDesk(() => setPeriod(value))}
                    />
                )}
                {!headerCreateHandled && (canCreate || incomingCount > 0) && (
                    <Button
                        id="new-dispatch-trigger"
                        variant={
                            state.view === 'incoming' ? 'secondary' : 'primary'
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
                            <Plus className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span className="sr-only sm:not-sr-only">
                            {state.view === 'incoming'
                                ? 'Back to schedule'
                                : 'New dispatch'}
                        </span>
                        {incomingCount > 0 && state.view !== 'incoming' && (
                            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-ink/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                                {incomingCount}
                            </span>
                        )}
                    </Button>
                )}
            </div>
        </div>
    );
}
