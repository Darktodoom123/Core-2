import { Link } from '@inertiajs/react';
import {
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
import type { ReactNode } from 'react';
import { SosAcknowledgeControl } from '@/components/sos/sos-acknowledge-control';
import {
    Button,
    buttonVariants,
    SectionCard,
    SectionCardBody,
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

/**
 * Today's "Do now" list: one row per thing that needs a person, most urgent
 * first, each with one action. Rows the server is still loading are counted
 * once they arrive; nothing here changes a record except acknowledging an SOS.
 */
export function DoNowList({
    items,
    loadingNote,
    promoteTopAction = false,
    onNavigate,
    onOpenHos,
    className,
}: {
    items: DoNowItem[];
    /** Shown under the list while part of its data is still loading or failed. */
    loadingNote?: ReactNode;
    promoteTopAction?: boolean;
    onNavigate: DoNowNavigate;
    onOpenHos?: (assetId: number) => void;
    className?: string;
}) {
    return (
        <SectionCard className={cn('flex min-h-0 flex-col', className)}>
            <SectionCardHeader
                title="Do now"
                description={
                    items.length === 0
                        ? 'Nothing needs you right now'
                        : `${items.length} ${items.length === 1 ? 'item needs' : 'items need'} a person · most urgent first`
                }
            />
            {items.length === 0 ? (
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
            ) : (
                <SectionCardBody
                    flush
                    className="min-h-0 flex-1 overflow-y-auto"
                >
                    <ol aria-label="Do now">
                        {items.map((item, index) => (
                            <DoNowRow
                                key={item.key}
                                item={item}
                                promote={promoteTopAction && index === 0}
                                onNavigate={onNavigate}
                                onOpenHos={onOpenHos}
                            />
                        ))}
                    </ol>
                </SectionCardBody>
            )}
            {loadingNote && (
                <p className="border-t border-line px-4 py-2 text-xs text-ink-soft">
                    {loadingNote}
                </p>
            )}
        </SectionCard>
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
                'grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[2rem_minmax(0,1fr)_auto]',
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
                        <>
                            <span className="sm:hidden"> · {item.when}</span>
                        </>
                    )}
                </p>
            </div>
            <div className="col-start-2 flex items-center justify-end gap-3 sm:col-start-3">
                {item.when && (
                    <span className="hidden text-xs whitespace-nowrap text-ink-soft tabular-nums sm:inline">
                        {item.when}
                    </span>
                )}
                <DoNowAction
                    item={item}
                    promote={promote}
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
    onNavigate,
    onOpenHos,
}: {
    item: DoNowItem;
    promote?: boolean;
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
                size="sm"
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
                size="sm"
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
            variant={buttonVariant}
            onClick={() => onNavigate(action.section, action.params)}
            aria-label={item.actionLabel}
        >
            {action.label}
        </Button>
    );
}
