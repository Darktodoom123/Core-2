import { Link } from '@inertiajs/react';
import {
    Check,
    ChevronDown,
    Clock3,
    Construction,
    TriangleAlert,
    UserCheck,
} from 'lucide-react';
import { useState } from 'react';
import { dispatchDetailHref } from '@/components/dashboards/manager/manager-dashboard-model';
import { Button, buttonVariants } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { cn } from '@/lib/utils';
import type {
    HandledTodayItemViewModel,
    WorkspaceSection,
} from '@/types/workspace';
import { ICONS } from './do-now-list';
import type { DoNowNavigate } from './do-now-list';
import type {
    DoNowIcon,
    DoNowItem,
    DoNowStatusTone,
    DoNowTone,
} from './today-model';
import { handledTodayTarget } from './today-model';

const STATUS_PILL: Record<DoNowStatusTone, string> = {
    info: 'bg-info-soft text-info',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
    success: 'bg-success-soft text-success',
    neutral: 'bg-pill-neutral text-neutral-fg',
};

const STATUS_DOT: Record<DoNowStatusTone, string> = {
    info: 'bg-info',
    warning: 'bg-warning',
    danger: 'bg-danger',
    success: 'bg-success',
    neutral: 'bg-neutral-fg',
};

/** v3 M01 icon tiles: 32 px, radius 8, soft tone fill. */
function tileClasses(icon: DoNowIcon, tone: DoNowTone): string {
    if (icon === 'fuel' || icon === 'ai') {
        return 'bg-info-soft text-info';
    }

    if (icon === 'hours' || tone === 'warning') {
        return 'bg-warning-soft text-warning';
    }

    if (tone === 'danger') {
        return 'bg-danger-soft text-danger';
    }

    return 'bg-pill-neutral text-neutral-fg';
}

function itemIcon(icon: DoNowIcon) {
    return icon === 'hours' ? Clock3 : ICONS[icon];
}

function actionTarget(
    item: DoNowItem,
    onNavigate: DoNowNavigate,
    onOpenHos?: (assetId: number) => void,
): { href?: string; onClick?: () => void } | null {
    const action = item.action;

    if (!action) {
        return null;
    }

    switch (action.kind) {
        case 'link':
            return { href: action.href };
        case 'section':
            return {
                onClick: () => onNavigate(action.section, action.params),
            };
        case 'hos':
            return { onClick: () => onOpenHos?.(action.assetId) };
        case 'sos':
            return { onClick: () => onNavigate('sos') };
    }
}

function ActionButton({
    item,
    variant,
    size,
    className,
    onNavigate,
    onOpenHos,
    children,
}: {
    item: DoNowItem;
    variant: 'primary' | 'secondary';
    size: 'md' | 'xl';
    className?: string;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
    children: React.ReactNode;
}) {
    const target = actionTarget(item, onNavigate, onOpenHos);

    if (!target) {
        return null;
    }

    if (target.href) {
        return (
            <Link
                href={target.href}
                aria-label={item.actionLabel}
                className={buttonVariants({ variant, size, className })}
            >
                {children}
            </Link>
        );
    }

    return (
        <Button
            variant={variant}
            size={size}
            className={className}
            onClick={target.onClick}
            aria-label={item.actionLabel}
        >
            {children}
        </Button>
    );
}

