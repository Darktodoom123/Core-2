import { AlertTriangle, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui';
import { ScheduleBoardMonthView } from '@/components/workspace/schedule-board-month-view';
import { ScheduleBoardWeekView } from '@/components/workspace/schedule-board-week-view';
import { localDateKey, shiftLocalDate } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { BoardCategory, BoardPeriod } from './live-dispatch-helpers';
import { ScheduleBoardTable } from './schedule-board-table';
import {
    formatBoardDate,
    formatBoardMonth,
    formatBoardWeek,
} from './schedule-board-time';
import type { LiveDispatchWorkspaceState } from './use-live-dispatch-workspace';

export function LiveDispatchBoardView({
    state,
}: {
    state: LiveDispatchWorkspaceState;
}) {
    const {
        assets,
        users,
        query,
        setQuery,
        setSelectedJobId,
        viewMode,
        setViewMode,
        boardPeriod,
        setBoardPeriod,
        conflictsOnly,
        setConflictsOnly,
        boardCategory,
        setBoardCategory,
        selectedBoardDate,
        setSelectedBoardDate,
        scheduleBoardUsers,
        derivedConflicts,
        filteredJobs,
        boardJobs,
    } = state;

    return (
        <>
            {/* VIEW MODE: BOARD */}
            {viewMode === 'board' && (
                <section
                    className="min-w-0 p-4 md:p-6"
                    aria-label="Schedule board section"
                >
                    <div className="mb-4 flex flex-col items-start gap-3 border-b border-line pb-4 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                            <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                {boardPeriod === 'day'
                                    ? 'Day view'
                                    : boardPeriod === 'week'
                                      ? 'Week view'
                                      : 'Month view'}
                            </p>
                            <h2 className="mt-1 text-lg font-semibold tracking-[-0.02em] text-ink">
                                {boardPeriod === 'day'
                                    ? formatBoardDate(selectedBoardDate)
                                    : boardPeriod === 'week'
                                      ? formatBoardWeek(selectedBoardDate)
                                      : formatBoardMonth(selectedBoardDate)}
                            </h2>
                            <p
                                className="mt-1 text-xs text-ink-soft"
                                role="status"
                            >
                                {boardPeriod === 'day' ? (
                                    <>
                                        {boardJobs.length} scheduled job
                                        {boardJobs.length === 1 ? '' : 's'}
                                    </>
                                ) : (
                                    `Use the ${boardPeriod} planning view to review scheduled work`
                                )}
                            </p>
                        </div>
                        {boardPeriod === 'day' && (
                            <div
                                className="flex min-h-11 flex-wrap items-center gap-1"
                                role="group"
                                aria-label="Schedule board day navigation"
                            >
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label="Show previous day"
                                    onClick={() =>
                                        setSelectedBoardDate(
                                            shiftLocalDate(
                                                selectedBoardDate,
                                                -1,
                                            ),
                                        )
                                    }
                                >
                                    <ChevronLeft
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                    Previous day
                                </Button>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label="Show today"
                                    onClick={() =>
                                        setSelectedBoardDate(
                                            localDateKey(new Date()),
                                        )
                                    }
                                >
                                    Today
                                </Button>
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    aria-label="Show next day"
                                    onClick={() =>
                                        setSelectedBoardDate(
                                            shiftLocalDate(
                                                selectedBoardDate,
                                                1,
                                            ),
                                        )
                                    }
                                >
                                    Next day
                                    <ChevronRight
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                </Button>
                            </div>
                        )}
                    </div>
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                        <div
                            className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1"
                            role="group"
                            aria-label="Schedule board period"
                        >
                            {(['day', 'week', 'month'] as BoardPeriod[]).map(
                                (period) => (
                                    <button
                                        key={period}
                                        type="button"
                                        aria-pressed={boardPeriod === period}
                                        onClick={() => setBoardPeriod(period)}
                                        className={cn(
                                            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors',
                                            boardPeriod === period
                                                ? 'bg-brand-soft font-semibold text-brand-strong'
                                                : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                        )}
                                    >
                                        {period}
                                    </button>
                                ),
                            )}
                        </div>
                    </div>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <label className="relative block">
                                <span className="sr-only">Filter board</span>
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(event) =>
                                        setQuery(event.target.value)
                                    }
                                    placeholder="Filter jobs or resources"
                                    className="h-11 w-full max-w-full rounded-lg border border-line-strong bg-surface pr-3 pl-9 text-xs placeholder:text-ink-soft sm:w-64"
                                />
                            </label>

                            <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-surface p-1">
                                {(
                                    [
                                        'all',
                                        'cranes',
                                        'trucks',
                                        'equipment',
                                        'personnel',
                                    ] as BoardCategory[]
                                ).map((cat) => (
                                    <button
                                        key={cat}
                                        type="button"
                                        onClick={() => setBoardCategory(cat)}
                                        className={cn(
                                            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors',
                                            boardCategory === cat
                                                ? 'bg-brand-soft font-semibold text-brand-strong'
                                                : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                        )}
                                    >
                                        {cat}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
                            <Button
                                size="sm"
                                variant={
                                    conflictsOnly ? 'primary' : 'secondary'
                                }
                                onClick={() =>
                                    setConflictsOnly((prev) => !prev)
                                }
                                aria-pressed={conflictsOnly}
                            >
                                <AlertTriangle
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                                Conflicts only
                            </Button>
                        </div>
                    </div>

                    {boardPeriod === 'day' ? (
                        <ScheduleBoardTable
                            jobs={boardJobs}
                            assets={assets}
                            users={scheduleBoardUsers}
                            derivedConflicts={derivedConflicts}
                            category={boardCategory}
                            conflictsOnly={conflictsOnly}
                            selectedDate={selectedBoardDate}
                            onSelectJob={(id) => {
                                setSelectedJobId(id);
                                setViewMode('list');
                            }}
                        />
                    ) : boardPeriod === 'week' ? (
                        <ScheduleBoardWeekView
                            jobs={filteredJobs}
                            assets={assets}
                            users={scheduleBoardUsers}
                            derivedConflicts={derivedConflicts}
                            category={boardCategory}
                            conflictsOnly={conflictsOnly}
                            selectedDate={selectedBoardDate}
                            onSelectDate={setSelectedBoardDate}
                            onSelectJob={(id) => {
                                setSelectedJobId(id);
                                setViewMode('list');
                            }}
                        />
                    ) : (
                        <ScheduleBoardMonthView
                            jobs={filteredJobs}
                            assets={assets}
                            users={users}
                            derivedConflicts={derivedConflicts}
                            category={boardCategory}
                            conflictsOnly={conflictsOnly}
                            selectedDate={selectedBoardDate}
                            onSelectDate={setSelectedBoardDate}
                            onSelectJob={(id) => {
                                setSelectedJobId(id);
                                setViewMode('list');
                            }}
                        />
                    )}
                </section>
            )}
        </>
    );
}
