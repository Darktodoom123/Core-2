import { Link } from '@inertiajs/react';
import {
    ArrowRight,
    Ban,
    Bot,
    CalendarX2,
    CheckCircle2,
    ClipboardCheck,
    Fuel,
    HeartPulse,
    Hourglass,
    Siren,
    TrendingUp,
    UserRoundCog,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { SosAcknowledgeControl } from '@/components/sos/sos-acknowledge-control';
import {
    Badge,
    Button,
    buttonVariants,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import type { WorkspaceSection } from '@/types/workspace';
import type { DoNowIcon, DoNowItem, DoNowTone } from './today-model';

export interface DoNowNavigate {
    (section: WorkspaceSection, params?: Record<string, string>): void;
}

const ICONS: Record<DoNowIcon, LucideIcon> = {
    sos: Siren,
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
};

const TONE_ICON: Record<DoNowTone, string> = {
    danger: 'bg-danger-soft text-danger-strong',
    warning: 'bg-warning-soft text-warning-strong',
    neutral: 'bg-surface-subtle text-ink-soft',
};

const ICON_CATEGORY_LABEL: Record<DoNowIcon, string> = {
    sos: 'Emergency SOS',
    blocked: 'Asset blocked',
    readiness: 'Readiness blocker',
    conflict: 'Schedule conflict',
    approval: 'Approval waiting',
    fuel: 'Fuel request',
    ai: 'AI suggestion · advisory only',
    hours: 'DOLE-OSHC hours',
    anomaly: 'Fuel anomaly',
    health: 'Platform health',
    access: 'Access & credentials',
};

const TONE_BADGE_VARIANT: Record<DoNowTone, 'danger' | 'warning' | 'default'> =
    {
        danger: 'danger',
        warning: 'warning',
        neutral: 'default',
    };

/**
 * Today's v3 Command Briefing (Penpot M01 / A01):
 * - Item #1 renders inside the elevated `Next decision · 1 of N` Focus Card
 *   (`elevation={2}`, `accent="brand-top"`) with the single gold primary CTA,
 *   a quiet `Skip` control that cycles the focused item, and an optional
 *   bottom available-crane strip.
 * - Remaining items render inside the quieter `Also waiting` sheet below.
 */
export function DoNowList({
    items,
    loadingNote,
    promoteTopAction = false,
    focusNote,
    onOpenSchedule,
    onNavigate,
    onOpenHos,
    className,
}: {
    items: DoNowItem[];
    /** Shown under the list while part of its data is still loading or failed. */
    loadingNote?: ReactNode;
    promoteTopAction?: boolean;
    /** Optional bottom strip on the Focus Card (e.g. next available crane). */
    focusNote?: string | null;
    onOpenSchedule?: () => void;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
    className?: string;
}) {
    const [focusIndex, setFocusIndex] = useState(0);

    if (items.length === 0) {
        return (
            <SectionCard
                aria-label="Do now"
                className={cn('flex min-h-0 flex-col', className)}
            >
                <SectionCardHeader
                    title="Do now"
                    description="Nothing needs you right now"
                />
                <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-center">
                    <CheckCircle2
                        className="h-6 w-6 text-success"
                        aria-hidden="true"
                    />
                    <p className="text-sm font-semibold text-ink">All clear</p>
                    <p className="max-w-xs text-xs text-ink-soft">
                        New SOS calls, blockers, conflicts and decisions will
                        appear here as they arrive.
                    </p>
                </div>
                {loadingNote && (
                    <p className="border-t border-line px-4 py-2 text-xs text-ink-soft">
                        {loadingNote}
                    </p>
                )}
            </SectionCard>
        );
    }

    const boundedIndex = focusIndex % items.length;
    const focusItem = items[boundedIndex];
    const waitingItems = [
        ...items.slice(boundedIndex + 1),
        ...items.slice(0, boundedIndex),
    ];
    const FocusIcon = ICONS[focusItem.icon];

    return (
        <section
            aria-label="Do now"
            className={cn('flex min-h-0 flex-col gap-3', className)}
        >
            <h2 className="sr-only">Do now</h2>
            <ol
                aria-label="Do now"
                className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
            >
                {/* Hero Focus Card: Next decision · 1 of N (Penpot v3 M01 / A01) */}
                <li
                    key={focusItem.key}
                    data-focus-card="true"
                    data-surface-card=""
                    data-elevation="2"
                    data-tone="default"
                    data-accent="brand-top"
                    className="elevation-2 shrink-0 overflow-clip rounded-xl border border-border-raised bg-surface text-ink"
                >
                    <div className="space-y-3 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold tracking-[0.06em] text-ink-soft uppercase tabular-nums">
                                Next decision · {boundedIndex + 1} of{' '}
                                {items.length}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                    variant={TONE_BADGE_VARIANT[focusItem.tone]}
                                    size="sm"
                                >
                                    <FocusIcon
                                        className="h-3 w-3 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        {ICON_CATEGORY_LABEL[focusItem.icon]}
                                    </span>
                                </Badge>
                                {focusItem.when && (
                                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-soft tabular-nums">
                                        {focusItem.when}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="space-y-1">
                            <p className="text-lg leading-snug font-semibold tracking-[-0.015em] text-ink sm:text-[1.375rem]">
                                {focusItem.title}
                            </p>
                            <p className="text-sm leading-5 text-ink-soft">
                                {focusItem.facts}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            <DoNowAction
                                item={focusItem}
                                promote={promoteTopAction}
                                size="md"
                                onNavigate={onNavigate}
                                onOpenHos={onOpenHos}
                            />
                            {items.length > 1 && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="quiet"
                                    onClick={() =>
                                        setFocusIndex(
                                            (prev) => (prev + 1) % items.length,
                                        )
                                    }
                                    aria-label="Skip to next decision"
                                >
                                    Skip
                                </Button>
                            )}
                        </div>
                    </div>

                    {focusNote && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-subtle px-4 py-2.5 text-xs text-ink-soft sm:px-5">
                            <span className="font-medium text-ink">
                                {focusNote}
                            </span>
                            {onOpenSchedule && (
                                <button
                                    type="button"
                                    onClick={onOpenSchedule}
                                    className="inline-flex items-center gap-1 font-semibold text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    <span>Schedule</span>
                                    <ArrowRight
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>
                    )}
                </li>

                {/* Remaining items in the quieter Also waiting sheet */}
                {waitingItems.length > 0 && (
                    <li
                        role="presentation"
                        className="elevation-1 flex min-h-0 flex-1 flex-col overflow-clip rounded-xl border border-border-raised bg-surface"
                    >
                        <div className="flex items-center justify-between gap-2 border-b border-border-raised bg-surface-subtle px-4 py-2.5">
                            <span className="text-xs font-semibold text-ink-soft">
                                Also waiting
                            </span>
                            <span className="text-xs text-ink-soft tabular-nums">
                                {waitingItems.length}{' '}
                                {waitingItems.length === 1 ? 'item' : 'items'}
                            </span>
                        </div>
                        <ul
                            aria-label="Also waiting"
                            className="min-h-0 flex-1 divide-y divide-line overflow-y-auto"
                        >
                            {waitingItems.map((item) => (
                                <DoNowRow
                                    key={item.key}
                                    item={item}
                                    promote={false}
                                    onNavigate={onNavigate}
                                    onOpenHos={onOpenHos}
                                />
                            ))}
                        </ul>
                    </li>
                )}
            </ol>

            {loadingNote && (
                <p className="rounded-lg border border-line bg-surface px-4 py-2 text-xs text-ink-soft">
                    {loadingNote}
                </p>
            )}
        </section>
    );
}

function DoNowRow({
    item,
    promote = false,
    onNavigate,
    onOpenHos,
}: {
    item: DoNowItem;
    promote?: boolean;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
}) {
    const Icon = ICONS[item.icon];

    return (
        <li
            className={cn(
                'grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-2.5 transition-colors hover:bg-surface-subtle sm:grid-cols-[2rem_minmax(0,1fr)_auto]',
                item.icon === 'sos' && 'bg-danger-soft/40',
            )}
        >
            <span
                className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg',
                    TONE_ICON[item.tone],
                )}
                aria-hidden="true"
            >
                <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">
                    {item.title}
                </p>
                <p className="truncate text-xs text-ink-soft">
                    {item.facts}
                    {item.when && (
                        <span className="sm:hidden"> · {item.when}</span>
                    )}
                </p>
            </div>
            <div className="col-start-2 flex items-center justify-end gap-2.5 sm:col-start-3">
                {item.when && (
                    <span className="hidden rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-soft tabular-nums sm:inline-flex">
                        {item.when}
                    </span>
                )}
                <DoNowAction
                    item={item}
                    promote={promote}
                    size="sm"
                    onNavigate={onNavigate}
                    onOpenHos={onOpenHos}
                />
            </div>
        </li>
    );
}

function DoNowAction({
    item,
    promote = false,
    size = 'sm',
    onNavigate,
    onOpenHos,
}: {
    item: DoNowItem;
    promote?: boolean;
    size?: 'sm' | 'md';
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
}) {
    const action = item.action;

    if (action === null) {
        return null;
    }

    const buttonVariant = promote ? 'primary' : 'secondary';

    if (action.kind === 'sos') {
        // Responders acknowledge in place; everyone else opens the incident.
        return action.incident.can_acknowledge ? (
            <SosAcknowledgeControl incident={action.incident} size="sm" />
        ) : (
            <Button
                size={size}
                variant="secondary"
                onClick={() => onNavigate('sos')}
                aria-label={`${action.label}: ${item.title}`}
            >
                {action.label}
            </Button>
        );
    }

    if (action.kind === 'hos') {
        return (
            <Button
                size={size}
                variant={buttonVariant}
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
                    variant: buttonVariant,
                    size,
                })}
            >
                {action.label}
            </Link>
        );
    }

    return (
        <Button
            size={size}
            variant={buttonVariant}
            onClick={() => onNavigate(action.section, action.params)}
            aria-label={item.actionLabel}
        >
            {action.label}
        </Button>
    );
}
