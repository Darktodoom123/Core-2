import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SuccessToast } from '@/components/workspace/success-toast';
import Workspace from '@/pages/workspace';
import type {
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspacePageProps,
} from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
    usePage: () => ({
        url: window.location.pathname + window.location.search,
        props: { auth: { user: { id: 1, name: 'Elena' } }, flash: {} },
        component: 'workspace',
        version: null,
    }),
    usePoll: () => ({ start: vi.fn(), stop: vi.fn() }),
    router: {
        visit: vi.fn(),
        post: vi.fn(),
        reload: vi.fn(),
        replace: vi.fn(),
        cancelAll: vi.fn(),
    },
}));
vi.mock('@/echo', () => ({ getEcho: () => null, reconnectEcho: vi.fn() }));
vi.mock('@/components/sos/sos-precise-map', () => ({
    SosPreciseMap: () => null,
}));

const INTERRUPTED = /Navigation was interrupted/;

const incident = {
    id: 'sos-1',
    category: { value: 'other', label: 'Other' },
    status: { value: 'active', label: 'Active' },
    note: null,
    worker: { id: 22, name: 'Carlos Reyes', phone: null },
    received_at: '2026-09-10T08:00:00Z',
    device_activated_at: null,
    escalation_due_at: null,
    escalated_at: null,
    acknowledged_at: null,
    acknowledged_by: null,
    resolved_at: null,
    resolved_by: null,
    cancelled_at: null,
    cancelled_by: null,
    location: null,
    dispatch: null,
    asset: null,
    delivery_attempts: [],
    can_acknowledge: true,
    can_resolve: false,
    can_cancel: false,
} as unknown as SosIncidentViewModel;

function pageProps(
    overrides: Partial<WorkspacePageProps> = {},
): WorkspacePageProps {
    return {
        navigation: [
            { id: 'overview', key: 'overview', label: 'Today', group: null },
            {
                id: 'reports',
                key: 'reports',
                label: 'Reports',
                group: 'records',
            },
            {
                id: 'sos',
                key: 'sos',
                label: 'SOS incidents',
                group: 'records',
            },
        ],
        initial_section: 'overview',
        capabilities: {
            view_sos: true,
            respond_sos: true,
        } as WorkspaceCapabilities,
        workspace: {
            refreshed_at: new Date().toISOString(),
            stale_after_seconds: 120,
        },
        activeSosIncidents: [incident],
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
    } as WorkspacePageProps;
}

interface Options {
    only: string[];
    onSuccess: () => void;
    onCancel: () => void;
    onNetworkError: () => void;
    onFinish: (visit?: unknown) => void;
}

const visits = () => vi.mocked(router.visit).mock.calls;
const lastVisit = () => visits().at(-1)?.[1] as unknown as Options;

function interrupt(options: Options) {
    act(() => {
        options.onCancel();
        options.onFinish();
    });
}

function finishRequest(visit: Record<string, unknown>) {
    act(() => {
        document.dispatchEvent(
            new CustomEvent('inertia:finish', { detail: { visit } }),
        );
    });
}

/** The emergency screen is a chunk of its own, slow to import in a cold run. */
const acknowledgeButton = () =>
    screen.findByRole(
        'button',
        { name: 'Acknowledge emergency' },
        { timeout: 10_000 },
    );

const SAVE_DONE = { method: 'post', async: false, completed: true };

