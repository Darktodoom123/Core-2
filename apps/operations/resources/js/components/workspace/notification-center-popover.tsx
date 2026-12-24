import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    Bell,
    CheckCircle2,
    ClipboardList,
    Fuel,
    Inbox,
    Loader2,
    ShieldAlert,
    UserCheck,
    Wrench,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
    NotificationViewModel,
    WorkspaceSection,
} from '@/types/workspace';

export type NotificationCategory =
    'all' | 'dispatch' | 'safety' | 'fuel' | 'system';
type NotificationFilter = 'all' | 'unread';
export type NotificationTone = 'info' | 'warning' | 'success' | 'critical';

export type NotificationPresentation = {
    title: string;
    message: string;
    tone: NotificationTone;
    category: 'dispatch' | 'safety' | 'fuel' | 'system';
    Icon: LucideIcon;
};

export const toneClasses: Record<NotificationTone, string> = {
    info: 'bg-info-soft text-info-strong',
    warning: 'bg-warning-soft text-warning-strong',
    success: 'bg-success-soft text-success-strong',
    critical: 'bg-danger-soft text-danger',
};

export function NotificationCenterPopover({
    notifications = [],
    unreadCount: unreadCountProp,
    loading = false,
    availableSections,
    onViewAll,
    onNavigate,
    onOpen,
}: {
    notifications?: NotificationViewModel[];
    unreadCount?: number;
    loading?: boolean;
    availableSections?: ReadonlyArray<WorkspaceSection>;
    onViewAll: () => void;
    onNavigate?: NotificationNavigate;
    onOpen?: () => void | Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [internalLoading, setInternalLoading] = useState(false);
    const [filter, setFilter] = useState<NotificationFilter>('all');
    const [readOverrides, setReadOverrides] = useState<Set<string>>(
        () => new Set(),
    );
    const [inFlightReadIds, setInFlightReadIds] = useState<Set<string>>(
        () => new Set(),
    );
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [announcement, setAnnouncement] = useState('');
    const triggerRef = useRef<HTMLButtonElement>(null);
    const closeRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const wasOpenRef = useRef(false);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;

        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const isUnread = (notification: NotificationViewModel) =>
        notification.status !== 'read' &&
        !notification.read_at &&
        !readOverrides.has(notification.id);

    const isLoading = loading || internalLoading;
    const unreadCount =
        unreadCountProp !== undefined
            ? Math.max(0, unreadCountProp - inFlightReadIds.size)
            : notifications.filter(isUnread).length;
    const visibleNotifications = notifications
        .filter((notification) =>
            filter === 'unread' ? isUnread(notification) : true,
        )
        .slice(0, 6);

    useEffect(() => {
        if (!open) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setOpen(false);

                return;
            }

            if (event.key === 'Tab') {
                const focusableElements = Array.from(
                    panelRef.current?.querySelectorAll<HTMLElement>(
                        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                    ) ?? [],
                );

                if (focusableElements.length === 0) {
                    event.preventDefault();
                    panelRef.current?.focus();

                    return;
                }

                const firstElement = focusableElements[0];
                const lastElement = focusableElements.at(-1);
                const activeElement = document.activeElement;

                if (
                    event.shiftKey &&
                    (activeElement === firstElement ||
                        !panelRef.current?.contains(activeElement))
                ) {
                    event.preventDefault();
                    lastElement?.focus();
                } else if (
                    !event.shiftKey &&
                    (activeElement === lastElement ||
                        !panelRef.current?.contains(activeElement))
                ) {
                    event.preventDefault();
                    firstElement?.focus();
                }
            }
        };

        const handlePointerDown = (event: PointerEvent) => {
            const target = event.target as Node;

            if (
                !panelRef.current?.contains(target) &&
                !triggerRef.current?.contains(target)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('pointerdown', handlePointerDown);
        window.requestAnimationFrame(() => closeRef.current?.focus());

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('pointerdown', handlePointerDown);
        };
    }, [open]);

    useEffect(() => {
        if (wasOpenRef.current && !open) {
            triggerRef.current?.focus();
        }

        wasOpenRef.current = open;
    }, [open]);

    const toggleOpen = () => {
        if (!open) {
            const result = onOpen?.();

            if (
                result !== null &&
                typeof result === 'object' &&
                'then' in result &&
                typeof result.then === 'function'
            ) {
                setInternalLoading(true);
                void Promise.resolve(result).finally(() => {
                    if (isMountedRef.current) {
                        setInternalLoading(false);
                    }
                });
            }
        }

        setOpen((current) => !current);
    };

    const markAsRead = (
        notification: NotificationViewModel,
        afterFinish?: () => void,
    ) => {
        if (!isUnread(notification) || processingId !== null) {
            return;
        }

        setReadOverrides((current) => {
            const next = new Set(current);
            next.add(notification.id);

            return next;
        });
        setInFlightReadIds((current) => {
            const next = new Set(current);
            next.add(notification.id);

            return next;
        });

        setProcessingId(notification.id);
        setAnnouncement('Marking notification as read.');

        let requestSucceeded = false;
        router.post(
            `/operations/notifications/${notification.id}/read`,
            {},
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    requestSucceeded = true;
                    setInFlightReadIds((current) => {
                        const next = new Set(current);
                        next.delete(notification.id);

                        return next;
                    });
                    setAnnouncement('Notification marked as read.');
                },
                onError: () => {
                    setReadOverrides((current) => {
                        const next = new Set(current);
                        next.delete(notification.id);

                        return next;
                    });
                    setInFlightReadIds((current) => {
                        const next = new Set(current);
                        next.delete(notification.id);

                        return next;
                    });

                    setAnnouncement(
                        'Notification could not be marked as read. Try again.',
                    );
                },
                onCancel: () => {
                    setReadOverrides((current) => {
                        const next = new Set(current);
                        next.delete(notification.id);

                        return next;
                    });
                    setInFlightReadIds((current) => {
                        const next = new Set(current);
                        next.delete(notification.id);

                        return next;
                    });
                    setAnnouncement(
                        'Notification could not be marked as read. Try again.',
                    );
                },
                onFinish: () => {
                    setProcessingId(null);

                    if (requestSucceeded) {
                        afterFinish?.();
                    }
                },
            },
        );
    };

    const handleViewAll = () => {
        setOpen(false);
        onViewAll();
    };

    const handleNotificationClick = (notification: NotificationViewModel) => {
        if (processingId !== null) {
            return;
        }

        setOpen(false);

        const target = notificationTarget(notification, availableSections);
        const navigate = () => {
            if (target) {
                onNavigate?.(target.section, { params: target.params });
            }
        };

        if (isUnread(notification)) {
            markAsRead(notification, navigate);

            return;
        }

        navigate();
    };

    const panel = (
        <div
            id="notification-center-popover"
            ref={panelRef}
            role="dialog"
            aria-labelledby="notification-center-title"
            aria-modal="true"
            tabIndex={-1}
            className="elevation-3 fixed inset-x-0 bottom-0 z-[42] max-h-[calc(82vh-var(--sos-strip-offset,var(--sos-strip-h,0px)))] overflow-y-auto rounded-t-2xl border border-border-raised bg-surface sm:inset-x-auto sm:top-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+4.25rem)] sm:right-4 sm:bottom-auto sm:max-h-[calc(100vh-6rem)] sm:w-[min(26rem,calc(100vw-2rem))] sm:rounded-xl"
        >
            <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3">
                <div>
                    <h2
                        id="notification-center-title"
                        className="text-sm font-semibold text-ink"
                    >
                        Notifications
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        {isLoading && notifications.length === 0
                            ? unreadCount > 0
                                ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'} · Loading…`
                                : 'Loading notifications…'
                            : unreadCount === 0
                              ? 'You are all caught up.'
                              : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
                    </p>
                </div>
                <button
                    ref={closeRef}
                    type="button"
                    onClick={() => setOpen(false)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none"
                    aria-label="Close notifications"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </button>
            </div>

            <div className="flex items-center gap-1 border-b border-line px-3 py-2">
                {(['all', 'unread'] as const).map((option) => {
                    const selected = filter === option;
                    const label = option === 'all' ? 'All' : 'Unread';

                    return (
                        <button
                            key={option}
                            type="button"
                            onClick={() => setFilter(option)}
                            aria-pressed={selected}
                            className={`min-h-11 min-w-11 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none ${
                                selected
                                    ? 'border border-ink bg-surface-subtle font-semibold text-ink'
                                    : 'border border-transparent text-ink-soft hover:bg-surface-subtle hover:text-ink'
                            }`}
                        >
                            {label}
                        </button>
                    );
                })}
            </div>

            {isLoading && notifications.length === 0 ? (
                <div
                    role="status"
                    aria-live="polite"
                    aria-busy="true"
                    className="px-6 py-9 text-center"
                >
                    <Loader2
                        className="mx-auto h-7 w-7 animate-spin text-ink-soft"
                        aria-hidden="true"
                    />
                    <p className="mt-3 text-sm font-semibold text-ink">
                        Loading notifications…
                    </p>
                    <p className="mt-1 text-sm leading-5 text-ink-soft">
                        Fetching recent dispatch, safety, and fuel updates.
                    </p>
                </div>
            ) : visibleNotifications.length === 0 ? (
                <div className="px-6 py-9 text-center">
                    <Inbox
                        className="mx-auto h-8 w-8 text-ink-soft"
                        aria-hidden="true"
                    />
                    <p className="mt-3 text-sm font-semibold text-ink">
                        {filter === 'unread'
                            ? 'No unread notifications'
                            : 'No notifications yet'}
                    </p>
                    <p className="mt-1 text-sm leading-5 text-ink-soft">
                        Dispatch assignments, delays, and completions will
                        appear here.
                    </p>
                </div>
            ) : (
                <ul className="divide-y divide-line">
                    {visibleNotifications.map((notification) => {
                        const presentation = presentNotification(notification);
                        const unread = isUnread(notification);

                        return (
                            <li
                                key={notification.id}
                                className={`group px-4 py-3 transition-colors ${unread ? 'bg-surface-subtle/70' : 'hover:bg-surface-subtle/50'}`}
                            >
                                <div className="flex items-start gap-3">
                                    <span
                                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${toneClasses[presentation.tone]}`}
                                    >
                                        <presentation.Icon
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <button
                                            type="button"
                                            disabled={processingId !== null}
                                            onClick={() =>
                                                handleNotificationClick(
                                                    notification,
                                                )
                                            }
                                            className="w-full cursor-pointer rounded text-left focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none disabled:cursor-wait"
                                        >
                                            <span className="flex items-start justify-between gap-3">
                                                <span className="block min-w-0">
                                                    <span className="block text-sm font-semibold text-ink group-hover:text-ink">
                                                        {presentation.title}
                                                    </span>
                                                    {notification.dispatch_job && (
                                                        <span className="mt-0.5 block truncate font-mono text-xs text-ink-soft">
                                                            {
                                                                notification
                                                                    .dispatch_job
                                                                    .reference
                                                            }
                                                        </span>
                                                    )}
                                                </span>
                                                {unread && (
                                                    <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-info" />
                                                )}
                                            </span>
                                            <span className="mt-1 block text-sm leading-5 text-ink">
                                                {presentation.message}
                                            </span>
                                        </button>
                                        <div className="mt-2 flex items-center justify-between gap-2">
                                            <p
                                                className="text-xs text-ink-soft"
                                                title={exactTimestamp(
                                                    notification.created_at,
                                                )}
                                            >
                                                {formatRelativeTime(
                                                    notification.created_at,
                                                )}
                                                {unread && (
                                                    <span className="sr-only">
                                                        {' '}
                                                        Unread.
                                                    </span>
                                                )}
                                            </p>
                                            {unread && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        markAsRead(
                                                            notification,
                                                        );
                                                    }}
                                                    disabled={
                                                        processingId !== null
                                                    }
                                                    className="inline-flex min-h-11 items-center rounded px-2 text-xs font-semibold text-ink hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                                                >
                                                    {processingId ===
                                                    notification.id
                                                        ? 'Marking…'
                                                        : 'Mark read'}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="border-t border-line px-4 py-3">
                <button
                    type="button"
                    onClick={handleViewAll}
                    disabled={processingId !== null}
                    className="flex min-h-11 w-full items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                >
                    View all notifications
                </button>
            </div>
            <div className="sr-only" aria-live="polite" aria-atomic="true">
                {announcement}
            </div>
        </div>
    );

    const portalContent = (
        <>
            <div
                className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-[41] bg-(--scrim) sm:hidden"
                aria-hidden="true"
                onPointerDown={() => setOpen(false)}
            />
            {panel}
        </>
    );

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                onClick={toggleOpen}
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink transition-colors hover:bg-surface/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:h-11 max-md:w-11 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                aria-label={
                    unreadCount > 0
                        ? `Notifications, ${unreadCount} unread`
                        : 'Notifications'
                }
                aria-expanded={open}
                aria-controls="notification-center-popover"
                title="Notifications"
            >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                    <>
                        <span
                            aria-hidden="true"
                            className="absolute top-2 left-[26px] h-[7px] w-[7px] rounded-full bg-danger-edge"
                        />
                        <span className="sr-only">
                            {unreadCount} unread notification
                            {unreadCount === 1 ? '' : 's'}
                        </span>
                    </>
                )}
            </button>
            {open && typeof document !== 'undefined'
                ? createPortal(portalContent, document.body)
                : null}
        </>
    );
}

export function categorizeNotification(
    notification: NotificationViewModel,
): 'dispatch' | 'safety' | 'fuel' | 'system' {
    const rawCategory = stringValue(notification.data.category);

    if (
        rawCategory === 'dispatch' ||
        rawCategory === 'safety' ||
        rawCategory === 'fuel' ||
        rawCategory === 'system'
    ) {
        return rawCategory;
    }

    const event =
        stringValue(notification.data.event) ?? notification.type ?? '';

    if (
        event.startsWith('dispatch.') ||
        event.startsWith('assignment.') ||
        event.startsWith('schedule.')
    ) {
        return 'dispatch';
    }

    if (
        event.startsWith('sos.') ||
        event.startsWith('safety.') ||
        event.startsWith('inspection.') ||
        event.startsWith('maintenance.') ||
        event.startsWith('incident.')
    ) {
        return 'safety';
    }

    if (event.startsWith('fuel.')) {
        return 'fuel';
    }

    return 'system';
}

/** Opens a section, optionally with the URL params that select one record. */
export type NotificationNavigate = (
    section: WorkspaceSection,
    options?: { params?: Record<string, string> },
) => void;

export interface NotificationTarget {
    section: WorkspaceSection;
    params?: Record<string, string>;
}

function positiveIdParam(value: unknown): string | null {
    const id = Number(value);

    return Number.isInteger(id) && id > 0 ? String(id) : null;
}

/** The section and record a notification opens: the job, fuel request, SOS incident or asset it names. */
export function notificationTarget(
    notification: NotificationViewModel,
    allowedSections?: ReadonlyArray<WorkspaceSection>,
): NotificationTarget | null {
    const section = notificationDestination(notification, allowedSections);

    if (section === null) {
        return null;
    }

    const data = notification.data;
    const withParam = (name: string, value: string | null) =>
        value === null ? { section } : { section, params: { [name]: value } };

    switch (section) {
        case 'sos':
            return withParam(
                'sos_incident',
                stringValue(data.incident_id) ??
                    positiveIdParam(data.incident_id),
            );
        case 'dispatch':
            return withParam(
                'dispatch_job',
                positiveIdParam(
                    notification.dispatch_job?.id ?? data.dispatch_job_id,
                ),
            );
        case 'fuel':
            return withParam(
                'fuel_request',
                positiveIdParam(data.fuel_request_id),
            );
        case 'assets':
            return withParam('asset_search', stringValue(data.asset_code));
        case 'assign':
            return { section, params: { assign_tab: 'hours' } };
        default:
            return { section };
    }
}

export function notificationDestination(
    notification: NotificationViewModel,
    allowedSections?: ReadonlyArray<WorkspaceSection>,
): WorkspaceSection | null {
    const canOpen = (section: WorkspaceSection) =>
        allowedSections === undefined || allowedSections.includes(section);
    const category = categorizeNotification(notification);
    const event =
        stringValue(notification.data.event) ?? notification.type ?? '';

    if (
        event === 'sos.incident' ||
        event.startsWith('sos.') ||
        event.startsWith('safety.sos_') ||
        event.startsWith('safety.sos.')
    ) {
        return canOpen('sos') ? 'sos' : null;
    }

    if (event.startsWith('safety.hos')) {
        if (canOpen('assign')) {
            return 'assign';
        }

        if (
            (notification.dispatch_job ||
                positiveIdParam(notification.data.dispatch_job_id) !== null) &&
            canOpen('dispatch')
        ) {
            return 'dispatch';
        }

        if (
            stringValue(notification.data.asset_code) !== null &&
            canOpen('assets')
        ) {
            return 'assets';
        }

        return null;
    }

    if (notification.dispatch_job || category === 'dispatch') {
        return canOpen('dispatch') ? 'dispatch' : null;
    }

    if (category === 'fuel') {
        return canOpen('fuel') ? 'fuel' : null;
    }

    if (category === 'safety') {
        return canOpen('assets') ? 'assets' : null;
    }

    return null;
}

export function presentNotification(
    notification: NotificationViewModel,
): NotificationPresentation {
    const event =
        stringValue(notification.data.event) ?? notification.type ?? '';
    const reference = notification.dispatch_job?.reference ?? 'the dispatch';
    const message =
        stringValue(notification.data.message) ??
        stringValue(notification.data.reason) ??
        `There is an update for ${reference}.`;

    const category = categorizeNotification(notification);

    if (event === 'inspection.dvir_lockout') {
        return {
            title: 'Unit locked out by DVIR',
            message,
            tone: 'critical',
            category: 'safety',
            Icon: ShieldAlert,
        };
    }

    if (event === 'safety.hos_cap_reached') {
        return {
            title: '10-hour limit reached',
            message,
            tone: 'critical',
            category: 'safety',
            Icon: ShieldAlert,
        };
    }

    if (event === 'dispatch.assignment_declined') {
        return {
            title: 'Assignment declined',
            message,
            tone: 'warning',
            category: 'dispatch',
            Icon: AlertTriangle,
        };
    }

    if (event === 'dispatch.delayed') {
        return {
            title: 'Dispatch delayed',
            message,
            tone: 'warning',
            category: 'dispatch',
            Icon: AlertTriangle,
        };
    }

    if (event === 'dispatch.completed') {
        return {
            title: 'Dispatch completed',
            message,
            tone: 'success',
            category: 'dispatch',
            Icon: CheckCircle2,
        };
    }

    if (event === 'dispatch.assigned') {
        return {
            title: 'New Dispatch Assignment',
            message,
            tone: 'info',
            category: 'dispatch',
            Icon: ClipboardList,
        };
    }

    if (event === 'fuel.submitted') {
        const urgency = stringValue(notification.data.urgency);

        return {
            title:
                urgency === 'critical'
                    ? 'Critical fuel request'
                    : urgency === 'urgent'
                      ? 'Urgent fuel request'
                      : 'New fuel request',
            message,
            tone:
                urgency === 'critical'
                    ? 'critical'
                    : urgency === 'urgent'
                      ? 'warning'
                      : 'info',
            category: 'fuel',
            Icon: Fuel,
        };
    }

    if (category === 'fuel') {
        return {
            title: 'Fuel request update',
            message,
            tone: 'info',
            category: 'fuel',
            Icon: Fuel,
        };
    }

    if (category === 'safety') {
        return {
            title: 'Safety & Inspection Alert',
            message,
            tone:
                event.includes('fail') || event.includes('block')
                    ? 'critical'
                    : 'warning',
            category: 'safety',
            Icon: event.includes('maintenance') ? Wrench : ShieldAlert,
        };
    }

    if (event.includes('user') || event.includes('access')) {
        return {
            title: 'User & Access Event',
            message,
            tone: 'info',
            category: 'system',
            Icon: UserCheck,
        };
    }

    return {
        title: 'Operations update',
        message,
        tone: 'info',
        category,
        Icon: Bell,
    };
}

function stringValue(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function formatRelativeTime(value: string | null): string {
    if (!value) {
        return 'Time unavailable';
    }

    const timestamp = new Date(value).getTime();

    if (Number.isNaN(timestamp)) {
        return 'Time unavailable';
    }

    const elapsedSeconds = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 1000),
    );

    if (elapsedSeconds < 60) {
        return 'Just now';
    }

    if (elapsedSeconds < 3600) {
        return `${Math.floor(elapsedSeconds / 60)}m ago`;
    }

    if (elapsedSeconds < 86400) {
        return `${Math.floor(elapsedSeconds / 3600)}h ago`;
    }

    return new Date(timestamp).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year:
            new Date(timestamp).getFullYear() === new Date().getFullYear()
                ? undefined
                : 'numeric',
    });
}

export function exactTimestamp(value: string | null): string {
    if (!value || Number.isNaN(new Date(value).getTime())) {
        return 'Exact time unavailable';
    }

    return new Date(value).toLocaleString();
}