/** v3 M01 "Next decision" hero: the one decision that needs the manager now. */
export function TodayHero({
    item,
    position,
    total,
    whenLabel,
    nextFreeCrane,
    onSkip,
    onNavigate,
    onOpenHos,
}: {
    item: DoNowItem;
    position: number;
    /** Null until every source is checked: the number would jump. */
    total: number | null;
    /** "Wed 11 Nov, 14:00" for the dispatch the decision is about. */
    whenLabel: string | null;
    nextFreeCrane: string | null;
    onSkip: (() => void) | null;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
}) {
    const job = item.job;
    const facts = job
        ? [item.folded, job.title, job.site, whenLabel]
              .filter(Boolean)
              .join(' · ')
        : [item.facts, item.when].filter(Boolean).join(' · ');

    return (
        <section
            aria-labelledby="today-hero-title"
            className="rounded-xl border border-line bg-surface px-4 pt-[22px] pb-4 shadow-(--shadow-hero) sm:px-8"
        >
            <div className="flex items-start justify-between gap-4">
                <p className="text-xs font-bold text-warning">
                    {total === null
                        ? 'Next decision'
                        : `Next decision · ${position} of ${total}`}
                </p>
                <div className="-mt-1 flex shrink-0 items-center gap-[3px]">
                    {job && <CanonicalStatusBadge status={job.status} />}
                    {!job && item.status && <StatusPill status={item.status} />}
                </div>
            </div>

            <h2
                id="today-hero-title"
                className="mt-[9px] text-2xl leading-[29px] font-bold break-words text-ink"
            >
                {item.title}
            </h2>
            {facts && (
                <p className="mt-[7px] text-sm leading-5 break-words text-ink-soft">
                    {facts}
                </p>
            )}

            <div className="mt-[19px] flex flex-wrap items-center gap-3">
                {item.action && (
                    <ActionButton
                        item={item}
                        variant="primary"
                        size="xl"
                        className="gap-2 px-4 max-sm:w-full"
                        onNavigate={onNavigate}
                        onOpenHos={onOpenHos}
                    >
                        {job && (
                            <UserCheck className="h-4 w-4" aria-hidden="true" />
                        )}
                        {item.action.label}
                    </ActionButton>
                )}
                {job && (
                    <Link
                        href={dispatchDetailHref(job.id)}
                        className={buttonVariants({
                            variant: 'secondary',
                            size: 'md',
                        })}
                    >
                        Open dispatch
                    </Link>
                )}
                {onSkip && (
                    <Button
                        variant="quiet"
                        size="md"
                        onClick={onSkip}
                        aria-label={`Skip: ${item.title}`}
                    >
                        Skip
                    </Button>
                )}
            </div>

            {item.needs && (
                <p className="mt-5 flex min-h-10 items-center gap-2.5 px-3 text-[13px] text-ink">
                    <TriangleAlert
                        className="h-4 w-4 shrink-0 text-warning"
                        aria-hidden="true"
                    />
                    Can&apos;t be activated yet. {item.needs}
                </p>
            )}
            {nextFreeCrane && (
                <p className="mt-2 flex min-h-11 w-[576px] max-w-full items-center gap-2.5 rounded-lg bg-surface-subtle px-3.5 py-2 text-[13px] font-semibold text-ink">
                    <Construction
                        className="h-4 w-4 shrink-0 text-ink-soft"
                        aria-hidden="true"
                    />
                    {nextFreeCrane}
                </p>
            )}
        </section>
    );
}

function StatusPill({
    status,
}: {
    status: { label: string; tone: DoNowStatusTone };
}) {
    return (
        <span
            className={cn(
                'inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
                STATUS_PILL[status.tone],
            )}
        >
            <span
                className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    STATUS_DOT[status.tone],
                )}
                aria-hidden="true"
            />
            {status.label}
        </span>
    );
}

/** v3 M01 "Also waiting": everything after the hero, 68 px rows that
 * grow when the text needs a second line. On a phone the state and the action
 * sit under the text. */
