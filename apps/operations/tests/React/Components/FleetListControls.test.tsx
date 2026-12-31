import { router } from '@inertiajs/react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetSurface } from '@/components/workspace/fleet/fleet-surface';
import {
    fleetAsset,
    fleetCapabilities,
    fleetPage,
} from '../fixtures/fleet-assets';

let mockPageUrl = '/?view=assets';

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ url: mockPageUrl, props: { auth: {} } }),
    useForm: (initial: Record<string, unknown>) => ({
        data: initial,
        setData: vi.fn(),
        errors: {},
        processing: false,
        clearErrors: vi.fn(),
        setError: vi.fn(),
        reset: vi.fn(),
        post: vi.fn(),
        transform: vi.fn(),
    }),
    router: {
        get: vi.fn(),
        post: vi.fn(),
        reload: vi.fn(),
        replace: vi.fn(({ url }: { url: string }) => {
            mockPageUrl = url;
            window.history.replaceState({}, '', url);
        }),
    },
    Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
        <a href={href}>{children}</a>
    ),
}));

vi.mock('@/components/live-tracking-map', () => ({
    LiveTrackingMap: () => <div data-testid="live-tracking-map" />,
}));

function visit(url: string): void {
    mockPageUrl = url;
    window.history.replaceState({}, '', url);
}

function lastRequest(): URL {
    const [url] = vi.mocked(router.get).mock.calls.at(-1)!;

    return new URL(String(url), 'http://localhost');
}

function renderPaged(
    exceptions: Record<string, number> = { due_soon: 3 },
    needsAttention = 2,
) {
    return render(
        <FleetSurface
            assets={[fleetAsset(1, 'TRK-001'), fleetAsset(2, 'TRK-002')]}
            pagination={fleetPage(exceptions, needsAttention)}
            capabilities={fleetCapabilities}
        />,
    );
}

const filterButton = () =>
    screen.getByRole('button', { name: /^Filter assets/ });

function openFilters(): HTMLElement {
    fireEvent.click(filterButton());

    return screen.getByRole('group', { name: 'Fleet filters' });
}

