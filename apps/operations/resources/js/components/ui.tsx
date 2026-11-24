import { AlertCircle, AlertTriangle, Check, Inbox, Info } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { HTMLMotionProps } from 'motion/react';
import type { PropsWithChildren, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export * from './ui/button';
export * from './ui/card';
export * from './ui/surface';
export * from './ui/badge';
export * from './ui/stat';
export * from './ui/table';
export * from './ui/modal';
export * from './ui/form';
export * from './ui/form-error-summary';
export * from './ui/dialog-classes';
export * from './ui/detail-panel';
export * from './ui/drawer';
export * from './ui/row-actions';
export * from './ui/export-dialog';
export * from './ui/otp-code-input';
export * from './ui/utilization-meter';
export * from './ui/v3-illustration';

export function PageHeading({
    title,
    description,
    actions,
}: {
    title: string;
    description: string;
    actions?: ReactNode;
}) {
    return (
        <div className="flex min-w-0 flex-col gap-4 border-b border-line px-5 py-5 lg:flex-row lg:items-center lg:justify-between lg:px-7">
            <div className="min-w-0 lg:flex-1">
                <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">
                    {title}
                </h1>
                <p className="mt-1 max-w-[70ch] text-sm leading-6 text-ink-soft">
                    {description}
                </p>
            </div>
            {actions && (
                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 lg:w-auto lg:max-w-[55%] lg:shrink">
                    {actions}
                </div>
            )}
        </div>
    );
}

export function DataPair({
    label,
    value,
}: {
    label: string;
    value: ReactNode;
}) {
    return (
        <div className="grid grid-cols-[minmax(7rem,0.72fr)_1.3fr] gap-3 py-2 text-sm">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="min-w-0 font-medium text-ink">{value}</dd>
        </div>
    );
}

export function InlineNotice({
    tone,
    title,
    children,
    action,
    role = 'status',
    className,
}: PropsWithChildren<{
    tone: 'info' | 'warning' | 'success' | 'danger';
    title: string;
    action?: ReactNode;
    role?: string;
    className?: string;
}>) {
    const Icon =
        tone === 'warning'
            ? AlertTriangle
            : tone === 'danger'
              ? AlertCircle
              : tone === 'success'
                ? Check
                : Info;

    return (
        <div
            role={role}
            className={cn(
                'flex items-start gap-3 rounded-lg border border-current/20 p-3 text-sm',
                tone === 'info' && 'bg-info-soft text-info-strong',
                tone === 'warning' && 'bg-warning-soft text-warning-strong',
                tone === 'success' && 'bg-success-soft text-success-strong',
                tone === 'danger' && 'bg-danger-soft text-danger-strong',
                className,
            )}
        >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
                <p className="font-semibold">{title}</p>
                <div className="mt-0.5 leading-5 opacity-90">{children}</div>
            </div>
            {action}
        </div>
    );
}

export function EmptyState({
    title,
    message,
    icon: Icon = Inbox,
    illustration,
    primaryAction,
    secondaryAction,
    compact = false,
    announce = false,
    className,
}: {
    title: string;
    message: string;
    icon?: LucideIcon;
    illustration?: ReactNode;
    primaryAction?: ReactNode;
    secondaryAction?: ReactNode;
    compact?: boolean;
    announce?: boolean;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center text-center',
                compact ? 'px-4 py-8' : 'min-h-56 px-5 py-10',
                className,
            )}
            role={announce ? 'status' : undefined}
            aria-live={announce ? 'polite' : undefined}
            aria-atomic={announce ? 'true' : undefined}
        >
            {illustration ?? (
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
            )}
            <p className="font-semibold text-ink">{title}</p>
            <p className="mt-1 max-w-sm text-sm leading-6 text-ink-soft">
                {message}
            </p>
            {(primaryAction || secondaryAction) && (
                <div className="mt-5 flex w-full max-w-sm flex-col items-stretch justify-center gap-2 sm:w-auto sm:flex-row sm:items-center">
                    {primaryAction}
                    {secondaryAction}
                </div>
            )}
        </div>
    );
}

export function Skeleton({
    className,
    width,
    height,
    style,
    ...props
}: HTMLMotionProps<'div'> & {
    width?: string | number;
    height?: string | number;
}) {
    const prefersReducedMotion = useReducedMotion() ?? false;

    return (
        <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0.4 }}
            animate={
                prefersReducedMotion ? false : { opacity: [0.4, 0.85, 0.4] }
            }
            transition={
                prefersReducedMotion
                    ? undefined
                    : { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
            }
            className={cn('rounded-md bg-line-strong/50', className)}
            style={{ width, height, ...style }}
            aria-hidden="true"
            {...props}
        />
    );
}

export { DateTimePicker } from './ui/date-time-picker';
