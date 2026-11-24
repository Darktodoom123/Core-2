import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import type {
    PrototypeDispatchStatusLabel,
    TelemetryFreshness,
} from '@/types/operations';

export const badgeVariants = cva(
    'inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors select-none',
    {
        variants: {
            variant: {
                default:
                    'bg-surface-subtle text-ink-soft ring-1 ring-inset ring-current/15',
                brand: 'bg-brand-soft text-brand-strong font-semibold ring-1 ring-inset ring-brand-edge/25',
                secondary: 'border border-line-strong bg-surface text-ink',
                outline: 'border border-line bg-transparent text-ink-soft',
                success:
                    'bg-success-soft text-success-strong ring-1 ring-inset ring-current/20',
                warning:
                    'bg-warning-soft text-warning-strong ring-1 ring-inset ring-current/20',
                danger: 'bg-danger-soft text-danger-strong ring-1 ring-inset ring-current/20',
                info: 'bg-info-soft text-info-strong ring-1 ring-inset ring-current/20',
                unknown:
                    'border border-dashed border-border-control bg-pill-neutral text-ink-soft',
                dark: 'bg-ink text-white',
            },
            size: {
                sm: 'min-h-5 px-2 text-xs',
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
    // Title Case (Prototype simulation compatibility)
    Draft: 'bg-pill-neutral text-ink-soft',
    Scheduled: 'bg-info-soft text-info-strong',
    Dispatched: 'bg-info-soft text-info-strong',
    'En route': 'bg-info-soft text-info-strong',
    Arrived: 'bg-success-soft text-success-strong',
    'In progress': 'bg-success-soft text-success-strong',
    'On hold': 'bg-warning-soft text-warning-strong',
    Completed: 'bg-success-soft text-success-strong',
    Cancelled: 'bg-danger-soft text-danger-strong',
    Live: 'bg-success-soft text-success-strong',
    'Late ping': 'bg-warning-soft text-warning-strong',
    Delayed: 'bg-warning-soft text-warning-strong',
    Stale: 'bg-warning-soft text-warning-strong',
    Offline: 'bg-pill-neutral text-ink-soft',
    Available: 'bg-success-soft text-success-strong',
    Assigned: 'bg-info-soft text-info-strong',
    Working: 'bg-success-soft text-success-strong',
    Maintenance: 'bg-warning-soft text-warning-strong',
    Pending: 'bg-warning-soft text-warning-strong',
    Approved: 'bg-success-soft text-success-strong',
    Rejected: 'bg-danger-soft text-danger-strong',
    Dispensed: 'bg-info-soft text-info-strong',
    Priority: 'bg-warning-soft text-warning-strong',
    Emergency: 'bg-danger-soft text-danger-strong',
    Routine: 'bg-pill-neutral text-ink-soft',
    Operational: 'bg-success-soft text-success-strong',
    Resolved: 'bg-success-soft text-success-strong',

    // Canonical Lowercase Statuses
    draft: 'bg-pill-neutral text-ink-soft',
    pending_approval: 'bg-warning-soft text-warning-strong',
    scheduled: 'bg-info-soft text-info-strong',
    dispatched: 'bg-info-soft text-info-strong',
    accepted: 'bg-info-soft text-info-strong',
    en_route: 'bg-info-soft text-info-strong',
    arrived: 'bg-success-soft text-success-strong',
    working: 'bg-success-soft text-success-strong',
    completed: 'bg-success-soft text-success-strong',
    cancelled: 'bg-danger-soft text-danger-strong',
    routine: 'bg-pill-neutral text-ink-soft',
    priority: 'bg-warning-soft text-warning-strong',
    emergency: 'bg-danger-soft text-danger-strong',
    available: 'bg-success-soft text-success-strong',
    assigned: 'bg-info-soft text-info-strong',
    in_transit: 'bg-info-soft text-info-strong',
    on_site: 'bg-success-soft text-success-strong',
    maintenance: 'bg-warning-soft text-warning-strong',
    out_of_service: 'bg-danger-soft text-danger-strong',
    under_inspection: 'bg-warning-soft text-warning-strong',
    under_maintenance: 'bg-warning-soft text-warning-strong',
    awaiting_parts: 'bg-warning-soft text-warning-strong',
    ready_for_service: 'bg-success-soft text-success-strong',
    unavailable: 'bg-danger-soft text-danger-strong',
    pending: 'bg-warning-soft text-warning-strong',
    approved: 'bg-success-soft text-success-strong',
    rejected: 'bg-danger-soft text-danger-strong',
    submitted: 'bg-pill-neutral text-ink-soft',
    dispatching: 'bg-info-soft text-info-strong',
    forwarded: 'bg-info-soft text-info-strong',
    verified: 'bg-success-soft text-success-strong',
    logged: 'bg-success-soft text-success-strong',
    queued: 'bg-pill-neutral text-ink-soft',
    processing: 'bg-info-soft text-info-strong',
    failed: 'bg-danger-soft text-danger-strong',
    expired: 'bg-pill-neutral text-ink-soft',
    fresh: 'bg-success-soft text-success-strong',
    delayed: 'bg-warning-soft text-warning-strong',
    stale: 'bg-warning-soft text-warning-strong',
    offline: 'bg-pill-neutral text-ink-soft',
    'Location not current':
        'border border-dashed border-warning-strong/40 bg-warning-soft text-warning-strong',
    'No GPS report': 'border border-line bg-pill-neutral text-ink-soft',
    location_not_current:
        'border border-dashed border-warning-strong/40 bg-warning-soft text-warning-strong',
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
            statusClasses[status] ?? 'bg-pill-neutral text-ink-soft';
        const hasExplicitBorder = resolvedClasses.includes('border');

        return (
            <span
                ref={ref}
                data-status-pill="true"
                data-status-tone={isUnknown ? 'unknown' : undefined}
                className={cn(
                    'inline-flex min-h-6 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
                    !hasExplicitBorder && 'ring-1 ring-current/20 ring-inset',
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
                            status === 'Offline' && 'rounded-none',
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
