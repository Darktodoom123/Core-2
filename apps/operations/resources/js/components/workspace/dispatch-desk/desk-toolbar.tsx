import {
    AlertTriangle,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    RefreshCw,
    Search,
    Users,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { FilterBar } from '@/components/ui/surface';
import {
    isValidLocalDateKey,
    localDateKey,
    shiftLocalDate,
    shiftLocalMonth,
} from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import { formatDeskDate } from './dispatch-desk-helpers';
import type {
    DispatchDeskMode,
    DispatchDeskPeriod,
    DispatchDeskView,
    DispatchSourceFilter,
} from './types';

const SOURCE_FILTERS: Array<{ value: DispatchSourceFilter; label: string }> = [
    { value: 'all', label: 'All sources' },
    { value: 'service_request', label: 'Service request' },
    { value: 'rental_reservation', label: 'Rental delivery' },
    { value: 'manual', label: 'Manual intake' },
];

const SEGMENT =
    'h-7 rounded-[7px] px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
const SEGMENT_ON =
    'border border-line bg-surface font-semibold text-ink shadow-(--shadow-seg-active)';
const SEGMENT_OFF = 'border border-transparent text-ink-soft hover:text-ink';

export interface DeskFilterState {
    query: string;
    source: DispatchSourceFilter;
    attentionOnly: boolean;
    needsAssignmentOnly: boolean;
}

/** Whether any filter that applies to this view is narrowing the results. */
export function hasActiveFilters(
    view: DispatchDeskView,
    filters: DeskFilterState,
): boolean {
    return (
        filters.query.trim() !== '' ||
        filters.source !== 'all' ||
        (filters.attentionOnly && view !== 'history') ||
        (filters.needsAssignmentOnly && view === 'schedule')
    );
}

function shiftDate(
    date: string,
    period: DispatchDeskPeriod,
    direction: 1 | -1,
): string {
    if (period === 'month') {
        return shiftLocalMonth(date, direction);
    }

    return shiftLocalDate(date, period === 'week' ? direction * 7 : direction);
}

/**
 * D7: a date in words ("Today, Wed 7 Oct"). The native date input sits over
 * the words: invisible until focused, then shown so typed digits are visible.
 */
export function DateWordsInput({
    value,
    label,
    onChange,
    className,
}: {
    value: string;
    /** The input's accessible name. */
    label: string;
    onChange: (value: string) => void;
    className?: string;
}) {
    return (
        <label
            className={cn(
                'relative inline-flex h-9 min-w-[9.5rem] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-semibold whitespace-nowrap text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring hover:bg-surface-subtle',
                className,
            )}
        >
            <CalendarDays
                className="h-3.5 w-3.5 text-ink-soft"
                aria-hidden="true"
            />
            <span aria-hidden="true">{formatDeskDate(value)}</span>
            <input
                type="date"
                aria-label={label}
                value={value}
                onChange={(event) => {
                    if (isValidLocalDateKey(event.target.value)) {
                        onChange(event.target.value);
                    }
                }}
                onClick={(event) => {
                    try {
                        event.currentTarget.showPicker?.();
                    } catch {
                        // Typing the date still works without the picker.
                    }
                }}
                className="absolute inset-0 h-full w-full cursor-pointer rounded-md bg-surface px-2 text-xs text-ink opacity-0 focus:opacity-100"
            />
        </label>
    );
}

/** The selected day with previous and next, and a way back to today. */
function DeskDateControl({
    date,
    period,
    onDate,
}: {
    date: string;
    period: DispatchDeskPeriod;
    onDate: (value: string) => void;
}) {
    const today = localDateKey(new Date());

    return (
        <div
            role="group"
            aria-label="Schedule date"
            className="flex shrink-0 items-center gap-1"
        >
            <Button
                size="iconSm"
                variant="secondary"
                aria-label={`Previous ${period}`}
                onClick={() => onDate(shiftDate(date, period, -1))}
            >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <DateWordsInput
                value={date}
                label="Selected schedule date"
                onChange={onDate}
            />
            <Button
                size="iconSm"
                variant="secondary"
                aria-label={`Next ${period}`}
                onClick={() => onDate(shiftDate(date, period, 1))}
            >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {date !== today && (
                <Button
                    size="sm"
                    variant="quiet"
                    className="h-9 text-xs font-medium"
                    onClick={() => onDate(today)}
                >
                    Today
                </Button>
            )}
        </div>
    );
}

type DisplayChoice = 'list' | DispatchDeskPeriod;

const DISPLAY_CHOICES: Array<[DisplayChoice, string]> = [
    ['list', 'List'],
    ['day', 'Day'],
    ['week', 'Week'],
    ['month', 'Month'],
];

/** Which of List, Day, Week and Month is showing; none while coverage is open. */
export function displayChoice(
    mode: DispatchDeskMode,
    period: DispatchDeskPeriod,
): DisplayChoice | null {
    if (mode === 'list') {
        return 'list';
    }

    return mode === 'calendar' ? period : null;
}

/**
 * List, Day, Week and Month in one control (v2). Day, Week and Month are the
 * calendar at that period. Resource coverage is opened from Assign.
 */
function ScheduleDisplay({
    mode,
    period,
    onMode,
    onPeriod,
}: {
    mode: DispatchDeskMode;
    period: DispatchDeskPeriod;
    onMode: (value: DispatchDeskMode) => void;
    onPeriod: (value: DispatchDeskPeriod) => void;
}) {
    const current = displayChoice(mode, period);

    // The calendar needs the width of a desktop screen.
    return (
        <div
            className="hidden items-center gap-0.5 rounded-[10px] bg-surface-inset p-1 lg:flex"
            role="group"
            aria-label="Schedule display"
        >
            {DISPLAY_CHOICES.map(([value, label]) => (
                <button
                    key={value}
                    type="button"
                    aria-pressed={current === value}
                    onClick={() => {
                        if (value === 'list') {
                            onMode('list');

                            return;
                        }

                        onPeriod(value);
                        onMode('calendar');
                    }}
                    className={cn(
                        SEGMENT,
                        current === value ? SEGMENT_ON : SEGMENT_OFF,
                    )}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

export interface DeskToolbarProps {
    view: DispatchDeskView;
    mode: DispatchDeskMode;
    period: DispatchDeskPeriod;
    date: string;
    filters: DeskFilterState;
    attentionCount: number;
    assignmentCount: number;
    completeSearch: boolean;
    refreshing: boolean;
    onQuery: (value: string) => void;
    onSource: (value: DispatchSourceFilter) => void;
    onAttention: (value: boolean) => void;
    onNeedsAssignment: (value: boolean) => void;
    onReset: () => void;
    onDate: (value: string) => void;
    onMode: (value: DispatchDeskMode) => void;
    onPeriod: (value: DispatchDeskPeriod) => void;
}

/** One toolbar for the desk: what to look for, which day, and how to show it. */
export function DeskToolbar({
    view,
    mode,
    period,
    date,
    filters,
    attentionCount,
    assignmentCount,
    completeSearch,
    refreshing,
    onQuery,
    onSource,
    onAttention,
    onNeedsAssignment,
    onReset,
    onDate,
    onMode,
    onPeriod,
}: DeskToolbarProps) {
    const isSchedule = view === 'schedule';
    const isCoverage = isSchedule && mode === 'resources';
    const scope = completeSearch ? '' : ' in loaded results';

    return (
        <FilterBar
            label="Dispatch filters"
            className="gap-x-2 gap-y-2 px-4 sm:px-5 lg:px-7 xl:flex-nowrap"
        >
            {!isCoverage && (
                <>
                    <label className="relative w-full sm:w-44 xl:max-w-56 xl:min-w-36 xl:flex-1">
                        <span className="sr-only">Search dispatches</span>
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            maxLength={200}
                            value={filters.query}
                            onChange={(event) => onQuery(event.target.value)}
                            placeholder="Search job, site, client"
                            className="focus-visible:border-border-focus h-9 w-full rounded-md border border-line bg-surface pr-3 pl-8.5 text-xs text-ink transition-colors placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                    </label>
                    {isSchedule && (
                        <DeskDateControl
                            date={date}
                            period={mode === 'list' ? 'day' : period}
                            onDate={onDate}
                        />
                    )}
                    <label className="shrink-0">
                        <span className="sr-only">Filter by source</span>
                        <select
                            value={filters.source}
                            onChange={(event) =>
                                onSource(
                                    event.target.value as DispatchSourceFilter,
                                )
                            }
                            className="focus-visible:border-border-focus h-9 rounded-md border border-line bg-surface px-2.5 text-xs text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            {SOURCE_FILTERS.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    {view !== 'history' && (
                        <Button
                            size="sm"
                            variant="secondary"
                            aria-pressed={filters.attentionOnly}
                            onClick={() => onAttention(!filters.attentionOnly)}
                            className={cn(
                                'h-9 shrink-0 gap-1.5 text-xs font-semibold whitespace-nowrap',
                                filters.attentionOnly
                                    ? 'border-warning/40 bg-warning-soft text-warning-strong'
                                    : attentionCount > 0
                                      ? 'border-warning/30 bg-warning-soft/70 text-warning-strong hover:bg-warning-soft'
                                      : undefined,
                            )}
                        >
                            <AlertTriangle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            <span>
                                Needs attention
                                {scope && (
                                    <span className="sr-only">{scope}</span>
                                )}
                                <span className="tabular-nums">{` (${attentionCount})`}</span>
                            </span>
                        </Button>
                    )}
                    {isSchedule && assignmentCount > 0 && (
                        <Button
                            size="sm"
                            variant="secondary"
                            aria-pressed={filters.needsAssignmentOnly}
                            onClick={() =>
                                onNeedsAssignment(!filters.needsAssignmentOnly)
                            }
                            className={cn(
                                'h-9 shrink-0 gap-1.5 text-xs font-medium whitespace-nowrap',
                                filters.needsAssignmentOnly &&
                                    'border-ink bg-surface-subtle font-semibold text-ink',
                            )}
                        >
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                                Needs assignment
                                {scope && (
                                    <span className="sr-only">{scope}</span>
                                )}
                                <span className="tabular-nums">{` (${assignmentCount})`}</span>
                            </span>
                        </Button>
                    )}
                    {hasActiveFilters(view, filters) && (
                        <Button
                            size="sm"
                            variant="quiet"
                            onClick={onReset}
                            className="h-9 shrink-0 text-xs font-medium whitespace-nowrap"
                        >
                            Clear filters
                        </Button>
                    )}
                </>
            )}
            <div className="ml-auto flex shrink-0 items-center gap-2">
                {refreshing && (
                    <span
                        className="inline-flex items-center gap-1 text-xs text-info-strong"
                        role="status"
                    >
                        <RefreshCw
                            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Refreshing</span>
                    </span>
                )}
                {isSchedule && (
                    <ScheduleDisplay
                        mode={mode}
                        period={period}
                        onMode={onMode}
                        onPeriod={onPeriod}
                    />
                )}
            </div>
        </FilterBar>
    );
}
