import type { ReactNode, RefObject } from 'react';

export type DetailPanelMode = 'auto' | 'docked' | 'overlay' | 'sheet';
export type ResolvedDetailPanelMode = 'docked' | 'overlay' | 'sheet';
export type DetailPanelState =
    'ready' | 'dirty' | 'loading' | 'empty' | 'error';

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
