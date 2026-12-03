import { MoreHorizontal, RefreshCw, X } from 'lucide-react';
import {
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import type { KeyboardEvent, PropsWithChildren, ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/ui/drawer';
import { cn } from '@/lib/utils';

export type DetailPanelMode = 'auto' | 'docked' | 'overlay' | 'sheet';
export type ResolvedDetailPanelMode = 'docked' | 'overlay' | 'sheet';
export type DetailPanelState = 'ready' | 'dirty' | 'loading' | 'empty' | 'error';

export interface DetailPanelPrimaryAction {
    label: string;
    onClick: () => void;
    icon?: ReactNode;
    locked?: boolean;
    lockedReason?: string;
    busy?: boolean;
    variant?: 'primary' | 'secondary' | 'danger';
}

export interface DetailPanelSecondaryAction {
    id: string;
    label: string;
    onClick: () => void;
    icon?: ReactNode;
    locked?: boolean;
    lockedReason?: string;
    busy?: boolean;
}

export interface DetailPanelMoreAction {
    id: string;
    label: string;
    onClick: () => void;
    icon?: ReactNode;
    disabled?: boolean;
    section?: 'default' | 'break-glass';
    tone?: 'default' | 'danger';
}

export interface DetailPanelTab {
    id: string;
    label: string;
    count?: number;
    content: ReactNode;
}

export interface DetailPanelProps {
    open?: boolean;
    mode?: DetailPanelMode;
    state?: DetailPanelState;
    'aria-label'?: string;
    /** v3 small label above the reference ("From Core 1 · Read-only"). */
    eyebrow?: ReactNode;
    referenceId?: string;
    status?: ReactNode;
    flags?: ReactNode;
    title: string;
    subtitle?: ReactNode;
    closeLabel?: string;
    onClose?: () => void;
    onRequestClose?: () => boolean;
    returnFocusTo?: HTMLElement | null;
    headingRef?: RefObject<HTMLHeadingElement | null>;
    primaryAction?: DetailPanelPrimaryAction | null;
    secondaryActions?: DetailPanelSecondaryAction[];
    moreActions?: DetailPanelMoreAction[];
    moreButtonLabel?: string;
    /** Custom action bar node rendered directly under the header title when specialized links/controls are needed. */
    customActions?: ReactNode;
    /** Optional helper note rendered under the action bar inside the header. */
    actionNote?: ReactNode;
    /** Optional banner shown at the top of the panel when unsaved edits exist. */
    dirtyBanner?: ReactNode;
    readiness?: ReactNode;
    tabs?: DetailPanelTab[];
    activeTabId?: string;
    onTabChange?: (tabId: string) => void;
    tabsLabel?: string;
    auditFooter?: ReactNode;
    emptyTitle?: string;
    emptyMessage?: string;
    emptyAction?: ReactNode;
    errorTitle?: string;
    errorMessage?: string;
    onRetry?: () => void;
    children?: ReactNode;
    className?: string;
}

function subscribeViewportMode(callback: () => void): () => void {
    if (typeof window === 'undefined') {
        return () => undefined;
    }

    window.addEventListener('resize', callback);

    return () => window.removeEventListener('resize', callback);
}

function getViewportModeSnapshot(): ResolvedDetailPanelMode {
    if (typeof window === 'undefined') {
        return 'docked';
    }

    const width = window.innerWidth;
    if (width >= 1024) {
        return 'docked';
    }
    if (width >= 768) {
        return 'overlay';
    }

    return 'sheet';
}

function getServerModeSnapshot(): ResolvedDetailPanelMode {
    return 'docked';
}

export function DetailLayoutContainer({
    children,
    className,
    hasDetail,
}: PropsWithChildren<{ className?: string; hasDetail?: boolean }>) {
    return (
        <div
            className={cn(
                '@container grid items-start gap-4',
                hasDetail === true
                    ? '@[64rem]:grid-cols-[minmax(0,1fr)_25rem]'
                    : hasDetail === false
                      ? undefined
                      : "has-[>[data-detail-mode='docked']]:@[64rem]:grid-cols-[minmax(0,1fr)_25rem]",
                className,
            )}
        >
            {children}
        </div>
    );
}

/**
 * Shared DS4 / X2 DetailPanel: fixed header, action bar directly under the title
 * (primary gold / locked reason, secondary actions, More ⋯ menu with Break-glass group),
 * readiness block, non-wrapping horizontal tabs, all 5 states, and read-only audit footer.
 */
export function DetailPanel({
    open = true,
    mode = 'auto',
    state = 'ready',
    'aria-label': ariaLabel,
    eyebrow,
    referenceId,
    status,
    flags,
    title,
    subtitle,
    closeLabel = 'Close details',
    onClose,
    onRequestClose,
    returnFocusTo,
    headingRef,
    primaryAction,
    secondaryActions = [],
    moreActions = [],
    moreButtonLabel = 'More actions',
    customActions,
    actionNote,
    dirtyBanner,
    readiness,
    tabs,
    activeTabId,
    onTabChange,
    tabsLabel = 'Detail sections',
    auditFooter,
    emptyTitle = 'Nothing selected',
    emptyMessage = 'Choose a record to review its details and actions.',
    emptyAction,
    errorTitle = 'Details could not be loaded',
    errorMessage = 'Try reloading this record.',
    onRetry,
    children,
    className,
}: DetailPanelProps) {
    const autoMode = useSyncExternalStore(
        subscribeViewportMode,
        getViewportModeSnapshot,
        getServerModeSnapshot,
    );
    const resolvedMode: ResolvedDetailPanelMode =
        mode === 'auto' ? autoMode : mode;

    const [internalTabId, setInternalTabId] = useState<string>(
        tabs?.[0]?.id ?? '',
    );
    const [menuOpen, setMenuOpen] = useState(false);

    const titleId = useId();
    const tablistId = useId();
    const primaryLockedReasonId = useId();
    const internalHeadingRef = useRef<HTMLHeadingElement>(null);
    const moreContainerRef = useRef<HTMLDivElement>(null);
    const moreTriggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const focusFirstOnMenuOpenRef = useRef(false);
    const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

    const focusMenuItemAt = useCallback((index: number) => {
        const items = Array.from(
            menuRef.current?.querySelectorAll<HTMLButtonElement>(
                '[role="menuitem"]:not([disabled])',
            ) ?? [],
        );
        if (items.length === 0) {
            return;
        }
        const bounded = ((index % items.length) + items.length) % items.length;
        items[bounded]?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        if (!menuOpen || !focusFirstOnMenuOpenRef.current) {
            return;
        }

        focusFirstOnMenuOpenRef.current = false;
        focusMenuItemAt(0);
    }, [focusMenuItemAt, menuOpen]);

    const selectedTabId =
        activeTabId && tabs?.some((tab) => tab.id === activeTabId)
            ? activeTabId
            : tabs?.some((tab) => tab.id === internalTabId)
              ? internalTabId
              : (tabs?.[0]?.id ?? '');
    const selectedTab = tabs?.find((tab) => tab.id === selectedTabId);

    const handleAttemptClose = useCallback(() => {
        setMenuOpen(false);
        if (onRequestClose && onRequestClose() === false) {
            return;
        }
        onClose?.();
    }, [onClose, onRequestClose]);

    // Close overflow menu on outside pointer press.
    useEffect(() => {
        if (!menuOpen) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                moreContainerRef.current &&
                !moreContainerRef.current.contains(event.target as Node)
            ) {
                setMenuOpen(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
        };
    }, [menuOpen]);

    if (!open) {
        return null;
    }

    const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (menuOpen) {
                focusMenuItemAt(0);
            } else {
                focusFirstOnMenuOpenRef.current = true;
                setMenuOpen(true);
            }
        } else if (event.key === 'Escape' && menuOpen) {
            event.preventDefault();
            event.stopPropagation();
            setMenuOpen(false);
        }
    };

    const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const items = Array.from(
            menuRef.current?.querySelectorAll<HTMLButtonElement>(
                '[role="menuitem"]:not([disabled])',
            ) ?? [],
        );
        if (items.length === 0) {
            return;
        }
        const currentIndex = items.indexOf(
            document.activeElement as HTMLButtonElement,
        );

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            focusMenuItemAt(currentIndex + 1);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            focusMenuItemAt(currentIndex <= 0 ? items.length - 1 : currentIndex - 1);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusMenuItemAt(0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusMenuItemAt(items.length - 1);
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setMenuOpen(false);
            moreTriggerRef.current?.focus({ preventScroll: true });
        } else if (event.key === 'Tab') {
            setMenuOpen(false);
        }
    };

    const selectTab = (tabId: string, focusTab = false) => {
        setInternalTabId(tabId);
        onTabChange?.(tabId);
        if (focusTab && tabs) {
            const index = tabs.findIndex((tab) => tab.id === tabId);
            tabButtonRefs.current[index]?.focus({ preventScroll: true });
        }
    };

    const handleTabKeyDown = (
        event: KeyboardEvent<HTMLButtonElement>,
        index: number,
    ) => {
        if (!tabs || tabs.length === 0) {
            return;
        }

        if (event.key === 'ArrowRight') {
            event.preventDefault();
            const next = tabs[(index + 1) % tabs.length];
            if (next) {
                selectTab(next.id, true);
            }
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            const prev = tabs[(index - 1 + tabs.length) % tabs.length];
            if (prev) {
                selectTab(prev.id, true);
            }
        } else if (event.key === 'Home') {
            event.preventDefault();
            selectTab(tabs[0].id, true);
        } else if (event.key === 'End') {
            event.preventDefault();
            selectTab(tabs[tabs.length - 1].id, true);
        }
    };

    const defaultMoreItems = moreActions.filter(
        (item) => item.section !== 'break-glass',
    );
    const breakGlassItems = moreActions.filter(
        (item) => item.section === 'break-glass',
    );

    const isDocked = resolvedMode === 'docked';

    const showActionBar =
        state !== 'loading' &&
        state !== 'empty' &&
        (Boolean(primaryAction) ||
            secondaryActions.length > 0 ||
            moreActions.length > 0 ||
            Boolean(customActions));

    // Docked: a non-modal region beside the list. Overlay and sheet: a modal
    // drawer (the Drawer supplies role="dialog" and the accessible name).
    const panel = (
        <section
            role={isDocked ? 'region' : undefined}
            aria-label={isDocked ? ariaLabel : undefined}
            aria-labelledby={
                isDocked && !ariaLabel && state !== 'empty'
                    ? titleId
                    : undefined
            }
            data-detail-mode={resolvedMode}
            data-detail-state={state}
            className={cn(
                'flex flex-col',
                isDocked
                    ? 'detail-panel-docked w-full shrink-0 rounded-xl border border-line bg-surface text-ink lg:w-[25rem]'
                    : 'h-full min-h-0 overflow-hidden',
                isDocked && className,
            )}
        >
            {dirtyBanner && (
                <div
                    className={cn(
                        'border-b border-warning/30 bg-warning-soft px-4 py-2 text-xs font-medium text-warning-strong',
                        isDocked && 'rounded-t-xl',
                    )}
                >
                    {dirtyBanner}
                </div>
            )}

            {/* Header */}
            {/* v3 header (M02): ref · status · flags, 20/700 title, 13 px subtitle; the action bar sits under it. */}
            <header
                className={cn(
                    'bg-surface px-5 pt-5',
                    isDocked && !dirtyBanner && 'rounded-t-xl',
                    showActionBar ? 'pb-0' : 'border-b border-divider pb-4',
                )}
            >
                <div className="flex items-start justify-between gap-2">
                    {state !== 'empty' ? (
                        <div className="min-w-0 flex-1">
                            {eyebrow && (
                                <p className="mb-[5px] text-xs leading-[15px] font-bold text-ink-soft">
                                    {eyebrow}
                                </p>
                            )}
                            {(referenceId ||
                                status ||
                                flags ||
                                state === 'dirty') && (
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                                    {referenceId && (
                                        <span className="text-[13px] font-semibold text-ink-soft">
                                            {referenceId}
                                        </span>
                                    )}
                                    {status}
                                    {flags}
                                    {state === 'dirty' && (
                                        <span className="inline-flex min-h-5 items-center rounded-full bg-pill-neutral px-2 py-0.5 text-xs font-medium text-ink-soft">
                                            Unsaved changes
                                        </span>
                                    )}
                                </div>
                            )}

                            <h2
                                id={titleId}
                                ref={(node) => {
                                    internalHeadingRef.current = node;
                                    if (headingRef) {
                                        headingRef.current = node;
                                    }
                                }}
                                tabIndex={-1}
                                className="mt-2 text-xl leading-[25px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                {title}
                            </h2>

                            {subtitle && (
                                <div className="mt-1 text-[13px] leading-4 text-ink-soft">
                                    {subtitle}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="flex-1" />
                    )}

                    {onClose && (
                        <Button
                            variant="quiet"
                            size="iconSm"
                            aria-label={closeLabel}
                            onClick={handleAttemptClose}
                            className="-mt-2 -mr-2 shrink-0 text-ink-soft"
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    )}
                </div>

                {/* Action bar directly under title (DS4 / X2) */}
                {showActionBar && (
                    <div className="-mx-5 mt-4 space-y-2 border-b border-divider px-5 py-2.5">
                        {customActions}
                        {(primaryAction ||
                            secondaryActions.length > 0 ||
                            moreActions.length > 0) && (
                            <div
                                data-detail-action-bar="true"
                                className="flex flex-wrap items-center gap-2"
                            >
                                {primaryAction && (
                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                        <Button
                                            size="md"
                                            className="shrink-0 px-3"
                                            variant={
                                                primaryAction.variant ??
                                                'primary'
                                            }
                                            locked={primaryAction.locked}
                                            disabled={primaryAction.busy}
                                            aria-describedby={
                                                primaryAction.locked &&
                                                primaryAction.lockedReason
                                                    ? primaryLockedReasonId
                                                    : undefined
                                            }
                                            onClick={primaryAction.onClick}
                                        >
                                            {primaryAction.icon}
                                            <span>{primaryAction.label}</span>
                                        </Button>
                                        {primaryAction.locked &&
                                            primaryAction.lockedReason && (
                                                <span
                                                    id={primaryLockedReasonId}
                                                    className="text-xs leading-4 text-ink-soft"
                                                >
                                                    {primaryAction.lockedReason}
                                                </span>
                                            )}
                                    </div>
                                )}

                                {secondaryActions.map((action) => (
                                    <div
                                        key={action.id}
                                        className="flex items-center gap-1.5"
                                    >
                                        <Button
                                            size="md"
                                            className="gap-1.5 px-2.5"
                                            variant="secondary"
                                            locked={action.locked}
                                            disabled={action.busy}
                                            title={
                                                action.locked
                                                    ? action.lockedReason
                                                    : undefined
                                            }
                                            aria-describedby={
                                                action.locked &&
                                                action.lockedReason
                                                    ? `${primaryLockedReasonId}-${action.id}`
                                                    : undefined
                                            }
                                            onClick={action.onClick}
                                        >
                                            {action.icon}
                                            <span>{action.label}</span>
                                        </Button>
                                    </div>
                                ))}

                                {moreActions.length > 0 && (
                                    <div
                                        ref={moreContainerRef}
                                        className="relative ml-auto"
                                    >
                                        <Button
                                            ref={moreTriggerRef}
                                            type="button"
                                            size="md"
                                            variant="secondary"
                                            className="h-9 w-9 px-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                                            aria-haspopup="menu"
                                            aria-expanded={menuOpen}
                                            aria-label={moreButtonLabel}
                                            onClick={() => {
                                                setMenuOpen((prev) => {
                                                    const next = !prev;
                                                    if (next) {
                                                        window.requestAnimationFrame?.(
                                                            () =>
                                                                focusMenuItemAt(
                                                                    0,
                                                                ),
                                                        );
                                                    }

                                                    return next;
                                                });
                                            }}
                                            onKeyDown={handleTriggerKeyDown}
                                        >
                                            <MoreHorizontal
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                        </Button>

                                        {menuOpen && (
                                            <div
                                                ref={menuRef}
                                                role="menu"
                                                aria-label={moreButtonLabel}
                                                onKeyDown={handleMenuKeyDown}
                                                className="elevation-3 absolute right-0 z-(--z-drawer) mt-1.5 min-w-52 rounded-lg border border-border-raised bg-surface py-1 text-sm text-ink"
                                            >
                                                {defaultMoreItems.map(
                                                    (item) => (
                                                        <button
                                                            key={item.id}
                                                            type="button"
                                                            role="menuitem"
                                                            disabled={
                                                                item.disabled
                                                            }
                                                            onClick={() => {
                                                                setMenuOpen(
                                                                    false,
                                                                );
                                                                item.onClick();
                                                            }}
                                                            className={cn(
                                                                'flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                                                item.tone ===
                                                                    'danger' &&
                                                                    'text-danger-strong hover:bg-danger-soft/60',
                                                            )}
                                                        >
                                                            {item.icon}
                                                            <span>
                                                                {item.label}
                                                            </span>
                                                        </button>
                                                    ),
                                                )}

                                                {breakGlassItems.length > 0 && (
                                                    <>
                                                        {defaultMoreItems.length >
                                                            0 && (
                                                            <hr className="my-1 border-line" />
                                                        )}
                                                        <div
                                                            role="presentation"
                                                            className="px-3 py-1 text-xs font-medium text-danger"
                                                        >
                                                            Break-glass
                                                        </div>
                                                        {breakGlassItems.map(
                                                            (item) => (
                                                                <button
                                                                    key={
                                                                        item.id
                                                                    }
                                                                    type="button"
                                                                    role="menuitem"
                                                                    disabled={
                                                                        item.disabled
                                                                    }
                                                                    onClick={() => {
                                                                        setMenuOpen(
                                                                            false,
                                                                        );
                                                                        item.onClick();
                                                                    }}
                                                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger-strong transition-colors hover:bg-danger-soft/60 focus-visible:bg-danger-soft/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                                                >
                                                                    {item.icon}
                                                                    <span>
                                                                        {
                                                                            item.label
                                                                        }
                                                                    </span>
                                                                </button>
                                                            ),
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}
                {/* v3: why a control is locked reads as one muted line under the bar. */}
                {showActionBar &&
                    (actionNote ||
                        secondaryActions.some(
                            (action) => action.locked && action.lockedReason,
                        )) && (
                        <div className="pt-1.5 pb-1 text-xs text-muted">
                            {actionNote ??
                                secondaryActions
                                    .filter(
                                        (action) =>
                                            action.locked &&
                                            action.lockedReason,
                                    )
                                    .map((action) => (
                                        <span
                                            key={action.id}
                                            id={`${primaryLockedReasonId}-${action.id}`}
                                            className="block"
                                        >
                                            {action.lockedReason}
                                        </span>
                                    ))}
                        </div>
                    )}
            </header>

            {/* Body */}
            <div
                className={cn(
                    'min-h-0 flex-1 overflow-y-auto overscroll-contain',
                    isDocked && !auditFooter && 'rounded-b-xl',
                )}
            >
                {state === 'loading' && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="space-y-3 p-4"
                    >
                        <p className="sr-only">Loading details…</p>
                        <div className="h-4 w-2/3 animate-pulse rounded bg-surface-subtle" />
                        <div className="h-20 w-full animate-pulse rounded-lg bg-surface-subtle" />
                        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
                        <div className="h-16 w-full animate-pulse rounded-lg bg-surface-subtle" />
                    </div>
                )}

                {state === 'empty' && (
                    <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
                        <p className="text-sm font-semibold text-ink">
                            {emptyTitle}
                        </p>
                        <p className="mt-1 max-w-xs text-xs leading-5 text-ink-soft">
                            {emptyMessage}
                        </p>
                        {emptyAction && (
                            <div className="mt-4">{emptyAction}</div>
                        )}
                    </div>
                )}

                {state === 'error' && (
                    <div className="p-4">
                        <div
                            role="alert"
                            className="space-y-3 rounded-lg border border-danger/30 bg-danger-soft p-3.5 text-sm text-danger-strong"
                        >
                            <div>
                                <p className="font-semibold">{errorTitle}</p>
                                <p className="mt-0.5 text-xs opacity-90">
                                    {errorMessage}
                                </p>
                            </div>
                            {onRetry && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={onRetry}
                                >
                                    <RefreshCw
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    <span>Try again</span>
                                </Button>
                            )}
                        </div>
                    </div>
                )}

                {(state === 'ready' || state === 'dirty') && (
                    <>
                        {readiness && (
                            <div className="border-b border-line bg-surface-subtle px-4 py-3 text-sm text-ink-soft">
                                {readiness}
                            </div>
                        )}

                        {tabs && tabs.length > 0 && (
                            <div>
                                <div
                                    id={tablistId}
                                    role="tablist"
                                    aria-label={tabsLabel}
                                    className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-line px-4"
                                >
                                    {tabs.map((tab, index) => {
                                        const isSelected =
                                            tab.id === selectedTabId;
                                        const tabDomId = `${tablistId}-tab-${tab.id}`;

                                        return (
                                            <button
                                                key={tab.id}
                                                ref={(el) => {
                                                    tabButtonRefs.current[
                                                        index
                                                    ] = el;
                                                }}
                                                id={tabDomId}
                                                type="button"
                                                role="tab"
                                                aria-selected={isSelected}
                                                tabIndex={isSelected ? 0 : -1}
                                                onClick={() =>
                                                    selectTab(tab.id)
                                                }
                                                onKeyDown={(event) =>
                                                    handleTabKeyDown(
                                                        event,
                                                        index,
                                                    )
                                                }
                                                className={cn(
                                                    'relative inline-flex min-h-10 shrink-0 items-center gap-1.5 px-2.5 py-2 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring [@media(pointer:coarse)]:min-h-11',
                                                    isSelected
                                                        ? "font-semibold text-ink after:pointer-events-none after:absolute after:inset-x-1 after:bottom-0 after:border-b-2 after:border-brand after:content-['']"
                                                        : 'font-medium text-ink-soft hover:text-ink',
                                                )}
                                            >
                                                <span>{tab.label}</span>
                                                {typeof tab.count ===
                                                    'number' &&
                                                    tab.count > 0 && (
                                                        <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-pill-neutral px-1.5 text-xs font-medium text-ink-soft tabular-nums">
                                                            {tab.count}
                                                        </span>
                                                    )}
                                            </button>
                                        );
                                    })}
                                </div>

                                {selectedTab && (
                                    <div
                                        role="tabpanel"
                                        aria-labelledby={`${tablistId}-tab-${selectedTab.id}`}
                                        className="p-4"
                                    >
                                        {selectedTab.content}
                                    </div>
                                )}
                            </div>
                        )}

                        {children && <div className="px-5 pt-4 pb-5">{children}</div>}
                    </>
                )}
            </div>

            {/* Read-only audit footer */}
            {auditFooter && (
                <footer
                    className={cn(
                        'border-t border-line bg-surface-subtle/70 px-4 py-2.5 text-xs leading-5 text-ink-soft',
                        isDocked && 'rounded-b-xl',
                    )}
                >
                    {auditFooter}
                </footer>
            )}
        </section>
    );

    if (isDocked) {
        return panel;
    }

    return (
        <Drawer
            open
            onClose={handleAttemptClose}
            aria-labelledby={titleId}
            width={resolvedMode === 'sheet' ? 'full' : 'default'}
            returnFocusTo={returnFocusTo}
            initialFocusRef={internalHeadingRef}
            className={className}
        >
            {panel}
        </Drawer>
    );
}
