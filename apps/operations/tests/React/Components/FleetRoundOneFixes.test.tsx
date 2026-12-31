import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveTrackingMap } from '@/components/live-tracking-map';
import { FleetAssetCard } from '@/components/workspace/fleet/fleet-asset-card';
import {
    permitsFact,
    utilizationFact,
} from '@/components/workspace/fleet/fleet-asset-facts';
import {
    FleetBlockerStrip,
    warningsFor,
} from '@/components/workspace/fleet/fleet-blocker-strip';
import { FleetFactGrid } from '@/components/workspace/fleet/fleet-fact-grid';
import { fleetSubtitle } from '@/components/workspace/fleet/fleet-helpers';
import { FleetHistoryView } from '@/components/workspace/fleet/fleet-history-view';
import { FleetQuickActionToolbar } from '@/components/workspace/fleet/fleet-quick-action-toolbar';
import { FleetSurface } from '@/components/workspace/fleet/fleet-surface';
import { FleetTowerShiftLogs } from '@/components/workspace/fleet/fleet-tower-shift-logs';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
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
        get: vi.fn((url: string) => window.history.replaceState({}, '', url)),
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

function response(status: number, body: unknown): Response {
    return {
        ok: status < 300,
        status,
        json: async () => body,
    } as unknown as Response;
}

function setNarrow(narrow: boolean): void {
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: narrow && query === '(width < 64rem)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
}

const permit = (
    category: string,
    label: string,
    state: string,
    days: number | null,
    blocks = false,
) => ({
    category,
    label,
    state,
    document_id: null,
    expires_at: days === null ? null : '2027-01-09',
    days_left: days,
    blocks_dispatch: blocks,
});

/** One permit missing and another running out: the worst state is "missing". */
const missingAndExpiring = {
    state: 'missing',
    blocks_dispatch: false,
    items: [
        permit('registrations', 'LTO registration', 'missing', null),
        permit('insurance', 'Insurance', 'valid', 10),
    ],
};

const expiredInsurance = {
    state: 'expired',
    blocks_dispatch: true,
    items: [
        {
            ...permit('insurance', 'Insurance', 'expired', -8, true),
            expires_at: '2026-12-20',
        },
    ],
};

const occupancy = (state: string, label: string, status: string) => ({
    state,
    label,
    open_jobs_count: 1,
    job: {
        id: 31,
        reference: 'DSP-31',
        title: 'Lift',
        status: { value: status, label },
        scheduled_start: null,
        scheduled_end: null,
    },
});

const emptySnapshot = {
    data: {
        week: { start: '2026-12-28', end: '2027-01-03', label: 'Dec 28' },
        next_job: null,
        fuel: null,
        utilization: null,
        restricted: [],
    },
};

beforeEach(() => {
    remembered = {};
    visit('/?view=assets');
    vi.mocked(router.get).mockClear();
    vi.mocked(router.push).mockClear();
    vi.mocked(router.replace).mockClear();
    vi.stubGlobal(
        'fetch',
        vi.fn(() => new Promise(() => {})),
    );
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('R1 the next-job note says "now" only for work under way', () => {
    it.each([
        ['on_job', 'On job', 'working', 'On DSP-31 now'],
        ['dispatched', 'Dispatched', 'dispatched', 'On DSP-31 now'],
        ['scheduled', 'Scheduled', 'scheduled', 'Scheduled DSP-31'],
        ['tentative', 'Tentative', 'draft', 'Tentative DSP-31'],
    ])('words a %s job', async (state, label, status, note) => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => response(200, emptySnapshot)),
        );
        render(
            <FleetFactGrid
                asset={fleetAsset(1, 'TRK-1', {
                    dispatch_occupancy: occupancy(
                        state,
                        label,
                        status,
                    ) as never,
                })}
                location={{ kind: 'none', place: null, source: 'Not recorded' }}
                place={null}
            />,
        );

        expect(await screen.findByText(note)).toBeInTheDocument();

        if (!note.endsWith('now')) {
            expect(screen.queryByText(/DSP-31 now/)).toBeNull();
        }
    });
});

describe('R2 an expiring permit is not hidden by a missing one', () => {
    const asset = fleetAsset(1, 'TRK-1', {
        permit_compliance: missingAndExpiring as never,
    });

    it('lists it in the Permits fact', () => {
        const fact = permitsFact(asset);

        expect(fact.value).toBe('LTO registration not recorded');
        expect(fact.notes).toContain('Insurance expires in 10 days');
    });

    it('warns in the answer strip', () => {
        expect(warningsFor(asset, vi.fn()).map((issue) => issue.key)).toContain(
            'permit-expiring',
        );
    });

    it('leads the list row with it', () => {
        render(<FleetAssetCard asset={asset} compact />);

        expect(
            screen.getByText(/Insurance expires in 10 days/),
        ).toHaveTextContent('LTO registration not recorded');
    });

    it('counts it as due soon on an unpaged list', () => {
        render(
            <FleetSurface
                assets={[asset, fleetAsset(2, 'TRK-2')]}
                capabilities={fleetCapabilities}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: /^Filter assets/ }));

        expect(
            screen.getByRole('button', { name: 'Due soon (1)' }),
        ).toBeInTheDocument();
    });
});

