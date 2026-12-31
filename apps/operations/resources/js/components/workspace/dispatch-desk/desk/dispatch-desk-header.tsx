import { Plus } from 'lucide-react';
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
        switchView,
        leaveCardForDisplay,
        openBookingForm,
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
            <nav
                aria-label="Dispatch work views"
                className="min-w-0 max-sm:w-full"
            >
                <SegmentedTabs
                    label="Dispatch work views"
                    role="group"
                    // All four tabs fit a phone, so none is cut off the edge.
                    className="max-sm:w-full max-sm:flex-wrap max-sm:[&>button]:flex-1 max-sm:[&>button]:gap-1 max-sm:[&>button]:px-1.5 max-sm:[&>button]:text-[13px]"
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
            <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                {isSchedule && (
                    <ScheduleDisplay
                        mode={mode}
                        period={state.period}
                        onMode={(value) => {
                            leaveCardForDisplay();
                            setMode(value);
                        }}
                        onPeriod={(value) => setPeriod(value)}
                    />
                )}
                {!headerCreateHandled && canCreate && (
                    <Button
                        id="new-dispatch-trigger"
                        variant={
                            state.view === 'incoming' ? 'secondary' : 'primary'
                        }
                        size="sm"
                        onClick={openBookingForm}
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New dispatch
                    </Button>
                )}
            </div>
        </div>
    );
}
