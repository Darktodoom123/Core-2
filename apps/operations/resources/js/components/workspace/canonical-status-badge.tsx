import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    ArrowUpRight,
    Ban,
    Check,
    ClipboardCheck,
    Clock,
    FileText,
    Flame,
    Hammer,
    Loader2,
    MapPin,
    Minus,
    Send,
    Truck,
    UserCheck,
    Wrench,
    X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CanonicalStatusValue, StatusViewModel } from '@/types/workspace';

export type StatusTone =
    'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger';

export type BadgeVariant = 'soft' | 'outline' | 'minimal';
export type BadgeSize = 'sm' | 'md' | 'lg';
export type StatusPresentation = 'pill' | 'inline';

/** Status → tone, taken from the v3 boards' pills (census of all 150 boards, 2026-11-28). */
export const statusTones: Record<CanonicalStatusValue, StatusTone> = {
    // Neutral grey (#E4E7EC / #475467): drafts, closed or declined states
    draft: 'neutral',
    routine: 'neutral',
    queued: 'neutral',
    withdrawn: 'neutral',
    cancelled: 'neutral',
    accepted: 'neutral',
    rejected: 'neutral',

    // Gold (#FFF3C4 / #6B4E00): scheduled dispatches, priority
    scheduled: 'brand',
    priority: 'brand',

    // Info blue (#E0EDFF / #175CD3): moving, waiting on someone, approved for the next step
    assigned: 'info',
    dispatching: 'info',
    forwarded: 'info',
    en_route: 'info',
    in_transit: 'info',
    arrived: 'info',
    working: 'info',
    processing: 'info',
    pending_approval: 'info',
    pending: 'info',
    approved: 'info',

    // Success green (#DCFAE6 / #067647)
    dispatched: 'success',
    completed: 'success',
    verified: 'success',
    logged: 'success',
    available: 'success',
    on_site: 'success',
    ready_for_service: 'success',

    // Warning amber (#FEF0C7 / #B54708)
    submitted: 'warning',
    maintenance: 'warning',
    under_inspection: 'warning',
    awaiting_parts: 'warning',

    // Danger red (#FEE4E2 / #B42318)
    under_maintenance: 'danger',
    expired: 'danger',
    emergency: 'danger',
    out_of_service: 'danger',
    unavailable: 'danger',
    failed: 'danger',
};

export const liveStatuses = new Set<CanonicalStatusValue>([
    'en_route',
    'in_transit',
    'working',
    'processing',
    'dispatching',
]);

export const statusIcons: Partial<Record<CanonicalStatusValue, LucideIcon>> = {
    draft: FileText,
    routine: Minus,
    queued: Clock,
    withdrawn: X,
    completed: Check,
    approved: Check,
    accepted: Check,
    logged: Check,
    available: Check,
    ready_for_service: Check,
    verified: Check,
    cancelled: X,
    rejected: X,
    failed: X,
    emergency: Flame,
    priority: AlertTriangle,
    expired: AlertTriangle,
    maintenance: Wrench,
    under_maintenance: Wrench,
    under_inspection: ClipboardCheck,
    awaiting_parts: Clock,
    out_of_service: Ban,
    unavailable: Ban,
    assigned: UserCheck,
    dispatched: Send,
    dispatching: Send,
    forwarded: ArrowUpRight,
    en_route: Truck,
    in_transit: Truck,
    arrived: MapPin,
    on_site: MapPin,
    working: Hammer,
    processing: Loader2,
    scheduled: Clock,
    submitted: Clock,
    pending: Clock,
    pending_approval: Clock,
};

export const toneClasses: Record<StatusTone, string> = {
    neutral: 'bg-pill-neutral text-neutral-fg',
    brand: 'bg-brand-soft text-brand-strong',
    info: 'bg-info-soft text-info',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    danger: 'bg-danger-soft text-danger',
};

export const variantToneClasses: Record<
    BadgeVariant,
    Record<StatusTone, string>
