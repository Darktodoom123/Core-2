import {
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import type { KeyboardEvent } from 'react';
import type {
    DetailPanelProps,
    ResolvedDetailPanelMode,
} from './detail-panel-types';
import {
    getServerModeSnapshot,
    getViewportModeSnapshot,
    subscribeViewportMode,
} from './detail-panel-viewport';

export function useDetailPanel({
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

    if (!open && menuOpen) {
        setMenuOpen(false);
    }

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
            // Every item is locked: keep focus in the menu so Escape closes it.
            menuRef.current?.focus({ preventScroll: true });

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

    const toggleMenu = () => {
        focusFirstOnMenuOpenRef.current = !menuOpen;
        setMenuOpen(!menuOpen);
    };

    const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setMenuOpen(false);
            moreTriggerRef.current?.focus({ preventScroll: true });

            return;
        }

        if (event.key === 'Tab') {
            setMenuOpen(false);

            return;
        }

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
            focusMenuItemAt(
                currentIndex <= 0 ? items.length - 1 : currentIndex - 1,
            );
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusMenuItemAt(0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusMenuItemAt(items.length - 1);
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

    return {
        open,
        mode,
        state,
        ariaLabel,
        eyebrow,
        referenceId,
        status,
        flags,
        title,
        subtitle,
        closeLabel,
        onClose,
        onRequestClose,
        returnFocusTo,
        headingRef,
        primaryAction,
        secondaryActions,
        moreActions,
        moreButtonLabel,
        customActions,
        actionNote,
        dirtyBanner,
        readiness,
        tabs,
        activeTabId,
        onTabChange,
        tabsLabel,
        auditFooter,
        emptyTitle,
        emptyMessage,
        emptyAction,
        errorTitle,
        errorMessage,
        onRetry,
        children,
        className,
        autoMode,
        resolvedMode,
        internalTabId,
        setInternalTabId,
        menuOpen,
        setMenuOpen,
        titleId,
        tablistId,
        primaryLockedReasonId,
        internalHeadingRef,
        moreContainerRef,
        moreTriggerRef,
        menuRef,
        focusFirstOnMenuOpenRef,
        tabButtonRefs,
        focusMenuItemAt,
        selectedTabId,
        selectedTab,
        handleAttemptClose,
        handleTriggerKeyDown,
        toggleMenu,
        handleMenuKeyDown,
        selectTab,
        handleTabKeyDown,
        defaultMoreItems,
        breakGlassItems,
        isDocked,
        showActionBar,
    };
}

export type DetailPanelHookState = ReturnType<typeof useDetailPanel>;
