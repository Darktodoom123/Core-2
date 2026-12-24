import { router } from '@inertiajs/react';
import { Bell, Filter } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, SegmentedTabs } from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import {
    categorizeNotification,
    exactTimestamp,
    formatRelativeTime,
    notificationDestination,
    notificationTarget,
    presentNotification,
    toneClasses,
} from '@/components/workspace/notification-center-popover';
import type {
    NotificationCategory,
    NotificationNavigate,
} from '@/components/workspace/notification-center-popover';
import { cn } from '@/lib/utils';
import type {
    NotificationViewModel,
    WorkspaceSection,
} from '@/types/workspace';

/** v3 M13 groups, in board order; safety reads "Safety · Needs you". */
const GROUP_ORDER = ['safety', 'dispatch', 'fuel', 'system'] as const;
const GROUP_LABELS: Record<string, string> = {
    safety: 'Safety · Needs you',
    dispatch: 'Dispatch',
    fuel: 'Fuel',
    system: 'System',
};

export function NotificationsSurface({
    notifications = [],
    total,
    hasMore = false,
    unreadCount,
    availableSections,
    onNavigate,
}: {
    notifications?: NotificationViewModel[];
    total?: number;
    hasMore?: boolean;
    unreadCount?: number;
    availableSections?: ReadonlyArray<WorkspaceSection>;
    onNavigate?: NotificationNavigate;
}) {
    const [categoryFilter, setCategoryFilter] =
        useState<NotificationCategory>('all');
    const [markingAllAsRead, setMarkingAllAsRead] = useState(false);
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [olderNotifications, setOlderNotifications] = useState<
        NotificationViewModel[]
    >([]);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [loadOlderError, setLoadOlderError] = useState<string | null>(null);

    const isUnread = (n: NotificationViewModel) =>
        n.status !== 'read' && !n.read_at;

    const allNotifications = useMemo(() => {
        const seen = new Set<string>();

        return [...notifications, ...olderNotifications].filter((item) => {
            if (seen.has(item.id)) {
                return false;
            }

            seen.add(item.id);

            return true;
        });
    }, [notifications, olderNotifications]);

    const totalCount = total ?? allNotifications.length;
    const moreAvailable =
        total === undefined ? hasMore : totalCount > allNotifications.length;
    const nextPage = Math.floor(allNotifications.length / 25) + 1;

    const stats = useMemo(() => {
        const unread = unreadCount ?? allNotifications.filter(isUnread).length;
        const dispatch = allNotifications.filter(
            (n) => categorizeNotification(n) === 'dispatch',
        ).length;
        const safety = allNotifications.filter(
            (n) => categorizeNotification(n) === 'safety',
        ).length;
        const fuel = allNotifications.filter(
            (n) => categorizeNotification(n) === 'fuel',
        ).length;
        const system = allNotifications.filter(
            (n) => categorizeNotification(n) === 'system',
        ).length;

        return {
            total: totalCount,
            unread,
            dispatch,
            safety,
            fuel,
            system,
        };
    }, [allNotifications, totalCount, unreadCount]);

    const filteredNotifications = useMemo(
        () =>
            categoryFilter === 'all'
                ? allNotifications
                : allNotifications.filter(
                      (n) => categorizeNotification(n) === categoryFilter,
                  ),
        [allNotifications, categoryFilter],
    );

    const groupedNotifications = useMemo(
        () =>
            GROUP_ORDER.map((category) => ({
                key: category,
                label: GROUP_LABELS[category],
                items: filteredNotifications.filter(
                    (item) => categorizeNotification(item) === category,
                ),
            })).filter((group) => group.items.length > 0),
        [filteredNotifications],
    );

    const loadOlderNotifications = async () => {
        if (!moreAvailable || loadingOlder) {
            return;
        }

        setLoadingOlder(true);
        setLoadOlderError(null);

        try {
            const response = await fetch(
                `/operations/notifications?page=${nextPage}&per_page=25`,
                {
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                },
            );

            if (!response.ok) {
                throw new Error(
                    'The notification history could not be loaded.',
                );
            }

            const payload = (await response.json()) as {
                data: NotificationViewModel[];
                next_page_url: string | null;
            };
            const currentIds = new Set(allNotifications.map((item) => item.id));
            const addedNotifications = payload.data.filter(
                (item) => !currentIds.has(item.id),
            );

            setOlderNotifications((current) => [
                ...current,
                ...addedNotifications,
            ]);
        } catch {
            setLoadOlderError(
                'Notification history could not be loaded. Try again.',
            );
        } finally {
            setLoadingOlder(false);
        }
    };

    const markAsRead = (id: string, afterFinish?: () => void) => {
        if (processingId !== null || markingAllAsRead) {
            return;
        }

        let requestSucceeded = false;
        setProcessingId(id);
        router.post(
            `/operations/notifications/${id}/read`,
            {},
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    requestSucceeded = true;
                    const readAt = new Date().toISOString();
                    setOlderNotifications((current) =>
                        current.map((item) =>
                            item.id === id
                                ? { ...item, status: 'read', read_at: readAt }
                                : item,
                        ),
                    );
                },
                onFinish: () => {
                    setProcessingId(null);

                    if (requestSucceeded) {
                        afterFinish?.();
                    } else {
                        setLoadOlderError(
                            'Notification could not be marked as read. Try again.',
                        );
                    }
                },
            },
        );
    };

    const markAllAsRead = () => {
        if (stats.unread === 0) {
            return;
        }

        setMarkingAllAsRead(true);
        let requestSucceeded = false;
        router.post(
            '/operations/notifications/read-all',
            {},
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    requestSucceeded = true;
                    const readAt = new Date().toISOString();
                    setOlderNotifications((current) =>
                        current.map((item) => ({
                            ...item,
                            status: 'read',
                            read_at: item.read_at ?? readAt,
                        })),
                    );
                },
                onFinish: () => {
                    setMarkingAllAsRead(false);

                    if (!requestSucceeded) {
                        setLoadOlderError(
                            'Notifications could not be marked as read. Try again.',
                        );
                    }
                },
            },
        );
    };

    const handleNotificationClick = (n: NotificationViewModel) => {
        if (processingId !== null || markingAllAsRead) {
            return;
        }

        const target = notificationTarget(n, availableSections);
        const navigate = () => {
            if (target) {
                onNavigate?.(target.section, { params: target.params });
            }
        };

        if (isUnread(n)) {
            markAsRead(n.id, navigate);

            return;
        }

        navigate();
    };

    // The header's "Mark all as read" (v3 M13) asks the surface to act.
    useEffect(() => {
        const handler = (event: Event) => {
            event.preventDefault();
            markAllAsRead();
        };
        window.addEventListener('core2:notifications-mark-all', handler);

        return () =>
            window.removeEventListener('core2:notifications-mark-all', handler);
    });

    return (
        <div className="workspace-width-contained px-4 pb-8 md:pr-6 md:pl-8">
            {/* v3 M13: category tabs, one grouped list, and a short note on what arrives here. */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <SegmentedTabs
                    label="Filter notifications by category"
                    role="group"
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    items={[
                        { id: 'all', label: 'All', count: stats.total },
                        { id: 'safety', label: 'Safety', count: stats.safety },
                        {
                            id: 'dispatch',
                            label: 'Dispatch',
                            count: stats.dispatch,
                        },
                        { id: 'fuel', label: 'Fuel', count: stats.fuel },
                        { id: 'system', label: 'System', count: stats.system },
                    ]}
                />
            </div>

            <div className="grid items-start gap-4 xl:grid-cols-[880px_256px]">
                <div className="min-w-0">
                    {allNotifications.length === 0 ? (
                        <SectionCard>
                            <EmptyState
                                icon={Bell}
                                title="No notifications"
                                message="Alerts about assigned jobs, schedule changes, safety events and completion updates will appear here."
                            />
                        </SectionCard>
                    ) : filteredNotifications.length === 0 ? (
                        <SectionCard>
                            <EmptyState
                                icon={Filter}
                                title="No notifications in this category"
                                message="Choose All to see every notification."
                            />
                        </SectionCard>
                    ) : (
                        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-(--shadow-card)">
                            {groupedNotifications.map((group) => (
                                <section
                                    key={group.key}
                                    aria-labelledby={`notification-group-${group.key}`}
                                >
                                    <h2
                                        id={`notification-group-${group.key}`}
                                        className="flex h-9 items-center bg-surface-subtle px-6 text-xs font-bold text-ink-soft"
                                    >
                                        {group.label}
                                    </h2>
                                    <ul>
                                        {group.items.map((n) => (
                                            <NotificationRow
                                                key={n.id}
                                                notification={n}
                                                unread={isUnread(n)}
                                                disabled={
                                                    processingId !== null ||
                                                    markingAllAsRead
                                                }
                                                markingRead={
                                                    processingId === n.id
                                                }
                                                availableSections={
                                                    availableSections
                                                }
                                                onOpen={() =>
                                                    handleNotificationClick(n)
                                                }
                                                onMarkRead={() =>
                                                    markAsRead(n.id)
                                                }
                                            />
                                        ))}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}

                    {loadOlderError && (
                        <p role="alert" className="mt-3 text-sm text-danger">
                            {loadOlderError}
                        </p>
                    )}

                    {moreAvailable && (
                        <div className="mt-4 flex justify-center">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={() => void loadOlderNotifications()}
                                disabled={loadingOlder}
                            >
                                {loadingOlder
                                    ? 'Loading older notifications…'
                                    : 'Load older notifications'}
                            </Button>
                        </div>
                    )}
                </div>

                <aside className="rounded-xl border border-line bg-surface-subtle p-4">
                    <h2 className="text-sm leading-[17px] font-bold text-ink">
                        What you get
                    </h2>
                    <p className="mt-[9px] text-xs leading-[18px] text-ink-soft">
                        Safety alerts always show here and in the SOS strip.
                        Dispatch and fuel notices follow your role.
                    </p>
                </aside>
            </div>
        </div>
    );
}

/** v3 M13 row: unread dot, 36 px tone tile, title and detail, time, row actions. */
function NotificationRow({
    notification,
    unread,
    disabled,
    markingRead,
    availableSections,
    onOpen,
    onMarkRead,
}: {
    notification: NotificationViewModel;
    unread: boolean;
    disabled: boolean;
    markingRead: boolean;
    availableSections?: ReadonlyArray<WorkspaceSection>;
    onOpen: () => void;
    onMarkRead: () => void;
}) {
    const presentation = presentNotification(notification);
    const Icon = presentation.Icon;
    const destination = notificationDestination(
        notification,
        availableSections,
    );
    const actionLabel =
        destination === 'sos'
            ? 'View incident'
            : presentation.category === 'fuel'
              ? 'Review'
              : 'Open';

    return (
        <li className="relative flex min-h-[72px] flex-wrap items-center gap-y-2 border-b border-divider py-3 pr-4 pl-6 sm:min-h-[72px] sm:flex-nowrap sm:py-2 sm:pr-6 sm:pl-7">
            {unread && (
                <span
                    className="absolute top-8 left-2.5 h-2 w-2 rounded-full bg-info"
                    aria-hidden="true"
                />
            )}
            <span
                className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    toneClasses[presentation.tone],
                )}
            >
                <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="ml-3 min-w-0 flex-1 sm:ml-4">
                <p className="truncate text-sm leading-[17px] font-bold text-ink">
                    {unread && <span className="sr-only">Unread: </span>}
                    {presentation.title}
                </p>
                <p className="mt-[5px] truncate text-[13px] leading-4 text-muted">
                    {presentation.message}
                </p>
            </div>
            {notification.created_at && (
                <time
                    dateTime={notification.created_at}
                    title={exactTimestamp(notification.created_at)}
                    className="ml-3 w-[73px] shrink-0 text-xs text-muted tabular-nums sm:ml-4"
                >
                    {formatRelativeTime(notification.created_at)}
                </time>
            )}
            {(destination || unread) && (
                <div className="ml-auto flex shrink-0 items-center justify-end gap-2 sm:ml-2 sm:min-w-[143px]">
                    {unread && (
                        <Button
                            type="button"
                            size="sm"
                            variant="quiet"
                            disabled={disabled}
                            onClick={onMarkRead}
                            aria-label={`Mark read: ${presentation.title}`}
                        >
                            {markingRead ? 'Marking…' : 'Mark read'}
                        </Button>
                    )}
                    {destination && (
                        <Button
                            type="button"
                            size="md"
                            variant="secondary"
                            disabled={disabled}
                            onClick={onOpen}
                            aria-label={`${actionLabel}: ${presentation.title}`}
                        >
                            {actionLabel}
                        </Button>
                    )}
                </div>
            )}
        </li>
    );
}
