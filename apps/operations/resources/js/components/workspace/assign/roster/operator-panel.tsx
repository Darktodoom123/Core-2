import { Link } from '@inertiajs/react';
import { Users } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { Button, ReadinessChip } from '@/components/ui';
import { DetailPanel } from '@/components/ui/detail-panel';
import type { ResolvedDetailPanelMode } from '@/components/ui/detail-panel';
import { cn } from '@/lib/utils';
import type { OperatorRosterRowViewModel } from '@/types/workspace-dispatch';
import { formatDeskDate } from '../../dispatch-desk/dispatch-desk-helpers';
import { Certificates } from './roster-table';
import {
    assignableAs,
    commitmentWindow,
    hoursToday,
    jobHref,
    readinessReason,
    stateOf,
} from './roster-words';

function subscribe(callback: () => void) {
    window.addEventListener('resize', callback);

    return () => window.removeEventListener('resize', callback);
}

function modeSnapshot(): ResolvedDetailPanelMode {
    if (window.innerWidth >= 1280) {
        return 'docked';
    }

    return window.innerWidth >= 768 ? 'overlay' : 'sheet';
}

/** Beside the list only when it fits there; else over it, so it is in reach. */
export function useOperatorPanelMode(): ResolvedDetailPanelMode {
    return useSyncExternalStore(subscribe, modeSnapshot, () => 'docked');
}

export function OperatorPanel({
    operator,
    mode,
    date,
    isToday,
    returnTo,
    canViewReports,
    returnFocusTo,
    onClose,
    onAssign,
}: {
    operator: OperatorRosterRowViewModel;
    mode: ResolvedDetailPanelMode;
    date: string;
    isToday: boolean;
    returnTo: string;
    canViewReports: boolean;
    returnFocusTo: HTMLElement | null;
    onClose: () => void;
    onAssign: (opener: HTMLElement) => void;
}) {
    const state = stateOf(operator.readiness.state);
    const reason = readinessReason(operator);
    const roles = assignableAs(operator);
    const isHeld =
        operator.readiness.state === 'blocked' ||
        operator.readiness.state === 'unavailable';

    return (
        <DetailPanel
            mode={mode}
            aria-label={`${operator.name} details`}
            title={operator.name}
            subtitle={operator.role_label ?? 'Operator'}
            flags={<ActiveSosMark workerId={operator.id} />}
            onClose={onClose}
            returnFocusTo={returnFocusTo}
            className="elevation-2 min-w-0 xl:sticky xl:top-4"
        >
            <div className="space-y-4">
                <Section
                    title={
                        isToday
                            ? 'Readiness'
                            : `Readiness on ${formatDeskDate(date)}`
                    }
                >
                    <ReadinessChip
                        tone={state.tone}
                        label={state.label}
                        className="whitespace-normal"
                    />
                    {reason && <p className="text-[13px] text-ink">{reason}</p>}
                    {roles && <p className="text-xs text-ink-soft">{roles}</p>}
                </Section>

                <Section title="Qualifications">
                    <Certificates operator={operator} showVerified />
                </Section>

                <Section title="Hours today">
                    <HoursMeter operator={operator} isToday={isToday} />
                    {canViewReports && (
                        <Link
                            href={`/?view=reports&report=hours&operator_id=${operator.id}&days=all`}
                            className="inline-flex min-h-6 items-center text-xs font-semibold text-ink underline decoration-brand underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring pointer-coarse:min-h-11"
                        >
                            All hours for {operator.name.split(' ')[0]}
                        </Link>
                    )}
                </Section>

                <Section title={`Jobs on ${formatDeskDate(date)}`}>
                    {operator.commitments.length === 0 ? (
                        <p className="text-xs text-ink-soft">
                            No jobs this day
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {operator.commitments.map((commitment) => (
                                <li
                                    key={`${commitment.job_id}-${commitment.assignment_type}`}
                                    className="rounded-lg border border-line bg-surface-subtle/50 px-3 py-2 text-xs"
                                >
                                    <Link
                                        href={jobHref(
                                            commitment.job_id,
                                            returnTo,
                                        )}
                                        className="inline-flex min-h-6 items-center font-semibold text-ink underline decoration-brand underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring pointer-coarse:min-h-11"
                                    >
                                        {commitment.reference}
                                        {commitment.site
                                            ? ` · ${commitment.site}`
                                            : ''}
                                    </Link>
                                    <p className="text-ink-soft">
                                        {commitmentWindow(commitment)}
                                    </p>
                                    <p className="text-ink-soft">
                                        {commitment.assignment_label} ·{' '}
                                        {commitment.status.label}
                                    </p>
                                </li>
                            ))}
                        </ul>
                    )}
                </Section>

                <Button
                    type="button"
                    variant={isHeld ? 'secondary' : 'primary'}
                    className="w-full pointer-coarse:min-h-11"
                    onClick={(event) => onAssign(event.currentTarget)}
                >
                    <Users className="h-4 w-4" aria-hidden="true" />
                    Assign to a job
                </Button>
            </div>
        </DetailPanel>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="space-y-1.5 border-b border-divider pb-4">
            <h3 className="text-xs font-bold text-ink-soft">{title}</h3>
            {children}
        </div>
    );
}

function HoursMeter({
    operator,
    isToday,
}: {
    operator: OperatorRosterRowViewModel;
    isToday: boolean;
}) {
    const hos = operator.hos_summary;
    const { text, level } = hoursToday(hos);

    if (!hos) {
        return (
            <p className="text-xs text-ink-soft">
                No open shift. 9 h warning, 10 h daily cap.
            </p>
        );
    }

    return (
        <>
            <p
                className={cn(
                    'text-sm font-bold tabular-nums',
                    isToday && level === 'cap'
                        ? 'text-danger-strong'
                        : isToday && level === 'warning'
                          ? 'text-warning'
                          : 'text-ink',
                )}
            >
                {text}
            </p>
            <div
                aria-hidden="true"
                className="h-2.5 w-full overflow-hidden rounded-full bg-line"
            >
                <div
                    className={cn(
                        'h-full rounded-full',
                        level === 'cap'
                            ? 'bg-danger'
                            : level === 'warning'
                              ? 'bg-warning'
                              : 'bg-info',
                    )}
                    style={{
                        width: `${Math.min(100, Math.round((hos.hours_elapsed / hos.limit_cap_hours) * 100))}%`,
                    }}
                />
            </div>
            <p className="text-xs text-ink-soft">
                {hos.current_duty_status} · {hos.limit_warning_hours} h warning,{' '}
                {hos.limit_cap_hours} h daily cap
            </p>
        </>
    );
}
