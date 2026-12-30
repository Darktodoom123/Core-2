import { Link, router, usePage } from '@inertiajs/react';
import { Menu, RefreshCw } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PropsWithChildren } from 'react';
import { ErrorBoundary } from '@/components/error-boundary';
import { ActiveSosContext } from '@/components/sos/active-sos';
import { SosTopStrip, sosStripHeight } from '@/components/sos/sos-top-strip';
import { useSosWatch } from '@/components/sos/use-sos-watch';
import { CommandPaletteModal } from '@/components/workspace/command-palette-modal';
import { dispatchNeedParts } from '@/components/workspace/dispatch-needs';
import { HelpDrawer } from '@/components/workspace/help-drawer';
import { NotificationCenterPopover } from '@/components/workspace/notification-center-popover';
import { OpenShiftNotices } from '@/components/workspace/open-shift-notices';
import { WorkspaceHeaderAction } from '@/components/workspace/workspace-header-action';
import type { WorkspacePrimaryAction } from '@/components/workspace/workspace-header-action';
import { WorkspaceSidebar } from '@/components/workspace/workspace-sidebar';
import type { NavigationBadge } from '@/components/workspace/workspace-sidebar';
import { useCloseForSos } from '@/hooks/use-aside-for-sos';
import { followSkipLink } from '@/lib/skip-link';
import { takeSosFocus } from '@/lib/sos-visit';
import { cn } from '@/lib/utils';
import { activeNavigationItem, navKey } from '@/lib/workspace-navigation';
import type {
    NotificationViewModel,
    SosIncidentViewModel,
    WorkspaceNavigationItem,
    WorkspacePageProps,
    WorkspaceSection,
} from '@/types/workspace';

const WORKSPACE_SIDEBAR_BREAKPOINT = 840;
const EMPTY_SOS: SosIncidentViewModel[] = [];

