import {
    AlertTriangle,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    RefreshCw,
    Search,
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
import { formatDeskDate, formatDeskPeriod } from './dispatch-desk-helpers';
import type {
    DispatchDeskMode,
    DispatchDeskPeriod,
    DispatchDeskView,
    DispatchHistoryOutcome,
    DispatchProgressStage,
    DispatchSourceFilter,
} from './types';

/** v3 M02 view switch: 60 × 32 segments, 13 px label (700 selected, 500 rest). */
const SEGMENT =
    'h-8 w-[60px] rounded-lg text-[13px] transition-colors max-lg:h-11 max-sm:flex-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';
const SEGMENT_ON = 'bg-surface font-bold text-ink shadow-(--shadow-seg-active)';
const SEGMENT_OFF = 'font-medium text-ink-soft hover:text-ink';

export interface DeskFilterState {
    query: string;
    source: DispatchSourceFilter;
    attentionOnly: boolean;
    delayedOnly?: boolean;
    stage?: DispatchProgressStage | null;
    outcome?: DispatchHistoryOutcome;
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
        (filters.attentionOnly && view === 'schedule') ||
        (Boolean(filters.delayedOnly) && view === 'in-progress') ||
        (Boolean(filters.stage) && view === 'in-progress') ||
        (filters.outcome !== undefined &&
            filters.outcome !== 'all' &&
            view === 'history') ||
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
    text,
}: {
    value: string;
    /** Words shown instead of the day, such as a week or a month. */
    text?: string;
    /** The input's accessible name. */
    label: string;
    onChange: (value: string) => void;
    className?: string;
}) {
    return (
        <label
            className={cn(
                'relative inline-flex h-9 min-w-[9.5rem] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-semibold whitespace-nowrap text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring hover:bg-surface-subtle max-md:min-h-11',
                className,
            )}
        >
            <CalendarDays
                className="h-3.5 w-3.5 text-ink-soft"
                aria-hidden="true"
            />
            <span aria-hidden="true">{text ?? formatDeskDate(value)}</span>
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
            className="flex min-w-0 flex-wrap items-center"
        >
            <button
                type="button"
                aria-label={`Previous ${period}`}
                onClick={() => onDate(shiftDate(date, period, -1))}
                className="flex h-8 w-5 items-center justify-center rounded text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus-ring max-md:h-11 max-md:w-11"
            >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <DateWordsInput
                value={date}
                text={formatDeskPeriod(date, period)}
                label="Selected schedule date"
                onChange={onDate}
                className="h-8 min-w-0 border-0 bg-transparent px-1 text-[13px] hover:bg-surface max-md:min-h-11 [&>svg]:hidden"
            />
            <button
                type="button"
                aria-label={`Next ${period}`}
                onClick={() => onDate(shiftDate(date, period, 1))}
                className="flex h-8 w-5 items-center justify-center rounded text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus-ring max-md:h-11 max-md:w-11"
            >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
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
 * List, Day, Week and Month in one control. Day, Week and Month are the
 * calendar at that period. v3 M02 puts it at the top right, beside the tabs.
 */
export function ScheduleDisplay({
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

    return (
        <div
            className="flex h-10 items-center gap-1 rounded-lg bg-surface-inset p-1 max-lg:h-auto max-sm:w-full"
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
    /** Null when the list is narrowed and the whole-desk number would mislead. */
    attentionCount: number | null;
    /** The attention filter ignores the chosen day, so the date control steps aside. */
    allDates?: boolean;
    completeSearch: boolean;
    refreshing: boolean;
    onQuery: (value: string) => void;
    onSource: (value: DispatchSourceFilter) => void;
    onAttention: (value: boolean) => void;
    onDelayed?: (value: boolean) => void;
    onNeedsAssignment: (value: boolean) => void;
    onReset: () => void;
    onDate: (value: string) => void;
    onMode: (value: DispatchDeskMode) => void;
    onPeriod: (value: DispatchDeskPeriod) => void;
    /** In progress (T03): jobs per stage for the stage chips. */
    stageCounts?: ReadonlyArray<{
        value: DispatchProgressStage;
        label: string;
        count: number;
    }>;
    stage?: DispatchProgressStage | null;
    onStage?: (value: DispatchProgressStage | null) => void;
    /** History (T04): outcome filter and how many records are listed. */
    outcome?: DispatchHistoryOutcome;
    onOutcome?: (value: DispatchHistoryOutcome) => void;
    recordCount?: number;
}

export const CHIP =
    'inline-flex h-9 shrink-0 items-center rounded-lg border px-3.5 text-[13px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 max-md:min-w-11';

/** One toolbar for the desk: what to look for, which day, and how to show it. */
export function DeskToolbar({
    view,
    mode,
    period,
    date,
    filters,
    attentionCount,
    allDates = false,
    completeSearch,
    refreshing,
    onQuery,
    onSource,
    onAttention,
    onDelayed,
    onNeedsAssignment,
    onReset,
    onDate,
    onMode,
    onPeriod,
    stageCounts = [],
    stage = null,
    onStage,
    outcome = 'all',
    onOutcome,
    recordCount,
}: DeskToolbarProps) {
    if (view === 'in-progress') {
        const delayedOnly = Boolean(filters.delayedOnly);

        // v3 T03: one chip per stage, then "Late or delayed".
        return (
            <FilterBar
                label="Dispatch filters"
                className="min-h-14 flex-wrap gap-2.5 border-b border-line bg-surface-subtle px-4 py-2 md:h-14 md:flex-nowrap md:overflow-x-auto md:py-0"
            >
                {stageCounts.map((item) => (
                    <button
                        key={item.value}
                        type="button"
                        aria-pressed={stage === item.value}
                        onClick={() =>
                            onStage?.(stage === item.value ? null : item.value)
                        }
                        className={cn(
                            CHIP,
                            stage === item.value
                                ? 'border-neutral-fg bg-pill-neutral text-neutral-fg'
                                : 'border-border-control bg-surface text-ink',
                        )}
                    >
                        {item.label} · {item.count}
                    </button>
                ))}
                <button
                    type="button"
                    aria-pressed={delayedOnly}
                    onClick={() => onDelayed?.(!delayedOnly)}
                    className={cn(
                        CHIP,
                        delayedOnly
                            ? 'border-danger bg-danger-soft text-danger'
                            : 'border-border-control bg-surface text-ink',
                    )}
                >
                    Late or delayed
                </button>
            </FilterBar>
        );
    }

    if (view === 'history') {
        // v3 T04: search, outcome, period, and the record count.
        return (
            <FilterBar
                label="Dispatch filters"
                className="min-h-14 flex-wrap gap-2.5 border-b border-line bg-surface-subtle px-4 py-2"
            >
                <label className="relative w-full shrink-0 sm:w-[240px]">
                    <span className="sr-only">Search dispatch history</span>
                    <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        maxLength={200}
                        value={filters.query}
                        onChange={(event) => onQuery(event.target.value)}
                        placeholder="Search ID, client, reason…"
                        className="h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:h-11"
                    />
                </label>
                <label className="shrink-0">
                    <span className="sr-only">Outcome</span>
                    <select
                        value={outcome}
                        onChange={(event) =>
                            onOutcome?.(
                                event.target.value as
                                    'all' | 'completed' | 'cancelled',
                            )
                        }
                        className={cn(
                            CHIP,
                            'appearance-none',
                            outcome === 'all'
                                ? 'border-neutral-fg bg-pill-neutral text-neutral-fg'
                                : 'border-border-control bg-surface text-ink',
                        )}
                    >
                        <option value="all">All outcomes</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                    </select>
                </label>
                <span
                    className={cn(
                        CHIP,
                        'border-border-control bg-surface text-ink',
                    )}
                >
                    All history
                </span>
                {recordCount !== undefined && (
                    <span className="ml-1 text-[13px] font-semibold whitespace-nowrap text-ink-soft">
                        {recordCount} {recordCount === 1 ? 'record' : 'records'}{' '}
                        · newest first
                    </span>
                )}
            </FilterBar>
        );
    }

    const isSchedule = view === 'schedule';
    const isCoverage = isSchedule && mode === 'resources';
    const scope = completeSearch ? '' : ' in loaded results';

    // v3 M02 keeps three controls; source and "needs assignment" filters were cut
    // (panel feedback: minimal design). The view switch lives beside the tabs.
    void onSource;
    void onNeedsAssignment;
    void onMode;
    void onPeriod;

    return (
        <FilterBar
            label="Dispatch filters"
            className="relative min-h-14 flex-wrap gap-2.5 border-b border-line bg-surface-subtle px-4 py-2 md:px-5"
        >
            {isSchedule && !isCoverage && !allDates && (
                <DeskDateControl
                    date={date}
                    period={mode === 'list' ? 'day' : period}
                    onDate={onDate}
                />
            )}
            {!isCoverage && (
                <>
                    <label className="relative w-full shrink-0 sm:w-[220px] xl:ml-3">
                        <span className="sr-only">Search dispatches</span>
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            maxLength={200}
                            value={filters.query}
                            onChange={(event) => onQuery(event.target.value)}
                            placeholder="Job, site or client"
                            className="h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:h-11"
                        />
                    </label>
                    {
                        <button
                            type="button"
                            aria-pressed={filters.attentionOnly}
                            title="Dispatches that need crew or equipment, have declined crew, are late or delayed, or have an overlap, a unit problem, or an approval or suggestion to review"
                            onClick={() => onAttention(!filters.attentionOnly)}
                            className={cn(
                                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11',
                                filters.attentionOnly ||
                                    (attentionCount ?? 0) > 0
                                    ? 'border-warning bg-warning-soft text-warning'
                                    : 'border-border-control bg-surface text-ink-soft',
                            )}
                        >
                            <AlertTriangle
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                            <span>
                                Needs attention{' '}
                                {mode === 'calendar' && `this ${period} `}
                                {attentionCount !== null && (
                                    <span className="tabular-nums">
                                        {attentionCount}
                                    </span>
                                )}
                                {scope && (
                                    <span className="sr-only">{scope}</span>
                                )}
                            </span>
                        </button>
                    }
                    {hasActiveFilters(view, filters) && (
                        <Button
                            size="sm"
                            variant="quiet"
                            onClick={onReset}
                            className="shrink-0"
                        >
                            Clear filters
                        </Button>
                    )}
                </>
            )}
            {refreshing && (
                <span
                    className="absolute top-1 right-1 inline-flex items-center text-xs text-info"
                    role="status"
                >
                    <RefreshCw
                        className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                        aria-hidden="true"
                    />
                    <span className="sr-only">Refreshing</span>
                </span>
            )}
        </FilterBar>
    );
}
