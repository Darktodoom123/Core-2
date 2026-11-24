import { router, usePage } from '@inertiajs/react';
import { Menu, RefreshCw } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PropsWithChildren } from 'react';
import { ErrorBoundary } from '@/components/error-boundary';
import { SosTopStrip, sosStripHeight } from '@/components/sos/sos-top-strip';
import { Button } from '@/components/ui';
import { CommandPaletteModal } from '@/components/workspace/command-palette-modal';
import { NotificationCenterPopover } from '@/components/workspace/notification-center-popover';
import { WorkspaceSidebar } from '@/components/workspace/workspace-sidebar';
import type { NavigationBadge } from '@/components/workspace/workspace-sidebar';
import { cn } from '@/lib/utils';
import { activeNavigationItem, navKey } from '@/lib/workspace-navigation';
import type {
    NotificationViewModel,
    SosIncidentViewModel,
    WorkspaceNavigationItem,
    WorkspaceSection,
} from '@/types/workspace';

const WORKSPACE_SIDEBAR_BREAKPOINT = 840;

/** Titles for sections that no sidebar item opens directly. */
const SECTION_TITLES: Partial<Record<WorkspaceSection, string>> = {
    sos: 'SOS incidents',
    notifications: 'Notifications',
    assets: 'Fleet and equipment',
    tracking: 'Live tracking',
    approvals: 'Approvals',
};

export interface WorkspacePrimaryAction {
    id?: string;
    label: string;
    icon?: LucideIcon;
    variant?: 'primary' | 'secondary';
    ariaExpanded?: boolean;
    ariaControls?: string;
    onClick: () => void;
}

