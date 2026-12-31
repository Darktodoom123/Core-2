export type AccountRole =
    'system_administrator' | 'operations_manager' | 'crane_operator';

export type AccountUser = {
    id: number;
    name: string;
    username: string;
    email: string;
    phone: string | null;
    is_active: boolean;
    suspended_at: string | null;
    email_otp_enabled: boolean;
    roles: Array<{ id?: number; name: string }>;
};

export type AccountPaginator = {
    data: AccountUser[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
};

export type AccountIndexResponse = {
    data: AccountPaginator;
    active_system_administrators: number;
};

export type AccountMutationResponse = {
    data?: AccountUser;
    temporary_password?: string;
    message?: string;
};

export type AccountError = Error & {
    fields?: Record<string, string>;
};

type SignInActivityEvent = {
    id: number;
    event_label: 'Signed in' | 'Signed out';
    device_label: string;
    device_type: 'desktop' | 'mobile' | 'tablet' | 'unknown' | null;
    location: string;
    ip_address: string;
    occurred_at: string | null;
    occurred_at_human: string | null;
};

export type SignInActivityResponse = {
    data: SignInActivityEvent[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
};

export type CreateAccountForm = {
    name: string;
    username: string;
    email: string;
    phone: string;
    /** Empty until one is chosen. */
    role: AccountRole | '';
};

export interface SignInActivityState {
    result: {
        accountId: number;
        data: SignInActivityResponse;
    } | null;
    loading: boolean;
    error: string | null;
    reloadKey: number;
}

export type SignInActivityAction =
    | { type: 'FETCH_START' }
    | { type: 'FETCH_SUCCESS'; accountId: number; data: SignInActivityResponse }
    | { type: 'FETCH_ERROR'; message: string }
    | { type: 'RESET_LOADING' }
    | { type: 'RELOAD' };

export interface AccountManagementSectionProps {
    canViewAudit: boolean;
}

export type UserAdminView = 'accounts' | 'credentials' | 'sos-contacts';
