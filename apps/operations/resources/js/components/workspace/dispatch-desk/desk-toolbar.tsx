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

const MODES: Array<[DispatchDeskMode, string]> = [
    ['list', 'List'],
    ['calendar', 'Calendar'],
    ['resources', 'Resource coverage'],
];

const SEGMENT =
    'h-7 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-brand-strong/40 focus-visible:outline-hidden';
const SEGMENT_ON =
    'border border-line/50 bg-surface font-semibold text-ink shadow-2xs';
const SEGMENT_OFF = 'text-ink-soft hover:bg-surface/60 hover:text-ink';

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
                'relative inline-flex h-9 min-w-[10.5rem] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-3 text-xs font-semibold text-ink focus-within:ring-2 focus-within:ring-brand-strong hover:bg-surface-subtle',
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
            className="flex items-center gap-1"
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
    // Calendar and coverage need the width of a desktop screen.
    return (
        <div className="hidden items-center gap-2 lg:flex">
            {mode === 'calendar' && (
                <div
                    className="flex items-center gap-0.5 rounded-lg border border-line/80 bg-surface-subtle p-0.5"
                    role="group"
                    aria-label="Schedule period"
                >
                    {(['day', 'week', 'month'] as DispatchDeskPeriod[]).map(
                        (value) => (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={period === value}
                                onClick={() => onPeriod(value)}
                                className={cn(
                                    SEGMENT,
                                    'capitalize',
                                    period === value ? SEGMENT_ON : SEGMENT_OFF,
                                )}
                            >
                                {value}
                            </button>
                        ),
                    )}
                </div>
            )}
            <div
                className="flex items-center gap-0.5 rounded-lg border border-line/80 bg-surface-subtle p-0.5"
                role="group"
                aria-label="Schedule display"
            >
                {MODES.map(([value, label]) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={mode === value}
                        onClick={() => onMode(value)}
                        className={cn(
                            SEGMENT,
                            mode === value ? SEGMENT_ON : SEGMENT_OFF,
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>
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
            className="gap-y-2 px-4 sm:px-5 lg:px-7"
        >
            {!isCoverage && (
                <>
                    <label className="relative w-full sm:w-64">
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
                            className="h-9 w-full rounded-md border border-line bg-surface pr-3 pl-8.5 text-xs text-ink transition-colors placeholder:text-ink-soft focus-visible:border-brand-strong focus-visible:ring-2 focus-visible:ring-brand-strong/30 focus-visible:outline-hidden"
                        />
                    </label>
                    {isSchedule && (
                        <DeskDateControl
                            date={date}
                            period={mode === 'list' ? 'day' : period}
                            onDate={onDate}
                        />
                    )}
                    <label>
                        <span className="sr-only">Filter by source</span>
                        <select
                            value={filters.source}
                            onChange={(event) =>
                                onSource(
                                    event.target.value as DispatchSourceFilter,
                                )
                            }
                            className="h-9 rounded-md border border-line bg-surface px-2.5 text-xs text-ink transition-colors focus-visible:border-brand-strong focus-visible:ring-2 focus-visible:ring-brand-strong/30 focus-visible:outline-hidden"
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
                            variant={
                                filters.attentionOnly ? 'primary' : 'secondary'
                            }
                            aria-pressed={filters.attentionOnly}
                            onClick={() => onAttention(!filters.attentionOnly)}
                            className="h-9 gap-1.5 text-xs font-medium"
                        >
                            <AlertTriangle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            {`Needs attention${scope} (${attentionCount})`}
                        </Button>
                    )}
                    {isSchedule && assignmentCount > 0 && (
                        <Button
                            size="sm"
                            variant={
                                filters.needsAssignmentOnly
                                    ? 'primary'
                                    : 'secondary'
                            }
                            aria-pressed={filters.needsAssignmentOnly}
                            onClick={() =>
                                onNeedsAssignment(!filters.needsAssignmentOnly)
                            }
                            className="h-9 gap-1.5 text-xs font-medium"
                        >
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            {`Needs assignment${scope} (${assignmentCount})`}
                        </Button>
                    )}
                    {hasActiveFilters(view, filters) && (
                        <Button
                            size="sm"
                            variant="quiet"
                            onClick={onReset}
                            className="h-9 text-xs font-medium"
                        >
                            Clear filters
                        </Button>
                    )}
                </>
            )}
            <div className="ml-auto flex items-center gap-3">
                {refreshing && (
                    <span
                        className="inline-flex items-center gap-1 text-xs text-info-strong"
                        role="status"
                    >
                        <RefreshCw
                            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                        />
                        Refreshing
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