/** "13:50" in local time, for the header's data freshness. */
function freshnessTime(value: string | null | undefined): string | null {
    const date = value ? new Date(value) : null;

    if (date === null || Number.isNaN(date.getTime())) {
        return null;
    }

    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function urlSearch(url: string): string {
    const index = url.indexOf('?');

    return index === -1 ? '' : url.slice(index);
}

/**
 * The v2 workspace shell (Docs/design/Design.md, "Web redesign v2"): the
 * 232px sidebar and a page header with the title, a short subtitle, the SOS
 * badge while an incident is open, the notifications bell and at most one
 * primary action. There is no separate top bar.
 */
export function LiveWorkspaceShell({
    navigation,
    section,
    stale,
    refreshing,
    updatedAt = null,
    pendingApprovalCount = 0,
    pendingFuelCount = 0,
    blockingAssetCount = 0,
    blockingAssetsByScope = {},
    notifications = [],
    unreadNotificationCount,
    notificationsLoading = false,
    sosIncidents = [],
    primaryAction = null,
    detailOpen = false,
    title: titleOverride,
    subtitle,
    showNotifications = true,
    allowTracking = false,
    onNavigate,
    onSectionChange,
    onRefresh,
    onRefreshNotifications,
    children,
}: PropsWithChildren<{
    navigation: WorkspaceNavigationItem[];
    section: WorkspaceSection | null;
    stale: boolean;
    refreshing: boolean;
    /** When the workspace data was last refreshed; shown in the header when stale or refreshing. */
    updatedAt?: string | null;
    pendingApprovalCount?: number;
    pendingFuelCount?: number;
    blockingAssetCount?: number;
    /** Assets with a dispatch-blocking work order, by `asset_scope`. */
    blockingAssetsByScope?: Record<string, number>;
    notifications?: NotificationViewModel[];
    unreadNotificationCount?: number;
    notificationsLoading?: boolean;
    /** Unresolved incidents for the header badge; empty when the user may not see SOS. */
    sosIncidents?: SosIncidentViewModel[];
    primaryAction?: WorkspacePrimaryAction | null;
    /** Demotes header primary gold to Secondary while a detail panel owns the primary slot (X1). */
    detailOpen?: boolean;
    /** For pages outside the workspace sections, such as Account. */
    title?: string;
    /** Concise inline subtitle shown beside/under the open-canvas title. */
    subtitle?: string;
    /** Pages that do not load notifications leave the bell out rather than show it empty. */
    showNotifications?: boolean;
    /** Exposes Live tracking inside Command Palette when tracking is permitted. */
    allowTracking?: boolean;
    onNavigate: (item: WorkspaceNavigationItem) => void;
    onSectionChange: (section: WorkspaceSection) => void;
    onRefresh: () => void;
    onRefreshNotifications: () => void | Promise<void>;
}>) {
    const page = usePage();
    const [mobileOpen, setMobileOpen] = useState(false);
    const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
    const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
    const mobileCloseButtonRef = useRef<HTMLButtonElement>(null);
    const navigationRef = useRef<HTMLElement>(null);
    const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);

    const activeItem = activeNavigationItem(
        navigation,
        section,
        urlSearch(page.url ?? ''),
    );
    const title =
        titleOverride ??
        activeItem?.label ??
        (section ? SECTION_TITLES[section] : undefined) ??
        'Workspace';
    const updated = freshnessTime(updatedAt);

    const badges = useMemo(() => {
        const result: Record<string, NavigationBadge | undefined> = {};

        for (const item of navigation) {
            const key = navKey(item);
            const scope = item.params?.asset_scope;

            if (key === 'fuel') {
                result[key] = {
                    count: pendingFuelCount,
                    label: 'fuel requests waiting',
                    tone: 'warning',
                };
            } else if (key === 'dispatch') {
                result[key] = {
                    count: pendingApprovalCount,
                    label: 'approvals waiting',
                    tone: 'neutral',
                };
            } else if (item.id === 'assets') {
                const scopedTotal =
                    (blockingAssetsByScope.fleet ?? 0) +
                    (blockingAssetsByScope.equipment ?? 0);

                result[key] = {
                    count: scope
                        ? (blockingAssetsByScope[scope] ?? 0)
                        : blockingAssetCount || scopedTotal,
                    label: 'blocked from dispatch',
                    tone: 'neutral',
                };
            }
        }

        return result;
    }, [
        navigation,
        pendingFuelCount,
        pendingApprovalCount,
        blockingAssetCount,
        blockingAssetsByScope,
    ]);

    const openMobileNavigation = useCallback(() => {
        previouslyFocusedElementRef.current = mobileMenuButtonRef.current;
        setMobileOpen(true);
    }, []);

    const closeMobileNavigation = useCallback(() => {
        setMobileOpen(false);
    }, []);

    const openCommandPalette = useCallback(() => {
        setMobileOpen(false);
        setCommandPaletteOpen(true);
    }, []);

    useEffect(() => {
        const handleGlobalKeyDown = (event: globalThis.KeyboardEvent) => {
            if (
                (event.ctrlKey || event.metaKey) &&
                !event.altKey &&
                !event.shiftKey &&
                event.key.toLowerCase() === 'k'
            ) {
                const target = event.target;
                const isEditable =
                    target instanceof HTMLElement &&
                    (target.tagName === 'INPUT' ||
                        target.tagName === 'TEXTAREA' ||
                        target.tagName === 'SELECT' ||
                        target.isContentEditable);

                if (isEditable && !commandPaletteOpen) {
                    return;
                }

                event.preventDefault();
                setMobileOpen(false);
                setCommandPaletteOpen((open) => !open);
            }
        };

        window.addEventListener('keydown', handleGlobalKeyDown);

        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, [commandPaletteOpen]);

    useMobileNavigationFocus(
        mobileOpen,
        navigationRef,
        mobileCloseButtonRef,
        previouslyFocusedElementRef,
        closeMobileNavigation,
    );

    const [isShortViewport, setIsShortViewport] = useState(false);

    useEffect(() => {
        if (typeof window.matchMedia !== 'function') {
            return;
        }

        const mediaQuery = window.matchMedia('(max-height: 519px)');
        const update = () => setIsShortViewport(mediaQuery.matches);
        update();
        mediaQuery.addEventListener('change', update);

        return () => mediaQuery.removeEventListener('change', update);
    }, []);

    const PrimaryIcon = primaryAction?.icon;

    const collapseSosToHeader = isShortViewport && sosIncidents.length > 0;
    const stripHeight = collapseSosToHeader
        ? '0px'
        : sosStripHeight(sosIncidents);
    const shellStyle = { '--sos-strip-h': stripHeight } as CSSProperties;
    const currentUrl =
        typeof page?.url === 'string'
            ? page.url
            : typeof window !== 'undefined'
              ? window.location.pathname
              : '';
    const isAccountActive =
        currentUrl === '/account' ||
        currentUrl.startsWith('/account/') ||
        currentUrl.startsWith('/account?');

    return (
        <MotionConfig reducedMotion="user">
            <div
                data-has-sos={
                    sosIncidents.length > 0 && !collapseSosToHeader
                        ? 'true'
                        : undefined
                }
                className="min-h-screen min-w-0 bg-canvas text-ink min-[840px]:grid min-[840px]:grid-cols-[232px_minmax(0,1fr)]"
                style={shellStyle}
            >
                {sosIncidents.length > 0 && (
                    <a
                        href="#sos-alert-strip"
                        className="sr-only z-[70] rounded-lg bg-ink px-4 py-3 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
                    >
                        Skip to active SOS
                    </a>
                )}

                {!collapseSosToHeader && (
                    <SosTopStrip
                        incidents={sosIncidents}
                        onOpen={() => onSectionChange('sos')}
                    />
                )}

                <a
                    href="#workspace-content"
                    className="sr-only z-[70] rounded-lg bg-ink px-4 py-3 text-white focus:not-sr-only focus:fixed focus:top-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+0.5rem)] focus:left-2"
                >
                    Skip to workspace
                </a>

                <AnimatePresence>
                    {mobileOpen && (
                        <motion.button
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15, ease: 'easeOut' }}
                            type="button"
                            className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-[35] bg-(--scrim) min-[840px]:hidden"
                            onClick={closeMobileNavigation}
                            aria-label="Close navigation"
                            tabIndex={-1}
                        />
                    )}
                </AnimatePresence>

                <WorkspaceSidebar
                    ref={navigationRef}
                    closeButtonRef={mobileCloseButtonRef}
                    navigation={navigation}
                    activeKey={activeItem ? navKey(activeItem) : null}
                    isAccountActive={isAccountActive}
                    badges={badges}
                    mobileOpen={mobileOpen}
                    onNavigate={onNavigate}
                    onCloseMobile={closeMobileNavigation}
                    onOpenCommandPalette={openCommandPalette}
                />

                <div
                    className="min-w-0 pt-[var(--sos-strip-offset,var(--sos-strip-h,0px))] min-[840px]:col-start-2"
                    inert={mobileOpen || undefined}
                    aria-hidden={mobileOpen ? true : undefined}
                >
                    <header
                        data-open-canvas-header="true"
                        className="sticky top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] z-(--z-header) flex min-h-16 items-center gap-2 border-b border-line/80 bg-canvas/95 px-3 min-[840px]:static min-[840px]:min-h-0 min-[840px]:border-b-0 min-[840px]:bg-transparent min-[840px]:px-6 min-[840px]:pt-5 min-[840px]:pb-1 sm:gap-3 sm:px-4"
                    >
                        <button
                            type="button"
                            ref={mobileMenuButtonRef}
                            onClick={openMobileNavigation}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-surface/70 min-[840px]:hidden"
                            aria-label="Open navigation"
                            aria-expanded={mobileOpen}
                            aria-controls="workspace-navigation"
                        >
                            <Menu className="h-5 w-5" aria-hidden="true" />
                        </button>

                        <div className="min-w-0 flex-1 py-1.5 min-[840px]:py-0">
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                                <h1 className="text-xl leading-tight font-semibold tracking-[-0.02em] text-ink sm:text-[1.75rem]">
                                    {title}
                                </h1>
                                {subtitle && (
                                    <p className="truncate text-sm text-ink-soft">
                                        {subtitle}
                                    </p>
                                )}
                            </div>
                            {(stale || refreshing) && updated !== null && (
                                <p
                                    className={cn(
                                        'mt-0.5 flex items-center gap-1 truncate text-xs',
                                        stale
                                            ? 'font-medium text-warning-strong'
                                            : 'text-ink-soft',
                                    )}
                                >
                                    <time dateTime={updatedAt ?? undefined}>
                                        Updated {updated}
                                    </time>
                                    {stale && (
                                        <span className="hidden sm:inline">
                                            · may be out of date
                                        </span>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <button
                                        type="button"
                                        onClick={onRefresh}
                                        disabled={refreshing}
                                        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded font-medium text-ink-soft underline-offset-2 hover:text-ink hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-none disabled:no-underline disabled:opacity-60 min-[840px]:min-h-0 min-[840px]:min-w-0"
                                        aria-label={
                                            refreshing
                                                ? 'Refreshing workspace'
                                                : 'Refresh workspace'
                                        }
                                    >
                                        <RefreshCw
                                            className={cn(
                                                'h-3 w-3',
                                                refreshing && 'animate-spin',
                                            )}
                                            aria-hidden="true"
                                        />
                                        {refreshing ? 'Refreshing' : 'Refresh'}
                                    </button>
                                </p>
                            )}
                        </div>

                        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
                            {collapseSosToHeader && (
                                <SosTopStrip
                                    incidents={sosIncidents}
                                    onOpen={() => onSectionChange('sos')}
                                    compact
                                />
                            )}
                            {showNotifications && (
                                <NotificationCenterPopover
                                    notifications={notifications}
                                    unreadCount={unreadNotificationCount}
                                    loading={notificationsLoading}
                                    onOpen={onRefreshNotifications}
                                    onViewAll={() =>
                                        onSectionChange('notifications')
                                    }
                                    onNavigate={onSectionChange}
                                />
                            )}
                            {primaryAction && (
                                <Button
                                    id={primaryAction.id}
                                    variant={
                                        detailOpen &&
                                        (primaryAction.variant === undefined ||
                                            primaryAction.variant === 'primary')
                                            ? 'secondary'
                                            : (primaryAction.variant ??
                                              'primary')
                                    }
                                    onClick={primaryAction.onClick}
                                    aria-expanded={primaryAction.ariaExpanded}
                                    aria-controls={primaryAction.ariaControls}
                                    className="min-h-11 min-w-11 px-2.5 sm:px-4"
                                >
                                    {PrimaryIcon && (
                                        <PrimaryIcon
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    )}
                                    <span className="sr-only sm:not-sr-only">
                                        {primaryAction.label}
                                    </span>
                                </Button>
                            )}
                        </div>
                    </header>

                    <main
                        id="workspace-content"
                        className="min-w-0"
                        tabIndex={-1}
                    >
                        <ErrorBoundary name="Workspace Section">
                            {children}
                        </ErrorBoundary>
                    </main>
                </div>

                <CommandPaletteModal
                    open={commandPaletteOpen}
                    onClose={() => setCommandPaletteOpen(false)}
                    navigation={navigation}
                    canViewTracking={allowTracking}
                    onNavigate={(item) => {
                        setCommandPaletteOpen(false);
                        onNavigate(item);
                    }}
                    onNavigateUrl={(url) => {
                        setCommandPaletteOpen(false);
                        router.visit(url);
                    }}
                    onOpenNotifications={
                        showNotifications
                            ? () => onSectionChange('notifications')
                            : undefined
                    }
                    canOpenNotifications={navigation.length > 0}
                />
            </div>
        </MotionConfig>
    );
}

/**
 * The phone drawer: focus moves into it, Tab stays inside, Escape closes it,
 * focus returns to the menu button, and it closes when the window widens.
 */
function useMobileNavigationFocus(
    mobileOpen: boolean,
    navigationRef: React.RefObject<HTMLElement | null>,
    closeButtonRef: React.RefObject<HTMLButtonElement | null>,
    previouslyFocusedElementRef: React.RefObject<HTMLElement | null>,
    close: () => void,
) {
    useEffect(() => {
        if (!mobileOpen) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                close();

                return;
            }

            if (event.key !== 'Tab') {
                return;
            }

            const focusable = getFocusableElements(navigationRef.current);
            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (!first || !last) {
                event.preventDefault();
                navigationRef.current?.focus({ preventScroll: true });

                return;
            }

            if (!navigationRef.current?.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus({ preventScroll: true });

                return;
            }

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus({ preventScroll: true });
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus({ preventScroll: true });
            }
        };

        const animationFrame = window.requestAnimationFrame(() =>
            closeButtonRef.current?.focus({ preventScroll: true }),
        );
        document.addEventListener('keydown', handleKeyDown, true);

        return () => {
            window.cancelAnimationFrame(animationFrame);
            document.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [close, closeButtonRef, mobileOpen, navigationRef]);

    useEffect(() => {
        if (mobileOpen) {
            return;
        }

        const previous = previouslyFocusedElementRef.current;
        previouslyFocusedElementRef.current = null;

        if (previous?.isConnected && previous.getClientRects().length > 0) {
            window.requestAnimationFrame(() =>
                previous.focus({ preventScroll: true }),
            );
        }
    }, [mobileOpen, previouslyFocusedElementRef]);

    useEffect(() => {
        if (typeof window.matchMedia !== 'function') {
            return;
        }

        const mediaQuery = window.matchMedia(
            `(min-width: ${WORKSPACE_SIDEBAR_BREAKPOINT}px)`,
        );
        const closeOnDesktop = () => {
            if (mediaQuery.matches) {
                close();
            }
        };

        closeOnDesktop();
        mediaQuery.addEventListener('change', closeOnDesktop);

        return () => mediaQuery.removeEventListener('change', closeOnDesktop);
    }, [close]);
}

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
    if (!container) {
        return [];
    }

    return Array.from(
        container.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
    ).filter(
        (element) =>
            !element.hasAttribute('aria-hidden') &&
            element.getClientRects().length > 0,
    );
}
