import { router } from '@inertiajs/react';
import { Bell, CheckCheck, Filter, Search, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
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
import type { NotificationViewModel } from '@/types/workspace';

function formatCategoryLabel(category: string): string {
    return category
        ? `${category.charAt(0).toUpperCase()}${category.slice(1)}`
        : '';
}

function dayGroupHeading(value: string | null, category: string): string {
    const categoryLabel = formatCategoryLabel(category);

    if (!value) {
        return categoryLabel;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return categoryLabel;
    }

    const dayLabel = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
    }).format(date);

    return `${dayLabel} · ${categoryLabel}`;
}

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
    onNavigate?: NotificationNavigate;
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
                if (categorizeNotification(n) !== categoryFilter) {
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

    const groupedNotifications = useMemo(() => {
        const groups: Array<{
            key: string;
            label: string;
            items: NotificationViewModel[];
        }> = [];
        const byKey = new Map<string, (typeof groups)[number]>();

        for (const item of filteredNotifications) {
            const category = categorizeNotification(item);
            const label = dayGroupHeading(item.created_at, category);
            let group = byKey.get(label);

            if (!group) {
                group = { key: label, label, items: [] };
                byKey.set(label, group);
                groups.push(group);
            }

            group.items.push(item);
        }

        return groups;
    }, [filteredNotifications]);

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

        const target = notificationTarget(n);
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

    return (
        <div className="workspace-width-contained px-4 pb-8 md:px-6">
            <div className="mx-auto max-w-[1280px] space-y-5">
                {/* Penpot M13 Segmented category toolbar + Mark all as read */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <SegmentedTabs
                        label="Filter notifications by category"
                        role="group"
                        value={categoryFilter}
                        onChange={setCategoryFilter}
                        items={[
                            { id: 'all', label: 'All', count: stats.total },
                            {
                                id: 'safety',
                                label: 'Safety',
                                count: stats.safety,
                            },
                            {
                                id: 'dispatch',
                                label: 'Dispatch',
                                count: stats.dispatch,
                            },
                            { id: 'fuel', label: 'Fuel', count: stats.fuel },
                            {
                                id: 'system',
                                label: 'System',
                                count: stats.system,
                            },
                        ]}
                    />

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-64">
                            <label htmlFor={searchInputId} className="sr-only">
                                Search notifications
                            </label>
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                                aria-hidden="true"
                            />
                            <input
                                id={searchInputId}
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search alerts or reference…"
                                className="h-9 w-full rounded-lg border border-border-control bg-surface pr-11 pl-8 text-xs text-ink placeholder:text-muted focus:border-brand focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden [@media(pointer:coarse)]:h-11"
                            />
                            {searchQuery !== '' && (
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear search"
                                    className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    <X
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>

                        <button
                            type="button"
                            aria-pressed={readFilter === 'unread'}
                            onClick={() =>
                                setReadFilter((prev) =>
                                    prev === 'unread' ? 'all' : 'unread',
                                )
                            }
                            className={cn(
                                'inline-flex min-h-9 items-center rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden [@media(pointer:coarse)]:min-h-11',
                                readFilter === 'unread'
                                    ? 'border-ink bg-surface-subtle text-ink'
                                    : 'border-border-control bg-surface text-ink-soft hover:text-ink',
                            )}
                        >
                            Unread ({stats.unread})
                        </button>

                        {stats.unread > 0 && (
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={markAllAsRead}
                                disabled={
                                    markingAllAsRead || processingId !== null
                                }
                            >
                                <CheckCheck
                                    className="h-3.5 w-3.5 text-success"
                                    aria-hidden="true"
                                />
                                <span>
                                    {markingAllAsRead
                                        ? 'Marking all…'
                                        : 'Mark all as read'}
                                </span>
                            </Button>
                        )}
                    </div>
                </div>

                {/* Notifications List grouped by Day + Category (Penpot M13) */}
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
                    <div className="space-y-5">
                        {groupedNotifications.map((group) => (
                            <section
                                key={group.key}
                                aria-label={group.label}
                                className="space-y-2"
                            >
                                <h2 className="px-1 text-xs font-semibold text-muted">
                                    {group.label}
                                </h2>
                                <SectionCard>
                                    <ul className="divide-y divide-line">
                                        {group.items.map((n) => {
                                            const unread = isUnread(n);
                                            const presentation =
                                                presentNotification(n);
                                            const Icon = presentation.Icon;
                                            const destination =
                                                notificationDestination(n);
                                            const isSosAlert =
                                                destination === 'sos';

                                            return (
                                                <li
                                                    key={n.id}
                                                    className={cn(
                                                        'flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors',
                                                        isSosAlert
                                                            ? 'bg-danger-row/60'
                                                            : unread
                                                              ? 'bg-canvas/70'
                                                              : 'hover:bg-canvas/50',
                                                    )}
                                                >
                                                    <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                                                        <span
                                                            className="mt-3.5 flex h-2 w-2 shrink-0 items-center justify-center"
                                                            aria-hidden="true"
                                                        >
                                                            {unread && (
                                                                <span className="h-2 w-2 rounded-full bg-info" />
                                                            )}
                                                        </span>
                                                        <span
                                                            className={cn(
                                                                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                                                                toneClasses[
                                                                    presentation
                                                                        .tone
                                                                ],
                                                            )}
                                                        >
                                                            <Icon
                                                                className="h-4 w-4"
                                                                aria-hidden="true"
                                                            />
                                                        </span>

                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="text-sm font-semibold text-ink">
                                                                    {
                                                                        presentation.title
                                                                    }
                                                                </span>
                                                                {n.dispatch_job && (
                                                                    <span className="rounded bg-pill-neutral px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-soft">
                                                                        {
                                                                            n
                                                                                .dispatch_job
                                                                                .reference
                                                                        }
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="mt-0.5 text-[13px] leading-5 text-ink-soft">
                                                                {
                                                                    presentation.message
                                                                }
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div className="flex shrink-0 items-center gap-3">
                                                        {n.created_at && (
                                                            <span
                                                                className="text-xs whitespace-nowrap text-muted tabular-nums"
                                                                title={exactTimestamp(
                                                                    n.created_at,
                                                                )}
                                                            >
                                                                {formatRelativeTime(
                                                                    n.created_at,
                                                                )}
                                                            </span>
                                                        )}

                                                        {unread && (
                                                            <Button
                                                                size="sm"
                                                                variant="quiet"
                                                                onClick={() =>
                                                                    markAsRead(
                                                                        n.id,
                                                                    )
                                                                }
                                                                disabled={
                                                                    processingId !==
                                                                        null ||
                                                                    markingAllAsRead
                                                                }
                                                            >
                                                                {processingId ===
                                                                n.id
                                                                    ? 'Marking…'
                                                                    : 'Mark read'}
                                                            </Button>
                                                        )}

                                                        {destination && (
                                                            <Button
                                                                size="sm"
                                                                variant={
                                                                    isSosAlert
                                                                        ? 'danger'
                                                                        : 'secondary'
                                                                }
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
                                                            >
                                                                {isSosAlert
                                                                    ? 'View incident'
                                                                    : presentation.category ===
                                                                        'fuel'
                                                                      ? 'Review'
                                                                      : 'Open'}
                                                            </Button>
                                                        )}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </SectionCard>
                            </section>
                        ))}
                    </div>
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
    );
}