describe('Fleet list controls', () => {
    beforeEach(() => {
        visit('/?view=assets');
        vi.mocked(router.get).mockClear();
        vi.mocked(router.replace).mockClear();
        vi.stubGlobal(
            'fetch',
            vi.fn(() => new Promise(() => {})),
        );
    });

    it('has one Filter, a List or Map switch and a History link', () => {
        renderPaged();

        expect(filterButton()).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('button', { name: 'Exceptions' })).toBeNull();
        expect(
            screen.queryByRole('button', { name: /Needs attention/ }),
        ).toBeNull();
        const view = screen.getByRole('group', { name: 'Fleet view' });
        expect(
            within(view).getByRole('button', { name: 'List' }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            within(view).getByRole('button', { name: 'Map' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(
            screen.getByRole('button', { name: 'History' }),
        ).toBeInTheDocument();
    });

    it('offers attention and due soon with the server counts, and applies one', () => {
        renderPaged();
        const panel = openFilters();

        expect(
            within(panel).getByRole('button', { name: 'Needs attention (2)' }),
        ).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(
            within(panel).getByRole('button', { name: 'Due soon (3)' }),
        );

        expect(lastRequest().searchParams.get('asset_attention')).toBe(
            'due_soon',
        );
        expect(
            screen.queryByRole('group', { name: 'Fleet filters' }),
        ).toBeNull();
        expect(filterButton()).toHaveFocus();
    });

    it('closes on Escape and returns focus to Filter', () => {
        renderPaged();
        const panel = openFilters();

        fireEvent.keyDown(panel, { key: 'Escape' });

        expect(
            screen.queryByRole('group', { name: 'Fleet filters' }),
        ).toBeNull();
        expect(filterButton()).toHaveFocus();
    });

    it('shows the filters kept in the address as removable chips', () => {
        visit(
            '/?view=assets&asset_attention=due_soon&asset_category=mobile_cranes&asset_free_from=2026-12-30T00:00:00Z&asset_free_until=2026-12-30T04:00:00Z',
        );
        renderPaged();

        expect(filterButton()).toHaveAccessibleName('Filter assets, 3 active');
        const chips = screen.getByRole('list', { name: 'Active filters' });
        expect(within(chips).getAllByRole('listitem')).toHaveLength(3);
        expect(within(chips).getByText(/^Free /)).toBeInTheDocument();

        fireEvent.click(
            within(chips).getByRole('button', {
                name: 'Remove filter: Mobile cranes',
            }),
        );

        expect(lastRequest().searchParams.get('asset_category')).toBeNull();
        expect(lastRequest().searchParams.get('asset_attention')).toBe(
            'due_soon',
        );
    });

    it('clears every filter at once', () => {
        visit(
            '/?view=assets&asset_attention=due_soon&asset_category=mobile_cranes',
        );
        renderPaged();

        fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));

        expect(lastRequest().searchParams.get('asset_category')).toBeNull();
        expect(lastRequest().searchParams.get('asset_attention')).toBeNull();
    });

    it('keeps the stale GPS filter in the address without asking the server', () => {
        render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-001')]}
                pagination={fleetPage()}
                locations={[
                    {
                        id: 9,
                        asset: { id: 1 },
                        latitude: null,
                        longitude: null,
                        freshness_status: 'stale',
                        job: null,
                    } as never,
                ]}
                capabilities={fleetCapabilities}
            />,
        );

        fireEvent.click(
            within(openFilters()).getByRole('button', {
                name: 'Stale GPS on this page (1)',
            }),
        );

        expect(window.location.search).toContain('asset_attention=stale_gps');
        expect(router.get).not.toHaveBeenCalled();
        expect(filterButton()).toHaveAccessibleName('Filter assets, 1 active');
    });

    it('applies a stale GPS filter found in the address after a reload', () => {
        visit('/?view=assets&asset_attention=stale_gps');
        render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-OLD'), fleetAsset(2, 'TRK-NEW')]}
                pagination={fleetPage()}
                locations={[
                    {
                        id: 9,
                        asset: { id: 1 },
                        latitude: null,
                        longitude: null,
                        freshness_status: 'stale',
                        job: null,
                    } as never,
                ]}
                capabilities={fleetCapabilities}
            />,
        );

        const list = screen.getByRole('list', { name: 'Fleet assets' });
        expect(within(list).getByText('TRK-OLD')).toBeInTheDocument();
        expect(within(list).queryByText('TRK-NEW')).toBeNull();
    });

    it('keeps only units with something due soon on an unpaged list', () => {
        render(
            <FleetSurface
                assets={[
                    fleetAsset(1, 'TRK-DUE', {
                        next_pm_due_at: '2027-01-02T00:00:00Z',
                        next_pm_state: 'due_soon',
                    }),
                    fleetAsset(2, 'TRK-OK'),
                ]}
                capabilities={fleetCapabilities}
            />,
        );

        fireEvent.click(
            within(openFilters()).getByRole('button', {
                name: 'Due soon (1)',
            }),
        );

        const list = screen.getByRole('list', { name: 'Fleet assets' });
        expect(within(list).getByText('TRK-DUE')).toBeInTheDocument();
        expect(within(list).queryByText('TRK-OK')).toBeNull();
    });

    it('comes back from History through the List switch', () => {
        visit('/?view=assets&asset_view=dvir');
        renderPaged();
        const view = screen.getByRole('group', { name: 'Fleet view' });

        expect(
            within(view).getByRole('button', { name: 'List' }),
        ).toHaveAttribute('aria-pressed', 'false');
        expect(screen.queryByRole('button', { name: 'History' })).toBeNull();
        fireEvent.click(within(view).getByRole('button', { name: 'List' }));

        expect(window.location.search).not.toContain('asset_view');
    });
});
