import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserManagementWorkspaceSection } from '@/components/workspace/personnel/user-management-workspace-section';
import type {
    WorkspaceCapabilities,
    WorkspaceUserViewModel,
} from '@/types/workspace';

const mockFetch = vi.fn();
const mockClipboardWrite = vi.fn();

const capabilities = {
    create_dispatch: false,
    convert_service_request: false,
    create_rental_dispatch: false,
    view_tracking: false,
    forward_fuel: false,
    approve_fuel: false,
    verify_fuel: false,
    decide_approval: false,
    update_asset_status: false,
    safety_lockdown_asset: false,
    inspect_asset: false,
    maintain_asset: false,
    request_gpt_assistance: false,
    decide_gpt_recommendation: false,
    retry_gpt_recommendation: false,
    attachment_policy: {
        owner_type: 'job_report',
        max_bytes: 1,
        max_count: 1,
        accepted_mime_types: [],
    },
    view_asset_reports: false,
    export_reports: false,
    manage_notifications: false,
    view_archive: false,
    restore_dispatch: false,
    view_sos: false,
    respond_sos: false,
    manage_users: true,
} satisfies WorkspaceCapabilities;

const workspaceUsers: WorkspaceUserViewModel[] = [
    {
        id: 1,
        name: 'Alex Admin',
        username: 'alex.admin',
        email: 'alex@example.test',
        phone: null,
        is_active: true,
        suspended_at: null,
        role: 'system_administrator',
        role_label: 'System Administrator',
        credentials: [],
    },
];

const account = {
    id: 1,
    name: 'Alex Admin',
    username: 'alex.admin',
    email: 'alex@example.test',
    phone: null,
    is_active: true,
    suspended_at: null,
    email_otp_enabled: true,
    roles: [{ id: 1, name: 'system_administrator' }],
};

function jsonResponse(body: unknown, status = 200) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    };
}

function paginated(
    accounts: (typeof account)[],
    activeSystemAdministrators = 1,
) {
    return {
        data: {
            data: accounts,
            current_page: 1,
            last_page: 1,
            per_page: 50,
            total: accounts.length,
            from: accounts.length > 0 ? 1 : null,
            to: accounts.length > 0 ? accounts.length : null,
        },
        active_system_administrators: activeSystemAdministrators,
    };
}

function renderSection(overrides: Partial<WorkspaceCapabilities> = {}) {
    return render(
        <UserManagementWorkspaceSection
            users={workspaceUsers}
            capabilities={{ ...capabilities, ...overrides }}
        />,
    );
}

async function openAccountInspector(name = 'Alex Admin') {
    const buttons = await screen.findAllByRole('button', {
        name: new RegExp(name),
    });
    fireEvent.click(buttons[0]);
    await screen.findByRole('heading', { name });

    return buttons[0];
}