> = {
    soft: toneClasses,
    outline: {
        neutral: 'border border-line-strong bg-transparent text-ink-soft',
        brand: 'border border-brand-strong/40 bg-transparent text-brand-strong',
        info: 'border border-info-strong/40 bg-transparent text-info-strong',
        success:
            'border border-success-strong/40 bg-transparent text-success-strong',
        warning:
            'border border-warning-strong/40 bg-transparent text-warning-strong font-medium',
        danger: 'border border-danger-strong/40 bg-transparent text-danger-strong',
    },
    minimal: {
        neutral: 'border-transparent bg-transparent text-ink-soft',
        brand: 'border-transparent bg-transparent font-medium text-brand-strong',
        info: 'border-transparent bg-transparent font-medium text-info-strong',
        success:
            'border-transparent bg-transparent font-medium text-success-strong',
        warning:
            'border-transparent bg-transparent font-medium text-warning-strong',
        danger: 'border-transparent bg-transparent font-medium text-danger-strong',
    },
};

export const toneDotClasses: Record<StatusTone, string> = {
    neutral: 'bg-neutral-fg',
    brand: 'bg-brand-strong',
    info: 'bg-info',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
};

export const sizeClasses: Record<
    BadgeSize,
    { badge: string; dot: string; icon: string }
> = {
    sm: {
        badge: 'min-h-5 gap-1 px-2 py-0.5 text-xs',
        dot: 'h-1.5 w-1.5',
        icon: 'h-3 w-3',
    },
    md: {
        badge: 'h-[22px] gap-[5px] px-2.5 text-xs',
        dot: 'h-1.5 w-1.5',
        icon: 'h-3.5 w-3.5',
    },
    lg: {
        badge: 'min-h-7 gap-2 px-3 py-1 text-sm',
        dot: 'h-2 w-2',
        icon: 'h-4 w-4',
    },
};

export interface CanonicalStatusBadgeProps {
    status: StatusViewModel<CanonicalStatusValue>;
    variant?: BadgeVariant;
    size?: BadgeSize;
    presentation?: StatusPresentation;
    className?: string;
    showDot?: boolean;
    showIcon?: boolean;
    pulse?: boolean;
}

export function CanonicalStatusBadge({
    status,
    variant = 'soft',
    size = 'md',
    presentation = 'pill',
    className,
    showDot = false,
    showIcon = true,
    pulse,
}: CanonicalStatusBadgeProps) {
    const tone = statusTones[status.value] ?? 'neutral';
    // v3 pills are static; a pulse is opt-in only.
    const isLive = pulse ?? false;
    const Icon = showIcon && !isLive ? statusIcons[status.value] : null;
    const renderDot = isLive || (!Icon && showDot);
    const sizeConfig = sizeClasses[size];
    const isInline = presentation === 'inline';

    return (
        <span
            data-status-pill="true"
            className={cn(
                'inline-flex items-center font-semibold whitespace-nowrap transition-colors select-none',
                isInline
                    ? {
                          'gap-1.5 text-xs': size === 'sm' || size === 'md',
                          'gap-2 text-sm': size === 'lg',
                      }
                    : 'rounded-full',
                variant === 'soft' && status.value === 'emergency'
                    ? 'border border-danger/35 bg-warning-soft text-warning-strong'
                    : variant === 'soft' && status.value === 'routine'
                      ? 'border border-border-control bg-surface text-ink-soft'
                      : variantToneClasses[variant][tone],
                isInline ? 'min-h-0 px-0 py-0' : sizeConfig.badge,
                className,
            )}
        >
            {Icon && (
                <Icon
                    className={cn(
                        sizeConfig.icon,
                        'shrink-0',
                        (status.value === 'processing' ||
                            (isLive && Icon === Loader2)) &&
                            'animate-spin',
                    )}
                    aria-hidden="true"
                    data-testid="status-badge-icon"
                />
            )}

            {renderDot && (
                <span className="relative flex shrink-0 items-center justify-center">
                    {isLive && (
                        <span
                            className={cn(
                                'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
                                toneDotClasses[tone],
                            )}
                            data-testid="status-badge-ping"
                        />
                    )}
                    <span
                        className={cn(
                            'relative shrink-0 rounded-full',
                            sizeConfig.dot,
                            toneDotClasses[tone],
                        )}
                        aria-hidden="true"
                    />
                </span>
            )}

            <span className="truncate">{status.label}</span>
        </span>
    );
}
