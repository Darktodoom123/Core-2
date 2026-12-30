import type {
    DispatchNeedsActionBadge,
    WorkspaceNavigationItem,
} from '@/types/workspace';

export interface ActiveSession {
    id: string;
    is_current: boolean;
    /** A field app sign-in: no browser, address or place to show. */
    is_phone?: boolean;
    ip_address: string;
    browser: string;
    platform: string;
    device_type: 'desktop' | 'mobile' | 'tablet' | 'unknown';
    device_label: string;
    location: string;
    last_active_at: string;
    last_active_human: string;
}

export interface SecurityActivityEvent {
    id: number;
    action: string;
    event_label: string;
    outcome: string;
    ip_address: string;
    device_label: string;
    location: string;
    occurred_at: string;
    occurred_at_human: string;
}

export interface PaginationLink {
    url: string | null;
    label: string;
    active: boolean;
}

export interface TrustedDeviceItem {
    id: string;
    device_label: string;
    platform: string;
    ip_address: string;
    location: string;
    is_current: boolean;
    last_used_at: string | null;
    last_used_human: string;
    expires_at: string;
    expires_human: string;
}

export interface AccountPageProps {
    profile: {
        name: string;
        username: string;
        email: string;
        email_verified: boolean;
        phone: string | null;
        role?: string | null;
        role_label?: string;
        account_status: 'active' | 'suspended' | 'inactive';
        account_status_label: string;
        permissions?: string[];
    };
    security: {
        email_otp_enabled: boolean;
        has_verified_email: boolean;
    };
    trusted_devices?: TrustedDeviceItem[];
    sessions: ActiveSession[];
    recent_activity: {
        data: SecurityActivityEvent[];
        current_page: number;
        last_page: number;
        prev_page_url: string | null;
        next_page_url: string | null;
        links: PaginationLink[];
        total: number;
    };
    current_tab?: 'profile' | 'security' | 'activity';
    can_view_tracking?: boolean;
    status?: string;
    /** The v2 sidebar items, from the same source as the workspace. */
    navigation?: WorkspaceNavigationItem[];
    badges?: {
        jobs: number;
        pending_approvals: number;
        dispatch_needs_action?: DispatchNeedsActionBadge;
        unread_notifications: number;
        blocking_assets: number;
        blocking_assets_by_scope?: Record<string, number>;
        pending_fuel?: number;
        active_sos?: number;
    };
}

const VALID_ACCOUNT_TABS = ['profile', 'security', 'activity'] as const;
export type AccountTab = (typeof VALID_ACCOUNT_TABS)[number];

export function normalizeAccountTab(tab: string | undefined): AccountTab {
    return VALID_ACCOUNT_TABS.includes(tab as AccountTab)
        ? (tab as AccountTab)
        : 'profile';
}