describe('a section load that a save interrupted', () => {
    beforeEach(() => {
        window.history.replaceState({}, '', '/?view=overview');
        vi.clearAllMocks();
    });

    it('keeps the emergency on screen while acknowledging and loads the rest afterwards', async () => {
        render(<Workspace {...pageProps()} />);
        fireEvent.click(screen.getByRole('button', { name: 'SOS incidents' }));
        fireEvent.click(await acknowledgeButton());
        expect(router.post).toHaveBeenCalledOnce();
        interrupt(lastVisit());

        expect(screen.queryByText(INTERRUPTED)).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Recording acknowledgement/ }),
        ).toBeInTheDocument();

        finishRequest({ method: 'get', async: true });
        expect(visits()).toHaveLength(1);

        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(2);
        expect(visits()[1][0]).toEqual(expect.stringContaining('view=sos'));
        expect(lastVisit().only).toContain('sosHistory');
    });

    it('never hides an open emergency, however often a save interrupts its load', async () => {
        render(<Workspace {...pageProps()} />);
        fireEvent.click(screen.getByRole('button', { name: 'SOS incidents' }));
        await acknowledgeButton();

        for (let saves = 1; saves <= 2; saves += 1) {
            interrupt(lastVisit());
            finishRequest(SAVE_DONE);
            expect(visits()).toHaveLength(1 + saves);
        }

        expect(screen.queryByText(INTERRUPTED)).not.toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: 'Acknowledge emergency' }),
        ).toBeInTheDocument();
    });

    it('moves the saved message away from the buttons of an open emergency', async () => {
        render(
            <>
                <Workspace {...pageProps()} />
                <SuccessToast
                    flash={{
                        tone: 'success',
                        message: 'Emergency acknowledged.',
                    }}
                />
            </>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'SOS incidents' }));
        const acknowledge = await acknowledgeButton();

        expect(acknowledge.closest('[data-sos-actions]')).not.toBeNull();
        expect(
            screen.getByRole('region', { name: 'Notifications' }),
        ).toHaveClass(
            '[body:has([data-sos-actions])_&]:top-auto',
            '[body:has([data-sos-actions])_&]:bottom-4',
        );
    });

    it('loads any other section again once, then shows the error with Retry', () => {
        render(<Workspace {...pageProps({ activeSosIncidents: [] })} />);
        fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
        interrupt(lastVisit());
        expect(screen.queryByText(INTERRUPTED)).not.toBeInTheDocument();

        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(2);

        interrupt(lastVisit());
        expect(screen.getByText(INTERRUPTED)).toBeInTheDocument();
        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
    });

    it('treats a load started by the Back button the same way', () => {
        render(<Workspace {...pageProps({ activeSosIncidents: [] })} />);
        window.history.replaceState({}, '', '/?view=reports');
        fireEvent(window, new PopStateEvent('popstate'));
        interrupt(vi.mocked(router.reload).mock.calls.at(-1)?.[0] as Options);

        expect(screen.queryByText(INTERRUPTED)).not.toBeInTheDocument();
        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(1);
        expect(visits()[0][0]).toEqual(expect.stringContaining('view=reports'));
    });

    it('does not pull the user back after they left the page or chose another section', () => {
        const { unmount } = render(
            <Workspace {...pageProps({ activeSosIncidents: [] })} />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
        interrupt(lastVisit());
        fireEvent.click(screen.getByRole('button', { name: 'SOS incidents' }));
        expect(visits()).toHaveLength(2);
        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(2);

        interrupt(lastVisit());
        unmount();
        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(2);
    });

    it('lets a newer page the user opened win over the interrupted section', () => {
        render(<Workspace {...pageProps({ activeSosIncidents: [] })} />);
        fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
        interrupt(lastVisit());
        finishRequest({ ...SAVE_DONE, method: 'get' });

        expect(visits()).toHaveLength(1);
        expect(screen.queryByText(INTERRUPTED)).not.toBeInTheDocument();
        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(1);
    });

    it('stays where a save has taken the user', () => {
        render(<Workspace {...pageProps({ activeSosIncidents: [] })} />);
        fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
        interrupt(lastVisit());
        window.history.replaceState({}, '', '/?view=dispatch&saved=1');
        finishRequest(SAVE_DONE);

        expect(visits()).toHaveLength(1);
    });

    it('keeps the message of a real failure', () => {
        render(<Workspace {...pageProps({ activeSosIncidents: [] })} />);
        fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
        act(() => {
            lastVisit().onNetworkError();
            lastVisit().onFinish();
        });

        expect(
            screen.getAllByText(/Network connection lost/).length,
        ).toBeGreaterThan(0);
        finishRequest(SAVE_DONE);
        expect(visits()).toHaveLength(1);
    });
});
