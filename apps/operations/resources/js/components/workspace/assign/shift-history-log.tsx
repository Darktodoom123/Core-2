import { AlertTriangle, Clock, RefreshCw, ShieldAlert } from 'lucide-react';
import React, { useId, useMemo, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { FleetEmptyState } from '@/components/workspace/fleet/fleet-detail-primitives';
import { formatDurationMinutes } from '@/components/workspace/reports/job-report-export';
import { useCursorFeed } from '@/hooks/use-cursor-feed';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';

export type ShiftHistoryFlag =
    'all' | 'near_limit' | 'cap_reached' | 'uncertified' | 'open';
type ShiftHistoryRange = 'all' | '7' | '30' | '90' | '365';

export interface ShiftHistoryRecord {
    id: number;
    operator: { id: number; name: string | null };
    asset: { id: number; code: string; name: string } | null;
    dispatch_job: { id: number; reference: string } | null;
    status: { value: string; label: string };
    is_open: boolean;
    started_at: string;
    ended_at: string | null;
    operating_minutes: number;
    driving_minutes: number;
    standby_minutes: number;
    break_minutes: number;
    counted_minutes: number;
    near_limit: boolean;
    cap_reached: boolean;
    is_certified: boolean;
    certified_at: string | null;
    remarks: string | null;
}

interface ShiftHistoryQueryState {
    flag: ShiftHistoryFlag;
    range: ShiftHistoryRange;
    search: string;
}

const PAGE_SIZE = 20;
const CAP_MINUTES = 600;

const FLAG_OPTIONS: ReadonlyArray<readonly [ShiftHistoryFlag, string]> = [
    ['all', 'All shifts'],
    ['near_limit', 'Reached 9h warning'],
    ['cap_reached', 'Hit 10h cap'],
    ['uncertified', 'Not certified'],
    ['open', 'Open now'],
];

const RANGE_OPTIONS: ReadonlyArray<readonly [ShiftHistoryRange, string]> = [
    ['7', 'Last 7 days'],
    ['30', 'Last 30 days'],
    ['90', 'Last 90 days'],
    ['365', 'Last 12 months'],
    ['all', 'All time'],
];

const fieldClass =
    'min-h-11 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9';

const chipClass = (selected: boolean) =>
    cn(
        'inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden lg:min-h-9',
        selected
            ? 'border-ink bg-surface-subtle font-semibold text-ink'
            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink',
    );

/** Build the `/operations/hos-shifts` query string for a filter set. */
export function shiftHistoryParams(
    query: ShiftHistoryQueryState,
): URLSearchParams {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });

    if (query.flag !== 'all') {
        params.set('flag', query.flag);
    }

    if (query.range !== 'all') {
        params.set('days', query.range);
    }

    if (query.search.trim() !== '') {
        params.set('search', query.search.trim());
    }

    return params;
}

function jobHref(jobId: number): string {
    const returnTo =
        typeof window === 'undefined'
            ? '/?view=assign&assign_tab=hours'
            : `${window.location.pathname}${window.location.search}`;

    return `/operations/dispatch-jobs/${jobId}?${new URLSearchParams({ return_to: returnTo }).toString()}`;
}

/**
 * Operator hours history (FR-HOS-003/006): every shift with its DOLE-OSHC
 * counted time (operating + driving), the 9h warning and 10h cap, and
 * certification.
 */
export function ShiftHistoryLog() {
    const id = useId();
    const [query, setQuery] = useState<ShiftHistoryQueryState>({
        flag: 'all',
        range: '30',
        search: '',
    });
    const params = useMemo(() => shiftHistoryParams(query), [query]);
    const feed = useCursorFeed<ShiftHistoryRecord>(
        '/operations/hos-shifts',
        params,
        'Unable to load hours history. Try again.',
    );

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setQuery((current) => ({
            ...current,
            search: String(data.get('search') ?? ''),
            range: String(data.get('range') ?? '30') as ShiftHistoryRange,
        }));
    };

    return (
        <section
            aria-labelledby={`${id}-heading`}
            className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-5"
        >
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2
                        id={`${id}-heading`}
                        className="text-base font-semibold text-ink"
                    >
                        Hours history
                    </h2>
                    <p className="mt-1 text-sm text-ink-soft">
                        Operating and driving time count toward the DOLE-OSHC
                        limit: a warning at 9 hours, a hard stop at 10.
                    </p>
                </div>
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={feed.reload}
                    disabled={feed.loading}
                    aria-label="Refresh hours history"
                >
                    <RefreshCw
                        className={cn(
                            'h-3.5 w-3.5',
                            feed.loading && 'animate-spin',
                        )}
                        aria-hidden="true"
                    />
                    Refresh
                </Button>
            </header>

            <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Shift flag"
            >
                {FLAG_OPTIONS.map(([value, label]) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={query.flag === value}
                        className={chipClass(query.flag === value)}
                        onClick={() =>
                            setQuery((current) => ({ ...current, flag: value }))
                        }
                    >
                        {label}
                    </button>
                ))}
            </div>

            <search>
                <form
                    onSubmit={handleSubmit}
                    aria-label="Filter hours history"
                    className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] sm:items-end"
                >
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor={`${id}-search`}
                            className="text-xs font-medium text-ink-soft"
                        >
                            Operator name
                        </label>
                        <input
                            id={`${id}-search`}
                            name="search"
                            type="search"
                            maxLength={100}
                            defaultValue={query.search}
                            autoComplete="off"
                            enterKeyHint="search"
                            className={fieldClass}
                        />
                    </div>
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor={`${id}-range`}
                            className="text-xs font-medium text-ink-soft"
                        >
                            Period
                        </label>
                        <select
                            id={`${id}-range`}
                            name="range"
                            defaultValue={query.range}
                            className={fieldClass}
                        >
                            {RANGE_OPTIONS.map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </div>
                    <Button type="submit" variant="secondary" size="sm">
                        Apply filters
                    </Button>
                </form>
            </search>

            {feed.error && (
                <InlineNotice
                    tone="warning"
                    title="Hours history could not be loaded"
                    role="alert"
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={feed.reload}
                        >
                            Try again
                        </Button>
                    }
                >
                    {feed.error}
                </InlineNotice>
            )}

            <p
                className="text-xs text-ink-soft tabular-nums"
                role="status"
                aria-live="polite"
            >
                {feed.loading
                    ? 'Loading hours history…'
                    : `Showing ${feed.records.length} of ${feed.total ?? feed.records.length} shifts`}
            </p>

            {!feed.loading && !feed.error && feed.records.length === 0 ? (
                <FleetEmptyState
                    icon={Clock}
                    title="No shifts match these filters."
                    description="Shifts appear here once operators start them in the field app."
                />
            ) : (
                feed.records.length > 0 && (
                    <ul
                        aria-label="Operator shifts"
                        className="overflow-hidden rounded-xl border border-line"
                    >
                        {feed.records.map((shift) => (
                            <ShiftRow key={shift.id} shift={shift} />
                        ))}
                    </ul>
                )
            )}

            {feed.next && (
                <div className="flex justify-end">
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={feed.loadMore}
                        disabled={feed.loading}
                    >
                        {feed.loading ? 'Loading…' : 'Load older shifts'}
                    </Button>
                </div>
            )}
        </section>
    );
}

