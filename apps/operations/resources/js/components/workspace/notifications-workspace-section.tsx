import { router } from '@inertiajs/react';
import {
    Bell,
    CheckCheck,
    CheckCircle2,
    Filter,
    Search,
    ShieldAlert,
    Truck,
    X,
} from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Button, EmptyState, Stat } from '@/components/ui';
import { ContextBand, SectionCard } from '@/components/ui/surface';
import {
    categorizeNotification,
    exactTimestamp,
    formatRelativeTime,
    notificationDestination,
    presentNotification,
    toneClasses,
} from '@/components/workspace/notification-center-popover';
import type { NotificationCategory } from '@/components/workspace/notification-center-popover';
import { cn } from '@/lib/utils';
import type {
    NotificationViewModel,
    WorkspaceSection,
} from '@/types/workspace';

export function NotificationsSurface({
    notifications = [],
    total,
    hasMore = false,
    unreadCount,
    onNavigate,
}: {
    notifications?: NotificationViewModel[];
    total?: number;
    hasMore?: boolean;
    unreadCount?: number;
    onNavigate?: (section: WorkspaceSection) => void;
}) {
    const searchInputId = useId();
    const [categoryFilter, setCategoryFilter] =
        useState<NotificationCategory>('all');
    const [readFilter, setReadFilter] = useState<'all' | 'unread'>('all');
    const [searchQuery, setSearchQuery] = useState('');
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

    const filteredNotifications = useMemo(() => {
        return allNotifications.filter((n) => {
            if (readFilter === 'unread' && !isUnread(n)) {
                return false;
            }

            if (categoryFilter !== 'all') {
                const category = categorizeNotification(n);

                if (category !== categoryFilter) {
                    return false;
                }
            }

            if (searchQuery.trim() !== '') {
                const query = searchQuery.toLowerCase().trim();
                const presentation = presentNotification(n);
                const title = presentation.title.toLowerCase();
                const message = presentation.message.toLowerCase();
                const ref = n.dispatch_job?.reference?.toLowerCase() ?? '';

                return (
                    title.includes(query) ||
                    message.includes(query) ||
                    ref.includes(query)
                );
            }

            return true;
        });
    }, [allNotifications, categoryFilter, readFilter, searchQuery]);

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

        const destination = notificationDestination(n);
        const navigate = () => {
            if (destination) {
                onNavigate?.(destination);
            }
        };

        if (isUnread(n)) {
            markAsRead(n.id, navigate);

            return;
        }

        navigate();
    };

    return (
        <div className="workspace-width-contained">
            <ContextBand
                label="Notifications overview"
                className="px-4 py-3 sm:px-5 lg:px-7"
            >
                <div className="mx-auto max-w-[1600px]">
                    <h2 className="text-sm font-semibold text-ink">
                        System &amp; dispatch notifications
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        Track live operational alerts, schedule updates,
                        dispatch assignments, safety events, and fuel
                        authorization notices.
                    </p>
                </div>
            </ContextBand>
            <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-7">
                {/* Stats Header Bar */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Stat
                        size="sm"
                        title="Total Alerts"
                        value={stats.total}
                        icon={Bell}
                    />

                    <Stat
                        size="sm"
                        title="Unread"
                        value={stats.unread}
                        tone="warning"
                        indicator={
                            <span className="h-2 w-2 rounded-full bg-warning-strong" />
                        }
                    />

                    <Stat
                        size="sm"
                        title="Dispatch Events"
                        value={stats.dispatch}
                        icon={Truck}
                    />

                    <Stat
                        size="sm"
                        title="Safety & Maintenance"
                        value={stats.safety}
                        icon={ShieldAlert}
                        tone="warning"
                    />
                </div>

                <div className="space-y-4">
                    {/* Search & Filter Toolbar */}
                    <SectionCard className="p-4">
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                            {/* Categories */}
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mr-1 flex items-center text-xs font-medium text-ink-soft">
                                    <Filter className="mr-1 h-3.5 w-3.5" />
                                    Category:
                                </span>
                                {(
                                    [
                                        {
                                            id: 'all',
                                            label: 'All activity',
                                            count: stats.total,
                                        },
                                        {
                                            id: 'dispatch',
                                            label: 'Dispatch',
                                            count: stats.dispatch,
                                        },
                                        {
                                            id: 'safety',
                                            label: 'Safety',
                                            count: stats.safety,
                                        },
                                        {
                                            id: 'fuel',
                                            label: 'Fuel',
                                            count: stats.fuel,
                                        },
                                        {
                                            id: 'system',
                                            label: 'System',
                                            count: stats.system,
                                        },
                                    ] as const
                                ).map((cat) => (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        aria-pressed={categoryFilter === cat.id}
                                        onClick={() =>
                                            setCategoryFilter(cat.id)
                                        }
                                        className={cn(
                                            'inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                            categoryFilter === cat.id
                                                ? 'border-ink bg-ink text-surface'
                                                : 'border-line bg-surface-subtle text-ink-soft hover:text-ink',
                                        )}
                                    >
                                        <span>{cat.label}</span>
                                        <span
                                            className={cn(
                                                'py-0.2 rounded-full px-1.5 text-[10px] font-semibold',
                                                categoryFilter === cat.id
                                                    ? 'bg-surface/20 text-surface'
                                                    : 'bg-surface text-ink-soft',
                                            )}
                                        >
                                            {cat.count}
                                        </span>
                                    </button>
                                ))}
                            </div>

                            {/* Read status filter and Bulk Read Action */}
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="inline-flex flex-wrap rounded-lg border border-line p-0.5">
                                    <button
                                        type="button"
                                        aria-pressed={readFilter === 'all'}
                                        onClick={() => setReadFilter('all')}
                                        className={cn(
                                            'min-h-11 min-w-11 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                            readFilter === 'all'
                                                ? 'bg-surface-subtle font-semibold text-ink'
                                                : 'text-ink-soft hover:text-ink',
                                        )}
                                    >
                                        All
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={readFilter === 'unread'}
                                        onClick={() => setReadFilter('unread')}
                                        className={cn(
                                            'min-h-11 min-w-11 rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                                            readFilter === 'unread'
                                                ? 'bg-surface-subtle font-semibold text-ink'
                                                : 'text-ink-soft hover:text-ink',
                                        )}
                                    >
                                        Unread ({stats.unread})
                                    </button>
                                </div>

                                {stats.unread > 0 && (
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={markAllAsRead}
                                        disabled={
                                            markingAllAsRead ||
                                            processingId !== null
                                        }
                                    >
                                        <CheckCheck className="mr-1.5 h-3.5 w-3.5 text-success-strong" />
                                        {markingAllAsRead
                                            ? 'Marking all…'
                                            : 'Mark all as read'}
                                    </Button>
                                )}
                            </div>
                        </div>

                        {/* Search query */}
                        <div className="relative mt-3 w-full sm:w-80">
                            <label htmlFor={searchInputId} className="sr-only">
                                Search notifications
                            </label>
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft"
                                aria-hidden="true"
                            />
                            <input
                                id={searchInputId}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search notifications by keyword or reference…"
                                className="h-11 w-full rounded-lg border border-line bg-surface pr-12 pl-8 text-xs text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            {searchQuery !== '' && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear search"
                                    className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    <X
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>
                    </SectionCard>

                    {/* Notifications List */}
                    {allNotifications.length === 0 ? (
                        <SectionCard>
                            <EmptyState
                                icon={Bell}
                                title="No notifications"
                                message="Alerts regarding assigned jobs, schedule changes, safety events, and completion updates will appear here."
                            />
                        </SectionCard>
                    ) : filteredNotifications.length === 0 ? (
                        <SectionCard>
                            <EmptyState
                                icon={Filter}
                                title="No matching notifications"
                                message="No notifications match the active category, read status, or search query."
                            />
                        </SectionCard>
                    ) : (
                        <SectionCard>
                            <ul className="divide-y divide-line">
                                {filteredNotifications.map((n) => {
                                    const unread = isUnread(n);
                                    const presentation = presentNotification(n);
                                    const Icon = presentation.Icon;

                                    return (
                                        <li
                                            key={n.id}
                                            className={cn(
                                                'group flex flex-wrap items-start justify-between gap-4 p-4 transition-colors',
                                                unread
                                                    ? 'bg-surface-subtle/70'
                                                    : 'hover:bg-surface-subtle/40',
                                            )}
                                        >
                                            {/* basis-60 lets "Mark as read" wrap below on phones instead of crushing the text. */}
                                            <div className="flex min-w-0 flex-1 basis-60 items-start gap-3.5">
                                                <span
                                                    className={cn(
                                                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-xs',
                                                        toneClasses[
                                                            presentation.tone
                                                        ],
                                                    )}
                                                >
                                                    <Icon
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </span>

                                                <div className="min-w-0 flex-1">
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            processingId !==
                                                                null ||
                                                            markingAllAsRead
                                                        }
                                                        onClick={() =>
                                                            handleNotificationClick(
                                                                n,
                                                            )
                                                        }
                                                        className="block w-full cursor-pointer rounded text-left focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden disabled:cursor-wait"
                                                    >
                                                        <span className="flex flex-wrap items-center gap-2">
                                                            <span className="font-semibold text-ink group-hover:text-ink">
                                                                {
                                                                    presentation.title
                                                                }
                                                            </span>

                                                            {/* Category badge */}
                                                            <span className="inline-flex items-center rounded bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-soft uppercase">
                                                                {
                                                                    presentation.category
                                                                }
                                                            </span>

                                                            {n.dispatch_job && (
                                                                <span className="rounded border border-line bg-surface-subtle px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                                                                    {
                                                                        n
                                                                            .dispatch_job
                                                                            .reference
                                                                    }
                                                                </span>
                                                            )}

                                                            {unread && (
                                                                <span className="h-2 w-2 rounded-full bg-info" />
                                                            )}
                                                        </span>

                                                        <span className="mt-1 block text-sm leading-relaxed text-ink">
                                                            {
                                                                presentation.message
                                                            }
                                                        </span>
                                                    </button>

                                                    {n.created_at && (
                                                        <p
                                                            className="mt-1 text-xs text-ink-soft"
                                                            title={exactTimestamp(
                                                                n.created_at,
                                                            )}
                                                        >
                                                            {formatRelativeTime(
                                                                n.created_at,
                                                            )}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            {unread && (
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    onClick={() =>
                                                        markAsRead(n.id)
                                                    }
                                                    disabled={
                                                        processingId !== null ||
                                                        markingAllAsRead
                                                    }
                                                >
                                                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-success-strong" />
                                                    {processingId === n.id
                                                        ? 'Marking…'
                                                        : 'Mark as read'}
                                                </Button>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </SectionCard>
                    )}

                    {loadOlderError && (
                        <p role="alert" className="text-sm text-danger">
                            {loadOlderError}
                        </p>
                    )}

                    {moreAvailable && (
                        <div className="flex justify-center">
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
