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
    NotificationCategoryCounts,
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

const PAGE_SIZE = 25;

function uniqueById(items: NotificationViewModel[]): NotificationViewModel[] {
    return [...new Map(items.map((item) => [item.id, item])).values()];
}

const isUnread = (n: NotificationViewModel) =>
    n.status !== 'read' && !n.read_at;

export function NotificationsSurface({
    notifications = [],
    total,
    hasMore = false,
    categoryCounts,
    unreadCount,
    availableSections,
    onNavigate,
}: {
    notifications?: NotificationViewModel[];
    total?: number;
    hasMore?: boolean;
    /** Server totals per category; the loaded rows are only the newest ones. */
    categoryCounts?: NotificationCategoryCounts;
    unreadCount?: number;
    availableSections?: ReadonlyArray<WorkspaceSection>;
    onNavigate?: NotificationNavigate;
}) {
    const [categoryFilter, setCategoryFilter] =
        useState<NotificationCategory>('all');
    const [markingAllAsRead, setMarkingAllAsRead] = useState(false);
    const [processingId, setProcessingId] = useState<string | null>(null);
    // Kept per tab: each list then stays an unbroken run of newest rows, which
    // is what the next page number is worked out from.
    const [older, setOlder] = useState<
        Partial<Record<NotificationCategory, NotificationViewModel[]>>
    >({});
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [loadOlderError, setLoadOlderError] = useState<string | null>(null);

    const allNotifications = useMemo(
        () => uniqueById([...notifications, ...(older.all ?? [])]),
        [notifications, older.all],
    );

    const totalCount = total ?? allNotifications.length;

    const filteredNotifications = useMemo(
        () =>
            categoryFilter === 'all'
                ? allNotifications
                : uniqueById([
                      ...allNotifications.filter(
                          (n) => categorizeNotification(n) === categoryFilter,
                      ),
                      ...(older[categoryFilter] ?? []),
                  ]),
        [allNotifications, categoryFilter, older],
    );

    const stats = useMemo(() => {
        const loaded = (category: keyof NotificationCategoryCounts) =>
            allNotifications.filter(
                (n) => categorizeNotification(n) === category,
            ).length;

        return {
            all: totalCount,
            unread: unreadCount ?? allNotifications.filter(isUnread).length,
            dispatch: categoryCounts?.dispatch ?? loaded('dispatch'),
            safety: categoryCounts?.safety ?? loaded('safety'),
            fuel: categoryCounts?.fuel ?? loaded('fuel'),
            system: categoryCounts?.system ?? loaded('system'),
        };
    }, [allNotifications, categoryCounts, totalCount, unreadCount]);

    const moreAvailable =
        total === undefined && categoryFilter === 'all'
            ? hasMore
            : stats[categoryFilter] > filteredNotifications.length;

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

    const loadOlderNotifications = async (
        category: NotificationCategory = categoryFilter,
        loadedCount: number = filteredNotifications.length,
    ) => {
        if (loadingOlder) {
            return;
        }

        setLoadingOlder(true);
        setLoadOlderError(null);

        const params = new URLSearchParams({
            page: String(Math.floor(loadedCount / PAGE_SIZE) + 1),
            per_page: String(PAGE_SIZE),
        });

        if (category !== 'all') {
            params.set('category', category);
        }

        try {
            const response = await fetch(
                `/operations/notifications?${params}`,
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
            };

            setOlder((current) => ({
                ...current,
                [category]: uniqueById([
                    ...(current[category] ?? []),
                    ...payload.data,
                ]),
            }));
        } catch {
            setLoadOlderError(
                'Notification history could not be loaded. Try again.',
            );
        } finally {
            setLoadingOlder(false);
        }
    };

    const chooseCategory = (category: NotificationCategory) => {
        setCategoryFilter(category);
        setLoadOlderError(null);

        const alreadyLoaded =
            category === 'all' ||
            (older[category]?.length ?? 0) > 0 ||
            allNotifications.some(
                (n) => categorizeNotification(n) === category,
            );

        // Older rows of this category may sit beyond the loaded page.
        if (!alreadyLoaded && stats[category] > 0) {
            void loadOlderNotifications(category, 0);
        }
    };

    const updateOlder = (
        change: (item: NotificationViewModel) => NotificationViewModel,
    ) =>
        setOlder((current) =>
            Object.fromEntries(
                Object.entries(current).map(([category, items]) => [
                    category,
                    items.map(change),
                ]),
            ),
        );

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
                    updateOlder((item) =>
                        item.id === id
                            ? { ...item, status: 'read', read_at: readAt }
                            : item,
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
                    updateOlder((item) => ({
                        ...item,
                        status: 'read',
                        read_at: item.read_at ?? readAt,
                    }));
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
            {/* v3 M13: category tabs and one grouped list. */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <SegmentedTabs
                    label="Filter notifications by category"
                    role="group"
                    value={categoryFilter}
                    onChange={chooseCategory}
                    items={[
                        { id: 'all', label: 'All', count: stats.all },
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

            <div className="max-w-[880px]">
                <div className="min-w-0">
                    {allNotifications.length === 0 ? (
                        <SectionCard>
                            <EmptyState
                                icon={Bell}
                                title="No notifications"
                                message="Alerts about assigned jobs, schedule changes, safety events and completion updates will appear here."
                            />
                        </SectionCard>
                    ) : filteredNotifications.length === 0 && loadingOlder ? (
                        <SectionCard>
                            <p
                                role="status"
                                className="px-6 py-10 text-center text-sm text-ink-soft"
                            >
                                Loading notifications…
                            </p>
                        </SectionCard>
                    ) : filteredNotifications.length === 0 ? (
                        <SectionCard>
                            <EmptyState
                                icon={Filter}
                                title={
                                    moreAvailable
                                        ? 'Older notifications not loaded yet'
                                        : 'No notifications in this category'
                                }
                                message={
                                    moreAvailable
                                        ? 'Load older notifications to see them.'
                                        : 'Choose All to see every notification.'
                                }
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