describe('one problem is told once, with its date', () => {
    const asset = fleetAsset(16, 'EQP-602', {
        kind: 'equipment',
        is_dispatchable: false,
        permit_compliance: expiredInsurance as never,
        dispatchability: {
            is_dispatchable: false,
            blockers: [
                {
                    code: 'permit',
                    label: 'Required permit is not valid',
                    detail: 'Renew or upload the permit before dispatch.',
                    reason: 'Insurance expired',
                },
            ],
        },
    });

    it('names the permit and the expiry date in the strip', () => {
        render(
            <FleetBlockerStrip
                asset={asset}
                capabilities={fleetCapabilities}
                onOpenTab={vi.fn()}
                onRecordInspection={vi.fn()}
            />,
        );

        expect(
            screen.getByText('Insurance expired on Dec 20, 2026'),
        ).toBeInTheDocument();
        expect(screen.queryByText('Required permit is not valid')).toBeNull();
    });

    it('does not repeat it in the Permits fact', () => {
        expect(permitsFact(asset)).toEqual({
            value: 'Stops dispatch, see above',
            notes: [],
            tone: 'danger',
        });
    });
});

describe('the row of a due-soon unit says what is due and when', () => {
    it('names the maintenance date and the days left', () => {
        const due = new Date(Date.now() + 5 * 86_400_000).toISOString();

        render(
            <FleetAssetCard
                asset={fleetAsset(1, 'TRK-304', {
                    next_pm_due_at: due,
                    next_pm_state: 'due_soon',
                })}
                compact
            />,
        );

        expect(screen.getByText(/^Maintenance due in 5 days/)).toBeVisible();
    });
});

describe('needs attention and due soon are one choice', () => {
    it('lists them in one group that says so', () => {
        render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-1')]}
                pagination={fleetPage({ due_soon: 3, permit_expired: 1 }, 2)}
                capabilities={fleetCapabilities}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: /^Filter assets/ }));

        const group = screen.getByRole('group', {
            name: 'Needs action: one at a time',
        });

        for (const name of [
            'Needs attention (2)',
            'Due soon (3)',
            'Permit expired (1)',
        ]) {
            expect(
                within(group).getByRole('button', { name }),
            ).toBeInTheDocument();
        }
    });
});

describe('plurals', () => {
    it('uses the singular for one', () => {
        expect(fleetSubtitle(1, 1, null)).toBe(
            '1 asset · 1 needs attention · register from Core 3',
        );
        expect(fleetSubtitle(16, 5, null)).toBe(
            '16 assets · 5 need attention · register from Core 3',
        );
        expect(fleetSubtitle(1, 0, 'fleet')).toBe(
            '1 truck or vehicle · 0 need attention · register from Core 3',
        );
    });

    it('counts one listed asset', () => {
        render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-1')]}
                pagination={{ ...fleetPage(), total: 1 }}
                capabilities={fleetCapabilities}
            />,
        );

        expect(screen.getAllByText('1 asset').length).toBeGreaterThan(0);
        expect(screen.queryByText('1 assets')).toBeNull();
    });
});

describe('R5 and R6 the filter keeps the keyboard', () => {
    function renderList() {
        render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-1')]}
                pagination={fleetPage()}
                capabilities={fleetCapabilities}
            />,
        );

        return screen.getByRole('button', { name: /^Filter assets/ });
    }

    it('closes on Escape while focus is on the Filter button', () => {
        const trigger = renderList();
        fireEvent.click(trigger);

        fireEvent.keyDown(trigger, { key: 'Escape' });

        expect(
            screen.queryByRole('group', { name: 'Fleet filters' }),
        ).toBeNull();
    });

    it.each(['Remove filter: Mobile cranes', 'Clear all'])(
        'moves focus to Filter after "%s"',
        (name) => {
            visit('/?view=assets&asset_category=mobile_cranes');
            const trigger = renderList();

            fireEvent.click(screen.getByRole('button', { name }));

            expect(trigger).toHaveFocus();
        },
    );
});

