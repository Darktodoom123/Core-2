import { Link } from '@inertiajs/react';
import {
    Ban,
    Bot,
    CalendarX2,
    Check,
    CheckCircle2,
    ClipboardCheck,
    Fuel,
    HeartPulse,
    Hourglass,
    Siren,
    Timer,
    TrendingUp,
    TriangleAlert,
    UserRoundCog,
    UserX,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { SosAcknowledgeControl } from '@/components/sos/sos-acknowledge-control';
import {
    Button,
    buttonVariants,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    HandledTodayItemViewModel,
    WorkspaceSection,
} from '@/types/workspace';
import type { DoNowIcon, DoNowItem, DoNowTone } from './today-model';
import { handledTodayTarget } from './today-model';

export interface DoNowNavigate {
    (section: WorkspaceSection, params?: Record<string, string>): void;
}

export const ICONS: Record<DoNowIcon, LucideIcon> = {
    sos: Siren,
    declined: UserX,
    delayed: Timer,
    blocked: Ban,
    readiness: UsersRound,
    conflict: CalendarX2,
    approval: ClipboardCheck,
    fuel: Fuel,
    ai: Bot,
    hours: Hourglass,
    anomaly: TrendingUp,
    health: HeartPulse,
    access: UserRoundCog,
    permit: TriangleAlert,
};

function iconTileClasses(icon: DoNowIcon, tone: DoNowTone): string {
    if (icon === 'sos') {
        return 'border border-danger/35 bg-surface text-danger';
    }

    if (icon === 'fuel' || icon === 'ai') {
        return 'bg-info-soft text-info';
    }

    if (tone === 'danger') {
        return 'bg-danger-soft text-danger';
    }

    if (tone === 'warning') {
        return 'bg-warning-soft text-warning';
    }

    return 'bg-pill-neutral text-ink-soft';
}

function emptyTitle(sosActive: boolean): string {
    return sosActive
        ? 'Nothing else needs you right now'
        : 'Nothing needs you right now';
}

function formatHistoryTime(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
        return null;
    }

    return parsed.toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
    });
}

/**
 * Penpot M01 / A01 unified "Do now" card:
 * - Active SOS appears as Row #1 with `#FFF5F4` tint, 3px crimson left accent,
 *   solid crimson Acknowledge control, and Open button.
 * - Remaining items render as calm 2-line rows with 40x40 soft icon tiles
 *   and right-aligned white bordered action buttons.
 * - Optional inline "Handled today" section sits at the bottom of the same card
 *   (expanded by default, green "{N} done" pill) matching Penpot M01.
 */
