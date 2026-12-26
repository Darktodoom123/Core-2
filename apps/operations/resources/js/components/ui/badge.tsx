import { cva, type VariantProps } from 'class-variance-authority';
import {
    AlertTriangle,
    ArrowUp,
    Ban,
    Check,
    Clock,
    ShieldAlert,
} from 'lucide-react';
import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import type {
    PrototypeDispatchStatusLabel,
    TelemetryFreshness,
} from '@/types/operations';

export const badgeVariants = cva(
    'inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors select-none',
    {
        variants: {
            variant: {
                default: 'bg-pill-neutral text-neutral-fg',
                brand: 'bg-brand-soft text-brand-strong',
                secondary: 'border border-border-control bg-surface text-ink-soft',
                outline: 'border border-border-control bg-surface text-ink-soft',
                success: 'bg-success-soft text-success',
                warning: 'bg-warning-soft text-warning',
                danger: 'bg-danger-soft text-danger',
                dangerSolid: 'bg-danger-solid text-white',
                info: 'bg-info-soft text-info',
                unknown:
                    'border border-dashed border-border-control bg-pill-neutral text-ink-soft',
                dark: 'bg-ink text-surface',
            },
            size: {
                sm: 'min-h-5 px-2 text-[11px]',
                md: 'min-h-6 px-2.5 text-xs',
                lg: 'min-h-7 px-3 text-sm',
            },
        },
        defaultVariants: {
            variant: 'default',
            size: 'md',
        },
    },
);

export interface BadgeProps
    extends HTMLAttributes<HTMLSpanElement>,
        VariantProps<typeof badgeVariants> {}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
    ({ className, variant, size, ...props }, ref) => (
        <span
            ref={ref}
            className={cn(badgeVariants({ variant, size, className }))}
            {...props}
        />
    ),
);
Badge.displayName = 'Badge';

