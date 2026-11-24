import {
    Activity,
    Database,
    Layers,
    MapPin,
    Radio,
    RefreshCw,
    Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatClockTime } from '../manager/manager-dashboard-model';
import type {
    ServiceState,
    Subsystem,
    SystemHealth,
} from './admin-dashboard-model';

const ICONS: Record<string, LucideIcon> = {
    database: Database,
    cache: Zap,
    outbox: Layers,
    queues: Activity,
    tracking: MapPin,
    realtime: Radio,
};

const STATE_DOT: Record<ServiceState, string> = {
    ok: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    unknown: 'bg-line-strong',
    off: 'bg-line-strong',
};

const STATE_TEXT: Record<ServiceState, string> = {
    ok: 'text-success-strong',
    warning: 'text-warning-strong',
    danger: 'text-danger-strong',
    unknown: 'text-ink-soft',
    off: 'text-ink-soft',
};

const OVERALL: Record<
    SystemHealth['status'],
    { label: string; className: string }
> = {
    healthy: {
        label: 'Healthy',
        className: 'bg-success-soft text-success-strong',
    },
    degraded: {
        label: 'Degraded',
        className: 'bg-warning-soft text-warning-strong',
    },
    unhealthy: {
        label: 'Unhealthy',
        className: 'bg-danger-soft text-danger-strong',
    },
};

export function SystemHealthPanel({
    health,
    rows,
    error,
    loading,
    checkedAt,
    onRefresh,
}: {
    health: SystemHealth | null;
    rows: Subsystem[];
    error: string | null;
    loading: boolean;
    checkedAt: number | null;
    onRefresh: () => void;
}) {
    const [showHealthyDetails, setShowHealthyDetails] = useState(false);
    const overall = health ? OVERALL[health.status] : null;
    const failingRows = rows.filter((row) => row.state !== 'ok');
    const healthyRows = rows.filter((row) => row.state === 'ok');

    return (
        <section
            aria-labelledby="admin-health-heading"
            data-surface-card=""
            data-elevation={failingRows.length > 0 ? '2' : '1'}
            data-tone={failingRows.length > 0 ? 'alert' : 'default'}
            className={cn(
                'overflow-clip rounded-xl border border-border-raised bg-surface',
                failingRows.length > 0 ? 'elevation-2' : 'elevation-1',
            )}
        >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-raised bg-surface-subtle px-4 py-2.5 sm:px-5">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h2
                        id="admin-health-heading"
                        className="text-sm font-semibold text-ink"
                    >
                        System health
                    </h2>
                    {overall && (
                        <span
                            className={cn(
                                'rounded-full px-2 py-0.5 text-xs font-semibold',
                                overall.className,
                            )}
                        >
                            {overall.label}
                        </span>
                    )}
                    <span
                        className="text-xs text-ink-soft tabular-nums"
                        aria-live="polite"
                    >
                        {error
                            ? `Last check failed · ${error}`
                            : checkedAt
                              ? `Checked ${formatClockTime(new Date(checkedAt))} · every 30 s`
                              : 'Checking…'}
                    </span>
                </div>
                <Button
                    variant="secondary"
                    size="sm"
                    onClick={onRefresh}
                    disabled={loading}
                    className="gap-1.5"
                >
                    <RefreshCw
                        className={cn(
                            'size-3.5',
                            loading &&
                                'animate-spin motion-reduce:animate-none',
                        )}
                        aria-hidden="true"
                    />
                    {loading ? 'Checking…' : 'Check now'}
                </Button>
            </div>

            {failingRows.length > 0 && (
                <ul className="divide-y divide-line border-b border-line">
                    {failingRows.map((row) => (
                        <SubsystemCard key={row.key} row={row} highlight />
                    ))}
                </ul>
            )}

            {healthyRows.length > 0 && (
                <>
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                        <p className="text-xs font-medium text-ink">
                            {failingRows.length === 0
                                ? `${rows.length} ${rows.length === 1 ? 'system' : 'systems'} healthy`
                                : `${healthyRows.length} healthy`}
                        </p>
                        <button
                            type="button"
                            aria-expanded={showHealthyDetails}
                            onClick={() =>
                                setShowHealthyDetails((open) => !open)
                            }
                            className="inline-flex min-h-8 items-center rounded-md px-2.5 text-xs font-semibold text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            {showHealthyDetails
                                ? 'Hide details'
                                : 'Show details'}
                        </button>
                    </div>
                    {showHealthyDetails && (
                        <ul className="grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
                            {healthyRows.map((row) => (
                                <SubsystemCard key={row.key} row={row} />
                            ))}
                        </ul>
                    )}
                </>
            )}
        </section>
    );
}

function SubsystemCard({
    row,
    highlight = false,
}: {
    row: Subsystem;
    highlight?: boolean;
}) {
    const Icon = ICONS[row.key] ?? Activity;

    return (
        <li
            className={cn(
                'bg-surface p-4 sm:p-5',
                highlight &&
                    row.state === 'danger' &&
                    'border-l-4 border-l-danger-solid',
                highlight &&
                    row.state === 'warning' &&
                    'border-l-4 border-l-warning',
            )}
        >
            <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-ink-soft">
                    <Icon className="size-3.5" aria-hidden="true" />
                    {row.label}
                </span>
                <span
                    className={cn(
                        'inline-flex items-center gap-1.5 font-semibold',
                        STATE_TEXT[row.state],
                    )}
                >
                    <span
                        className={cn(
                            'size-1.5 rounded-full',
                            STATE_DOT[row.state],
                        )}
                        aria-hidden="true"
                    />
                    {row.status}
                </span>
            </div>
            <p className="mt-2 text-lg font-semibold tracking-tight text-ink tabular-nums">
                {row.value}
            </p>
            <p className="text-xs text-ink-soft">{row.detail}</p>
        </li>
    );
}