export function DoNowList({
    items,
    handledToday,
    availableSections = [],
    loadingNote,
    sosActive = false,
    promoteTopAction = false,
    focusNote,
    onOpenSchedule,
    onNavigate,
    onOpenHos,
    className,
}: {
    items: DoNowItem[];
    handledToday?: HandledTodayItemViewModel[];
    availableSections?: WorkspaceSection[];
    /** Shown under the list while part of its data is still loading or failed. */
    loadingNote?: ReactNode;
    /** An SOS is in the strip but not in this list, so an empty list is not all clear. */
    sosActive?: boolean;
    /** Kept for prop compatibility; Penpot M01 uses calm white bordered buttons inside Do now. */
    promoteTopAction?: boolean;
    focusNote?: string | null;
    onOpenSchedule?: () => void;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
    className?: string;
}) {
    void promoteTopAction;
    void focusNote;
    void onOpenSchedule;

    const showHandledInline = handledToday !== undefined;
    const sosCount = items.filter((item) => item.icon === 'sos').length;
    const actionCount = items.length - sosCount;

    return (
        <SectionCard
            aria-label="Do now"
            className={cn('flex min-h-0 flex-col', className)}
        >
            <SectionCardHeader
                title="Do now"
                description={
                    items.length === 0
                        ? emptyTitle(sosActive)
                        : `${items.length} ${items.length === 1 ? 'item needs' : 'items need'} attention`
                }
                actions={
                    items.length > 0 ? (
                        <span
                            className={cn(
                                'inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold tabular-nums',
                                sosCount > 0
                                    ? 'bg-warning-soft text-warning-strong'
                                    : 'bg-pill-neutral text-ink-soft',
                            )}
                        >
                            {sosCount > 0
                                ? actionCount > 0
                                    ? `${sosCount} SOS · ${actionCount} action`
                                    : `${sosCount} SOS`
                                : `${items.length} open`}
                        </span>
                    ) : undefined
                }
            />

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {items.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-subtle text-success-strong">
                            <CheckCircle2
                                className="h-5 w-5"
                                aria-hidden="true"
                            />
                        </div>
                        <p className="text-sm font-semibold text-ink">
                            {sosActive ? 'The SOS is above' : 'All clear'}
                        </p>
                        <p className="max-w-xs text-xs leading-5 text-muted">
                            {sosActive
                                ? 'Nothing else is waiting on this list.'
                                : 'New SOS calls, blockers, conflicts, and fuel requests will appear here as they arrive.'}
                        </p>
                    </div>
                ) : (
                    <ol aria-label="Do now" className="divide-y divide-line">
                        {items.map((item) => (
                            <DoNowRow
                                key={item.key}
                                item={item}
                                onNavigate={onNavigate}
                                onOpenHos={onOpenHos}
                            />
                        ))}
                    </ol>
                )}

                {loadingNote && (
                    <p className="border-t border-line bg-canvas/60 px-5 py-2.5 text-xs text-muted">
                        {loadingNote}
                    </p>
                )}

                {showHandledInline && (
                    <section
                        aria-labelledby="handled-today-heading"
                        className="border-t border-line bg-surface"
                    >
                        <div className="flex items-center justify-between gap-2 px-5 pt-3.5 pb-2">
                            <h3
                                id="handled-today-heading"
                                className="text-xs font-semibold text-muted"
                            >
                                Handled today
                            </h3>
                            <span className="inline-flex h-5 items-center rounded-full border border-line bg-surface-subtle px-2 text-[11px] font-semibold text-success-strong tabular-nums">
                                {handledToday.length} done
                            </span>
                        </div>

                        {handledToday.length === 0 ? (
                            <p className="px-5 pb-4 text-xs text-muted">
                                Nothing handled yet today.
                            </p>
                        ) : (
                            <ul
                                id="handled-today-list"
                                aria-label="Handled today"
                                className="divide-y divide-line/70 pb-1"
                            >
                                {handledToday.map((entry) => {
                                    const timeLabel = formatHistoryTime(
                                        entry.occurred_at,
                                    );
                                    const target = handledTodayTarget(
                                        entry,
                                        availableSections,
                                    );
                                    const actionName = `Open ${entry.label}: ${entry.summary}`;

                                    return (
                                        <li
                                            key={entry.id}
                                            className="flex items-center justify-between gap-3 px-5 py-2 text-xs"
                                        >
                                            <div className="flex min-w-0 items-center gap-2.5">
                                                <span
                                                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line bg-surface-subtle text-success-strong"
                                                    aria-hidden="true"
                                                >
                                                    <Check className="h-3 w-3" />
                                                </span>
                                                <p className="min-w-0 truncate text-ink-soft">
                                                    <span className="font-medium text-ink">
                                                        {entry.label}
                                                    </span>
                                                    {entry.summary && (
                                                        <span>
                                                            {' '}
                                                            · {entry.summary}
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-2.5">
                                                {entry.occurred_at &&
                                                    timeLabel && (
                                                        <time
                                                            dateTime={
                                                                entry.occurred_at
                                                            }
                                                            className="whitespace-nowrap text-muted tabular-nums"
                                                        >
                                                            {timeLabel}
                                                        </time>
                                                    )}
                                                {target?.kind === 'link' ? (
                                                    <Link
                                                        href={target.href}
                                                        aria-label={actionName}
                                                        className="font-semibold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                    >
                                                        Open
                                                    </Link>
                                                ) : target?.kind ===
                                                  'section' ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            onNavigate(
                                                                target.section,
                                                                target.params,
                                                            )
                                                        }
                                                        aria-label={actionName}
                                                        className="font-semibold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                    >
                                                        Open
                                                    </button>
                                                ) : null}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                )}
            </div>
        </SectionCard>
    );
}

function DoNowRow({
    item,
    onNavigate,
    onOpenHos,
}: {
    item: DoNowItem;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
}) {
    const Icon = ICONS[item.icon];
    const isSos = item.icon === 'sos';

    return (
        <li
            className={cn(
                'grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 px-5 py-3.5 transition-colors sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]',
                isSos
                    ? 'bg-danger-row shadow-[inset_0_0_0_1px_var(--color-danger)]'
                    : 'hover:bg-canvas/70',
            )}
        >
            <span
                className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-lg',
                    iconTileClasses(item.icon, item.tone),
                )}
                aria-hidden="true"
            >
                <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
                <p
                    className={cn(
                        'truncate text-sm font-semibold',
                        isSos ? 'text-danger' : 'text-ink',
                    )}
                >
                    {item.title}
                </p>
                <p
                    className={cn(
                        'mt-0.5 truncate text-xs',
                        isSos ? 'text-danger-strong' : 'text-muted',
                    )}
                >
                    {item.facts}
                    {item.when && <span> · {item.when}</span>}
                </p>
            </div>
            <div className="col-start-2 flex flex-wrap items-center justify-end gap-2 sm:col-start-3">
                <DoNowAction
                    item={item}
                    onNavigate={onNavigate}
                    onOpenHos={onOpenHos}
                />
            </div>
        </li>
    );
}

function DoNowAction({
    item,
    onNavigate,
    onOpenHos,
}: {
    item: DoNowItem;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
}) {
    const action = item.action;

    if (action === null) {
        return null;
    }

    if (action.kind === 'sos') {
        return (
            <div className="flex items-center gap-2">
                {action.incident.can_acknowledge && (
                    <SosAcknowledgeControl
                        incident={action.incident}
                        size="sm"
                    />
                )}
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onNavigate('sos')}
                    aria-label={`${action.label}: ${item.title}`}
                >
                    Open
                </Button>
            </div>
        );
    }

    if (action.kind === 'hos') {
        return (
            <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenHos?.(action.assetId)}
                aria-label={item.actionLabel}
            >
                {action.label}
            </Button>
        );
    }

    if (action.kind === 'link') {
        return (
            <Link
                href={action.href}
                aria-label={item.actionLabel}
                className={buttonVariants({
                    variant: 'secondary',
                    size: 'sm',
                })}
            >
                {action.label}
            </Link>
        );
    }

    return (
        <Button
            size="sm"
            variant="secondary"
            onClick={() => onNavigate(action.section, action.params)}
            aria-label={item.actionLabel}
        >
            {action.label}
        </Button>
    );
}
