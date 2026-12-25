import { csrfHeaders } from '@/lib/csrf';
import type {
    AccountError,
    AccountRole,
    AccountUser,
    CreateAccountForm,
    SignInActivityAction,
    SignInActivityState,
    UserAdminView,
} from './account-types';

export const ROLE_OPTIONS: Array<{ value: AccountRole; label: string }> = [
    { value: 'system_administrator', label: 'System Administrator' },
    { value: 'operations_manager', label: 'Operations Manager' },
    { value: 'crane_operator', label: 'Operator' },
];

export const EMPTY_CREATE_FORM: CreateAccountForm = {
    name: '',
    username: '',
    email: '',
    phone: '',
    role: 'operations_manager',
};

export const EMPTY_ACCOUNT_LIST: AccountUser[] = [];
const CREATE_ACCOUNT_DRAFT_KEY = 'core2:draft:create-account';

export function readCreateAccountDraft(): CreateAccountForm | null {
    if (typeof window === 'undefined') {
        return null;
    }

    try {
        const raw = window.sessionStorage.getItem(CREATE_ACCOUNT_DRAFT_KEY);

        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw) as Partial<CreateAccountForm>;

        return {
            name: typeof parsed.name === 'string' ? parsed.name : '',
            username:
                typeof parsed.username === 'string' ? parsed.username : '',
            email: typeof parsed.email === 'string' ? parsed.email : '',
            phone: typeof parsed.phone === 'string' ? parsed.phone : '',
            role:
                parsed.role === 'system_administrator' ||
                parsed.role === 'operations_manager' ||
                parsed.role === 'crane_operator'
                    ? parsed.role
                    : 'operations_manager',
        };
    } catch {
        return null;
    }
}

export function writeCreateAccountDraft(form: CreateAccountForm): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.setItem(
            CREATE_ACCOUNT_DRAFT_KEY,
            JSON.stringify(form),
        );
    } catch {
        // Ignore storage errors.
    }
}

export function clearCreateAccountDraft(): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.removeItem(CREATE_ACCOUNT_DRAFT_KEY);
    } catch {
        // Ignore storage errors.
    }
}

export function roleFor(account: AccountUser): string {
    return account.roles[0]?.name ?? '';
}

export function roleLabel(role: string): string {
    return (
        ROLE_OPTIONS.find((option) => option.value === role)?.label ??
        (role
            ? role
                  .replaceAll('_', ' ')
                  .replace(/\b\w/g, (letter) => letter.toUpperCase())
            : 'No role assigned')
    );
}

export function statusFor(account: AccountUser): 'Active' | 'Suspended' {
    return account.is_active && account.suspended_at === null
        ? 'Active'
        : 'Suspended';
}

export function accountErrorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof Error)) {
        return fallback;
    }

    const fields = (error as AccountError).fields;
    const fieldMessage = fields
        ? Object.values(fields).find((message) => message.length > 0)
        : undefined;

    return fieldMessage ?? error.message;
}

export async function requestJson<T>(
    url: string,
    method = 'GET',
    body?: Record<string, unknown>,
    signal?: AbortSignal,
): Promise<T> {
    const headers = new Headers({
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
    });

    if (body) {
        headers.set('Content-Type', 'application/json');
    }

    if (method !== 'GET') {
        for (const [key, value] of Object.entries(csrfHeaders())) {
            headers.set(key, value);
        }
    }

    const response = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'same-origin',
        signal,
    });
    const payload = (await response.json().catch(() => null)) as
        | (T & {
              message?: string;
              errors?: Record<string, string | string[]>;
          })
        | null;

    if (!response.ok) {
        const fields = Object.fromEntries(
            Object.entries(payload?.errors ?? {}).map(([key, value]) => [
                key,
                Array.isArray(value) ? (value[0] ?? '') : value,
            ]),
        );
        const error = new Error(
            payload?.message ??
                'The account request could not be completed. Review the details and try again.',
        ) as AccountError;
        error.fields = fields;

        throw error;
    }

    if (payload === null) {
        throw new Error('The server returned an empty response.');
    }

    return payload;
}

export function accountQuery(
    search: string,
    role: string,
    status: string,
    page: number,
): string {
    const params = new URLSearchParams();
    const normalizedSearch = search.trim();

    if (normalizedSearch) {
        params.set('search', normalizedSearch);
    }

    if (role) {
        params.set('role', role);
    }

    if (status) {
        params.set('status', status);
    }

    params.set('page', String(page));

    return '/operations/users?' + params.toString();
}

export function signInActivityReducer(
    state: SignInActivityState,
    action: SignInActivityAction,
): SignInActivityState {
    switch (action.type) {
        case 'FETCH_START':
            return { ...state, loading: true, error: null };
        case 'FETCH_SUCCESS':
            return {
                ...state,
                loading: false,
                error: null,
                result: { accountId: action.accountId, data: action.data },
            };
        case 'FETCH_ERROR':
            return { ...state, loading: false, error: action.message };
        case 'RESET_LOADING':
            return state.loading ? { ...state, loading: false } : state;
        case 'RELOAD':
            return {
                ...state,
                loading: true,
                error: null,
                reloadKey: state.reloadKey + 1,
            };
    }
}

export function userSearchFromHref(href: string): string {
    const query = href.includes('?') ? href.slice(href.indexOf('?')) : '';

    return new URLSearchParams(query).get('user_search') ?? '';
}

/** The dashboard links straight to credentials or SOS contacts via `?tab=`. */
export function usersViewFromHref(
    href: string,
    canConfigureSos: boolean,
): UserAdminView {
    const query = href.includes('?') ? href.slice(href.indexOf('?')) : '';
    const tab = new URLSearchParams(query).get('tab');

    if (tab === 'credentials') {
        return 'credentials';
    }

    if (tab === 'sos-contacts' && canConfigureSos) {
        return 'sos-contacts';
    }

    return 'accounts';
}