export const statusClasses: Record<string, string> = {
    // Title Case (Penpot Pages 2–4 exact calm-light palette)
    Draft: 'bg-pill-neutral text-neutral-fg',
    Scheduled: 'bg-brand-soft text-brand-strong',
    Dispatched: 'bg-success-soft text-success',
    'En route': 'bg-info-soft text-info',
    Arrived: 'bg-info-soft text-info',
    'In progress': 'bg-info-soft text-info',
    'On hold': 'bg-warning-soft text-warning',
    Completed: 'bg-success-soft text-success',
    Cancelled: 'bg-pill-neutral text-neutral-fg',
    Live: 'bg-success-soft text-success',
    'Late ping': 'bg-warning-soft text-warning',
    Delayed: 'bg-warning-soft text-warning',
    Stale: 'bg-danger-soft text-danger',
    Offline: 'bg-pill-neutral text-neutral-fg',
    Available: 'bg-success-soft text-success',
    Eligible: 'bg-success-soft text-success',
    Ineligible: 'bg-danger-soft text-danger',
    Blocked: 'bg-danger-soft text-danger',
    Signed: 'bg-success-soft text-success',
    Ready: 'bg-success-soft text-success',
    Current: 'bg-success-soft text-success',
    Assigned: 'bg-info-soft text-info',
    Working: 'bg-info-soft text-info',
    Maintenance: 'bg-warning-soft text-warning',
    Pending: 'bg-warning-soft text-warning',
    'Pending review': 'bg-info-soft text-info',
    Approved: 'bg-info-soft text-info',
    Rejected: 'bg-pill-neutral text-neutral-fg',
    Dispensed: 'bg-info-soft text-info',
    Priority: 'bg-brand-soft text-brand-strong',
    Emergency: 'border border-danger/35 bg-warning-soft text-warning',
    SOS: 'bg-danger-soft text-danger',
    Routine: 'border border-border-control bg-surface text-ink-soft',
    Operational: 'bg-success-soft text-success',
    Resolved: 'bg-success-soft text-success',

    // Canonical Lowercase Statuses
    draft: 'bg-pill-neutral text-neutral-fg',
    pending_approval: 'bg-info-soft text-info',
    scheduled: 'bg-brand-soft text-brand-strong',
    dispatched: 'bg-success-soft text-success',
    accepted: 'bg-info-soft text-info',
    en_route: 'bg-info-soft text-info',
    arrived: 'bg-info-soft text-info',
    working: 'bg-info-soft text-info',
    completed: 'bg-success-soft text-success',
    cancelled: 'bg-pill-neutral text-neutral-fg',
    routine: 'border border-border-control bg-surface text-ink-soft',
    priority: 'bg-brand-soft text-brand-strong',
    emergency: 'border border-danger/35 bg-warning-soft text-warning',
    available: 'bg-success-soft text-success',
    assigned: 'bg-info-soft text-info',
    in_transit: 'bg-info-soft text-info',
    on_site: 'bg-success-soft text-success',
    maintenance: 'bg-warning-soft text-warning',
    out_of_service: 'bg-danger-soft text-danger',
    under_inspection: 'bg-warning-soft text-warning',
    under_maintenance: 'bg-danger-soft text-danger',
    awaiting_parts: 'bg-warning-soft text-warning',
    ready_for_service: 'bg-success-soft text-success',
    unavailable: 'bg-danger-soft text-danger',
    pending: 'bg-warning-soft text-warning',
    approved: 'bg-info-soft text-info',
    rejected: 'bg-pill-neutral text-neutral-fg',
    submitted: 'bg-warning-soft text-warning',
    dispatching: 'bg-info-soft text-info',
    forwarded: 'bg-info-soft text-info',
    verified: 'bg-info-soft text-info',
    logged: 'bg-success-soft text-success',
    queued: 'bg-pill-neutral text-neutral-fg',
    processing: 'bg-info-soft text-info',
    failed: 'bg-danger-soft text-danger',
    expired: 'bg-danger-soft text-danger',
    fresh: 'bg-success-soft text-success',
    delayed: 'bg-warning-soft text-warning',
    stale: 'bg-danger-soft text-danger',
    offline: 'bg-pill-neutral text-neutral-fg',
    'Location not current':
        'border border-dashed border-warning/40 bg-warning-soft text-warning',
    'No GPS report': 'border border-line bg-pill-neutral text-ink-soft',
    location_not_current:
        'border border-dashed border-warning/40 bg-warning-soft text-warning',
    no_gps_report: 'border border-line bg-pill-neutral text-ink-soft',
    unknown:
        'border border-dashed border-border-control bg-pill-neutral text-ink-soft',
    not_recorded:
        'border border-dashed border-border-control bg-pill-neutral text-ink-soft',
    'Not recorded':
        'border border-dashed border-border-control bg-pill-neutral text-ink-soft',
};

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
    status: PrototypeDispatchStatusLabel | TelemetryFreshness | string;
    showDot?: boolean;
}

export const StatusBadge = forwardRef<HTMLSpanElement, StatusBadgeProps>(
    ({ status, className, showDot = true, children, ...props }, ref) => {
        const isUnknown =
            status === 'unknown' ||
            status === 'not_recorded' ||
            status === 'Not recorded';
        const resolvedClasses =
            statusClasses[status] ?? 'bg-pill-neutral text-neutral-fg';

        return (
            <span
                ref={ref}
                data-status-pill="true"
                data-status-tone={isUnknown ? 'unknown' : undefined}
                className={cn(
                    'inline-flex h-[22px] items-center gap-[5px] rounded-full px-2.5 text-xs font-semibold whitespace-nowrap',
                    resolvedClasses,
                    className,
                )}
                {...props}
            >
                {showDot && (
                    <span
                        aria-hidden="true"
                        className={cn(
                            'h-1.5 w-1.5 shrink-0 rounded-full',
                            isUnknown
                                ? 'border border-current bg-transparent'
                                : 'bg-current',
                            status.toLowerCase() === 'offline' && 'rounded-none',
                        )}
                    />
                )}
                {children ??
                    (status === 'unknown' || status === 'not_recorded'
                        ? 'Not recorded'
                        : status)}
            </span>
        );
    },
);
StatusBadge.displayName = 'StatusBadge';

