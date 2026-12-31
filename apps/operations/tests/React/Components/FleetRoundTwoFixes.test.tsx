import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveTrackingMap } from '@/components/live-tracking-map';
import { FleetAssetCard } from '@/components/workspace/fleet/fleet-asset-card';
import { FleetSurface } from '@/components/workspace/fleet/fleet-surface';
import type { LocationUpdateViewModel } from '@/types/workspace';
import {
    fleetAsset,
    fleetCapabilities,
    fleetPage,
} from '../fixtures/fleet-assets';

let mockPageUrl = '/?view=assets';
/** What Inertia keeps with each history entry. */
let remembered: Record<string, unknown> = {};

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
        remember: vi.fn((value: unknown, key: string) => {
            remembered[key] = value;
        }),
        restore: vi.fn((key: string) => remembered[key]),
        replace: vi.fn(({ url }: { url: string }) => {
            mockPageUrl = url;
            window.history.replaceState({}, '', url);
        }),
        push: vi.fn(
            ({ url, onSuccess }: { url: string; onSuccess?: () => void }) => {
                mockPageUrl = url;
                window.history.pushState({}, '', url);
                onSuccess?.();
            },
        ),
    },
    Link: ({ children, href }: { children: React.ReactNode; href: string }) => (
        <a href={href}>{children}</a>
    ),
}));

vi.mock('@/components/maplibre/maplibre-map', () => ({
    MapLibreMap: () => <div data-testid="maplibre" />,
}));

function visit(url: string): void {
    mockPageUrl = url;
    window.history.replaceState({}, '', url);
}

const units = [fleetAsset(1, 'TRK-001'), fleetAsset(2, 'TRK-002')];

function renderPaged(assets = units, selectedAsset?: (typeof units)[number]) {
    return render(
        <FleetSurface
            assets={assets}
            selectedAsset={selectedAsset}
            pagination={fleetPage()}
            capabilities={fleetCapabilities}
        />,
    );
}

const lastVisit = () => vi.mocked(router.get).mock.calls.at(-1)!;

beforeEach(() => {
    remembered = {};
    visit('/?view=assets');
    vi.clearAllMocks();
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise(() => {})),
    );
    vi.stubGlobal(
        'matchMedia',
        vi.fn((query: string) => ({
            matches: query === '(width < 64rem)',
            media: query,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        })),
    );
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('Back has no dead steps', () => {
    it('shows a unit outside the filters without a second step', () => {
        visit('/?view=assets&asset=9&asset_open=1&asset_search=TRK');
        renderPaged(units, fleetAsset(9, 'CRN-009'));

        fireEvent.click(
            screen.getByRole('button', { name: 'Show selected asset' }),
        );

        expect(lastVisit()[2]).toMatchObject({ replace: true });
        expect(String(lastVisit()[0])).toContain('asset=9');
    });

    it('gives a search its own step until the address has one', () => {
        vi.useFakeTimers();
        renderPaged();
        const search = screen.getByRole('searchbox', { name: 'Search assets' });
        const type = (value: string) => {
            fireEvent.change(search, { target: { value } });
            act(() => vi.advanceTimersByTime(500));

            return lastVisit()[2];
        };

        // The first answer is still on its way, so the list has no step to rewrite.
        expect(type('cra')).toMatchObject({ replace: false });
        expect(type('crane')).toMatchObject({ replace: false });

        window.history.replaceState({}, '', String(lastVisit()[0]));
        expect(type('crane 2')).toMatchObject({ replace: true });
    });

    it('still goes back to the list after the page was built again', () => {
        const back = vi
            .spyOn(window.history, 'back')
            .mockImplementation(() => {});
        const { unmount } = renderPaged();
        fireEvent.click(
            within(
                screen.getByRole('list', { name: 'Fleet assets' }),
            ).getByRole('button', { name: /TRK-002/ }),
        );

        unmount();
        renderPaged();
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));

        expect(back).toHaveBeenCalledTimes(1);
        expect(router.replace).not.toHaveBeenCalled();
        back.mockRestore();
    });

    it('keeps the place of the list in the history entry', () => {
        renderPaged();

        expect(
            screen.getByRole('list', { name: 'Fleet assets' }),
        ).toHaveAttribute('scroll-region');
    });
});

describe('small screen and keyboard', () => {
    it('has one switch that says List', () => {
        render(
            <LiveTrackingMap
                locations={[
                    {
                        id: 1,
                        user: { id: 1, name: 'Ana' },
                        asset: {
                            id: 2,
                            code: 'TRK-002',
                            name: 'Truck',
                            kind: 'truck',
                        },
                        job: null,
                        latitude: null,
                        longitude: null,
                        freshness_status: 'offline',
                        source: 'mobile',
                    } as unknown as LocationUpdateViewModel,
                ]}
                compact
                showLocationList
            />,
        );
        const view = screen.getByRole('group', { name: 'Fleet map view' });

        expect(
            within(view)
                .getAllByRole('button')
                .map((button) => button.textContent),
        ).toEqual(['Map', 'Units']);
    });

    it('draws the focus ring of a selected row apart from its selection line', () => {
        render(<FleetAssetCard asset={units[0]} isSelected />);
        const row = screen.getByRole('button', { name: /TRK-001/ });

        expect(row).toHaveClass(
            'focus-visible:outline-2',
            'focus-visible:outline-focus-ring',
            'focus-visible:-outline-offset-2',
        );
        expect(row).not.toHaveClass('focus-visible:outline-hidden');
    });
});