/** Titles for sections that no sidebar item opens directly. */
const SECTION_TITLES: Partial<Record<WorkspaceSection, string>> = {
    sos: 'SOS incidents',
    notifications: 'Notifications',
    assets: 'Fleet',
    tracking: 'Live tracking',
    approvals: 'Approvals',
    reports: 'Reports',
};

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
    helpPage,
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
    sosIncidents: sosIncidentsProp,
    primaryAction = null,
    headerBadge,
    headerExtras,
    detailOpen = false,
    title: titleOverride,
    subtitle,
    back,
    breadcrumb,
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
    /** A page with its own help inside its section. */
    helpPage?: 'job';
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
    /** Optional status badge beside the title/subtitle (e.g. Live pill on Today). */
    headerBadge?: React.ReactNode;
    /** Optional extra controls right beside the bell button (e.g. Assign date stepper). */
    headerExtras?: React.ReactNode;
    /** Demotes the header CTA to secondary while a docked detail panel owns the primary gold CTA. */
    detailOpen?: boolean;
    /** For pages outside the workspace sections, such as Account. */
    title?: string;
    /** Concise inline subtitle shown beside/under the open-canvas title. */
    subtitle?: string;
    /** v3 M14: a ← button before the title, back to where the user came from. */
    back?: {
        href: string;
        label: string;
        onClick?: (event: React.MouseEvent<Element>) => void;
    };
    /** v3 M14/M04: a small trail above the title — either plain text or interactive breadcrumb segments. */
    breadcrumb?:
        | string
        | Array<{
              label: string;
              href?: string;
              onClick?: (event: React.MouseEvent<Element>) => void;
          }>;
    /** Pages that do not load notifications leave the bell out rather than show it empty. */
    showNotifications?: boolean;
    /** Exposes Live tracking inside Command Palette when tracking is permitted. */
    allowTracking?: boolean;
    onNavigate: (item: WorkspaceNavigationItem) => void;
    onSectionChange: (
        section: WorkspaceSection,
        options?: { params?: Record<string, string> },
    ) => void;
    onRefresh: () => void;
    onRefreshNotifications: () => void | Promise<void>;
}>) {
    const page = usePage();
    // Pages outside the workspace (dispatch detail, account) use the shared
    // `sos_strip` prop, so the v3 SOS strip stays on every in-app screen.
    const sosIncidents =
        sosIncidentsProp ??
        (page.props.sos_strip as SosIncidentViewModel[] | undefined) ??
        EMPTY_SOS;
    // The workspace sections refresh themselves; every other page is watched here.
    useSosWatch(
        sosIncidentsProp === undefined &&
            page.component !== 'error' &&
            Boolean(page.props.auth?.permissions?.includes('sos.view')),
    );
    const [mobileOpen, setMobileOpen] = useState(false);
    const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
    const [helpOpen, setHelpOpen] = useState(false);
    const mainRef = useRef<HTMLElement>(null);
    const helpButtonRef = useRef<HTMLButtonElement>(null);
    const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
    const mobileCloseButtonRef = useRef<HTMLButtonElement>(null);
    const navigationRef = useRef<HTMLElement>(null);
    const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);

    const activeItem = activeNavigationItem(
        navigation,
        section,
        urlSearch(page.url ?? ''),
    );
    const canCreateDispatch =
        Boolean(page.props.auth?.permissions?.includes('dispatch.create')) &&
        navigation.some((item) => item.id === 'dispatch');
    /** The booking form, from any screen (Ctrl+K). */
    const openNewDispatch = () => {
        setCommandPaletteOpen(false);
        const event = new CustomEvent('core2:dispatch-create-direct', {
            cancelable: true,
        });

        // An open desk switches to the form itself and keeps its state.
        if (section === 'dispatch' && !window.dispatchEvent(event)) {
            return;
        }

        router.visit(
            '/?view=dispatch&dispatch_view=incoming&dispatch_intake=1&dispatch_intake_mode=manual',
        );
    };
    const title =
        titleOverride ??
        activeItem?.label ??
        (section ? SECTION_TITLES[section] : undefined) ??
        'Workspace';
    const updated = freshnessTime(updatedAt);

    const dispatchNeeds = (
        page.props.badges as WorkspacePageProps['badges'] | undefined
    )?.dispatch_needs_action;
    // The server counts approved requests only for someone who may release them.
    const releasesFuel =
        (
            page.props.capabilities as
                WorkspacePageProps['capabilities'] | undefined
        )?.verify_fuel === true;

    const badges = useMemo(() => {
        const result: Record<string, NavigationBadge | undefined> = {};

        for (const item of navigation) {
            const key = navKey(item);
            const scope = item.params?.asset_scope;

            if (key === 'fuel') {
                result[key] = {
                    count: pendingFuelCount,
                    label: 'fuel requests waiting',
                    detail: releasesFuel
                        ? 'Requests to decide or release'
                        : 'Requests to decide',
                    tone: 'warning',
                };
            } else if (key === 'dispatch') {
                result[key] = {
                    count: pendingApprovalCount,
                    label:
                        pendingApprovalCount === 1 ? 'needs you' : 'need you',
                    detail:
                        dispatchNeedParts(dispatchNeeds).join(', ') ||
                        undefined,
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
        dispatchNeeds,
        releasesFuel,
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

    // The shell stays while the page inside it changes, so its own overlays
    // would still cover the SOS page.
    useCloseForSos(
        () => {
            previouslyFocusedElementRef.current = null;
            setMobileOpen(false);
            setHelpOpen(false);
            setCommandPaletteOpen(false);
        },
        { isShellPopup: true },
    );

    useEffect(() => {
        if (section === 'sos' && takeSosFocus()) {
            mainRef.current?.focus({ preventScroll: true });
        }
    }, [section]);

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

    const stripHeight = sosStripHeight(sosIncidents);
    const shellStyle = {
        '--sos-strip-h': stripHeight,
    } as CSSProperties;

    // Drawers and modals render in a portal on <body>, outside this shell, so the
    // strip height must also live on <html> for them to start below the strip.
    useEffect(() => {
        const root = document.documentElement;
        root.style.setProperty('--sos-strip-h', stripHeight);

        return () => {
            root.style.removeProperty('--sos-strip-h');
        };
    }, [stripHeight]);
    const currentUrl =
        typeof page?.url === 'string'
            ? page.url
            : typeof window !== 'undefined'
              ? window.location.pathname
              : '';
    const currentPath = currentUrl.split(/[?#]/, 1)[0] ?? '';
    const isAccountActive =
        currentPath === '/account' ||
        currentPath.startsWith('/account/') ||
        currentPath === '/settings' ||
        currentPath.startsWith('/settings/');
    const notificationAvailableSections = useMemo<WorkspaceSection[]>(() => {
        const sections = navigation.map((item) => item.id);

        if (sosIncidents.length > 0 && !sections.includes('sos')) {
            sections.push('sos');
        }

        return sections;
    }, [navigation, sosIncidents.length]);

    return (
        <ActiveSosContext.Provider value={sosIncidents}>
            <MotionConfig reducedMotion="user">
                <div
                    className="min-h-screen min-w-0 bg-canvas text-ink min-[840px]:grid min-[840px]:grid-cols-[232px_minmax(0,1fr)]"
                    style={shellStyle}
                >
                    {sosIncidents.length > 0 && (
                        <a
                            href="#sos-alert-strip"
                            onClick={followSkipLink}
                            className="sr-only z-[70] rounded-lg bg-ink px-4 py-3 text-surface focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
                        >
                            Go to active SOS
                        </a>
                    )}

                    <a
                        href="#workspace-content"
                        onClick={followSkipLink}
                        className="sr-only z-[70] rounded-lg bg-ink px-4 py-3 text-surface focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
                    >
                        Skip to workspace
                    </a>

                    <SosTopStrip
                        incidents={sosIncidents}
                        onOpen={() => onSectionChange('sos')}
                        onOpenHidden={section === 'sos'}
                    />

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
                            className="sticky top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] z-(--z-header) flex min-h-16 flex-wrap items-center gap-2 border-b border-line/80 bg-canvas px-3 min-[840px]:static min-[840px]:min-h-0 min-[840px]:flex-nowrap min-[840px]:border-b-0 min-[840px]:bg-transparent min-[840px]:pt-[18px] min-[840px]:pr-6 min-[840px]:pb-[22px] min-[840px]:pl-8 sm:gap-3"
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

                            {back && (
                                <Link
                                    href={back.href}
                                    onClick={back.onClick}
                                    aria-label={back.label}
                                    className="mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-control bg-surface text-base font-bold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:h-11 max-md:w-11 min-[840px]:mt-1 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                                >
                                    <span aria-hidden="true">←</span>
                                </Link>
                            )}
                            {/* On a phone the subtitle takes its own full row under
                                the title and the buttons, so it is never cut. */}
                            <div
                                className={cn(
                                    'relative min-w-0 flex-1 py-1.5 min-[840px]:flex min-[840px]:min-h-10 min-[840px]:flex-col min-[840px]:justify-center min-[840px]:py-0',
                                    !breadcrumb && 'max-[839px]:contents',
                                )}
                            >
                                {breadcrumb &&
                                    (typeof breadcrumb === 'string' ? (
                                        <p className="truncate text-xs text-ink-soft min-[840px]:absolute min-[840px]:-top-4 min-[840px]:left-0">
                                            {breadcrumb}
                                        </p>
                                    ) : (
                                        <nav
                                            aria-label="Breadcrumb"
                                            className="min-[840px]:absolute min-[840px]:-top-4 min-[840px]:left-0"
                                        >
                                            <ol className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                                                {breadcrumb.map(
                                                    (item, index) => {
                                                        const isLast =
                                                            index ===
                                                            breadcrumb.length -
                                                                1;
                                                        const hasAction =
                                                            Boolean(
                                                                item.href,
                                                            ) ||
                                                            Boolean(
                                                                item.onClick,
                                                            );

                                                        return (
                                                            <li
                                                                key={`${item.label}-${index}`}
                                                                className="inline-flex min-w-0 items-center gap-1.5"
                                                            >
                                                                {index > 0 && (
                                                                    <span
                                                                        aria-hidden="true"
                                                                        className="text-ink-soft/70 select-none"
                                                                    >
                                                                        /
                                                                    </span>
                                                                )}
                                                                {item.href ? (
                                                                    <Link
                                                                        href={
                                                                            item.href
                                                                        }
                                                                        onClick={
                                                                            item.onClick
                                                                        }
                                                                        aria-current={
                                                                            isLast &&
                                                                            breadcrumb.length >
                                                                                1
                                                                                ? 'page'
                                                                                : undefined
                                                                        }
                                                                        className="truncate rounded-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline focus-visible:text-ink focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                                    >
                                                                        {
                                                                            item.label
                                                                        }
                                                                    </Link>
                                                                ) : item.onClick ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={
                                                                            item.onClick
                                                                        }
                                                                        className="truncate rounded-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline focus-visible:text-ink focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                                    >
                                                                        {
                                                                            item.label
                                                                        }
                                                                    </button>
                                                                ) : (
                                                                    <span
                                                                        aria-current={
                                                                            isLast &&
                                                                            !hasAction
                                                                                ? 'page'
                                                                                : undefined
                                                                        }
                                                                        className="truncate font-medium text-ink"
                                                                    >
                                                                        {
                                                                            item.label
                                                                        }
                                                                    </span>
                                                                )}
                                                            </li>
                                                        );
                                                    },
                                                )}
                                            </ol>
                                        </nav>
                                    ))}
                                <div
                                    className={cn(
                                        'flex flex-wrap items-baseline gap-x-[26px] gap-y-1',
                                        !breadcrumb && 'max-[839px]:contents',
                                    )}
                                >
                                    <h1 className="min-w-0 text-xl leading-tight font-bold text-ink max-[839px]:flex-1 sm:text-[28px] sm:leading-[34px]">
                                        {title}
                                    </h1>
                                    {subtitle && (
                                        <p className="text-sm text-ink-soft max-[839px]:order-last max-[839px]:basis-full max-[839px]:pb-2">
                                            {subtitle}
                                        </p>
                                    )}
                                    {headerBadge}
                                </div>
                                {(stale || refreshing) && updated !== null && (
                                    <p
                                        className={cn(
                                            // Out of the page flow, so nothing moves
                                            // when a refresh starts or ends.
                                            'flex items-center gap-1 text-xs whitespace-nowrap min-[840px]:absolute min-[840px]:top-full min-[840px]:left-0',
                                            stale
                                                ? 'font-medium text-warning-strong max-[839px]:order-last max-[839px]:basis-full'
                                                : 'text-ink-soft max-[839px]:sr-only',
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
                                                    refreshing &&
                                                        'animate-spin',
                                                )}
                                                aria-hidden="true"
                                            />
                                            {refreshing
                                                ? 'Refreshing'
                                                : 'Refresh'}
                                        </button>
                                    </p>
                                )}
                            </div>

                            <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
                                {headerExtras}
                                {primaryAction && (
                                    <WorkspaceHeaderAction
                                        action={primaryAction}
                                        isQuiet={detailOpen}
                                        isBesideBackLink={Boolean(back)}
                                    />
                                )}
                                <div className="flex items-center gap-2">
                                    <button
                                        ref={helpButtonRef}
                                        type="button"
                                        onClick={() => setHelpOpen(true)}
                                        aria-label="Help"
                                        aria-haspopup="dialog"
                                        aria-expanded={helpOpen}
                                        className="flex h-10 w-10 items-center justify-center rounded-lg text-lg font-bold text-ink hover:bg-surface/70 max-md:h-11 max-md:w-11 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                                    >
                                        <span aria-hidden="true">?</span>
                                    </button>
                                    {showNotifications && (
                                        <NotificationCenterPopover
                                            notifications={notifications}
                                            unreadCount={
                                                unreadNotificationCount
                                            }
                                            loading={notificationsLoading}
                                            availableSections={
                                                notificationAvailableSections
                                            }
                                            onOpen={onRefreshNotifications}
                                            onViewAll={() =>
                                                onSectionChange('notifications')
                                            }
                                            onNavigate={onSectionChange}
                                        />
                                    )}
                                </div>
                            </div>
                        </header>

                        <main
                            ref={mainRef}
                            id="workspace-content"
                            className="min-w-0"
                            tabIndex={-1}
                        >
                            <OpenShiftNotices />
                            <ErrorBoundary name="Workspace Section">
                                {children}
                            </ErrorBoundary>
                        </main>
                    </div>

                    <HelpDrawer
                        open={helpOpen}
                        onClose={() => setHelpOpen(false)}
                        pageTitle={title}
                        section={isAccountActive ? 'account' : section}
                        page={helpPage}
                    />

                    <CommandPaletteModal
                        open={commandPaletteOpen}
                        onClose={() => setCommandPaletteOpen(false)}
                        navigation={navigation}
                        canViewTracking={allowTracking}
                        onNewDispatch={
                            canCreateDispatch ? openNewDispatch : undefined
                        }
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
        </ActiveSosContext.Provider>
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