/**
 * Non-color-only commercial priority badge (NFR-ACC-002):
 * - Emergency: soft amber fill + danger border + AlertTriangle (never solid SOS crimson)
 * - Priority: soft amber fill + ArrowUp
 * - Routine: calm muted text
 */
export function PriorityBadge({
    priority,
    label,
    className,
}: {
    priority: 'emergency' | 'priority' | 'routine' | string;
    label?: string;
    className?: string;
}) {
    const resolvedLabel =
        label ??
        (priority === 'emergency'
            ? 'Emergency'
            : priority === 'priority'
              ? 'Priority'
              : 'Routine');

    if (priority === 'emergency') {
        return (
            <span
                className={cn(
                    'inline-flex h-[22px] items-center gap-1 rounded-full border border-danger bg-warning-soft px-2 text-xs font-semibold whitespace-nowrap text-warning-strong',
                    className,
                )}
            >
                <AlertTriangle
                    className="h-3 w-3 shrink-0 text-danger"
                    aria-hidden="true"
                />
                {resolvedLabel}
            </span>
        );
    }

    if (priority === 'priority') {
        return (
            <span
                className={cn(
                    'inline-flex h-[22px] items-center gap-1 rounded-full bg-warning-soft px-2 text-xs font-semibold whitespace-nowrap text-warning-strong',
                    className,
                )}
            >
                <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                {resolvedLabel}
            </span>
        );
    }

    return (
        <span
            className={cn(
                'inline-flex items-center text-[13px] font-normal whitespace-nowrap text-ink-soft',
                className,
            )}
        >
            {resolvedLabel}
        </span>
    );
}

/**
 * Non-color-only readiness indicator following green-pill discipline:
 * Ready renders calm muted text with a subtle Check icon; warnings/blockers use
 * tinted icon pills so exceptions stand out even in grayscale.
 */
export function ReadinessChip({
    tone,
    label,
    className,
}: {
    tone: 'ready' | 'warning' | 'danger' | 'neutral';
    label: string;
    className?: string;
}) {
    if (tone === 'ready') {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1 text-[13px] font-medium whitespace-nowrap text-ink-soft',
                    className,
                )}
            >
                <Check
                    className="h-3.5 w-3.5 shrink-0 text-success"
                    aria-hidden="true"
                />
                {label}
            </span>
        );
    }

    if (tone === 'danger') {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-danger-strong',
                    className,
                )}
            >
                <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                {label}
            </span>
        );
    }

    if (tone === 'warning') {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-warning-strong',
                    className,
                )}
            >
                <AlertTriangle
                    className="h-3 w-3 shrink-0"
                    aria-hidden="true"
                />
                {label}
            </span>
        );
    }

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full bg-pill-neutral px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-ink-soft',
                className,
            )}
        >
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {label}
        </span>
    );
}

/**
 * Non-color-only fuel urgency badge per BR-FUL-002 (Normal omitted by default;
 * Urgent = amber AlertTriangle pill, Critical = danger ShieldAlert pill).
 */
export function FuelUrgencyBadge({
    urgency,
    label,
    className,
    ...props
}: HTMLAttributes<HTMLSpanElement> & {
    urgency: 'normal' | 'urgent' | 'critical' | string;
    label?: string;
}) {
    if (urgency === 'normal' || urgency === 'routine') {
        return null;
    }

    const isCritical = urgency === 'critical';
    const resolvedLabel = label ?? (isCritical ? 'Critical' : 'Urgent');

    return (
        <span
            className={cn(
                'inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap',
                isCritical
                    ? 'bg-danger-soft text-danger'
                    : 'bg-warning-soft text-warning-strong',
                className,
            )}
            {...props}
        >
            {isCritical ? (
                <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
                <AlertTriangle
                    className="h-3 w-3 shrink-0"
                    aria-hidden="true"
                />
            )}
            {resolvedLabel}
        </span>
    );
}
