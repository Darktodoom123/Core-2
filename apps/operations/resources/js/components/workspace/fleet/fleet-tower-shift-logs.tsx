import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { useFleetJson } from '@/components/workspace/fleet/use-fleet-json';
import { ListPager } from '@/components/workspace/list-pager';
import { formatDate, humanize } from '@/lib/formatters';

interface ShiftLog {
    id: number;
    shift_date: string | null;
    shift_type: string | null;
    pre_climb_passed: boolean | null;
    pre_climb_harness_inspected: boolean | null;
    pre_climb_ladder_cleared: boolean | null;
    anemometer_verified: boolean | null;
    operating_hours: number | null;
    lift_count: number | null;
    free_slew_engaged: boolean | null;
    notes: string | null;
    operator: { id: number; name: string } | null;
    dispatch_job: { id: number; reference: string } | null;
}

interface ShiftLogPage {
    data: ShiftLog[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
}

const NOT_RECORDED = 'Not recorded';

function isShiftLogPage(body: unknown): body is ShiftLogPage {
    const page = body as Partial<ShiftLogPage> | null;

    return Array.isArray(page?.data) && typeof page.current_page === 'number';
}

function yesNo(value: boolean | null, yes = 'Yes', no = 'No'): string {
    if (value === null) {
        return NOT_RECORDED;
    }

    return value ? yes : no;
}

function facts(log: ShiftLog): Array<[string, string]> {
    return [
        [
            'Pre-climb check',
            yesNo(log.pre_climb_passed, 'Passed', 'Not passed'),
        ],
        ['Harness inspected', yesNo(log.pre_climb_harness_inspected)],
        ['Ladder clear', yesNo(log.pre_climb_ladder_cleared)],
        ['Wind gauge checked', yesNo(log.anemometer_verified)],
        ['Free slew engaged', yesNo(log.free_slew_engaged)],
        ['Operating hours', String(log.operating_hours ?? NOT_RECORDED)],
        ['Lifts', String(log.lift_count ?? NOT_RECORDED)],
    ];
}

function ShiftLogItem({ log }: { log: ShiftLog }) {
    return (
        <li className="space-y-2 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-semibold text-ink">
                    {formatDate(log.shift_date, 'Date not recorded')}
                    {log.shift_type && ` · ${humanize(log.shift_type)} shift`}
                </p>
                {log.dispatch_job && (
                    <a
                        href={`/operations/dispatch-jobs/${log.dispatch_job.id}`}
                        className="inline-flex min-h-6 items-center text-sm font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                    >
                        {log.dispatch_job.reference}
                    </a>
                )}
            </div>
            <p className="text-xs text-ink-soft">
                {log.operator?.name ?? 'Operator not recorded'}
            </p>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs @xs:grid-cols-2">
                {facts(log).map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-2">
                        <dt className="text-ink-soft">{label}</dt>
                        <dd className="font-semibold text-ink tabular-nums">
                            {value}
                        </dd>
                    </div>
                ))}
            </dl>
            {log.notes && (
                <p className="rounded-md bg-surface-subtle px-3 py-2 text-sm break-words text-ink-soft">
                    {log.notes}
                </p>
            )}
        </li>
    );
}

/** What operators recorded for each shift on this tower crane (FR-CEQ-011). Read only. */
export function FleetTowerShiftLogs({ assetId }: { assetId: number }) {
    const headingId = useId();
    const [page, setPage] = useState(1);
    const logs = useFleetJson(
        `/operations/equipment/assets/${assetId}/tower-crane-shift-logs?page=${page}`,
        isShiftLogPage,
    );
    // The page on screen stays, pager included, until the next one arrives.
    const [last, setLast] = useState<{
        assetId: number;
        page: ShiftLogPage;
    } | null>(null);

    if (logs.status === 'ready' && logs.data !== last?.page) {
        setLast({ assetId, page: logs.data });
    }

    const shown =
        logs.status === 'ready'
            ? logs.data
            : last?.assetId === assetId
              ? last.page
              : null;
    const listRef = useRef<HTMLUListElement>(null);
    const shownPage = shown?.current_page;

    // The pager button just used is disabled on the first and last page.
    useLayoutEffect(() => {
        const active = document.activeElement;

        if (active instanceof HTMLButtonElement && active.disabled) {
            listRef.current?.focus();
        }
    }, [shownPage]);

    return (
        <section aria-labelledby={headingId} className="space-y-3">
            <h4 id={headingId} className="text-sm font-semibold text-ink">
                Tower crane shift logs
            </h4>
            {logs.status === 'loading' && !shown && (
                <p className="text-sm text-ink-soft">Loading shift logs…</p>
            )}
            {logs.status === 'error' &&
                (logs.httpStatus === 403 ? (
                    <p className="text-sm text-ink-soft">
                        Not visible to your role
                    </p>
                ) : (
                    <InlineNotice
                        tone="warning"
                        title="Shift logs could not be loaded."
                        action={
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={logs.retry}
                            >
                                Try again
                            </Button>
                        }
                    />
                ))}
            {shown &&
                (shown.data.length === 0 ? (
                    <p className="text-sm text-ink-soft">
                        No shift has been logged for this crane yet.
                    </p>
                ) : (
                    <div className="overflow-hidden rounded-xl border border-line">
                        <ul
                            ref={listRef}
                            tabIndex={-1}
                            aria-label="Shift logs"
                            aria-busy={logs.status === 'loading'}
                            className="divide-y divide-line focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            {shown.data.map((log) => (
                                <ShiftLogItem key={log.id} log={log} />
                            ))}
                        </ul>
                        <ListPager
                            noun={['shift log', 'shift logs']}
                            label="Shift log pages"
                            page={shown}
                            shown={shown.data.length}
                            pending={false}
                            onPage={setPage}
                        />
                    </div>
                ))}
        </section>
    );
}