function ShiftRow({ shift }: { shift: ShiftHistoryRecord }) {
    const percent = Math.min(
        100,
        Math.round((shift.counted_minutes / CAP_MINUTES) * 100),
    );
    const tone = shift.cap_reached
        ? 'danger'
        : shift.near_limit
          ? 'warning'
          : 'ok';

    return (
        <li
            className={cn(
                'space-y-2 border-b border-line px-4 py-3 last:border-b-0',
                tone === 'danger' && 'bg-danger-soft/30',
                tone === 'warning' && 'bg-warning-soft/25',
            )}
        >
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <span className="font-semibold text-ink">
                            {shift.operator.name ?? 'Unknown operator'}
                        </span>
                        <span className="text-xs font-medium text-ink-soft">
                            {shift.status.label}
                        </span>
                        {shift.cap_reached ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-danger">
                                <ShieldAlert
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                10h cap reached
                            </span>
                        ) : (
                            shift.near_limit && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-warning-strong">
                                    <AlertTriangle
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    Past 9h warning
                                </span>
                            )
                        )}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        {formatDateTime(shift.started_at, 'Start not recorded')}
                        {' → '}
                        {shift.ended_at
                            ? formatDateTime(shift.ended_at, '')
                            : 'still open'}
                        {shift.asset && ` · ${shift.asset.code}`}
                        {shift.dispatch_job && (
                            <>
                                {' · '}
                                <a
                                    href={jobHref(shift.dispatch_job.id)}
                                    className="font-medium text-ink underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    {shift.dispatch_job.reference}
                                </a>
                            </>
                        )}
                    </p>
                </div>
                <p className="text-right text-xs text-ink-soft">
                    <span className="block text-sm font-semibold text-ink tabular-nums">
                        {formatDurationMinutes(shift.counted_minutes)} counted
                    </span>
                    {shift.is_certified ? (
                        <span>
                            Certified {formatDateTime(shift.certified_at, '')}
                        </span>
                    ) : shift.is_open ? (
                        <span>Not yet certified</span>
                    ) : (
                        <span className="font-semibold text-warning-strong">
                            Not certified
                        </span>
                    )}
                </p>
            </div>

            <meter
                min={0}
                max={CAP_MINUTES}
                low={540}
                high={599}
                optimum={0}
                value={Math.min(shift.counted_minutes, CAP_MINUTES)}
                aria-label={`${formatDurationMinutes(shift.counted_minutes)} of 10h`}
                className="sr-only"
            />
            <div
                className="h-1.5 overflow-hidden rounded-full bg-line"
                aria-hidden="true"
            >
                <div
                    className={cn(
                        'h-full rounded-full',
                        tone === 'danger'
                            ? 'bg-danger'
                            : tone === 'warning'
                              ? 'bg-warning'
                              : 'bg-success-strong',
                    )}
                    style={{ width: `${percent}%` }}
                />
            </div>

            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft tabular-nums">
                <div className="flex gap-1">
                    <dt>Operating</dt>
                    <dd className="font-medium text-ink">
                        {formatDurationMinutes(shift.operating_minutes)}
                    </dd>
                </div>
                <div className="flex gap-1">
                    <dt>Driving</dt>
                    <dd className="font-medium text-ink">
                        {formatDurationMinutes(shift.driving_minutes)}
                    </dd>
                </div>
                <div className="flex gap-1">
                    <dt>Standby</dt>
                    <dd className="font-medium text-ink">
                        {formatDurationMinutes(shift.standby_minutes)}
                    </dd>
                </div>
                <div className="flex gap-1">
                    <dt>Break</dt>
                    <dd className="font-medium text-ink">
                        {formatDurationMinutes(shift.break_minutes)}
                    </dd>
                </div>
            </dl>
            {shift.remarks && (
                <p className="rounded-md bg-surface-subtle px-3 py-2 text-xs text-ink-soft">
                    {shift.remarks}
                </p>
            )}
        </li>
    );
}
