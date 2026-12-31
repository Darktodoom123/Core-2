import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminToday } from '@/components/dashboards/today/admin-today';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import Workspace from '@/pages/workspace';
import type {
    WorkspaceCapabilities,
    WorkspaceNavigationItem,
    WorkspacePageProps,
    WorkspaceUserViewModel,
} from '@/types/workspace';

let mockPageUrl = '/?view=overview';
let mockEchoInstance: unknown = null;
const mockPoll = { start: vi.fn(), stop: vi.fn() };

vi.mock('@inertiajs/react', () => ({
    Head: ({ children }: { children?: React.ReactNode }) => (
        <React.Fragment>{children}</React.Fragment>
    ),
    Link: ({
        children,
        href,
        ...props
    }: {
        children?: React.ReactNode;
        href?: string;
        [key: string]: unknown;
    }) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    usePage: () => ({
        url: mockPageUrl,
        props: {
            auth: {
                user: { id: 1, name: 'Manager Elena' },
                role: 'operations_manager',
            },
            flash: {},
            errors: {},
        },
        component: 'workspace',
        version: null,
    }),
    usePoll: () => mockPoll,
    router: {
        visit: vi.fn(),
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn(),
        reload: vi.fn(),
        replace: vi.fn(({ url }: { url: string }) => {
            mockPageUrl = url;
            window.history.replaceState(window.history.state, '', url);
        }),
        replaceProp: vi.fn(),
        cancelAll: vi.fn(),
    },
}));

vi.mock('@/echo', () => ({
    getEcho: () => mockEchoInstance,
    reconnectEcho: vi.fn(),
}));

const baseNavigation: WorkspaceNavigationItem[] = [
    { id: 'overview', key: 'overview', label: 'Today', group: null },
    { id: 'dispatch', key: 'dispatch', label: 'Dispatch', group: 'operations' },
    { id: 'assets', key: 'fleet', label: 'Fleet', group: 'operations' },
    { id: 'reports', key: 'reports', label: 'Reports', group: 'records' },
    { id: 'sos', key: 'sos', label: 'SOS incidents', group: 'records' },
];

const baseCapabilities: WorkspaceCapabilities = {
    create_dispatch: true,
    convert_service_request: true,
    create_rental_dispatch: false,
    view_tracking: true,
    forward_fuel: true,
    approve_fuel: true,
    verify_fuel: true,
    decide_approval: true,
    update_asset_status: true,
    safety_lockdown_asset: true,
    inspect_asset: true,
    maintain_asset: true,
    request_gpt_assistance: false,
    decide_gpt_recommendation: false,
    retry_gpt_recommendation: false,
    attachment_policy: {
        owner_type: 'job_report',
        max_bytes: 1024,
        max_count: 5,
        accepted_mime_types: ['application/pdf'],
    },
    view_asset_reports: true,
    export_reports: true,
    manage_notifications: true,
    view_archive: false,
    restore_dispatch: false,
    view_sos: true,
    respond_sos: true,
};

function makeWorkspaceProps(
    overrides: Partial<WorkspacePageProps> = {},
): WorkspacePageProps {
    return {
        navigation: baseNavigation,
        initial_section: 'overview',
        capabilities: baseCapabilities,
        workspace: {
            refreshed_at: new Date().toISOString(),
            stale_after_seconds: 120,
        },
        activeSosIncidents: [],
        jobs: [],
        clients: [],
        serviceRequests: [],
        assets: [],
        assets_total: 0,
        assets_pagination: null,
        fuelRequests: [],
        locations: [],
        approvals: [],
        users: [],
        gptRecommendations: [],
        handledToday: [],
        ...overrides,
    };
}

function ServerListHarness() {
    const query = useServerListQuery({
        read: (href) => {
            const params = new URL(href, 'http://localhost').searchParams;
            const id = Number(params.get('fuel_request'));

            return {
                search: params.get('fuel_search') ?? '',
                page: Number(params.get('fuel_page')) || 1,
                selectedId: Number.isInteger(id) && id > 0 ? id : null,
            };
        },
        write: (state, href) => {
            const url = new URL(href, 'http://localhost');
            url.searchParams.set(
                'fuel_request',
                String(state.selectedId ?? ''),
            );

            return `${url.pathname}${url.search}`;
        },
        props: ['fuelRequests'],
    });

    return (
        <div>
            <span data-testid="selected-id">
                {query.state.selectedId ?? 'none'}
            </span>
            <span data-testid="search-val">{query.state.search}</span>
        </div>
    );
}

