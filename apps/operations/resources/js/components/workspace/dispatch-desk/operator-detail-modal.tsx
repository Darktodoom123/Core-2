import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarDays,
    Clock3,
    Loader2,
    ShieldCheck,
    Users,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Modal, buttonVariants } from '@/components/ui';
import type { ShiftHistoryRecord } from '@/components/workspace/assign/shift-history-log';
import { formatDurationMinutes } from '@/components/workspace/reports/job-report-export';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    DispatchJobViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';

export interface OperatorDetailRow {
    id: number;
    name: string;
    detail: string;
    status: string;
    unrecorded: boolean;
    warning: boolean;
    hasOverlap: boolean;
    commitments: DispatchJobViewModel[];
    user?: DispatchResourceUserViewModel;
}

type OperatorTab = 'qualifications' | 'leave' | 'hours';
type QualificationFilter = 'all' | 'issues';
type HoursRange = '7' | '30' | '90' | 'all';

function formatExpiry(value: string | null | undefined): string {
    if (!value) {
        return 'No expiry';
    }

    const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);

    if (Number.isNaN(parsed.getTime())) {
        return value;
    }

    return parsed.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    });
}

function formatDateLabel(isoDate: string): string {
    const parsed = new Date(`${isoDate}T00:00:00`);

    if (Number.isNaN(parsed.getTime())) {
        return isoDate;
    }

    return parsed.toLocaleDateString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    });
}

/**
 * Full Operator Detail modal (Penpot T14 Qualifications & licences, T15 Leave
 * & vacation, T16 Hours & dispatches), reachable from M15 Operators.
 */
