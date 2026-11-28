import type { LucideIcon } from 'lucide-react';
import {
    AlertTriangle,
    Check,
    Clock,
    Flame,
    Loader2,
    Truck,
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

export const statusTones: Record<CanonicalStatusValue, StatusTone> = {
    // Neutral (Drafts, queues, logs)
    draft: 'neutral',
    routine: 'neutral',
    submitted: 'neutral',
    queued: 'neutral',
    expired: 'danger',
    withdrawn: 'neutral',

    // Brand Gold (Scheduled, Priority — exact Penpot Pages 2–4 mapping)
    scheduled: 'brand',
    priority: 'brand',

    // Info (En route, Arrived, Working, Verified, Processing)
    assigned: 'info',
    dispatching: 'info',
    forwarded: 'info',
    accepted: 'info',
    en_route: 'info',
    in_transit: 'info',
    arrived: 'info',
    working: 'info',
    verified: 'info',
    processing: 'info',

    // Success (Dispatched, Completed, Approved, Available, Logged)
    dispatched: 'success',
    completed: 'success',
    approved: 'success',
    logged: 'success',
    available: 'success',
    on_site: 'success',
    ready_for_service: 'success',

    // Warning (Pending review, Maintenance, Inspection)
    pending_approval: 'warning',
    pending: 'warning',
    maintenance: 'warning',
    under_inspection: 'warning',
    under_maintenance: 'warning',
    awaiting_parts: 'warning',

    // Danger (Cancelled, Emergency, Rejected, Blocked, Failed)
    cancelled: 'danger',
    emergency: 'danger',
    rejected: 'danger',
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
    completed: Check,
    approved: Check,
    ready_for_service: Check,
    verified: Check,
    cancelled: X,
    rejected: X,
    failed: X,
    emergency: Flame,
    priority: AlertTriangle,
    maintenance: Wrench,
    under_maintenance: Wrench,
    en_route: Truck,
    in_transit: Truck,
    processing: Loader2,
    scheduled: Clock,
    pending: Clock,
    pending_approval: Clock,
};

export const toneClasses: Record<StatusTone, string> = {
    neutral: 'bg-pill-neutral text-ink-soft',
    brand: 'bg-brand-soft text-brand-strong',
    info: 'bg-info-soft text-info-strong',
    success: 'bg-success-soft text-success-strong',
    warning: 'bg-warning-soft text-warning-strong',
    danger: 'bg-danger-soft text-danger-strong',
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
    neutral: 'bg-muted',
    brand: 'bg-brand',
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
        badge: 'min-h-6 gap-1.5 px-2.5 py-0.5 text-xs',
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
    showDot = true,
    showIcon = false,
    pulse,
}: CanonicalStatusBadgeProps) {
    const tone = statusTones[status.value] ?? 'neutral';
    const isLive = pulse ?? liveStatuses.has(status.value);
    const Icon = showIcon ? statusIcons[status.value] : null;
    const sizeConfig = sizeClasses[size];
    const isInline = presentation === 'inline';

    return (
        <span
            role="status"
            data-status-pill="true"
            aria-label={`Status: ${status.label}`}
            className={cn(
                'inline-flex items-center font-semibold tracking-wide transition-colors select-none',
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

            {!Icon && showDot && (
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