describe('UserManagementWorkspaceSection', () => {
    beforeEach(() => {
        // The selected tab is kept in the URL; start every test on Accounts.
        window.history.replaceState({}, '', '/');
        mockFetch.mockReset();
        mockClipboardWrite.mockReset();
        mockFetch.mockResolvedValue(jsonResponse(paginated([account])));
        vi.stubGlobal('fetch', mockFetch);
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: mockClipboardWrite },
        });
        document.head.innerHTML =
            '<meta name="csrf-token" content="test-csrf-token">';
    });

    it('loads real accounts full-width at rest, opens inspector on selection, and closes on Escape', async () => {
        renderSection();

        expect(
            await screen.findByRole('table', { name: 'User accounts' }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('heading', { name: 'Alex Admin' }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText('Showing 1–1 of 1 accounts'),
        ).toBeInTheDocument();

        await openAccountInspector('Alex Admin');
        expect(
            screen.getByRole('heading', { name: 'Alex Admin' }),
        ).toBeInTheDocument();

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(
            screen.queryByRole('heading', { name: 'Alex Admin' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('tab', { name: /Personnel credentials/ }),
        );

        expect(
            screen.getByRole('heading', { name: 'Compliance Credentials' }),
        ).toBeInTheDocument();
        expect(mockFetch).toHaveBeenCalledWith(
            '/operations/users?page=1',
            expect.objectContaining({
                method: 'GET',
                credentials: 'same-origin',
            }),
        );
    });

    it('offers no Rigger role in the account filter or role assignment', async () => {
        renderSection();
        await screen.findAllByRole('button', { name: /Alex Admin/ });

        const roleFilter = screen.getByRole('combobox', {
            name: 'Filter accounts by role',
        });
        expect(
            within(roleFilter).queryByRole('option', { name: /Rigger/i }),
        ).not.toBeInTheDocument();
        expect(
            within(roleFilter).getByRole('option', { name: 'Operator' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
        const assignmentRole = within(screen.getByRole('dialog')).getByRole(
            'combobox',
            { name: 'Account role' },
        );
        expect(
            within(assignmentRole).queryByRole('option', { name: /Rigger/i }),
        ).not.toBeInTheDocument();
    });

    it('supports arrow-key navigation between Accounts and Personnel credentials tabs', async () => {
        renderSection();

        const accountsTab = await screen.findByRole('tab', {
            name: 'Accounts',
        });
        const credentialsTab = screen.getByRole('tab', {
            name: 'Personnel credentials',
        });

        expect(accountsTab).toHaveAttribute('aria-selected', 'true');
        expect(credentialsTab).toHaveAttribute('aria-selected', 'false');

        fireEvent.keyDown(accountsTab, { key: 'ArrowRight' });

        expect(credentialsTab).toHaveAttribute('aria-selected', 'true');
        expect(
            screen.getByRole('tabpanel', {
                name: 'Personnel credentials',
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { name: 'Compliance Credentials' }),
        ).toBeInTheDocument();
    });

    it('announces loading and empty results, with a clear-filters action', async () => {
        let requestStarted = false;
        let firstRequest = true;
        const deferred: {
            resolve?: (response: ReturnType<typeof jsonResponse>) => void;
        } = {};
        mockFetch.mockImplementation(() => {
            if (!firstRequest) {
                return Promise.resolve(jsonResponse(paginated([])));
            }

            firstRequest = false;

            return new Promise((resolve) => {
                requestStarted = true;
                deferred.resolve = resolve;
            });
        });

        renderSection();

        expect(
            screen.getByRole('status', { name: 'Loading accounts' }),
        ).toHaveAttribute('aria-busy', 'true');
        await waitFor(() => expect(requestStarted).toBe(true));
        deferred.resolve?.(jsonResponse(paginated([])));

        expect(
            await screen.findByText('No user accounts yet'),
        ).toBeInTheDocument();
        fireEvent.change(
            screen.getByRole('combobox', { name: 'Filter accounts by status' }),
            {
                target: { value: 'active' },
            },
        );

        expect(
            await screen.findByText('No accounts match these filters'),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
        expect(
            await screen.findByText('No user accounts yet'),
        ).toBeInTheDocument();
    });

    it('keeps administrator roles assignable when other accounts already hold them', async () => {
        const manager = {
            ...account,
            id: 2,
            name: 'Taylor Manager',
            username: 'taylor.manager',
            email: 'taylor@example.test',
            roles: [{ id: 2, name: 'operations_manager' }],
        };
        const secondManager = {
            ...manager,
            id: 3,
            name: 'Morgan Manager',
            username: 'morgan.manager',
            email: 'morgan@example.test',
        };
        mockFetch.mockResolvedValue(
            jsonResponse(paginated([account, manager, secondManager])),
        );

        renderSection();

        await screen.findAllByRole('button', { name: /Alex Admin/ });
        expect(
            screen.queryByText('Single-person role assignments need review'),
        ).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
        const dialog = screen.getByRole('dialog');
        expect(
            within(dialog).getByRole('option', {
                name: 'System Administrator',
            }),
        ).toBeEnabled();
        expect(
            within(dialog).getByRole('option', {
                name: 'Operations Manager',
            }),
        ).toBeEnabled();
        const role = within(dialog).getByRole('combobox', {
            name: 'Account role',
        });
        expect(role).toHaveValue('');
        expect(role).toBeRequired();
        expect(
            within(dialog).getByRole('option', { name: 'Choose a role' }),
        ).toBeInTheDocument();
    });

    it('keeps the role of a stored create-account draft', async () => {
        window.sessionStorage.setItem(
            'core2:draft:create-account',
            JSON.stringify({ name: 'Kept', role: 'crane_operator' }),
        );
        mockFetch.mockResolvedValue(jsonResponse(paginated([account])));

        renderSection();
        await screen.findAllByRole('button', { name: /Alex Admin/ });
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

        expect(
            within(screen.getByRole('dialog')).getByRole('combobox', {
                name: 'Account role',
            }),
        ).toHaveValue('crane_operator');
        window.sessionStorage.clear();
    });

    it('selects a desktop account when a non-name cell is clicked', async () => {
        const manager = {
            ...account,
            id: 2,
            name: 'Taylor Manager',
            username: 'taylor.manager',
            email: 'taylor@example.test',
            roles: [{ id: 2, name: 'operations_manager' }],
        };
        mockFetch.mockResolvedValue(
            jsonResponse(paginated([account, manager])),
        );

        renderSection();

        const managerRow = await screen.findByRole('row', {
            name: /Taylor Manager/,
        });
        fireEvent.click(within(managerRow).getByText('Operations Manager'));

        expect(
            await screen.findByRole('heading', { name: 'Taylor Manager' }),
        ).toBeInTheDocument();
        expect(within(managerRow).getByRole('button')).toHaveFocus();
    });

    it('does not apply a last-account suspension rule to Operations Managers', async () => {
        const manager = {
            ...account,
            id: 2,
            roles: [{ id: 2, name: 'operations_manager' }],
            name: 'Taylor Manager',
            username: 'taylor.manager',
            email: 'taylor@example.test',
        };
        mockFetch.mockResolvedValue(
            jsonResponse(paginated([account, manager])),
        );

        renderSection();

        await openAccountInspector('Taylor Manager');
        expect(
            screen.queryByText(/Keep at least one active Operations Manager/),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Suspend account' }),
        ).toBeEnabled();
    });

    it('creates an account with a temporary password and offers one-time copy', async () => {
        const createdAccount = {
            ...account,
            id: 22,
            name: 'New Operator',
            username: 'new.operator',
            email: 'new.operator@example.test',
            roles: [{ id: 2, name: 'crane_operator' }],
        };
        let created = false;
        mockFetch.mockImplementation(
            async (url: string, init?: RequestInit) => {
                if (init?.method === 'POST' && url === '/operations/users') {
                    created = true;

                    return jsonResponse(
                        {
                            data: createdAccount,
                            temporary_password: 'Only-once-Password-24!',
                        },
                        201,
                    );
                }

                if (
                    typeof url === 'string' &&
                    url.startsWith('/operations/users?')
                ) {
                    return jsonResponse(
                        paginated([created ? createdAccount : account]),
                    );
                }

                return jsonResponse(paginated([account]));
            },
        );

        renderSection();
        await screen.findAllByRole('button', { name: /Alex Admin/ });
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

        const dialog = screen.getByRole('dialog');
        expect(
            within(dialog).getByText(/no email invitation is sent/i),
        ).toBeInTheDocument();
        expect(
            within(dialog).queryByRole('option', { name: /Rigger/i }),
        ).not.toBeInTheDocument();
        fireEvent.change(
            within(dialog).getByRole('combobox', { name: 'Account role' }),
            { target: { value: 'operations_manager' } },
        );
        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Full name' }),
            { target: { value: 'New Operator' } },
        );
        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Username' }),
            { target: { value: 'new.operator' } },
        );
        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Email' }),
            { target: { value: 'new.operator@example.test' } },
        );

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Create account' }),
        );

        expect(
            await screen.findByDisplayValue('Only-once-Password-24!'),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Done' })).toHaveAttribute(
            'aria-disabled',
            'true',
        );
        const createCall = mockFetch.mock.calls.find(
            ([url, init]) =>
                url === '/operations/users' && init?.method === 'POST',
        );
        expect(createCall).toBeDefined();
        expect(new Headers(createCall?.[1]?.headers).get('X-CSRF-TOKEN')).toBe(
            'test-csrf-token',
        );
        expect(JSON.parse(createCall?.[1]?.body as string)).toMatchObject({
            role: 'operations_manager',
            generate_temp_password: true,
        });

        mockClipboardWrite.mockResolvedValue(undefined);
        fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
        await waitFor(() =>
            expect(mockClipboardWrite).toHaveBeenCalledWith(
                'Only-once-Password-24!',
            ),
        );
        expect(
            await screen.findByRole('button', { name: 'Copied' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Done' }),
        ).not.toHaveAttribute('aria-disabled', 'true');
    });

    it('shows server field errors without discarding the create form', async () => {
        mockFetch.mockImplementation(
            async (url: string, init?: RequestInit) => {
                if (init?.method === 'POST' && url === '/operations/users') {
                    return jsonResponse(
                        {
                            message: 'The given data was invalid.',
                            errors: {
                                username: ['That username is already in use.'],
                            },
                        },
                        422,
                    );
                }

                return jsonResponse(paginated([account]));
            },
        );

        renderSection();
        await screen.findAllByRole('button', { name: /Alex Admin/ });
        fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.change(
            within(dialog).getByRole('combobox', { name: 'Account role' }),
            { target: { value: 'operations_manager' } },
        );
        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Full name' }),
            { target: { value: 'Sam Operator' } },
        );
        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Username' }),
            { target: { value: 'existing.name' } },
        );
        fireEvent.change(
            within(dialog).getByRole('textbox', { name: 'Email' }),
            { target: { value: 'sam@example.test' } },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Create account' }),
        );

        expect(
            await within(dialog).findByText('That username is already in use.'),
        ).toBeInTheDocument();
        expect(
            within(dialog).getByRole('textbox', { name: 'Full name' }),
        ).toHaveValue('Sam Operator');
    });

    it('announces the last-administrator guard when a role change is rejected', async () => {
        const protectionMessage =
            'The last active System Administrator cannot be suspended or demoted.';
        mockFetch.mockImplementation(
            async (url: string, init?: RequestInit) => {
                if (url === '/operations/users/1' && init?.method === 'PATCH') {
                    return jsonResponse(
                        {
                            message: 'The given data was invalid.',
                            errors: { user: [protectionMessage] },
                        },
                        422,
                    );
                }

                return jsonResponse(paginated([account]));
            },
        );

        renderSection();
        await openAccountInspector('Alex Admin');
        fireEvent.change(
            screen.getByRole('combobox', { name: 'Account role' }),
            {
                target: { value: 'operations_manager' },
            },
        );
        fireEvent.click(screen.getByRole('button', { name: 'Save role' }));

        const roleDialog = await screen.findByRole('dialog', {
            name: 'Change account role?',
        });
        expect(roleDialog).toHaveTextContent(
            'Role changes immediately. Active web sessions, mobile tokens, and trusted devices end now, and the user must sign in again.',
        );
        expect(roleDialog).not.toHaveTextContent(/Applies at next sign-in/i);
        await waitFor(() =>
            expect(
                within(roleDialog).getByRole('button', {
                    name: 'Keep current role',
                }),
            ).toHaveFocus(),
        );
        fireEvent.click(
            within(roleDialog).getByRole('button', { name: 'Change role' }),
        );

        expect(await screen.findByRole('alert')).toHaveTextContent(
            protectionMessage,
        );
        expect(mockFetch).toHaveBeenCalledWith(
            '/operations/users/1',
            expect.objectContaining({ method: 'PATCH' }),
        );
    });

    it('confirms suspension and password reset before applying access changes', async () => {
        mockFetch.mockImplementation(
            async (url: string, init?: RequestInit) => {
                if (
                    init?.method === 'POST' &&
                    url === '/operations/users/1/reset-password'
                ) {
                    return jsonResponse({
                        message: 'Temporary password generated successfully.',
                        temporary_password: 'Reset-once-Password-31!',
                    });
                }

                if (init?.method === 'PATCH' && url === '/operations/users/1') {
                    const body = JSON.parse(init.body as string);

                    return jsonResponse({
                        data: {
                            ...account,
                            is_active: body.is_active ?? account.is_active,
                            suspended_at:
                                body.is_active === false
                                    ? '2026-09-25T00:00:00.000Z'
                                    : null,
                        },
                    });
                }

                return jsonResponse(paginated([account], 2));
            },
        );

        renderSection();
        await openAccountInspector('Alex Admin');

        fireEvent.click(
            screen.getByRole('button', { name: 'Suspend account' }),
        );
        const suspendDialog = await screen.findByRole('dialog', {
            name: 'Suspend this account?',
        });
        await waitFor(() =>
            expect(
                within(suspendDialog).getByRole('button', {
                    name: 'Keep account active',
                }),
            ).toHaveFocus(),
        );
        fireEvent.click(
            within(suspendDialog).getByRole('button', {
                name: 'Suspend account',
            }),
        );
        await waitFor(() =>
            expect(mockFetch).toHaveBeenCalledWith(
                '/operations/users/1',
                expect.objectContaining({ method: 'PATCH' }),
            ),
        );

        fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
        const resetDialog = await screen.findByRole('dialog', {
            name: 'Reset this password?',
        });
        await waitFor(() =>
            expect(
                within(resetDialog).getByRole('button', { name: 'Cancel' }),
            ).toHaveFocus(),
        );
        fireEvent.click(
            within(resetDialog).getByRole('button', {
                name: 'Reset password',
            }),
        );
        expect(
            await screen.findByDisplayValue('Reset-once-Password-31!'),
        ).toBeInTheDocument();
        expect(mockFetch).toHaveBeenCalledWith(
            '/operations/users/1/reset-password',
            expect.objectContaining({ method: 'POST' }),
        );
    });

    it('shows email-code two-step status and paginated sign-in activity to audit viewers', async () => {
        const activity = (page: number) => ({
            data: [
                {
                    id: page,
                    event_label: page === 1 ? 'Signed in' : 'Signed out',
                    device_label: 'Chrome on Windows',
                    device_type: 'desktop',
                    location: 'Quezon City, Philippines',
                    ip_address: '192.0.2.10',
                    occurred_at: '2026-09-25T08:00:00Z',
                    occurred_at_human:
                        page === 1 ? '2 minutes ago' : '1 hour ago',
                },
            ],
            current_page: page,
            last_page: 2,
            per_page: 10,
            total: 11,
        });
        mockFetch.mockImplementation(async (url: string) => {
            if (url.includes('/sign-in-activity')) {
                const page = url.includes('page=2') ? 2 : 1;

                return jsonResponse(activity(page));
            }

            return jsonResponse(paginated([account]));
        });

        renderSection({ view_audit: true });

        await openAccountInspector('Alex Admin');
        expect(screen.getByText('Two-step sign-in')).toBeInTheDocument();
        expect(screen.getByText('Email verification code')).toBeInTheDocument();
        expect(screen.getByText('Enabled')).toBeInTheDocument();
        expect(await screen.findByText('Signed in')).toBeInTheDocument();
        expect(screen.getByText(/Chrome on Windows/)).toBeInTheDocument();
        expect(screen.getByText(/Device:/)).toBeInTheDocument();
        expect(
            screen.getByText('Location:', { exact: true }),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Quezon City, Philippines', { exact: false }),
        ).toBeInTheDocument();
        expect(
            screen.getByText(/Location is approximate from the sign-in IP/),
        ).toBeInTheDocument();
        expect(screen.getByText(/IP: 192\.0\.2\.10/)).toBeInTheDocument();
        expect(mockFetch).toHaveBeenCalledWith(
            '/operations/users/1/sign-in-activity?page=1&per_page=10',
            expect.objectContaining({ method: 'GET' }),
        );

        fireEvent.click(
            screen.getByRole('button', {
                name: 'Next sign-in activity page',
            }),
        );
        expect(await screen.findByText('Signed out')).toBeInTheDocument();
        await waitFor(() =>
            expect(mockFetch).toHaveBeenCalledWith(
                '/operations/users/1/sign-in-activity?page=2&per_page=10',
                expect.objectContaining({ method: 'GET' }),
            ),
        );
    });

    it('keeps sign-in history view-only and reports failures with a retry path', async () => {
        const { unmount: unmountWithoutAudit } = renderSection();

        await openAccountInspector('Alex Admin');
        expect(
            await screen.findByText(
                'Audit permission is required to view account sign-in activity.',
            ),
        ).toBeInTheDocument();
        expect(
            mockFetch.mock.calls.some(([url]) =>
                String(url).includes('/sign-in-activity'),
            ),
        ).toBe(false);
        unmountWithoutAudit();

        mockFetch.mockImplementation(async (url: string) => {
            if (url.includes('/sign-in-activity')) {
                return jsonResponse(
                    { message: 'Audit service unavailable.' },
                    503,
                );
            }

            return jsonResponse(paginated([account]));
        });

        const { unmount } = renderSection({ view_audit: true });
        await openAccountInspector('Alex Admin');
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Audit service unavailable.',
        );

        mockFetch.mockImplementation(async (url: string) => {
            if (url.includes('/sign-in-activity')) {
                return jsonResponse({
                    data: [],
                    current_page: 1,
                    last_page: 1,
                    per_page: 10,
                    total: 0,
                });
            }

            return jsonResponse(paginated([account]));
        });
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(
            await screen.findByText('No sign-in activity has been recorded.'),
        ).toBeInTheDocument();
        unmount();
    });

    it('shows when email-code two-step sign-in is disabled', async () => {
        const accountWithoutOtp = { ...account, email_otp_enabled: false };
        mockFetch.mockResolvedValue(
            jsonResponse(paginated([accountWithoutOtp])),
        );

        renderSection();

        await openAccountInspector('Alex Admin');
        expect(screen.getAllByText('Disabled').length).toBeGreaterThan(0);
    });

    it('shows the SOS contacts tab only with configure_sos and supports ArrowRight navigation', async () => {
        const { unmount } = renderSection();
        await screen.findAllByRole('button', { name: /Alex Admin/ });
        expect(
            screen.queryByRole('tab', { name: /SOS contacts/ }),
        ).not.toBeInTheDocument();
        unmount();

        mockFetch.mockImplementation(async (url: string) => {
            if (url.startsWith('/operations/sos-configuration/contacts')) {
                return jsonResponse({ data: [] });
            }

            return jsonResponse(paginated([account]));
        });

        renderSection({ configure_sos: true });
        await screen.findAllByRole('button', { name: /Alex Admin/ });

        const accountsTab = screen.getByRole('tab', { name: /Accounts/ });
        const credentialsTab = screen.getByRole('tab', {
            name: /Personnel credentials/,
        });
        const sosTab = screen.getByRole('tab', { name: /SOS contacts/ });

        accountsTab.focus();
        fireEvent.keyDown(accountsTab, { key: 'ArrowRight' });
        expect(credentialsTab).toHaveAttribute('aria-selected', 'true');
        expect(credentialsTab).toHaveFocus();

        fireEvent.keyDown(credentialsTab, { key: 'ArrowRight' });
        expect(sosTab).toHaveAttribute('aria-selected', 'true');
        expect(sosTab).toHaveFocus();

        expect(
            await screen.findByText('SOS emergency contacts'),
        ).toBeInTheDocument();
        expect(
            await screen.findByText('No active emergency contacts'),
        ).toBeInTheDocument();
    });

    it('does not expose account controls without the user-management capability', () => {
        renderSection({ manage_users: false });

        expect(
            screen.getByText('User management is unavailable'),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Create account' }),
        ).not.toBeInTheDocument();
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it('reads initial user_search from the URL and resyncs tab and user_search on popstate', async () => {
        window.history.replaceState(
            {},
            '',
            '/?view=users&user_search=Alex+Admin',
        );

        renderSection();

        await waitFor(() => {
            expect(mockFetch).toHaveBeenCalledWith(
                '/operations/users?search=Alex+Admin&page=1',
                expect.objectContaining({ method: 'GET' }),
            );
        });

        mockFetch.mockResolvedValue(
            jsonResponse({
                data: [],
                meta: { current_page: 1, last_page: 1, total: 0 },
                counts: {},
                overview: { people: 0, credentials: 0 },
                people: [],
            }),
        );
        window.history.replaceState({}, '', '/?view=users&tab=credentials');
        fireEvent(window, new PopStateEvent('popstate'));

        expect(
            await screen.findByRole('heading', {
                name: 'Compliance Credentials',
            }),
        ).toBeInTheDocument();
    });
});
