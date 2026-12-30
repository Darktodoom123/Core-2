import { usePage } from '@inertiajs/react';
import {
    Archive,
    CalendarCheck,
    ChartColumn,
    ChevronsUpDown,
    ClipboardList,
    Construction,
    Cpu,
    FileText,
    Fuel,
    History,
    Search,
    ShieldAlert,
    Truck,
    UserCheck,
    Users,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { ApplicationLogo } from '@/components/application-logo';
import { UserAccountMenu } from '@/components/workspace/user-account-menu';
import { useCloseForSos } from '@/hooks/use-aside-for-sos';
import { cn } from '@/lib/utils';
import { groupNavigation, navKey } from '@/lib/workspace-navigation';
import type { WorkspaceNavigationItem } from '@/types/workspace';

const ITEM_ICONS: Record<string, LucideIcon> = {
    overview: CalendarCheck,
    dispatch: ClipboardList,
    assign: UserCheck,
    fleet: Truck,
    equipment: Construction,
    assets: Truck,
    fuel: Fuel,
    reports: FileText,
    'asset-reports': ChartColumn,
    archive: Archive,
    sos: ShieldAlert,
    users: Users,
    'gpt-recommendations': Cpu,
    audit: History,
};

export interface NavigationBadge {
    count: number;
    /** Read after the count by screen readers, e.g. "fuel requests waiting". */
    label: string;
    /** What the count is made of; also its tooltip. */
    detail?: string;
    tone: 'neutral' | 'warning';
}

interface WorkspaceSidebarProps {
    navigation: WorkspaceNavigationItem[];
    activeKey: string | null;
    isAccountActive?: boolean;
    badges: Record<string, NavigationBadge | undefined>;
    mobileOpen: boolean;
    onNavigate: (item: WorkspaceNavigationItem) => void;
    onCloseMobile: () => void;
    onOpenCommandPalette?: () => void;
}

/**
 * Unified v3 sidebar: 232px rail on --color-rail (#EDF0F4), 56px Alibaton brand
 * header, single sunken Ctrl K search trigger, grouped navigation with
 * zero-gold raised active pills, and pinned 44px Account footer.
 */
export const WorkspaceSidebar = forwardRef<
    HTMLElement,
    WorkspaceSidebarProps & { closeButtonRef: React.Ref<HTMLButtonElement> }
>(function WorkspaceSidebar(
    {
        navigation,
        activeKey,
        isAccountActive = false,
        badges,
        mobileOpen,
        onNavigate,
        onCloseMobile,
        onOpenCommandPalette,
        closeButtonRef,
    },
    ref,
) {
    const auth = usePage().props.auth;
    const [isDesktop, setIsDesktop] = useState(false);

    // Sync dialog landmark role with the 840px sidebar/drawer breakpoint so
    // desktop sidebars never expose modal dialog semantics to AT.
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') {
            return;
        }

        const mediaQuery = window.matchMedia('(min-width: 840px)');
        const update = () => setIsDesktop(mediaQuery.matches);
        update();
        mediaQuery.addEventListener('change', update);

        return () => mediaQuery.removeEventListener('change', update);
    }, []);

    const groups = useMemo(() => groupNavigation(navigation), [navigation]);
    const roleSubtitle = (auth?.role_label ?? '')
        .toLowerCase()
        .includes('admin')
        ? 'Admin'
        : 'Operations';

    const open = (item: WorkspaceNavigationItem) => {
        onNavigate(item);
        onCloseMobile();
    };

    const isDrawerDialog = !isDesktop && mobileOpen;

    return (
        <aside
            id="workspace-navigation"
            ref={ref}
            role={isDrawerDialog ? 'dialog' : undefined}
            aria-modal={isDrawerDialog ? true : undefined}
            aria-label={isDrawerDialog ? 'Operations menu' : undefined}
            tabIndex={isDrawerDialog ? -1 : undefined}
            className={cn(
                'fixed top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 left-0 flex h-[calc(100dvh-var(--sos-strip-offset,var(--sos-strip-h,0px)))] w-[232px] flex-col border-r border-line bg-rail text-ink transition-transform duration-200 ease-out min-[840px]:visible min-[840px]:z-(--z-sidebar) min-[840px]:translate-x-0',
                mobileOpen
                    ? 'elevation-3 visible z-[38] translate-x-0'
                    : 'invisible z-(--z-sidebar) -translate-x-full',
            )}
        >
            <div className="flex h-16 shrink-0 items-center gap-2.5 px-4 pb-2">
                <ApplicationLogo
                    variant="badge"
                    badgeClassName="h-7 w-7 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-sm leading-[17px] font-semibold text-ink">
                        Alibaton
                    </p>
                    <p className="mt-px truncate text-xs leading-[15px] text-ink-soft">
                        Core 2 · {roleSubtitle}
                    </p>
                </div>
                <button
                    type="button"
                    ref={closeButtonRef}
                    onClick={onCloseMobile}
                    className="flex h-11 min-h-11 w-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-canvas hover:text-ink min-[840px]:hidden"
                    aria-label="Close navigation"
                >
                    <X className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>

            <div className="px-3 pb-4">
                <button
                    type="button"
                    onClick={() => onOpenCommandPalette?.()}
                    aria-keyshortcuts="Control+K"
                    className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-border-control bg-surface-subtle pr-2.5 pl-2.5 text-left text-xs text-ink-soft transition-colors hover:border-ink-soft hover:text-ink max-md:min-h-11 [@media(pointer:coarse)]:h-11"
                >
                    <span className="flex min-w-0 items-center gap-2">
                        <Search
                            className="h-4 w-4 shrink-0 text-ink-soft"
                            aria-hidden="true"
                        />
                        <span className="truncate font-medium">
                            Search or jump
                        </span>
                    </span>{' '}
                    <kbd className="flex h-[22px] w-[46px] shrink-0 items-center justify-center rounded border border-line bg-surface font-sans text-xs font-semibold text-ink-soft">
                        <span className="sr-only">(</span>Ctrl K
                        <span className="sr-only">)</span>
                    </kbd>
                </button>
            </div>

            <nav
                id="workspace-navigation-list"
                className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3"
                aria-label="Available operations modules"
            >
                {groups.map((group) => {
                    const groupKey = group.id;
                    const headingId = group.label
                        ? `workspace-nav-group-${groupKey}`
                        : undefined;

                    // v3: only Administration keeps a heading; the rest is one flat list.
                    if (group.label === null || group.id !== 'administration') {
                        return (
                            <ul
                                key={groupKey}
                                aria-label={group.label ?? 'Operations'}
                                className="space-y-0.5"
                            >
                                {group.items.map((item) => {
                                    const key = navKey(item);

                                    return (
                                        <li key={key}>
                                            <SidebarItem
                                                item={item}
                                                active={
                                                    !isAccountActive &&
                                                    activeKey === key
                                                }
                                                badge={badges[key]}
                                                onOpen={() => open(item)}
                                            />
                                        </li>
                                    );
                                })}
                            </ul>
                        );
                    }

                    return (
                        <div
                            key={groupKey}
                            role="group"
                            aria-labelledby={headingId}
                            className="pt-4"
                        >
                            <p
                                id={headingId}
                                className="px-2.5 pb-[7px] text-xs leading-[15px] font-semibold text-ink-soft"
                            >
                                {group.label}
                            </p>
                            <ul className="space-y-0.5">
                                {group.items.map((item) => {
                                    const key = navKey(item);

                                    return (
                                        <li key={key}>
                                            <SidebarItem
                                                item={item}
                                                active={
                                                    !isAccountActive &&
                                                    activeKey === key
                                                }
                                                badge={badges[key]}
                                                onOpen={() => open(item)}
                                            />
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    );
                })}
            </nav>

            <SidebarAccount
                name={auth?.user?.name ?? 'User'}
                roleLabel={auth?.role_label ?? null}
                isAccountActive={isAccountActive}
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
            data-sidebar-active={active ? 'true' : undefined}
            className={cn(
                'group relative flex h-9 w-full items-center gap-2 rounded-lg border pr-2 pl-2.5 text-left text-sm transition-colors max-md:min-h-11 [@media(pointer:coarse)]:h-11',
                active
                    ? 'ui-sidebar-active-pill font-semibold text-ink'
                    : 'border-transparent font-medium text-ink-soft hover:bg-surface/60 hover:text-ink',
            )}
            aria-current={active ? 'page' : undefined}
        >
            <Icon
                className={cn(
                    'h-4 w-4 shrink-0 transition-colors',
                    active ? 'text-ink' : 'text-ink-soft group-hover:text-ink',
                )}
                aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {showBadge && (
                <>
                    <span
                        title={badge.detail}
                        className={cn(
                            'inline-flex h-5 min-w-[22px] shrink-0 items-center justify-center gap-0.5 rounded-[10px] px-1.5 text-xs font-semibold tabular-nums',
                            badge.tone === 'warning'
                                ? 'border border-warning-edge bg-warning-soft pr-[7px] pl-[5px] text-warning'
                                : 'bg-pill-neutral text-ink-soft',
                        )}
                        aria-hidden="true"
                    >
                        {badge.tone === 'warning' && (
                            <span className="h-1.5 w-1.5 rounded-full bg-warning" />
                        )}
                        <span>{badge.count > 99 ? '99+' : badge.count}</span>
                    </span>
                    <span className="sr-only">
                        , {badge.count} {badge.label}
                        {badge.detail && `: ${badge.detail}`}
                    </span>
                </>
            )}
        </button>
    );
}

function SidebarAccount({
    name,
    roleLabel,
    isAccountActive,
}: {
    name: string;
    roleLabel: string | null;
    isAccountActive: boolean;
}) {
    const auth = usePage().props.auth;
    const [open, setOpen] = useState(false);
    // The menu is wider than the sidebar and would cover the SOS page.
    useCloseForSos(() => setOpen(false), { isShellPopup: true });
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
        <div className="relative shrink-0 border-t border-line px-3 pt-[11px] pb-[13px]">
            <button
                ref={triggerRef}
                type="button"
                id="user-menu-trigger"
                onClick={() => setOpen((value) => !value)}
                data-sidebar-active={isAccountActive ? 'true' : undefined}
                aria-current={isAccountActive ? 'page' : undefined}
                className={cn(
                    'relative flex h-11 w-full items-center gap-2 rounded-lg border px-2 text-left transition-colors',
                    isAccountActive
                        ? 'ui-sidebar-active-pill text-ink'
                        : open
                          ? 'border-transparent bg-surface/60'
                          : 'border-transparent hover:bg-surface/60',
                )}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-controls="user-account-menu"
            >
                <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-pill-neutral text-xs font-bold text-ink-soft"
                    aria-hidden="true"
                >
                    {initials}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm leading-[17px] font-semibold text-ink">
                        {name}
                    </span>
                    {roleLabel && (
                        <span className="mt-px block truncate text-xs leading-[15px] text-ink-soft">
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
                        user={auth?.user ?? null}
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