describe('R6 the shift-log pager stays while the next page loads', () => {
    it('keeps the list and the focused button', async () => {
        const first = response(200, {
            data: [
                {
                    id: 1,
                    shift_date: '2026-12-28',
                    operator: null,
                    dispatch_job: null,
                },
            ],
            current_page: 1,
            last_page: 2,
            per_page: 1,
            total: 2,
        });
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(first)
            .mockImplementation(() => new Promise(() => {}));
        vi.stubGlobal('fetch', fetchMock);
        render(<FleetTowerShiftLogs assetId={7} />);
        const next = await screen.findByRole('button', { name: 'Next page' });
        next.focus();

        fireEvent.click(next);
        fireEvent.click(next);

        expect(screen.getByRole('button', { name: 'Next page' })).toBe(next);
        expect(next).toHaveFocus();
        expect(next).toBeEnabled();
        expect(
            screen.getByRole('list', { name: 'Shift logs' }),
        ).toBeInTheDocument();
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    });
});

describe('B1 the map says where a unit is in the same words as the list', () => {
    it('names the job site, not the register place', () => {
        render(
            <LiveTrackingMap
                locations={[
                    {
                        id: 1,
                        user: { id: 1, name: 'Ana' },
                        asset: {
                            id: 6,
                            code: 'CRN-201',
                            name: 'Crane',
                            kind: 'mobile_crane',
                        },
                        job: {
                            id: 3,
                            reference: 'DSP-3',
                            site: 'Ortigas East, Pasig City',
                            at_site: true,
                        },
                        latitude: null,
                        longitude: null,
                        recorded_location: 'Alibaton yard, Valenzuela City',
                        has_gps_report: false,
                        freshness_status: 'offline',
                        source: 'mobile',
                        captured_at: null,
                        received_at: null,
                    } as unknown as LocationUpdateViewModel,
                ]}
                showLocationList
            />,
        );
        const list = screen.getByRole('complementary', {
            name: 'Synchronized mapped location list',
        });

        expect(list).toHaveTextContent(
            'No map position · Job site: Ortigas East, Pasig City',
        );
        expect(list).not.toHaveTextContent('Alibaton yard');
    });
});

describe('B3 the More menu stays inside the panel', () => {
    it('keeps its button at the end of the row the menu is aligned to', () => {
        render(
            <FleetQuickActionToolbar
                asset={fleetAsset(9, 'TWR-501')}
                capabilities={fleetCapabilities}
                onOpenLockdown={vi.fn()}
            />,
        );

        const trigger = screen.getByRole('button', {
            name: 'More asset actions',
        });
        expect(trigger.parentElement).toHaveClass('ml-auto');
        fireEvent.click(trigger);
        expect(screen.getByRole('menu')).toHaveClass(
            'right-0',
            'max-w-[calc(100cqi-2rem)]',
        );
    });
});

describe('M3 each hours figure says what it measures', () => {
    const utilization = (overrides: Record<string, unknown>) =>
        ({
            restricted: [],
            utilization: {
                utilized_minutes: 60,
                scheduled_minutes: 600,
                utilization_percent: 10,
                utilization_capped: false,
                actual_percent: 10,
                ...overrides,
            },
        }) as never;

    it('names operating and driving, and that the running period counts', () => {
        expect(utilizationFact(utilization({}), true).notes).toEqual([
            '1h 00m operating + driving of 10h 00m assigned',
            'Includes the duty period still running.',
        ]);
        expect(utilizationFact(utilization({})).notes).toHaveLength(1);
    });

    it('gives no percentage when more time is recorded than assigned', () => {
        const fact = utilizationFact(
            utilization({
                utilized_minutes: 20,
                scheduled_minutes: 2,
                utilization_percent: 100,
                utilization_capped: true,
                actual_percent: 1000,
            }),
        );

        expect(fact.value).toBe('Over assigned time');
        expect(fact.notes).toEqual([
            '0h 20m operating + driving, 0h 02m assigned',
            'No percentage: more time is recorded than was assigned.',
        ]);
        expect(JSON.stringify(fact)).not.toContain('%');
    });

    it('says the duty headline counts operating and driving', () => {
        render(
            <HosDutyBadge
                hos={
                    {
                        duty_status: 'operating',
                        limit_counter_minutes: 564,
                        hours_elapsed: 9.9,
                        fatigue_status: 'ok',
                    } as never
                }
            />,
        );

        expect(screen.getByText('9.4 hrs')).toBeInTheDocument();
        expect(screen.getByText('operating + driving')).toBeVisible();
    });
});