describe('Track 1 shell, routing, URL resync, and scope disclosures', () => {
    beforeEach(() => {
        mockPageUrl = '/?view=overview';
        window.history.replaceState({}, '', mockPageUrl);
        vi.clearAllMocks();
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue({
                ok: true,
                json: () =>
                    Promise.resolve({
                        jobs: [],
                        total: 0,
                        last_page: 1,
                        status: 'healthy',
                        services: {
                            database: { status: 'operational', latency_ms: 1 },
                            cache: { status: 'operational', latency_ms: 1 },
                            outbox: {
                                status: 'operational',
                                pending: 0,
                                failed: 0,
                                delivered: 0,
                            },
                            queues: { status: 'operational', failed_jobs: 0 },
                        },
                    }),
            }),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('leaves recording an inspection to the asset panel, not the Fleet page header', async () => {
        mockPageUrl = '/?view=assets';
        window.history.replaceState({}, '', mockPageUrl);
        render(
            <Workspace
                {...makeWorkspaceProps({
                    initial_section: 'assets',
                    selectedAsset: null,
                })}
            />,
        );

        expect(
            await screen.findByText(
                'No assets available',
                {},
                { timeout: 5000 },
            ),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /record inspection/i }),
        ).toBeNull();
    }, 15000);

    it('requests sosEmergencyContacts for sos and sosHistory for reports, and recovers from section load failures with Retry and Go back', async () => {
        const visitMock = vi.mocked(router.visit);

        render(<Workspace {...makeWorkspaceProps()} />);

        // Clicking Reports should request sosHistory in partial props.
        fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
        expect(visitMock).toHaveBeenLastCalledWith(
            expect.stringContaining('view=reports'),
            expect.objectContaining({
                only: expect.arrayContaining(['sosHistory', 'jobReports']),
            }),
        );

        // Simulate a network error during section visit.
        const reportVisitOptions = visitMock.mock.calls.at(-1)?.[1] as {
            onNetworkError?: () => void;
            onFinish?: () => void;
        };
        act(() => {
            reportVisitOptions.onNetworkError?.();
            reportVisitOptions.onFinish?.();
        });

        const visibleNetworkAlerts = screen
            .getAllByRole('alert')
            .filter((el) => !el.classList.contains('sr-only'));
        expect(visibleNetworkAlerts).toHaveLength(1);
        expect(visibleNetworkAlerts[0]).toHaveTextContent(
            /Network connection lost/i,
        );

        // Retry re-invokes router.visit for reports.
        const retryBtn = screen.getByRole('button', { name: 'Retry' });
        expect(retryBtn).toHaveAttribute('type', 'button');
        fireEvent.click(retryBtn);
        expect(visitMock).toHaveBeenCalledTimes(2);

        // Simulate HTTP error and test Go back recovery to Today.
        const retryOptions = visitMock.mock.calls.at(-1)?.[1] as {
            onHttpException?: () => void;
            onFinish?: () => void;
        };
        act(() => {
            retryOptions.onHttpException?.();
            retryOptions.onFinish?.();
        });
        const visibleHttpAlerts = screen
            .getAllByRole('alert')
            .filter((el) => !el.classList.contains('sr-only'));
        expect(visibleHttpAlerts).toHaveLength(1);
        expect(visibleHttpAlerts[0]).toHaveTextContent(
            /server could not load this section/i,
        );

        const goBackBtn = screen.getByRole('button', { name: 'Go back' });
        expect(goBackBtn).toHaveAttribute('type', 'button');
        fireEvent.click(goBackBtn);
        expect(
            screen
                .queryAllByRole('alert')
                .filter((el) => !el.classList.contains('sr-only')),
        ).toHaveLength(0);

        // Clicking SOS incidents requests both sosHistory and sosEmergencyContacts.
        fireEvent.click(screen.getByRole('button', { name: 'SOS incidents' }));
        expect(visitMock).toHaveBeenLastCalledWith(
            expect.stringContaining('view=sos'),
            expect.objectContaining({
                only: expect.arrayContaining([
                    'sosHistory',
                    'sosEmergencyContacts',
                ]),
            }),
        );
    });

    it('keeps notifications, approvals, and tracking active on popstate without bouncing to Today', () => {
        const reloadMock = vi.mocked(router.reload);

        render(<Workspace {...makeWorkspaceProps()} />);

        for (const [view, expectedProp] of [
            ['notifications', 'notifications'],
            ['approvals', 'approvals'],
            ['tracking', 'locations'],
        ] as const) {
            window.history.replaceState({}, '', `/?view=${view}`);
            fireEvent(window, new PopStateEvent('popstate'));

            expect(reloadMock).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    only: expect.arrayContaining([expectedProp]),
                }),
            );
        }
    });

    it('does not refresh in the background again after Back replaced the page', () => {
        const reloadMock = vi.mocked(router.reload);
        const { unmount } = render(<Workspace {...makeWorkspaceProps()} />);

        window.history.replaceState({}, '', '/?view=assets');
        fireEvent(window, new PopStateEvent('popstate'));
        const reload = reloadMock.mock.lastCall?.[0];
        unmount();
        mockPoll.start.mockClear();
        reload?.onFinish?.({} as never);

        expect(mockPoll.start).not.toHaveBeenCalled();
    });

    it('shows the section in the address when Back rebuilds the page from history', () => {
        // Section visits never refresh initial_section, so history still says Today.
        mockPageUrl = '/?view=notifications';
        window.history.replaceState({}, '', mockPageUrl);

        render(
            <Workspace
                {...makeWorkspaceProps({
                    initial_section: 'overview',
                    notifications: [],
                })}
            />,
        );

        expect(
            screen.getByRole('heading', { level: 1, name: 'Notifications' }),
        ).toBeInTheDocument();
    });

    it('never counts a list Fleet had filtered on Today, and asks for the whole fleet', () => {
        render(
            <Workspace
                {...makeWorkspaceProps({
                    assets_pagination: {
                        current_page: 1,
                        last_page: 1,
                        per_page: 50,
                        total: 2,
                        filtered: true,
                    },
                })}
            />,
        );

        expect(
            screen.queryByRole('region', { name: 'Readiness' }),
        ).not.toBeInTheDocument();
        expect(router.reload).toHaveBeenCalledWith(
            expect.objectContaining({
                only: expect.arrayContaining(['assets', 'assets_pagination']),
            }),
        );
    });

    it('resyncs useServerListQuery state when usePage().url changes or popstate fires', () => {
        mockPageUrl = '/?view=fuel&fuel_request=10&fuel_search=diesel';
        window.history.replaceState({}, '', mockPageUrl);

        const { rerender } = render(<ServerListHarness />);
        expect(screen.getByTestId('selected-id')).toHaveTextContent('10');
        expect(screen.getByTestId('search-val')).toHaveTextContent('diesel');

        // Inertia navigation changes page.url while staying mounted.
        mockPageUrl = '/?view=fuel&fuel_request=42&fuel_search=petron';
        rerender(<ServerListHarness />);
        expect(screen.getByTestId('selected-id')).toHaveTextContent('42');
        expect(screen.getByTestId('search-val')).toHaveTextContent('petron');

        // Browser Back triggers popstate.
        window.history.replaceState(
            {},
            '',
            '/?view=fuel&fuel_request=7&fuel_search=bowser',
        );
        fireEvent(window, new PopStateEvent('popstate'));
        expect(screen.getByTestId('selected-id')).toHaveTextContent('7');
        expect(screen.getByTestId('search-val')).toHaveTextContent('bowser');
    });

    it('gives the sticky phone header a solid background', () => {
        render(
            <LiveWorkspaceShell
                navigation={baseNavigation}
                section={null}
                stale={false}
                refreshing={false}
                title="Account"
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Settings content</div>
            </LiveWorkspaceShell>,
        );

        const header = screen
            .getByRole('heading', { level: 1, name: 'Account' })
            .closest('header')!;
        expect(header).toHaveClass('sticky', 'bg-canvas');
        expect(header.className).not.toMatch(/(^| )bg-canvas\//);
    });

    it('recognizes /settings alias in LiveWorkspaceShell for account help copy', () => {
        mockPageUrl = '/settings?tab=security';
        window.history.replaceState({}, '', mockPageUrl);

        render(
            <LiveWorkspaceShell
                navigation={baseNavigation}
                section={null}
                stale={false}
                refreshing={false}
                title="Account"
                onNavigate={vi.fn()}
                onSectionChange={vi.fn()}
                onRefresh={vi.fn()}
                onRefreshNotifications={vi.fn()}
            >
                <div>Settings content</div>
            </LiveWorkspaceShell>,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Help' }));
        expect(
            screen.getByText(
                'Profile holds your details, Security your password and two-step sign-in, and Sign-in Activity the browsers and phones signed in to your account.',
            ),
        ).toBeInTheDocument();
    });

    it('discloses partial account snapshot scope on AdminToday when 200 accounts are loaded', async () => {
        const cappedUsers: WorkspaceUserViewModel[] = Array.from(
            { length: 200 },
            (_, idx) =>
                ({
                    id: idx + 1,
                    name: `User ${idx + 1}`,
                    email: `u${idx + 1}@example.test`,
                    role: 'operations_manager',
                    role_label: 'Operations Manager',
                    is_active: true,
                    suspended_at: null,
                    credentials: [],
                }) as unknown as WorkspaceUserViewModel,
        );

        render(
            <AdminToday
                users={cappedUsers}
                availableSections={['overview', 'users']}
                onNavigate={vi.fn()}
            />,
        );

        await waitFor(() => {
            expect(
                screen.getByText(
                    /cover the first 200 accounts loaded on Today/i,
                ),
            ).toBeInTheDocument();
        });
    });

    it('scopes WorkspaceUpdated gpt Reverb events to gpt props instead of reloading all dispatch props', async () => {
        mockPageUrl = '/?view=dispatch';
        window.history.replaceState({}, '', mockPageUrl);
        vi.mocked(router.reload).mockReset();

        const listeners: Record<
            string,
            (event: { resource_type?: string }) => void
        > = {};
        const channel = {
            subscribed: vi.fn().mockReturnThis(),
            error: vi.fn().mockReturnThis(),
            listen: vi.fn(
                (
                    eventName: string,
                    cb: (event: { resource_type?: string }) => void,
                ) => {
                    listeners[eventName] = cb;

                    return channel;
                },
            ),
        };
        mockEchoInstance = {
            connectionStatus: () => 'connected',
            connector: {
                onConnectionChange: () => () => undefined,
            },
            private: vi.fn(() => channel),
            leave: vi.fn(),
        };

        try {
            render(
                <Workspace
                    {...makeWorkspaceProps({
                        initial_section: 'dispatch',
                    })}
                />,
            );

            await waitFor(() =>
                expect(listeners['.WorkspaceUpdated']).toBeDefined(),
            );

            act(() => {
                listeners['.WorkspaceUpdated']({ resource_type: 'gpt' });
            });

            expect(router.reload).toHaveBeenCalledWith(
                expect.objectContaining({
                    only: ['gptRecommendations'],
                }),
            );
        } finally {
            mockEchoInstance = null;
        }
    });

    it('posts mark-all-as-read even if the header button is clicked before the lazy notifications surface registers its listener', () => {
        mockPageUrl = '/?view=notifications';
        window.history.replaceState({}, '', mockPageUrl);
        vi.mocked(router.post).mockReset();

        render(
            <Workspace
                {...makeWorkspaceProps({
                    initial_section: 'notifications',
                    notifications: [],
                    notifications_total: 3,
                    notifications_has_more: false,
                    notifications_category_counts: {
                        safety: 0,
                        dispatch: 3,
                        fuel: 0,
                        system: 0,
                    },
                    badges: {
                        jobs: 0,
                        pending_approvals: 0,
                        unread_notifications: 3,
                        blocking_assets: 0,
                    },
                })}
            />,
        );

        const markAllButton = screen.getByRole('button', {
            name: 'Mark all as read',
        });
        fireEvent.click(markAllButton);

        expect(router.post).toHaveBeenCalledWith(
            '/operations/notifications/read-all',
            {},
            expect.objectContaining({
                preserveScroll: true,
                preserveState: true,
            }),
        );
    });
});