export function OperatorDetailModal({
    row,
    date,
    returnTo,
    open,
    onClose,
}: {
    row: OperatorDetailRow | null;
    date: string;
    returnTo?: string;
    open: boolean;
    onClose: () => void;
}) {
    const id = useId();
    const [activeTab, setActiveTab] = useState<OperatorTab>('qualifications');
    const [qualFilter, setQualFilter] = useState<QualificationFilter>('all');
    const [hoursRange, setHoursRange] = useState<HoursRange>('30');
    const [shifts, setShifts] = useState<ShiftHistoryRecord[]>([]);
    const [shiftsLoading, setShiftsLoading] = useState(false);
    const [shiftsError, setShiftsError] = useState<string | null>(null);
    const tabRefs = useRef<Record<OperatorTab, HTMLButtonElement | null>>({
        qualifications: null,
        leave: null,
        hours: null,
    });

    const user = row?.user;
    const credentials = useMemo(
        () => user?.credential_summaries ?? [],
        [user?.credential_summaries],
    );
    const issueCredsCount = useMemo(
        () =>
            credentials.filter(
                (cred) =>
                    cred.validity_status === 'expired' ||
                    cred.validity_status === 'expiring_soon' ||
                    cred.validity_status === 'revoked',
            ).length,
        [credentials],
    );
    const filteredCredentials = useMemo(
        () =>
            qualFilter === 'issues'
                ? credentials.filter(
                      (cred) =>
                          cred.validity_status === 'expired' ||
                          cred.validity_status === 'expiring_soon' ||
                          cred.validity_status === 'revoked',
                  )
                : credentials,
        [credentials, qualFilter],
    );

    useEffect(() => {
        if (!open || !row || activeTab !== 'hours') {
            return;
        }

        const controller = new AbortController();
        const params = new URLSearchParams({
            limit: '20',
            operator_id: String(row.id),
        });

        if (hoursRange !== 'all') {
            params.set('days', hoursRange);
        }

        const load = async () => {
            setShiftsLoading(true);
            setShiftsError(null);

            try {
                const response = await fetch(
                    `/operations/hos-shifts?${params.toString()}`,
                    {
                        signal: controller.signal,
                        credentials: 'same-origin',
                        headers: { Accept: 'application/json' },
                    },
                );

                if (!response.ok) {
                    throw new Error('Could not load shift history.');
                }

                const payload = (await response.json()) as {
                    data?: ShiftHistoryRecord[];
                };

                if (!controller.signal.aborted) {
                    const rows = (payload.data ?? []).filter(
                        (item) => item.operator.id === row.id,
                    );
                    setShifts(rows);
                }
            } catch (error: unknown) {
                if (!controller.signal.aborted) {
                    setShiftsError(
                        error instanceof Error
                            ? error.message
                            : 'Could not load shift history.',
                    );
                }
            } finally {
                if (!controller.signal.aborted) {
                    setShiftsLoading(false);
                }
            }
        };

        void load();

        return () => controller.abort();
    }, [activeTab, hoursRange, open, row]);

    if (!row) {
        return null;
    }

    const hos = user?.hos_summary ?? null;
    const isStaleHos = Boolean(
        hos && (hos.is_stale || hos.hours_elapsed >= 24),
    );
    const resolvedReturnTo =
        returnTo ??
        (typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}${window.location.hash}`
            : '/?view=assign');
    const isLeave =
        row.status.toLowerCase().includes('leave') ||
        row.status.toLowerCase().includes('unavailable');
    const isBlocked = row.warning && !isLeave;
    const readinessLabel = isBlocked
        ? 'Blocked'
        : isLeave
          ? `${row.status} on ${formatDateLabel(date)}`
          : row.unrecorded
            ? 'Status not recorded'
            : `Ready on ${formatDateLabel(date)}`;

    const tabs: Array<{ id: OperatorTab; label: string }> = [
        {
            id: 'qualifications',
            label: `Qualifications & licences · ${credentials.length}`,
        },
        {
            id: 'leave',
            label: `Leave & schedule · ${row.commitments.length}`,
        },
        {
            id: 'hours',
            label: 'Hours & dispatches',
        },
    ];

    const handleTabKeyDown = (
        event: KeyboardEvent<HTMLButtonElement>,
        current: OperatorTab,
    ) => {
        const order: OperatorTab[] = ['qualifications', 'leave', 'hours'];
        const idx = order.indexOf(current);
        let next: OperatorTab | null = null;

        if (event.key === 'ArrowRight') {
            next = order[(idx + 1) % order.length];
        } else if (event.key === 'ArrowLeft') {
            next = order[(idx - 1 + order.length) % order.length];
        } else if (event.key === 'Home') {
            next = order[0];
        } else if (event.key === 'End') {
            next = order[order.length - 1];
        }

        if (next) {
            event.preventDefault();
            setActiveTab(next);
            tabRefs.current[next]?.focus();
        }
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={`${row.name} · Operator`}
            description={`#EMP-${row.id} · ${readinessLabel}`}
            closeButtonLabel="Close operator details"
            contentClassName="space-y-4"
            footer={
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-ink-soft">
                        Read-only profile · Credentials and availability are
                        managed in Administration.
                    </span>
                    <div className="flex items-center gap-2">
                        <Link
                            href="/?view=reports&report=hours"
                            className={buttonVariants({
                                variant: 'secondary',
                                size: 'sm',
                            })}
                        >
                            Hours report →
                        </Link>
                        <Link
                            href="/?view=dispatch"
                            className={buttonVariants({
                                variant: 'primary',
                                size: 'sm',
                            })}
                        >
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            Assign to a job
                        </Link>
                    </div>
                </div>
            }
        >
            {/* Identity & status strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-subtle px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-xs font-semibold text-ink-soft tabular-nums">
                        #EMP-{row.id}
                    </span>
                    <span
                        className={cn(
                            'text-xs font-semibold',
                            isBlocked
                                ? 'text-danger-strong'
                                : isLeave
                                  ? 'text-warning-strong'
                                  : row.unrecorded
                                    ? 'text-ink-soft'
                                    : 'text-success-strong',
                        )}
                    >
                        {readinessLabel}
                    </span>
                    {hos && (
                        <span className="text-xs text-ink-soft tabular-nums">
                            {isStaleHos
                                ? `· Unclosed shift (>24 h · ${hos.current_duty_status})`
                                : `· Today: ${hos.hours_elapsed} / ${hos.limit_cap_hours} h (${hos.current_duty_status})`}
                        </span>
                    )}
                </div>
                <span className="text-xs text-ink-soft">
                    DOLE-OSHC: 9.0 h warning · 10.0 h daily cap
                </span>
            </div>

            {/* Segmented tablist (T14 / T15 / T16) */}
            <div
                role="tablist"
                aria-label="Operator detail sections"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-surface-inset p-1"
            >
                {tabs.map((tab) => {
                    const selected = activeTab === tab.id;

                    return (
                        <button
                            key={tab.id}
                            ref={(el) => {
                                tabRefs.current[tab.id] = el;
                            }}
                            type="button"
                            role="tab"
                            id={`${id}-tab-${tab.id}`}
                            aria-selected={selected}
                            aria-controls={`${id}-panel-${tab.id}`}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => setActiveTab(tab.id)}
                            onKeyDown={(e) => handleTabKeyDown(e, tab.id)}
                            className={cn(
                                'min-h-8 rounded-md px-3 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                selected
                                    ? 'bg-surface font-semibold text-ink shadow-2xs'
                                    : 'font-medium text-ink-soft hover:text-ink',
                            )}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* T14 · Qualifications & licences */}
            <div
                role="tabpanel"
                id={`${id}-panel-qualifications`}
                aria-labelledby={`${id}-tab-qualifications`}
                hidden={activeTab !== 'qualifications'}
                className="overflow-hidden rounded-xl border border-line bg-surface"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            aria-pressed={qualFilter === 'all'}
                            onClick={() => setQualFilter('all')}
                            className={cn(
                                'min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors',
                                qualFilter === 'all'
                                    ? 'border-ink bg-surface text-ink'
                                    : 'border-border-control bg-surface text-ink-soft hover:text-ink',
                            )}
                        >
                            All · {credentials.length}
                        </button>
                        <button
                            type="button"
                            aria-pressed={qualFilter === 'issues'}
                            onClick={() => setQualFilter('issues')}
                            className={cn(
                                'min-h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors',
                                qualFilter === 'issues'
                                    ? 'border-ink bg-surface text-ink'
                                    : 'border-border-control bg-surface text-ink-soft hover:text-ink',
                            )}
                        >
                            Expiring or expired · {issueCredsCount}
                        </button>
                    </div>
                    <span className="text-xs font-medium text-ink-soft">
                        Read-only · Updated by System Administrator
                    </span>
                </div>

                {filteredCredentials.length === 0 ? (
                    <p className="p-6 text-sm text-ink-soft">
                        {credentials.length === 0
                            ? 'No active qualifications or licences recorded on this operator profile.'
                            : 'No expiring or expired qualifications.'}
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-line bg-surface text-xs font-bold text-ink-soft">
                                    <th className="w-32 px-4 py-2.5">State</th>
                                    <th className="px-4 py-2.5">
                                        Qualification / licence
                                    </th>
                                    <th className="px-4 py-2.5">
                                        Expiry (Manila)
                                    </th>
                                    <th className="px-4 py-2.5">
                                        Verification
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-divider">
                                {filteredCredentials.map((cred, index) => {
                                    const expired =
                                        cred.validity_status === 'expired' ||
                                        cred.validity_status === 'revoked';
                                    const expiring =
                                        cred.validity_status ===
                                        'expiring_soon';

                                    return (
                                        <tr
                                            key={`${cred.kind}-${index}`}
                                            className="bg-surface"
                                        >
                                            <td className="px-4 py-3 align-middle">
                                                {expired ? (
                                                    <span className="inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                                                        Expired
                                                    </span>
                                                ) : expiring ? (
                                                    <span className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong">
                                                        Expiring soon
                                                    </span>
                                                ) : (
                                                    <span className="text-xs font-medium text-ink-soft">
                                                        Valid
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 align-middle font-semibold text-ink">
                                                {cred.label}
                                            </td>
                                            <td className="px-4 py-3 align-middle text-xs text-ink-soft tabular-nums">
                                                {formatExpiry(cred.expires_at)}
                                            </td>
                                            <td className="px-4 py-3 align-middle text-xs text-ink-soft">
                                                {cred.verified ? (
                                                    <span className="inline-flex items-center gap-1 text-ink">
                                                        <ShieldCheck
                                                            className="h-3.5 w-3.5 text-success-strong"
                                                            aria-hidden="true"
                                                        />
                                                        Verified
                                                    </span>
                                                ) : (
                                                    'Recorded'
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* T15 · Leave & schedule */}
            <div
                role="tabpanel"
                id={`${id}-panel-leave`}
                aria-labelledby={`${id}-tab-leave`}
                hidden={activeTab !== 'leave'}
                className="overflow-hidden rounded-xl border border-line bg-surface"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-4 py-2.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                        <CalendarDays
                            className="h-3.5 w-3.5 text-ink-soft"
                            aria-hidden="true"
                        />
                        Schedule for {formatDateLabel(date)}
                    </span>
                    <span className="font-medium text-ink-soft">
                        Read-only · Updated by System Administrator
                    </span>
                </div>

                <div className="space-y-4 p-4">
                    {isLeave && (
                        <div className="flex items-start gap-2 rounded-lg bg-warning-soft px-3.5 py-2.5 text-xs font-medium text-ink">
                            <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0 text-warning-strong"
                                aria-hidden="true"
                            />
                            <span>
                                {row.name} is recorded as{' '}
                                <strong>{row.status}</strong> on{' '}
                                {formatDateLabel(date)}. Crew assignment and
                                Fill coverage lock this operator while on leave
                                or unavailable.
                            </span>
                        </div>
                    )}

                    {row.commitments.length === 0 ? (
                        <p className="text-sm text-ink-soft">
                            No dispatch commitments on {formatDateLabel(date)}.
                        </p>
                    ) : (
                        <ul className="divide-y divide-divider rounded-lg border border-line">
                            {row.commitments.map((job) => (
                                <li
                                    key={job.id}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-ink">
                                            {job.reference} · {job.title}
                                        </p>
                                        <p className="text-xs text-ink-soft">
                                            {job.status.label}
                                            {job.site ? ` · ${job.site}` : ''}
                                        </p>
                                    </div>
                                    <Link
                                        href={`/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: resolvedReturnTo })}`}
                                        className={buttonVariants({
                                            variant: 'secondary',
                                            size: 'sm',
                                        })}
                                    >
                                        Open dispatch
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            {/* T16 · Hours & dispatches */}
            <div
                role="tabpanel"
                id={`${id}-panel-hours`}
                aria-labelledby={`${id}-tab-hours`}
                hidden={activeTab !== 'hours'}
                className="overflow-hidden rounded-xl border border-line bg-surface"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-4 py-2.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
                        <Clock3
                            className="h-3.5 w-3.5 text-ink-soft"
                            aria-hidden="true"
                        />
                        <span className="sr-only">Shift date range</span>
                        <select
                            aria-label="Shift date range"
                            value={hoursRange}
                            onChange={(e) =>
                                setHoursRange(e.target.value as HoursRange)
                            }
                            className="h-8 rounded-lg border border-border-control bg-surface px-2.5 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-focus-ring"
                        >
                            <option value="7">Last 7 days</option>
                            <option value="30">Last 30 days</option>
                            <option value="90">Last 90 days</option>
                            <option value="all">All time</option>
                        </select>
                    </label>
                    <span className="text-xs font-medium text-ink-soft">
                        Operating and driving stop automatically at the 10 h
                        DOLE-OSHC shift limit
                    </span>
                </div>

                {shiftsLoading ? (
                    <div className="flex items-center justify-center gap-2 p-8 text-sm text-ink-soft">
                        <Loader2
                            className="h-4 w-4 animate-spin"
                            aria-hidden="true"
                        />
                        Loading shift history…
                    </div>
                ) : shiftsError ? (
                    <p
                        role="alert"
                        className="p-4 text-sm font-medium text-danger"
                    >
                        {shiftsError}
                    </p>
                ) : shifts.length === 0 ? (
                    <p className="p-6 text-sm text-ink-soft">
                        No recorded shifts for {row.name} in this period.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-line bg-surface text-xs font-bold text-ink-soft">
                                    <th className="px-4 py-2.5">State</th>
                                    <th className="px-4 py-2.5">
                                        Date &amp; shift
                                    </th>
                                    <th className="px-4 py-2.5">
                                        Dispatch &amp; unit
                                    </th>
                                    <th className="px-4 py-2.5">
                                        Counted &amp; standby
                                    </th>
                                    <th className="px-4 py-2.5">
                                        Certification
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-divider">
                                {shifts.map((shift) => (
                                    <tr key={shift.id} className="bg-surface">
                                        <td className="px-4 py-3 align-middle text-xs">
                                            {shift.cap_reached ? (
                                                <span className="inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger-strong">
                                                    10h cap
                                                </span>
                                            ) : shift.near_limit ? (
                                                <span className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning-strong">
                                                    9h warning
                                                </span>
                                            ) : (
                                                <span className="text-ink-soft">
                                                    {shift.is_open
                                                        ? 'Active'
                                                        : 'Completed'}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 align-middle text-xs font-semibold text-ink tabular-nums">
                                            {formatDateTime(
                                                shift.started_at,
                                                'Not recorded',
                                            )}
                                        </td>
                                        <td className="px-4 py-3 align-middle text-xs text-ink-soft">
                                            {shift.dispatch_job?.reference ??
                                                'No dispatch'}
                                            {shift.asset
                                                ? ` · ${shift.asset.code}`
                                                : ''}
                                        </td>
                                        <td className="px-4 py-3 align-middle text-xs font-semibold text-ink tabular-nums">
                                            {shift.is_open &&
                                            shift.counted_minutes >= 1440 ? (
                                                <span>&gt;24 h (unclosed)</span>
                                            ) : (
                                                <>
                                                    {formatDurationMinutes(
                                                        shift.counted_minutes,
                                                    )}{' '}
                                                    / 10 h
                                                </>
                                            )}
                                            {shift.standby_minutes > 0 && (
                                                <span className="font-normal text-ink-soft">
                                                    {' '}
                                                    ·{' '}
                                                    {formatDurationMinutes(
                                                        shift.standby_minutes,
                                                    )}{' '}
                                                    standby
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 align-middle text-xs text-ink-soft">
                                            {shift.is_certified
                                                ? 'Certified'
                                                : 'Pending'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </Modal>
    );
}