describe('M4 Back returns to where the user was', () => {
    function renderPaged() {
        return render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-001'), fleetAsset(2, 'TRK-002')]}
                pagination={fleetPage()}
                capabilities={fleetCapabilities}
            />,
        );
    }

    const row = (code: string) =>
        within(screen.getByRole('list', { name: 'Fleet assets' })).getByRole(
            'button',
            { name: new RegExp(code) },
        );

    const detailColumnIsShown = () =>
        !screen
            .getByRole('region', { name: 'Asset detail content' })
            .closest('.min-h-0.min-w-0')!
            .classList.contains('hidden');

    it('gives an opened unit its own step on a phone, and closing goes back', () => {
        setNarrow(true);
        const back = vi
            .spyOn(window.history, 'back')
            .mockImplementation(() => {});
        renderPaged();

        fireEvent.click(row('TRK-002'));

        expect(router.push).toHaveBeenCalledTimes(1);
        expect(window.location.search).toContain('asset=2');
        expect(window.location.search).toContain('asset_open=1');
        expect(detailColumnIsShown()).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));

        expect(back).toHaveBeenCalledTimes(1);
        expect(detailColumnIsShown()).toBe(false);
        back.mockRestore();
    });

    it('closes a unit opened by the address without leaving Fleet', () => {
        setNarrow(true);
        visit('/?view=assets&asset=2&asset_open=1');
        const back = vi
            .spyOn(window.history, 'back')
            .mockImplementation(() => {});
        renderPaged();
        expect(detailColumnIsShown()).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));

        expect(back).not.toHaveBeenCalled();
        expect(window.location.search).not.toContain('asset_open');
        expect(detailColumnIsShown()).toBe(false);
        back.mockRestore();
    });

    it('makes the step when the panel opens from the map, not on the pin', async () => {
        setNarrow(true);
        visit('/?view=assets&asset_view=map');
        render(
            <FleetSurface
                assets={[fleetAsset(1, 'TRK-001'), fleetAsset(2, 'TRK-002')]}
                locations={[
                    {
                        id: 9,
                        user: { id: 1, name: 'Ana' },
                        asset: {
                            id: 2,
                            code: 'TRK-002',
                            name: 'Asset TRK-002',
                            kind: 'truck',
                        },
                        job: null,
                        latitude: null,
                        longitude: null,
                        freshness_status: 'offline',
                        source: 'mobile',
                        captured_at: null,
                        received_at: null,
                    } as unknown as LocationUpdateViewModel,
                ]}
                pagination={fleetPage()}
                capabilities={fleetCapabilities}
            />,
        );

        const mapList = await screen.findByRole('complementary', {
            name: 'Synchronized mapped location list',
        });
        fireEvent.click(
            within(mapList).getByRole('button', { name: /TRK-002/ }),
        );
        expect(router.push).not.toHaveBeenCalled();
        vi.mocked(router.replace).mockClear();

        fireEvent.click(
            screen.getByRole('button', { name: 'Open TRK-002 details' }),
        );

        // One navigation: a second one would read the address too early.
        expect(router.push).toHaveBeenCalledTimes(1);
        expect(router.replace).not.toHaveBeenCalled();
        expect(window.location.search).toContain('asset_open=1');
        expect(window.location.search).not.toContain('asset_view');
        expect(detailColumnIsShown()).toBe(true);
    });

    it('adds no step on a wide screen', () => {
        setNarrow(false);
        renderPaged();

        fireEvent.click(row('TRK-002'));

        expect(router.push).not.toHaveBeenCalled();
        expect(window.location.search).toContain('asset=2');
        expect(window.location.search).not.toContain('asset_open');
    });

    it('keeps one history step for each filter, not for each keystroke', () => {
        vi.useFakeTimers();
        renderPaged();

        fireEvent.click(screen.getByRole('button', { name: /^Filter assets/ }));
        fireEvent.click(
            screen.getByRole('button', { name: 'Needs attention (0)' }),
        );
        expect(vi.mocked(router.get).mock.calls.at(-1)![2]).toMatchObject({
            replace: false,
        });

        const search = screen.getByRole('searchbox', {
            name: 'Search assets',
        });

        for (const [value, replace] of [
            ['cra', false],
            ['crane', true],
        ] as const) {
            fireEvent.change(search, { target: { value } });
            act(() => vi.advanceTimersByTime(500));
            expect(vi.mocked(router.get).mock.calls.at(-1)![2]).toMatchObject({
                replace,
            });
        }
    });
});

describe('R8 Refresh also reloads the defects table', () => {
    it('asks for the causes again', async () => {
        const asked: string[] = [];
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string) => {
                if (url.startsWith('/operations/dvir-defect-causes')) {
                    asked.push(url);

                    return response(200, {
                        data: [],
                        meta: { inspections_count: 0 },
                    });
                }

                return response(200, {
                    data: [],
                    meta: { total: 0, has_more: false, next: null },
                });
            }),
        );
        render(
            <FleetHistoryView
                tab="dvir"
                onTabChange={vi.fn()}
                initialScope="all"
                onOpenAsset={vi.fn()}
            />,
        );
        const refresh = screen.getByRole('button', {
            name: 'Refresh DVIR history',
        });
        await waitFor(() => expect(refresh).toBeEnabled());
        expect(asked).toHaveLength(1);

        fireEvent.click(refresh);

        await waitFor(() => expect(asked).toHaveLength(2));
    });
});