export function AlsoWaiting({
    items,
    isChecking = false,
    onNavigate,
    onOpenHos,
}: {
    items: DoNowItem[];
    /** Today's jobs are still being checked, so more rows may follow. */
    isChecking?: boolean;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
}) {
    if (items.length === 0) {
        return null;
    }

    return (
        <section
            aria-labelledby="also-waiting-heading"
            className="rounded-xl border border-line bg-surface shadow-(--shadow-card)"
        >
            <h2
                id="also-waiting-heading"
                className="flex h-[54px] items-center gap-3 border-b border-divider px-6 text-[15px] font-bold text-ink"
            >
                Also waiting
                <span className="text-[13px] font-semibold text-muted tabular-nums">
                    {isChecking ? 'Still checking…' : items.length}
                </span>
            </h2>
            <ol aria-label="Also waiting" className="divide-y divide-divider">
                {items.map((item) => {
                    const Icon = itemIcon(item.icon);

                    return (
                        <li
                            key={item.key}
                            className="flex min-h-[68px] items-start gap-3 px-4 py-3 sm:items-center sm:gap-4 sm:px-6"
                        >
                            <span
                                className={cn(
                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                    tileClasses(item.icon, item.tone),
                                )}
                                aria-hidden="true"
                            >
                                <Icon className="h-4 w-4" />
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                                <div className="min-w-0 sm:flex-1">
                                    <p className="text-sm leading-[18px] font-semibold break-words text-ink">
                                        {item.title}
                                    </p>
                                    <p className="mt-1 text-[13px] leading-[18px] break-words text-muted">
                                        {[item.facts, item.when]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                </div>
                                {item.status && (
                                    <span className="flex shrink-0">
                                        <StatusPill status={item.status} />
                                    </span>
                                )}
                                <ActionButton
                                    item={item}
                                    variant="secondary"
                                    size="md"
                                    className="min-w-[84px] self-start sm:self-center"
                                    onNavigate={onNavigate}
                                    onOpenHos={onOpenHos}
                                >
                                    {item.action?.label}
                                </ActionButton>
                            </div>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}

function formatHistoryTime(value: string | null | undefined): string | null {
    const parsed = value ? new Date(value) : null;

    return parsed && !Number.isNaN(parsed.getTime())
        ? parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
        : null;
}

/** v3 M01 "Handled today · N done": a closed summary that opens in place. */
/** The server sends the signed-in person's newest actions, up to this many. */
const HANDLED_LIMIT = 12;

function handledCount(count: number): string {
    if (count >= HANDLED_LIMIT) {
        return `your latest ${count} actions`;
    }

    return `${count} ${count === 1 ? 'action' : 'actions'} by you`;
}

export function HandledToday({
    entries,
    availableSections,
    onNavigate,
}: {
    entries: HandledTodayItemViewModel[];
    availableSections: WorkspaceSection[];
    onNavigate: DoNowNavigate;
}) {
    const [open, setOpen] = useState(false);

    return (
        <section className="rounded-lg border border-line bg-surface-subtle">
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-controls="handled-today-list"
                className="flex h-12 w-full items-center gap-2.5 rounded-lg px-5 text-left text-sm font-semibold text-ink-soft"
            >
                <Check
                    className="h-4 w-4 shrink-0 text-success"
                    aria-hidden="true"
                />
                <span className="flex-1">
                    Handled today · {handledCount(entries.length)}
                </span>
                <ChevronDown
                    className={cn(
                        'h-4 w-4 shrink-0 transition-transform',
                        open && 'rotate-180',
                    )}
                    aria-hidden="true"
                />
            </button>
            {open && (
                <ul
                    id="handled-today-list"
                    aria-label="Handled today"
                    className="divide-y divide-divider border-t border-line"
                >
                    {entries.length === 0 && (
                        <li className="px-5 py-3 text-[13px] text-muted">
                            Nothing handled yet today.
                        </li>
                    )}
                    {entries.map((entry) => {
                        const time = formatHistoryTime(entry.occurred_at);
                        const target = handledTodayTarget(
                            entry,
                            availableSections,
                        );
                        const name = `Open ${entry.label}: ${entry.summary}`;

                        return (
                            <li
                                key={entry.id}
                                className="flex items-center justify-between gap-3 px-5 py-2.5 text-[13px]"
                            >
                                <p className="min-w-0 break-words text-ink-soft">
                                    <span className="font-semibold text-ink">
                                        {entry.label}
                                    </span>
                                    {entry.summary && (
                                        <span> · {entry.summary}</span>
                                    )}
                                </p>
                                <span className="flex shrink-0 items-center gap-3">
                                    {time && entry.occurred_at && (
                                        <time
                                            dateTime={entry.occurred_at}
                                            className="text-muted tabular-nums"
                                        >
                                            {time}
                                        </time>
                                    )}
                                    {target?.kind === 'link' && (
                                        <Link
                                            href={target.href}
                                            aria-label={name}
                                            className="inline-flex min-h-7 items-center rounded-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                        >
                                            Open
                                        </Link>
                                    )}
                                    {target?.kind === 'section' && (
                                        <button
                                            type="button"
                                            aria-label={name}
                                            onClick={() =>
                                                onNavigate(
                                                    target.section,
                                                    target.params,
                                                )
                                            }
                                            className="inline-flex min-h-7 items-center rounded-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                        >
                                            Open
                                        </button>
                                    )}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
