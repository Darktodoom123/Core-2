import { usePage } from '@inertiajs/react';
import {
    Archive,
    CalendarCheck2,
    ChartColumn,
    ChevronsUpDown,
    ClipboardList,
    Construction,
    Cpu,
    FileText,
    Fuel,
    History,
    Search,
    Truck,
    UserCheck,
    Users,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { forwardRef, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ApplicationLogo } from '@/components/application-logo';
import { UserAccountMenu } from '@/components/workspace/user-account-menu';
import { cn } from '@/lib/utils';
import {
    filterNavigation,
    groupNavigation,
    navKey,
} from '@/lib/workspace-navigation';
import type { WorkspaceNavigationItem } from '@/types/workspace';

const ITEM_ICONS: Record<string, LucideIcon> = {
    overview: CalendarCheck2,
    dispatch: ClipboardList,
    assign: UserCheck,
    fleet: Truck,
    equipment: Construction,
    assets: Truck,
    fuel: Fuel,
    reports: FileText,
    'asset-reports': ChartColumn,
    archive: Archive,
    users: Users,
    'gpt-recommendations': Cpu,
    audit: History,
};

export interface NavigationBadge {
    count: number;
    /** Read after the count by screen readers, e.g. "fuel requests waiting". */
    label: string;
    tone: 'neutral' | 'warning';
}

interface WorkspaceSidebarProps {
    navigation: WorkspaceNavigationItem[];
    activeKey: string | null;
    badges: Record<string, NavigationBadge | undefined>;
    mobileOpen: boolean;
    onNavigate: (item: WorkspaceNavigationItem) => void;
    onCloseMobile: () => void;
}

/**
 * The v2 sidebar: 232px, a search field at the top, the module groups from
 * the server's navigation, and the signed-in account at the bottom.
 */
export const WorkspaceSidebar = forwardRef<
    HTMLElement,
    WorkspaceSidebarProps & { closeButtonRef: React.Ref<HTMLButtonElement> }
>(function WorkspaceSidebar(
    {
        navigation,
        activeKey,
        badges,
        mobileOpen,
        onNavigate,
        onCloseMobile,
        closeButtonRef,
    },
    ref,
) {
    const { auth } = usePage().props;
    const [query, setQuery] = useState('');
    const groups = useMemo(
        () => groupNavigation(filterNavigation(navigation, query)),
        [navigation, query],
    );
    const matches = groups.flatMap((group) => group.items);

    const open = (item: WorkspaceNavigationItem) => {
        setQuery('');
        onNavigate(item);
        onCloseMobile();
    };

    const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' && matches.length > 0) {
            event.preventDefault();
            open(matches[0]);
        } else if (event.key === 'Escape' && query !== '') {
            event.preventDefault();
            event.stopPropagation();
            setQuery('');
        }
    };

    return (
        <aside
            id="workspace-navigation"
            ref={ref}
            role={mobileOpen ? 'dialog' : undefined}
            aria-modal={mobileOpen ? true : undefined}
            aria-label="Workspace navigation"
            tabIndex={mobileOpen ? -1 : undefined}
            className={cn(
                'fixed inset-y-0 left-0 z-50 flex h-dvh w-[232px] flex-col border-r border-line bg-surface text-ink transition-transform duration-200 ease-out min-[840px]:visible min-[840px]:translate-x-0',
                mobileOpen
                    ? 'visible translate-x-0'
                    : 'invisible -translate-x-full',
            )}
        >
            <div className="flex h-16 shrink-0 items-center gap-2.5 px-4">
                <ApplicationLogo variant="badge" />
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                    Core Transaction 2
                </p>
                <button
                    type="button"
                    ref={closeButtonRef}
                    onClick={onCloseMobile}
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-subtle hover:text-ink min-[840px]:hidden"
                    aria-label="Close navigation"
                >
                    <X className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>

            <div className="shrink-0 px-3 pb-2">
                <label className="relative block">
                    <span className="sr-only">Search pages</span>
                    <Search
                        className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        placeholder="Search"
                        autoComplete="off"
                        aria-controls="workspace-navigation-list"
                        className="h-9 w-full rounded-lg border border-line bg-surface-subtle pr-2.5 pl-8 text-sm text-ink placeholder:text-ink-soft focus:border-brand-strong focus:bg-surface focus:ring-2 focus:ring-brand/40 focus:outline-none"
                    />
                </label>
            </div>

            <nav
                id="workspace-navigation-list"
                className="min-h-0 flex-1 overflow-y-auto px-3 pb-3"
                aria-label="Available operations modules"
            >
                {groups.length === 0 && query.trim() !== '' ? (
                    <p
                        className="px-2.5 py-2 text-sm text-ink-soft"
                        role="status"
                    >
                        No page matches “{query.trim()}”.
                    </p>
                ) : (
                    groups.map((group) => (
                        <div
                            key={group.id}
                            className={group.label ? 'pt-4' : ''}
                        >
                            {group.label && (
                                <p
                                    id={`nav-group-${group.id}`}
                                    className="px-2.5 pb-1 text-xs font-semibold text-ink-soft"
                                >
                                    {group.label}
                                </p>
                            )}
                            <ul
                                className="space-y-0.5"
                                aria-labelledby={
                                    group.label
                                        ? `nav-group-${group.id}`
                                        : undefined
                                }
                            >
                                {group.items.map((item) => (
                                    <li key={navKey(item)}>
                                        <SidebarItem
                                            item={item}
                                            active={navKey(item) === activeKey}
                                            badge={badges[navKey(item)]}
                                            onOpen={() => open(item)}
                                        />
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))
                )}
            </nav>

            <SidebarAccount
                name={auth.user?.name ?? 'User'}
                roleLabel={auth.role_label ?? null}
            />
        </aside>
    );
});

function SidebarItem({
    item,
    active,
    badge,
    onOpen,
}: {
    item: WorkspaceNavigationItem;
    active: boolean;
    badge: NavigationBadge | undefined;
    onOpen: () => void;
}) {
    const Icon = ITEM_ICONS[navKey(item)] ?? ITEM_ICONS[item.id] ?? FileText;
    const showBadge = badge !== undefined && badge.count > 0;

    return (
        <button
            type="button"
            onClick={onOpen}
            className={cn(
                'relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-none',
                active
                    ? 'bg-brand-soft font-semibold text-ink'
                    : 'font-medium text-ink-soft hover:bg-surface-subtle hover:text-ink',
            )}
            aria-current={active ? 'page' : undefined}
        >
            {active && (
                <span
                    className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-brand"
                    aria-hidden="true"
                />
            )}
            <Icon
                className={cn(
                    'h-4 w-4 shrink-0',
                    active ? 'text-brand-strong' : 'text-ink-soft',
                )}
                aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {showBadge && (
                <>
                    <span
                        className={cn(
                            'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
                            badge.tone === 'warning'
                                ? 'bg-warning-soft text-warning-strong'
                                : 'bg-surface-subtle text-ink-soft',
                        )}
                        aria-hidden="true"
                    >
                        {badge.count > 99 ? '99+' : badge.count}
                    </span>
                    <span className="sr-only">
                        , {badge.count} {badge.label}
                    </span>
                </>
            )}
        </button>
    );
}

function SidebarAccount({
    name,
    roleLabel,
}: {
    name: string;
    roleLabel: string | null;
}) {
    const { auth } = usePage().props;
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const initials = useMemo(() => {
        const parts = name.trim().split(/\s+/);

        return (
            parts.length >= 2
                ? parts[0][0] + parts[parts.length - 1][0]
                : name.slice(0, 2) || 'OM'
        ).toUpperCase();
    }, [name]);

    return (
        <div className="relative shrink-0 border-t border-line p-3">
            <button
                ref={triggerRef}
                type="button"
                id="user-menu-trigger"
                onClick={() => setOpen((value) => !value)}
                className={cn(
                    'flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-none',
                    open && 'bg-surface-subtle',
                )}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-controls="user-account-menu"
            >
                <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-xs font-bold text-brand-strong ring-1 ring-brand-strong/20"
                    aria-hidden="true"
                >
                    {initials}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-sm font-semibold text-ink">
                        {name}
                    </span>
                    {roleLabel && (
                        <span className="block truncate text-xs text-ink-soft">
                            {roleLabel}
                        </span>
                    )}
                </span>
                <span className="sr-only"> — User account menu</span>
                <ChevronsUpDown
                    className="h-4 w-4 shrink-0 text-ink-soft"
                    aria-hidden="true"
                />
            </button>
            <AnimatePresence>
                {open && (
                    <UserAccountMenu
                        user={auth.user}
                        roleLabel={roleLabel}
                        userInitials={initials}
                        isOpen={open}
                        onClose={() => setOpen(false)}
                        triggerRef={triggerRef}
                        placement="above"
                    />
                )}
            </AnimatePresence>
        </div>
    );
}
