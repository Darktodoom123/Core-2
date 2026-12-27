import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    FleetDetailPane,
    FleetDvirSection,
    FleetMapFailureFallback,
    FleetQueue,
    FleetSurface,
    FleetTelemetrySection,
    MapErrorBoundary,
    SafetyLockoutBanner,
} from '@/components/workspace/fleet';
import { FleetBlockerStrip } from '@/components/workspace/fleet/fleet-blocker-strip';
import type {
    AssetPermitComplianceViewModel,
    AssetPermitItemViewModel,
    AssetViewModel,
    LocationUpdateViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

let mockPost = vi.fn();
let mockPageUrl = '/operations';

vi.mock('@inertiajs/react', () => {
    return {
        usePage: () => ({
            props: {
                auth: { user: { id: 1, name: 'Operations Manager' } },
                flash: {},
                errors: {},
            },
            url: mockPageUrl,
            component: 'Operations',
            version: null,
        }),
        useForm: (initialValues: any) => {
            const [data, setDataState] = useState(initialValues);
            const [errors, setErrors] = useState<Record<string, string>>({});
            const [processing, setProcessing] = useState(false);

            return {
                data,
                setData: (keyOrFn: any, val?: any) => {
                    if (typeof keyOrFn === 'function') {
                        setDataState(keyOrFn);
                    } else if (typeof keyOrFn === 'string') {
                        setDataState((prev: any) => ({
                            ...prev,
                            [keyOrFn]: val,
                        }));
                    } else {
                        setDataState(keyOrFn);
                    }
                },
                errors,
                setError: (key: string, message: string) => {
                    setErrors((prev) => ({ ...prev, [key]: message }));
                },
                clearErrors: (...keys: string[]) => {
                    if (keys.length === 0) {
                        setErrors({});
                    } else {
                        setErrors((prev) => {
                            const next = { ...prev };

                            for (const k of keys) {
                                delete next[k];
                            }

                            return next;
                        });
                    }
                },
                reset: () => {
                    setDataState(initialValues);
                    setErrors({});
                },
                setDefaults: vi.fn(),
                processing,
                setProcessing,
                transform: vi.fn(),
                post: mockPost,
            };
        },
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
        },
        Link: ({ children, href, ...props }: any) =>
            React.createElement('a', { href, ...props }, children),
        Head: ({ children }: any) =>
            React.createElement(React.Fragment, null, children),
    };
});

// Mock lazy-loaded LiveTrackingMap to avoid canvas/leaflet issues in jsdom
vi.mock('@/components/live-tracking-map', () => ({
    LiveTrackingMap: ({
        locations,
        selectedLocationId,
        categoryFilter,
        onCollapse,
    }: {
        locations: LocationUpdateViewModel[];
        selectedLocationId?: number | null;
        categoryFilter?: string | null;
        onCollapse?: () => void;
    }) => (
        <>
            <div
                data-testid="live-tracking-map"
                data-selected-location-id={selectedLocationId ?? ''}
                data-category-filter={categoryFilter ?? 'all'}
            >
                LiveTrackingMap Mock ({locations?.length ?? 0} markers)
            </div>
            {onCollapse && (
                <button type="button" onClick={onCollapse}>
                    Collapse fleet map
                </button>
            )}
        </>
    ),
}));

function createCapabilities(
    overrides: Partial<WorkspaceCapabilities> = {},
): WorkspaceCapabilities {
    return {
        create_dispatch: true,
        convert_service_request: true,
        create_rental_dispatch: true,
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
            max_bytes: 10485760,
            max_count: 5,
            accepted_mime_types: ['image/jpeg', 'application/pdf'],
        },
        view_asset_reports: true,
        export_reports: true,
        manage_notifications: true,
        view_archive: true,
        restore_dispatch: true,
        view_sos: true,
        respond_sos: true,
        ...overrides,
    };
}

function createAsset(
    id: number,
    code: string,
    kind: string,
    statusValue: 'available' | 'maintenance' | 'working' = 'available',
    overrides: Partial<AssetViewModel> = {},
): AssetViewModel {
    return {
        id,
        code,
        name: `Asset ${code}`,
        kind,
        subtype: kind === 'crane' ? 'All Terrain Crane' : 'Prime Mover',
        registration_number: `REG-${id}`,
        manufacturer: 'Liebherr',
        model: 'LTM-1100',
        rated_capacity: 100,
        capacity_unit: 'Tons',
        meter_type: 'Hours',
        meter_value: 1250,
        baseline_burn_rate: 15,
        burn_rate_unit: 'L/h',
        location: 'North Yard',
        specifications: {},
        status: {
            value: statusValue,
            label:
                statusValue === 'available'
                    ? 'Available'
                    : statusValue === 'maintenance'
                      ? 'Maintenance'
                      : 'Working',
        },
        blocking_work_orders_count: statusValue === 'maintenance' ? 1 : 0,
        is_dispatchable: statusValue === 'available',
        active_operator: null,
        hos: null,
        latest_dvir: null,
        lockout: null,
        inspections: [],
        inspections_count: 0,
        dvir_inspections_count: 0,
        maintenance_work_orders_count: 0,
        documents_count: 0,
        maintenance_work_orders: [],
        ...overrides,
    };
}

function createLocation(
    assetId: number,
    freshness: 'fresh' | 'delayed' | 'stale' | 'offline',
    overrides: Partial<LocationUpdateViewModel> = {},
): LocationUpdateViewModel {
    return {
        id: 500 + assetId,
        user: { id: 10, name: 'John Crane Operator' },
        asset: {
            id: assetId,
            code: `ASSET-${assetId}`,
            name: `Asset ${assetId}`,
            kind: 'crane',
        },
        job: { id: 99, reference: 'JOB-99', title: 'Port Lift Scope' },
        latitude: 14.5995,
        longitude: 120.9842,
        accuracy_metres: 5,
        speed: 45,
        remarks: null,
        source: 'field_mobile',
        sharing_enabled: true,
        freshness_status: freshness,
        captured_at: '2026-09-07T08:30:00Z',
        received_at: '2026-09-07T08:30:05Z',
        ...overrides,
    };
}

describe('FleetSurface & Modular Fleet Components', () => {
    beforeEach(() => {
        mockPost = vi.fn();
        mockPageUrl = '/operations';
        window.history.replaceState({}, '', '/operations');
    });

    describe('Calm Operate-Mode Interface & Elimination of Bulky KPI Strip', () => {
        it('renders calm Operate-mode header and eliminates the bulky 4-card KPI strip', () => {
            const assets = [
                createAsset(1, 'CRN-001', 'crane', 'available'),
                createAsset(2, 'TRK-002', 'truck', 'available'),
            ];

            render(
                <FleetSurface
                    assets={assets}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );
            // Calm Operate-mode title
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'All assets',
                }),
            ).toBeInTheDocument();

            // VERIFICATION OF TASK 3: No bulky 4-card KPI strip titles
            expect(screen.queryByText('Total Fleet')).not.toBeInTheDocument();
            expect(
                screen.queryByText('Ready to Deploy'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText('Active on Jobs'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText('Maintenance Holds'),
            ).not.toBeInTheDocument();

            // Category filters are grouped behind a compact, labelled menu.
            const categoryFilterTrigger = screen.getByRole('button', {
                name: /filter assets: all assets/i,
            });
            expect(categoryFilterTrigger).toBeInTheDocument();
            fireEvent.click(categoryFilterTrigger);
            const categoryMenu = screen.getByRole('menu', {
                name: 'Fleet asset category and state filters',
            });
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /all assets \(2\)/i,
                }),
            ).toBeInTheDocument();
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /mobile cranes \(1\)/i,
                }),
            ).toBeInTheDocument();
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /transport \(1\)/i,
                }),
            ).toBeInTheDocument();
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /can be dispatched \(2\)/i,
                }),
            ).toBeInTheDocument();
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /holds \/ maintenance \(0\)/i,
                }),
            ).toBeInTheDocument();
        });

        it('hydrates asset filters from the URL and keeps the current filter URL-backed', () => {
            mockPageUrl =
                '/operations?asset_category=mobile_cranes&asset_search=XCMG';
            window.history.replaceState(
                {},
                '',
                '/operations?asset_category=mobile_cranes&asset_search=XCMG',
            );

            render(
                <FleetSurface
                    assets={[createAsset(1, 'MOB-001', 'crane')]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('button', {
                    name: /filter assets: mobile cranes/i,
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByPlaceholderText(/search code, name, model/i),
            ).toHaveValue('XCMG');

            const searchInput = screen.getByPlaceholderText(
                /search code, name, model/i,
            );
            fireEvent.change(searchInput, { target: { value: 'LTM' } });
            expect(
                new URL(window.location.href).searchParams.get('asset_search'),
            ).toBe('LTM');

            fireEvent.click(
                screen.getByRole('button', {
                    name: /filter assets: mobile cranes/i,
                }),
            );
            fireEvent.click(
                screen.getByRole('menuitemradio', {
                    name: /all assets \(1\)/i,
                }),
            );
            expect(
                new URL(window.location.href).searchParams.get(
                    'asset_category',
                ),
            ).toBeNull();
        });

        it('passes the selected asset category through to the synchronized Fleet map', async () => {
            render(
                <FleetSurface
                    assets={[
                        createAsset(1, 'TC-001', 'crane'),
                        createAsset(2, 'MC-002', 'crane'),
                    ]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(
                screen.getByRole('button', {
                    name: /filter assets: all assets/i,
                }),
            );
            fireEvent.click(
                screen.getByRole('menuitemradio', {
                    name: /mobile cranes/i,
                }),
            );

            fireEvent.click(screen.getByRole('button', { name: 'Show map' }));

            expect(
                await screen.findByTestId('live-tracking-map'),
            ).toHaveAttribute('data-category-filter', 'mobile_cranes');
        });

        it('opens fleet history on field DVIRs and returns to an asset', async () => {
            const fetchMock = vi.fn(async () => ({
                ok: true,
                json: async () => ({
                    data: [
                        {
                            id: 9,
                            reference: 'DVIR-000009',
                            type: 'pre_trip',
                            status: 'passed',
                            has_defects: false,
                            critical_defects_count: 0,
                            completed_at: '2026-11-20T08:00:00+08:00',
                            photos: [],
                            asset: {
                                id: 2,
                                code: 'MC-002',
                                name: 'Mobile crane',
                                kind: 'crane',
                                subtype: null,
                            },
                        },
                    ],
                    meta: { total: 1, has_more: false, next: null },
                }),
            }));
            vi.stubGlobal('fetch', fetchMock);

            render(
                <FleetSurface
                    assets={[
                        createAsset(1, 'TC-001', 'crane'),
                        createAsset(2, 'MC-002', 'crane'),
                    ]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(screen.getByRole('button', { name: 'History' }));

            expect(
                await screen.findByRole('list', { name: 'DVIR records' }),
            ).toBeInTheDocument();
            expect(
                new URL(window.location.href).searchParams.get('asset_view'),
            ).toBe('dvir');

            fireEvent.click(
                screen.getByRole('button', { name: 'Open MC-002 details' }),
            );

            expect(
                screen.queryByRole('list', { name: 'DVIR records' }),
            ).not.toBeInTheDocument();
            expect(
                new URL(window.location.href).searchParams.get('asset_view'),
            ).toBeNull();

            vi.unstubAllGlobals();
        });

        it('distinguishes tower cranes, mobile cranes, and heavy equipment', () => {
            const assets = [
                createAsset(1, 'TWR-001', 'tower_crane', 'available', {
                    subtype: 'Luffing Tower Crane',
                }),
                createAsset(2, 'MOB-001', 'crane', 'available', {
                    subtype: 'Truck Crane',
                }),
                createAsset(3, 'HEQ-001', 'equipment', 'available', {
                    subtype: 'Wheel Loader',
                }),
            ];

            render(
                <FleetSurface
                    assets={assets}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(
                screen.getByRole('button', {
                    name: /filter assets: all assets/i,
                }),
            );

            const categoryMenu = screen.getByRole('menu', {
                name: 'Fleet asset category and state filters',
            });
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /tower cranes \(1\)/i,
                }),
            ).toBeInTheDocument();
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /mobile cranes \(1\)/i,
                }),
            ).toBeInTheDocument();
            expect(
                within(categoryMenu).getByRole('menuitemradio', {
                    name: /heavy equipment \(1\)/i,
                }),
            ).toBeInTheDocument();
        });

        it('keeps the selected asset when switching to the map and back', async () => {
            const assets = [
                createAsset(1, 'CRN-001', 'crane'),
                createAsset(2, 'TRK-002', 'truck'),
            ];
            const locations = [
                createLocation(1, 'fresh'),
                createLocation(2, 'fresh'),
            ];

            render(
                <FleetSurface
                    assets={assets}
                    locations={locations}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(screen.getByText('TRK-002'));
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset TRK-002',
                }),
            ).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Show map' }));

            // asset 2 -> location id 502
            expect(
                await screen.findByTestId('live-tracking-map'),
            ).toHaveAttribute('data-selected-location-id', '502');

            fireEvent.click(
                screen.getByRole('button', { name: 'Open TRK-002 details' }),
            );

            expect(screen.queryByTestId('live-tracking-map')).toBeNull();
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset TRK-002',
                }),
            ).toBeInTheDocument();
        });

        it('explains when an available asset still needs an inspection before dispatch', () => {
            const asset = createAsset(1, 'TRK-201', 'truck', 'available', {
                is_dispatchable: false,
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [
                        {
                            code: 'inspection',
                            label: 'Workshop inspection required before activation',
                            detail: 'A completed passing workshop inspection is required.',
                            reason: 'workshop inspection required',
                        },
                    ],
                },
                inspections: [],
                latest_dvir: null,
            });

            render(
                <FleetSurface
                    assets={[asset]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getAllByText(
                    "Can't be dispatched: workshop inspection required",
                ),
            ).toHaveLength(2);
            expect(
                within(
                    screen.getByRole('list', { name: 'Fleet assets' }),
                ).queryByText('Available'),
            ).not.toBeInTheDocument();
            expect(
                screen.getByText('Held by the blockers below'),
            ).toBeInTheDocument();
        });
    });

    describe('Stable Selection Across Registry Filters', () => {
        it('keeps the selected detail asset stable when a registry filter excludes it', () => {
            const assets = [
                createAsset(1, 'CRN-001', 'crane', 'available'),
                createAsset(2, 'TRK-002', 'truck', 'available'),
            ];

            render(
                <FleetSurface
                    assets={assets}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // Initially CRN-001 is selected
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();

            // Filter to "Transport" (excludes CRN-001)
            fireEvent.click(
                screen.getByRole('button', {
                    name: /filter assets: all assets/i,
                }),
            );
            fireEvent.click(
                screen.getByRole('menuitemradio', {
                    name: /transport \(1\)/i,
                }),
            );

            // The detail pane remains anchored to the selected asset while the
            // registry list narrows.
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();

            // The filtered registry still displays TRK-002.
            expect(
                within(
                    screen.getByRole('list', { name: 'Fleet assets' }),
                ).getByText('TRK-002'),
            ).toBeInTheDocument();
        });

        it('clears detail pane to EmptyState when search excludes all records', () => {
            const assets = [
                createAsset(1, 'CRN-001', 'crane'),
                createAsset(2, 'TRK-002', 'truck'),
            ];

            render(
                <FleetSurface
                    assets={assets}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            const searchInput = screen.getByPlaceholderText(
                /search code, name, model/i,
            );
            fireEvent.change(searchInput, {
                target: { value: 'nonexistent-unit-xyz' },
            });

            // Queue shows empty state with Clear filters action
            expect(screen.getByText(/No units match/i)).toBeInTheDocument();

            // Detail pane keeps the selected asset rather than silently
            // switching to another record.
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();

            // Clicking Clear search restores view
            const clearBtn = screen.getByRole('button', {
                name: /clear search/i,
            });
            fireEvent.click(clearBtn);

            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();
        });
    });

    describe('Truthful GPS Freshness & Telemetry Truth', () => {
        it('separates operational status from truthful location freshness', () => {
            const assets = [
                createAsset(1, 'CRN-001', 'crane'),
                createAsset(2, 'TRK-002', 'truck'),
                createAsset(3, 'TRK-003', 'truck'),
                createAsset(4, 'TRK-004', 'truck'),
                createAsset(5, 'TRK-005', 'truck', 'available', {
                    location: null,
                }),
            ];

            const locations = [
                createLocation(1, 'fresh', { speed: 30 }),
                createLocation(2, 'delayed'),
                createLocation(3, 'stale'),
                createLocation(4, 'offline'),
            ];

            render(
                <FleetSurface
                    assets={assets}
                    locations={locations}
                    capabilities={createCapabilities()}
                />,
            );

            // Fresh positions are distinct from retained/non-current positions;
            // stale data is never presented as live GPS.
            expect(
                screen.getByText(/Fresh location \(30 km\/h\)/i),
            ).toBeInTheDocument();
            expect(
                screen.getAllByText('Last known location').length,
            ).toBeGreaterThanOrEqual(3);
            expect(
                screen.queryByText(/GPS Live|GPS Delayed|Telemetry Offline/i),
            ).not.toBeInTheDocument();

            // Asset 5 with null coordinates: "Location not recorded" (never "Base Yard")
            expect(
                screen.getByText('Location not recorded'),
            ).toBeInTheDocument();
        });

        it('displays "Speed not recorded" when speed is null and does not fabricate units for capacity', () => {
            const assetWithNullUnit = createAsset(
                1,
                'CRN-001',
                'crane',
                'available',
                {
                    rated_capacity: 55,
                    capacity_unit: null,
                },
            );

            const locationWithNullSpeed = createLocation(1, 'fresh', {
                speed: null,
            });

            render(
                <FleetDetailPane
                    asset={assetWithNullUnit}
                    assetLocation={locationWithNullSpeed}
                    capabilities={createCapabilities()}
                />,
            );

            // Rated capacity renders "55" without fabricated "MT" or "Tons"
            const capacityDt = screen.getByText(/rated capacity/i);
            const capacityDd = capacityDt.nextElementSibling;
            expect(capacityDd?.textContent?.trim()).toBe('55');

            // Detail pane eliminates the individual telemetry tab
            expect(
                screen.queryByRole('tab', { name: /live telemetry/i }),
            ).not.toBeInTheDocument();

            // Renders FleetTelemetrySection directly to verify speed display truth
            render(
                <FleetTelemetrySection
                    asset={assetWithNullUnit}
                    location={locationWithNullSpeed}
                />,
            );
            expect(screen.getByText('Speed not recorded')).toBeInTheDocument();
        });

        it('renders grouped specifications and clickable source references without raw metadata rows', () => {
            const asset = createAsset(1, 'HEQ-856H', 'equipment', 'available', {
                subtype: 'Wheel Loader',
                specifications: {
                    capacity_note: 'Verify the applicable load chart.',
                    data_scope: 'manufacturer_specification_reference',
                    source_url: 'https://www.liugong.com/en/product/856h/',
                    source_reviewed_on: '2026-09-24',
                    alibaton_reference_url: 'https://alibaton.com.ph/products/',
                    availability_note: 'Reference row only.',
                    capacity_type: 'rated_load',
                    standard_bucket_capacity_m3: 3.5,
                    bucket_capacity_range_m3: '2.7-5.6',
                },
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('heading', {
                    name: 'Specifications & references',
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByText('Capacity & performance'),
            ).toBeInTheDocument();
            expect(
                screen.getByText('Standard bucket capacity'),
            ).toBeInTheDocument();
            expect(screen.getByText('3.5 m³')).toBeInTheDocument();
            expect(screen.queryByText('data scope')).not.toBeInTheDocument();
            expect(
                screen.queryByText('https://www.liugong.com/en/product/856h/'),
            ).not.toBeInTheDocument();

            const sourceLink = screen.getByRole('link', {
                name: /manufacturer specification/i,
            });
            expect(sourceLink).toHaveAttribute(
                'href',
                'https://www.liugong.com/en/product/856h/',
            );
            expect(sourceLink).toHaveAttribute('target', '_blank');
            expect(sourceLink).toHaveAttribute('rel', 'noreferrer');
        });

        it('renders the Current operation empty states and both inspection summaries', () => {
            const asset = createAsset(1, 'CRN-001', 'crane', 'available', {
                latest_dvir: {
                    id: 21,
                    type: 'pre_trip',
                    status: 'passed',
                    has_defects: false,
                    critical_defects_count: 0,
                    completed_at: '2026-09-07T07:00:00Z',
                    inspector_name: 'Mobile operator',
                    photos: [],
                },
                inspections: [
                    {
                        id: 22,
                        type: 'safety',
                        result: 'conditional',
                        checklist: {},
                        findings: 'Monitor hydraulic pressure',
                        completed_at: '2026-09-07T08:00:00Z',
                    },
                ],
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('heading', { name: 'Current operation' }),
            ).toBeInTheDocument();
            expect(
                screen.queryByText('Operational snapshot'),
            ).not.toBeInTheDocument();
            expect(screen.getByText('No active operator')).toBeInTheDocument();
            expect(screen.getByText('No active duty')).toBeInTheDocument();
            const overviewPanel = screen.getByRole('tabpanel');
            expect(
                within(overviewPanel).getByText('Passed'),
            ).toBeInTheDocument();
            expect(
                within(overviewPanel).getByText('Conditional'),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: /view inspections/i }),
            );
            expect(
                screen.getByRole('tab', { name: /inspections/i }),
            ).toHaveAttribute('aria-selected', 'true');
        });
    });

    describe('Prominent Safety Lockout Alerts & Lockdown Enforcement', () => {
        it('renders prominent safety lockout alert banner when equipment is locked out', () => {
            const lockedAsset = createAsset(
                1,
                'CRN-001',
                'crane',
                'maintenance',
                {
                    blocking_work_orders_count: 1,
                    lockout: {
                        is_locked_out: true,
                        lockout_reason:
                            'Hydraulic boom cylinder leak detected in DVIR',
                        locked_at: '2026-09-07T06:00:00Z',
                        critical_defects_count: 1,
                        can_override: false,
                    },
                    maintenance_work_orders: [
                        {
                            id: 101,
                            defect: 'Hydraulic boom cylinder leak',
                            status: 'open',
                            dispatch_blocking: true,
                            scheduled_at: null,
                            next_due_at: null,
                            remarks: 'Safety hold',
                            work_performed: [],
                            parts: [],
                            released_at: null,
                        },
                    ],
                },
            );

            render(
                <FleetSurface
                    assets={[lockedAsset]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // In queue: blocker visible
            expect(
                screen.getAllByText(
                    "Can't be dispatched: 1 blocking work order",
                ),
            ).toHaveLength(2);

            // Lockout reason visible in both queue row badge and detail pane banner
            const lockoutReasons = screen.getAllByText(
                'Hydraulic boom cylinder leak detected in DVIR',
            );
            expect(lockoutReasons.length).toBe(2);

            // In detail pane: Safety Lockout Active banner
            expect(
                screen.getByText('Dispatch safety lockout active'),
            ).toBeInTheDocument();
            expect(
                screen.queryByText(/Safety hold.*Non-dispatchable/),
            ).not.toBeInTheDocument();
        });

        it('hides redundant break-glass Safety lockdown action when an asset is already locked out', () => {
            const lockedAsset = createAsset(
                2,
                'DEF-CRN-2501',
                'crane',
                'maintenance',
                {
                    blocking_work_orders_count: 1,
                    lockout: {
                        is_locked_out: true,
                        lockout_reason: 'Boom cylinder leak detected in DVIR',
                        locked_at: '2026-09-07T06:00:00Z',
                        critical_defects_count: 1,
                        can_override: false,
                    },
                },
            );

            render(
                <FleetDetailPane
                    asset={lockedAsset}
                    capabilities={createCapabilities({
                        safety_lockdown_asset: true,
                        maintain_asset: false,
                    })}
                />,
            );

            expect(
                screen.queryByRole('button', { name: 'More asset actions' }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('menuitem', { name: 'Safety lockdown…' }),
            ).not.toBeInTheDocument();
        });

        it('opens safety lockdown break-glass dialog from More menu and enforces reason and asset code', () => {
            vi.mocked(router.post).mockClear();
            const asset = createAsset(1, 'CRN-001', 'crane', 'available');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({
                        safety_lockdown_asset: true,
                    })}
                />,
            );

            // Open More asset actions menu and select Safety lockdown…
            fireEvent.click(
                screen.getByRole('button', { name: 'More asset actions' }),
            );
            fireEvent.click(
                screen.getByRole('menuitem', { name: 'Safety lockdown…' }),
            );

            // The Class C break-glass dialog names the asset and focuses the safe action.
            const dialog = screen.getByRole('dialog', {
                name: 'Lock down CRN-001?',
            });
            expect(
                within(dialog).getByRole('button', {
                    name: 'Keep asset in service',
                }),
            ).toHaveFocus();
            expect(dialog).toHaveTextContent(
                'CRN-001 is taken off every dispatch it is on now.',
            );
            expect(dialog).toHaveTextContent('Its status becomes Unavailable');

            const enforceBtn = within(dialog).getByRole('button', {
                name: 'Lock down CRN-001',
            });
            const textarea =
                within(dialog).getByLabelText(/reason \(required\)/i);
            const codeInput = within(dialog).getByLabelText(
                /type crn-001 to confirm/i,
            );

            // The confirm stays locked until the code is typed; a short
            // reason then still fails validation without posting.
            fireEvent.change(textarea, { target: { value: 'leak' } });
            expect(enforceBtn).toHaveAttribute('aria-disabled', 'true');
            fireEvent.change(codeInput, { target: { value: 'crn-001' } });
            fireEvent.click(enforceBtn);
            expect(
                within(dialog)
                    .getAllByRole('alert')
                    .map((el) => el.textContent)
                    .join(' '),
            ).toMatch(/at least 6 characters/i);
            expect(vi.mocked(router.post)).not.toHaveBeenCalled();

            fireEvent.change(textarea, {
                target: { value: 'Critical hairline crack in outrigger weld' },
            });
            fireEvent.change(codeInput, { target: { value: 'crn-001' } });
            fireEvent.click(enforceBtn);

            expect(vi.mocked(router.post)).toHaveBeenCalledWith(
                '/operations/admin/assets/1/safety-lockdown',
                { reason: 'Critical hairline crack in outrigger weld' },
                expect.objectContaining({ preserveScroll: true }),
            );
        });
    });

    describe('Map Resiliency & Error Boundary', () => {
        it('keeps the synchronized location list actionable when the map fails', () => {
            const onSelectedLocationChange = vi.fn();

            render(
                <FleetMapFailureFallback
                    locations={[createLocation(1, 'stale')]}
                    selectedLocationId={null}
                    onSelectedLocationChange={onSelectedLocationChange}
                    onRetry={vi.fn()}
                    compact
                />,
            );

            expect(screen.getByRole('alert')).toHaveTextContent(
                'Map unavailable',
            );
            const locationList = screen.getByRole('complementary', {
                name: 'Synchronized mapped location list',
            });
            expect(
                within(locationList).getByRole('heading', {
                    name: 'Asset locations',
                }),
            ).toBeInTheDocument();
            expect(
                within(locationList).getByText(/Last known location/),
            ).toBeInTheDocument();

            fireEvent.click(
                within(locationList).getByRole('button', {
                    name: /asset-1/i,
                }),
            );
            expect(onSelectedLocationChange).toHaveBeenCalledWith(501);
        });

        it('catches map rendering failure without crashing the surrounding interface', () => {
            // A faulty map component that throws an error
            const FaultyMap = () => {
                throw new Error('Tile load failure / WebGL context lost');
            };

            const consoleErrorSpy = vi
                .spyOn(console, 'error')
                .mockImplementation(() => {});

            render(
                <div>
                    <div data-testid="external-header">Operations Header</div>
                    <MapErrorBoundary
                        fallbackTitle="Map Error Caught"
                        fallbackMessage="Map crashed but workspace remains safe."
                    >
                        <FaultyMap />
                    </MapErrorBoundary>
                    <div data-testid="external-queue">
                        Asset Queue Remains Alive
                    </div>
                </div>,
            );

            // Error Boundary caught the error and rendered fallback
            expect(screen.getByRole('alert')).toBeInTheDocument();
            expect(screen.getByText('Map Error Caught')).toBeInTheDocument();
            expect(
                screen.getByText('Map crashed but workspace remains safe.'),
            ).toBeInTheDocument();

            // Surrounding UI elements remain mounted and interactive
            expect(screen.getByTestId('external-header')).toBeInTheDocument();
            expect(screen.getByTestId('external-queue')).toBeInTheDocument();

            consoleErrorSpy.mockRestore();
        });

        it('supports retry via onReset callback', () => {
            const onResetMock = vi.fn();
            const onCollapseMock = vi.fn();
            let shouldThrow = true;
            const FlakyMap = () => {
                if (shouldThrow) {
                    throw new Error('Temporary tile timeout');
                }

                return <div>Map Recovered</div>;
            };

            const consoleErrorSpy = vi
                .spyOn(console, 'error')
                .mockImplementation(() => {});

            render(
                <MapErrorBoundary
                    onReset={onResetMock}
                    onCollapse={onCollapseMock}
                >
                    <FlakyMap />
                </MapErrorBoundary>,
            );

            expect(
                screen.getByText('Live map unavailable'),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: /collapse fleet map/i }),
            );
            expect(onCollapseMock).toHaveBeenCalledTimes(1);

            shouldThrow = false;
            const retryBtn = screen.getByRole('button', {
                name: /retry loading map/i,
            });
            fireEvent.click(retryBtn);

            expect(onResetMock).toHaveBeenCalledTimes(1);
            expect(screen.getByText('Map Recovered')).toBeInTheDocument();

            consoleErrorSpy.mockRestore();
        });
    });

    describe('Inspections, Maintenance & Status Transitions in Detail Pane', () => {
        it('supports arrow-key selection across detail tabs', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            const overviewTab = screen.getByRole('tab', {
                name: /overview & specs/i,
            });
            const statusTab = screen.getByRole('tab', {
                name: /readiness & status/i,
            });

            overviewTab.focus();
            fireEvent.keyDown(overviewTab, { key: 'ArrowRight' });

            expect(statusTab).toHaveAttribute('aria-selected', 'true');
            expect(document.activeElement).toBe(statusTab);

            fireEvent.keyDown(statusTab, { key: 'End' });

            expect(
                screen.getByRole('tab', { name: /trip history/i }),
            ).toHaveAttribute('aria-selected', 'true');
        });

        it('ends arrow-key selection on DVIR when tracking trips is not permitted', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ view_tracking: false })}
                />,
            );

            const statusTab = screen.getByRole('tab', {
                name: /readiness & status/i,
            });

            statusTab.focus();
            fireEvent.keyDown(statusTab, { key: 'End' });

            expect(screen.getByRole('tab', { name: /dvir/i })).toHaveAttribute(
                'aria-selected',
                'true',
            );
            expect(
                screen.queryByRole('tab', { name: /trip history/i }),
            ).not.toBeInTheDocument();
        });

        it('keeps unfinished inspection form data while reviewing another tab', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ inspect_asset: true })}
                />,
            );

            fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));
            fireEvent.click(
                screen.getByRole('button', {
                    name: /record workshop inspection/i,
                }),
            );

            const findings = screen.getByLabelText(/findings \/ remarks/i);
            fireEvent.change(findings, {
                target: { value: 'Keep this draft while checking status.' },
            });

            expect(
                screen.getByRole('dialog', {
                    name: /record workshop inspection/i,
                }),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', {
                    name: /close inspection dialog/i,
                }),
            );

            fireEvent.click(
                screen.getByRole('tab', { name: /overview & specs/i }),
            );
            fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));

            fireEvent.click(
                screen.getByRole('button', {
                    name: /record workshop inspection/i,
                }),
            );

            expect(screen.getByLabelText(/findings \/ remarks/i)).toHaveValue(
                'Keep this draft while checking status.',
            );
        });

        it('requires an explicit inspection type and result before submission', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ inspect_asset: true })}
                />,
            );

            fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));
            fireEvent.click(
                screen.getByRole('button', {
                    name: /record workshop inspection/i,
                }),
            );

            expect(screen.getByLabelText('Inspection type')).toHaveValue('');
            expect(screen.getByLabelText(/result \*/i)).toHaveValue('');
            expect(
                screen.getByRole('button', {
                    name: /save inspection record/i,
                }),
            ).toBeDisabled();
            expect(mockPost).not.toHaveBeenCalled();
        });

        it('explains the backend-provided reason when an asset is not dispatchable', () => {
            const asset = createAsset(1, 'CRN-001', 'crane', 'available', {
                is_dispatchable: false,
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [
                        {
                            code: 'maintenance',
                            label: 'Dispatch-blocking maintenance is open',
                            detail: '1 open maintenance order(s) block dispatch.',
                        },
                    ],
                },
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(
                screen.getByRole('tab', { name: /readiness & status/i }),
            );

            expect(
                screen.getByText('Held by the blockers below'),
            ).toBeInTheDocument();
            expect(
                screen.getAllByText(
                    "Can't be dispatched: Dispatch-blocking maintenance is open",
                ).length,
            ).toBeGreaterThan(0);
            expect(
                screen.getAllByText(
                    '1 open maintenance order(s) block dispatch.',
                ).length,
            ).toBeGreaterThan(0);
        });

        it('allows recording a new safety inspection', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ inspect_asset: true })}
                />,
            );

            // Switch to Inspections tab
            const inspectionsTab = screen.getByRole('tab', {
                name: /inspections/i,
            });
            fireEvent.click(inspectionsTab);

            expect(
                screen.getByText('No inspections recorded for this asset yet.'),
            ).toBeInTheDocument();

            // Click Record workshop inspection
            const openFormBtn = screen.getByRole('button', {
                name: /record workshop inspection/i,
            });
            fireEvent.click(openFormBtn);

            expect(
                screen.getByRole('dialog', {
                    name: /record workshop inspection/i,
                }),
            ).toBeInTheDocument();

            expect(
                screen.getByText('Workshop / Post-Repair Verification'),
            ).toBeInTheDocument();

            expect(
                screen.queryByRole('option', { name: 'Pre-operation' }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('option', { name: 'Post-operation' }),
            ).not.toBeInTheDocument();
            fireEvent.change(screen.getByLabelText('Inspection type'), {
                target: { value: 'post_repair' },
            });
            expect(screen.getByLabelText('Inspection type')).toHaveValue(
                'post_repair',
            );
            fireEvent.change(screen.getByLabelText(/result \*/i), {
                target: { value: 'passed' },
            });

            const remarksInput = screen.getByLabelText(/findings \/ remarks/i);
            fireEvent.change(remarksInput, {
                target: { value: 'Brake pads worn to 20%' },
            });

            const submitBtn = screen.getByRole('button', {
                name: /save inspection record/i,
            });
            fireEvent.click(submitBtn);

            expect(mockPost).toHaveBeenCalledWith(
                '/operations/assets/1/inspections',
                expect.any(Object),
            );
        });

        it('separates workshop inspections from the dedicated DVIR tab when field DVIR history is empty', () => {
            const asset = createAsset(1, 'CRN-001', 'crane', 'available', {
                inspections: [
                    {
                        id: 12,
                        type: 'safety',
                        result: 'passed',
                        checklist: { brakes: true },
                        findings: 'Quarterly safety sign-off',
                        completed_at: '2026-09-05T10:00:00Z',
                    },
                ],
                inspections_count: 1,
                dvir_inspections_count: 0,
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));

            expect(
                screen.queryByRole('tab', { name: /field dvirs/i }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('tab', { name: /workshop checks/i }),
            ).not.toBeInTheDocument();
            expect(
                screen.getByText('Quarterly safety sign-off'),
            ).toBeInTheDocument();

            const dvirTab = screen.getByRole('tab', { name: /dvir/i });
            fireEvent.click(dvirTab);

            expect(dvirTab).toHaveAttribute('aria-selected', 'true');
            expect(
                screen.getByText(
                    'No field DVIR reports have been accepted for this asset yet.',
                ),
            ).toBeInTheDocument();

            const filterGroup = screen.getByRole('group', {
                name: 'Filter field DVIR history',
            });
            expect(
                within(filterGroup).getByRole('button', { name: 'All' }),
            ).toHaveAttribute('aria-pressed', 'true');
            expect(
                within(filterGroup).getByRole('button', {
                    name: 'Needs attention',
                }),
            ).toBeInTheDocument();
            expect(
                within(filterGroup).getByRole('button', { name: 'Pre-trip' }),
            ).toBeInTheDocument();
            expect(
                within(filterGroup).getByRole('button', { name: 'Post-trip' }),
            ).toBeInTheDocument();
        });

        it('renders pre-trip and post-trip DVIR compliance log on the DVIR tab and opens photo viewer from row', () => {
            const asset: AssetViewModel = {
                ...createAsset(1, 'CRN-001', 'crane'),
                dvir_inspections: [
                    {
                        id: 101,
                        reference: 'DVIR-000101',
                        type: 'post_trip',
                        status: 'defect_flagged',
                        has_defects: true,
                        critical_defects_count: 0,
                        completed_at: '2026-09-07T09:30:00Z',
                        inspector_name: 'Carlos Operator',
                        starting_odometer_km: 45100,
                        ending_odometer_km: 45350,
                        engine_hours: 1208.5,
                        remarks: 'Air brake line hiss noticed',
                        photos: [
                            {
                                id: 501,
                                angle: 'front',
                                url: 'https://cdn.example.com/front.jpg',
                                file_name: 'front.jpg',
                            },
                        ],
                        defects: [
                            {
                                id: 1,
                                category: 'Brakes',
                                label: 'Air Lines',
                                status: 'attention',
                                notes: 'Slight hiss',
                            },
                        ],
                    },
                    {
                        id: 100,
                        reference: 'DVIR-000100',
                        type: 'pre_trip',
                        status: 'passed',
                        has_defects: false,
                        critical_defects_count: 0,
                        completed_at: '2026-09-07T06:00:00Z',
                        inspector_name: 'Carlos Operator',
                        starting_odometer_km: 45100,
                        engine_hours: 1200.0,
                        photos: [],
                    },
                ],
                inspections: [
                    {
                        id: 1,
                        type: 'safety',
                        result: 'passed',
                        checklist: { brakes: true },
                        findings: 'Quarterly safety sign-off',
                        completed_at: '2026-09-05T10:00:00Z',
                    },
                ],
                inspections_count: 1,
                dvir_inspections_count: 2,
            };

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ inspect_asset: true })}
                />,
            );

            // Tab badges keep workshop inspections (1) and field DVIRs (2) separate
            const inspectionsTab = screen.getByRole('tab', {
                name: /inspections/i,
            });
            const dvirTab = screen.getByRole('tab', {
                name: /dvir/i,
            });
            expect(inspectionsTab).toHaveTextContent('1');
            expect(dvirTab).toHaveTextContent('2');

            // Inspections tab shows workshop checks without duplicating DVIR rows
            fireEvent.click(inspectionsTab);
            const inspectionsPanel = screen.getByRole('tabpanel');
            expect(
                within(inspectionsPanel).getByText('Quarterly safety sign-off'),
            ).toBeInTheDocument();
            expect(
                within(inspectionsPanel).queryByText('DVIR-000101'),
            ).not.toBeInTheDocument();

            // Switch to dedicated DVIR tab
            fireEvent.click(dvirTab);
            const dvirPanel = screen.getByRole('tabpanel');

            // Assert DVIR pre-trip and post-trip entries are rendered
            expect(
                within(dvirPanel).getByText('DVIR-000101'),
            ).toBeInTheDocument();
            expect(
                within(dvirPanel).getByText('DVIR-000100'),
            ).toBeInTheDocument();
            expect(
                within(dvirPanel).getAllByText(/post-trip/i).length,
            ).toBeGreaterThan(0);
            expect(
                within(dvirPanel).getAllByText(/pre-trip/i).length,
            ).toBeGreaterThan(0);
            fireEvent.click(
                within(dvirPanel).getByRole('button', { name: /DVIR-000101/i }),
            );
            expect(
                within(dvirPanel).getAllByText('Carlos Operator').length,
            ).toBeGreaterThan(0);
            expect(
                within(dvirPanel).getByText(/45,100 km → 45,350 km/),
            ).toBeInTheDocument();
            expect(
                within(dvirPanel).getByText(/1208.5 hrs/),
            ).toBeInTheDocument();
            expect(
                within(dvirPanel).getByText(/air brake line hiss noticed/i),
            ).toBeInTheDocument();
            expect(
                within(dvirPanel).getByText(/Brakes: Air Lines/),
            ).toBeInTheDocument();

            // Click Walkaround Photos on the DVIR entry
            const photosBtn = within(dvirPanel).getByRole('button', {
                name: /walkaround photos \(1\)/i,
            });
            fireEvent.click(photosBtn);

            // Opens DvirWalkaroundModal with DVIR-000101 details
            expect(
                screen.getByText('DVIR Walkaround Inspection'),
            ).toBeInTheDocument();
            expect(
                screen.getAllByText('DVIR-000101').length,
            ).toBeGreaterThanOrEqual(2);
        });

        it('uses authoritative backend totals instead of loaded detail rows for tab counts', () => {
            const asset = createAsset(1, 'CRN-001', 'crane', 'available', {
                inspections_count: 12,
                dvir_inspections_count: 16,
                maintenance_work_orders_count: 14,
                documents_count: 7,
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('tab', { name: /inspections/i }),
            ).toHaveTextContent('12');
            expect(
                screen.getByRole('tab', { name: /work orders/i }),
            ).toHaveTextContent('14');
            expect(
                screen.getByRole('tab', { name: /permits & compliance/i }),
            ).toHaveTextContent('7');
            expect(
                screen.getByRole('tab', { name: /dvir/i }),
            ).toHaveTextContent('16');

            fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));
            expect(screen.getByText('12 total records')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('tab', { name: /dvir/i }));
            expect(screen.getByText('16 total records')).toBeInTheDocument();
        });

        it('routes Overview Field DVIR jump and DVIR blocker warning to the DVIR tab and filters/paginates DVIR history', async () => {
            const fetchMock = vi.fn(async (url: string) => ({
                ok: true,
                json: async () => ({
                    data: url.includes('before_id=101')
                        ? [
                              {
                                  id: 99,
                                  reference: 'DVIR-000099',
                                  type: 'pre_trip',
                                  status: 'passed',
                                  has_defects: false,
                                  critical_defects_count: 0,
                                  completed_at: '2026-09-06T06:00:00Z',
                                  inspector_name: 'Older Driver',
                                  photos: [],
                              },
                          ]
                        : [
                              {
                                  id: 101,
                                  reference: 'DVIR-000101',
                                  type: 'post_trip',
                                  status: 'defect_flagged',
                                  has_defects: true,
                                  critical_defects_count: 0,
                                  completed_at: '2026-09-07T09:30:00Z',
                                  inspector_name: 'Carlos Operator',
                                  photos: [],
                              },
                          ],
                    meta: {
                        total: 2,
                        has_more: !url.includes('before_id=101'),
                        next: url.includes('before_id=101')
                            ? null
                            : {
                                  before_id: 101,
                                  before_completed_at: '2026-09-07T09:30:00Z',
                              },
                    },
                }),
            }));
            vi.stubGlobal('fetch', fetchMock);

            const asset = createAsset(1, 'CRN-001', 'crane', 'available', {
                latest_dvir: {
                    id: 101,
                    type: 'post_trip',
                    status: 'defect_flagged',
                    has_defects: true,
                    critical_defects_count: 0,
                    completed_at: '2026-09-07T09:30:00Z',
                    inspector_name: 'Carlos Operator',
                    photos: [],
                },
                dvir_inspections: [
                    {
                        id: 101,
                        reference: 'DVIR-000101',
                        type: 'post_trip',
                        status: 'defect_flagged',
                        has_defects: true,
                        critical_defects_count: 0,
                        completed_at: '2026-09-07T09:30:00Z',
                        inspector_name: 'Carlos Operator',
                        photos: [],
                    },
                ],
                dvir_inspections_count: 2,
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );

            // Overview card jump routes to DVIR tab
            fireEvent.click(
                screen.getByRole('button', { name: /view dvir →/i }),
            );
            expect(screen.getByRole('tab', { name: /dvir/i })).toHaveAttribute(
                'aria-selected',
                'true',
            );

            // Return to Overview, then click blocker strip DVIR warning action
            fireEvent.click(
                screen.getByRole('tab', { name: /overview & specs/i }),
            );
            fireEvent.click(screen.getByRole('button', { name: 'View DVIR' }));
            expect(screen.getByRole('tab', { name: /dvir/i })).toHaveAttribute(
                'aria-selected',
                'true',
            );

            // Filter chip triggers DVIR history endpoint with filter=needs_attention
            const needsAttentionChip = screen.getByRole('button', {
                name: 'Needs attention',
            });
            fireEvent.click(needsAttentionChip);
            expect(needsAttentionChip).toHaveAttribute('aria-pressed', 'true');

            await waitFor(() => {
                expect(fetchMock).toHaveBeenCalledWith(
                    '/operations/assets/1/dvir-history?limit=15&filter=needs_attention',
                    expect.any(Object),
                );
            });

            // Cursor load older records appends DVIR-000099
            fireEvent.click(
                await screen.findByRole('button', {
                    name: /load older records/i,
                }),
            );
            await waitFor(() => {
                expect(screen.getByText('DVIR-000099')).toBeInTheDocument();
            });

            // Standalone FleetDvirSection also owns DvirWalkaroundModal
            render(<FleetDvirSection asset={asset} />);
            const standaloneButtons = screen.getAllByRole('button', {
                name: /DVIR-000101/i,
            });
            fireEvent.click(standaloneButtons[standaloneButtons.length - 1]);
            const detailButtons = screen.getAllByRole('button', {
                name: /view inspection details/i,
            });
            fireEvent.click(detailButtons[detailButtons.length - 1]);
            expect(
                screen.getByText('DVIR Walkaround Inspection'),
            ).toBeInTheDocument();

            vi.unstubAllGlobals();
        });

        it('allows opening a maintenance work order', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ maintain_asset: true })}
                />,
            );

            // Switch to Work Orders tab
            const workOrdersTab = screen.getByRole('tab', {
                name: /work orders/i,
            });
            fireEvent.click(workOrdersTab);

            expect(
                screen.getByText(
                    'No maintenance work orders recorded for this asset.',
                ),
            ).toBeInTheDocument();

            // Click Open maintenance work order
            const openOrderBtn = screen.getByRole('button', {
                name: /open maintenance work order/i,
            });
            fireEvent.click(openOrderBtn);

            const dialog = screen.getByRole('dialog', {
                name: /open maintenance work order/i,
            });
            expect(
                within(dialog).getByText('Describe the maintenance issue'),
            ).toBeInTheDocument();

            const defectInput =
                within(dialog).getByLabelText(/defect description/i);
            fireEvent.change(defectInput, {
                target: { value: 'Hydraulic oil leakage' },
            });

            const createBtn = within(dialog).getByRole('button', {
                name: /create work order/i,
            });
            fireEvent.click(createBtn);

            expect(mockPost).toHaveBeenCalledWith(
                '/operations/assets/1/maintenance',
                expect.any(Object),
            );
        });

        it('keeps an unfinished maintenance work-order draft when the dialog is closed', async () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({ maintain_asset: true })}
                />,
            );

            fireEvent.click(screen.getByRole('tab', { name: /work orders/i }));
            fireEvent.click(
                screen.getByRole('button', {
                    name: /open maintenance work order/i,
                }),
            );

            const dialog = screen.getByRole('dialog', {
                name: /open maintenance work order/i,
            });
            fireEvent.change(
                within(dialog).getByLabelText(/defect description/i),
                { target: { value: 'Hydraulic oil leakage' } },
            );
            fireEvent.click(
                within(dialog).getByRole('button', {
                    name: /close work order dialog/i,
                }),
            );

            await waitFor(() =>
                expect(
                    screen.queryByRole('dialog', {
                        name: /open maintenance work order/i,
                    }),
                ).not.toBeInTheDocument(),
            );

            fireEvent.click(
                screen.getByRole('button', {
                    name: /open maintenance work order/i,
                }),
            );

            expect(
                within(
                    screen.getByRole('dialog', {
                        name: /open maintenance work order/i,
                    }),
                ).getByLabelText(/defect description/i),
            ).toHaveValue('Hydraulic oil leakage');
        });

        it('opens F06 Change status modal with safe Cancel autofocus and validates required reason on submit', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({
                        update_asset_status: true,
                    })}
                />,
            );

            // Switch to Readiness & Status tab
            const statusTab = screen.getByRole('tab', {
                name: /readiness & status/i,
            });
            fireEvent.click(statusTab);

            expect(screen.getByText(/transitioning to/i)).toBeInTheDocument();

            // Inline form inputs are not exposed directly before opening modal
            expect(
                screen.queryByLabelText(/new status/i),
            ).not.toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: 'Change status…' }),
            );

            const dialog = screen.getByRole('dialog', {
                name: 'Change status',
            });
            expect(dialog).toBeInTheDocument();
            expect(
                within(dialog).getByText('CRN-001 · now Available'),
            ).toBeInTheDocument();
            expect(
                within(dialog).getByText('Saved in the audit trail'),
            ).toBeInTheDocument();

            const cancelButton = within(dialog).getByRole('button', {
                name: 'Cancel',
            });
            expect(cancelButton).toHaveAttribute('data-autofocus', '');
            expect(document.activeElement).toBe(cancelButton);

            const submitButton = within(dialog).getByRole('button', {
                name: 'Change status',
            });
            expect(submitButton).toBeEnabled();

            // Submit without reason shows inline alert and focuses reason textarea
            fireEvent.click(submitButton);
            expect(mockPost).not.toHaveBeenCalled();

            const reasonInput = within(dialog).getByLabelText(/reason/i);
            expect(reasonInput).toHaveAttribute('aria-invalid', 'true');
            expect(within(dialog).getByRole('alert')).toBeInTheDocument();
            expect(document.activeElement).toBe(reasonInput);

            fireEvent.change(within(dialog).getByLabelText(/new status/i), {
                target: { value: 'under_maintenance' },
            });
            expect(
                within(dialog).getByText(
                    /this will change the recorded status/i,
                ),
            ).toBeInTheDocument();

            fireEvent.change(reasonInput, {
                target: { value: 'Periodic maintenance completed' },
            });
            expect(reasonInput).not.toHaveAttribute('aria-invalid', 'true');

            fireEvent.click(submitButton);

            expect(mockPost).toHaveBeenCalledWith(
                '/operations/assets/1/status',
                expect.any(Object),
            );
        });

        it('keeps status mutations on the same asset and tab with inline success feedback', async () => {
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({
                        update_asset_status: true,
                    })}
                />,
            );

            const statusTab = screen.getByRole('tab', {
                name: /readiness & status/i,
            });
            fireEvent.click(statusTab);
            fireEvent.click(
                screen.getByRole('button', { name: 'Change status…' }),
            );

            const dialog = screen.getByRole('dialog', {
                name: 'Change status',
            });
            fireEvent.change(within(dialog).getByLabelText(/reason/i), {
                target: { value: 'Routine availability check' },
            });
            fireEvent.click(
                within(dialog).getByRole('button', { name: 'Change status' }),
            );

            const [, options] = mockPost.mock.calls.at(-1) as [
                string,
                {
                    onSuccess?: () => void;
                    preserveScroll?: boolean;
                    preserveState?: boolean;
                },
            ];
            expect(options.preserveScroll).toBe(true);
            expect(options.preserveState).toBe(true);

            act(() => options.onSuccess?.());

            await waitFor(() =>
                expect(
                    screen.queryByRole('dialog', { name: 'Change status' }),
                ).not.toBeInTheDocument(),
            );
            expect(statusTab).toHaveAttribute('aria-selected', 'true');
            expect(
                screen.getByText('Status updated to Available.'),
            ).toBeInTheDocument();
            expect(
                screen.queryByText('Operation Dashboard'),
            ).not.toBeInTheDocument();
        });

        it('keeps unauthorized detail tabs read-only while preserving their records', () => {
            const asset = createAsset(1, 'CRN-001', 'crane', 'available', {
                documents: [
                    {
                        id: 1,
                        category: 'road_permits',
                        category_label: 'Road Transit Permit',
                        title: 'Transit permit',
                        status: 'active',
                        validity_status: 'valid',
                        is_expired: false,
                        expires_soon: false,
                    },
                ],
            });

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities({
                        update_asset_status: false,
                        inspect_asset: false,
                        maintain_asset: false,
                    })}
                />,
            );

            fireEvent.click(
                screen.getByRole('tab', { name: /readiness & status/i }),
            );
            expect(
                screen.getByText(
                    /does not have authorization to update status/i,
                ),
            ).toBeInTheDocument();

            fireEvent.click(screen.getByRole('tab', { name: /inspections/i }));
            expect(
                screen.queryByRole('button', {
                    name: /record workshop inspection/i,
                }),
            ).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('tab', { name: /work orders/i }));
            expect(
                screen.queryByRole('button', {
                    name: /open maintenance work order/i,
                }),
            ).not.toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('tab', { name: /permits & compliance/i }),
            );
            expect(screen.queryByText('Add Document')).not.toBeInTheDocument();
            expect(screen.getByText('Transit permit')).toBeInTheDocument();
        });
    });

    it('resets the detail pane to Overview only when the selected asset changes', () => {
        const assets = [
            createAsset(1, 'CRN-001', 'crane'),
            createAsset(2, 'TRK-002', 'truck'),
        ];

        render(
            <FleetSurface
                assets={assets}
                locations={[]}
                capabilities={createCapabilities()}
            />,
        );

        const statusTab = screen.getByRole('tab', {
            name: /readiness & status/i,
        });
        fireEvent.click(statusTab);
        expect(statusTab).toHaveAttribute('aria-selected', 'true');

        fireEvent.click(screen.getByText('TRK-002'));

        expect(
            screen.getByRole('heading', { name: 'Asset TRK-002' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('tab', { name: /overview & specs/i }),
        ).toHaveAttribute('aria-selected', 'true');
        expect(
            screen.getByRole('tab', { name: /readiness & status/i }),
        ).not.toHaveAttribute('aria-selected', 'true');
    });

    describe('Responsive Navigation & Mobile Touch Ergonomics', () => {
        it('provides Back to fleet list button when onBackToList is provided', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');
            const onBackMock = vi.fn();

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                    onBackToList={onBackMock}
                />,
            );

            const backBtn = screen.getByRole('button', {
                name: /back to fleet list/i,
            });
            expect(backBtn).toBeInTheDocument();

            fireEvent.click(backBtn);
            expect(onBackMock).toHaveBeenCalledTimes(1);
        });
    });

    describe('Phase 1 & Phase 2 Fleet Redesign Features', () => {
        it('SafetyLockoutBanner submits lockout release to /operations/maintenance/:id/release endpoint', () => {
            const lockout = {
                is_locked_out: true,
                lockout_reason: 'Hydraulic boom cylinder fault',
                locked_at: '2026-09-07T08:00:00Z',
                critical_defects_count: 1,
                can_override: true,
            };
            const workOrders = [
                {
                    id: 303,
                    defect: 'Hydraulic boom cylinder fault',
                    status: 'open',
                    dispatch_blocking: true,
                    scheduled_at: null,
                    next_due_at: null,
                    remarks: 'Safety hold',
                    work_performed: [],
                    parts: [],
                    released_at: null,
                },
            ];

            render(
                <SafetyLockoutBanner
                    lockout={lockout}
                    assetId={1}
                    assetCode="CRN-001"
                    maintenanceWorkOrders={workOrders}
                />,
            );

            fireEvent.click(
                screen.getByRole('button', { name: /release to service…/i }),
            );

            const dialog = screen.getByRole('dialog', {
                name: 'Release CRN-001 to service',
            });
            const work = within(dialog).getByLabelText(/work performed/i);
            expect(work).toHaveValue('');
            expect(dialog).toHaveTextContent(/repair completion/i);
            expect(dialog).toHaveTextContent(/post-repair verification/i);

            fireEvent.change(work, {
                target: { value: 'Replaced boom cylinder seal' },
            });
            fireEvent.click(
                within(dialog).getByRole('button', {
                    name: 'Release to service',
                }),
            );

            expect(mockPost).toHaveBeenCalledWith(
                '/operations/maintenance/303/release',
                expect.any(Object),
            );
        });

        it('deduplicates FleetQueue items by delegating to FleetAssetCard with interactive selection', () => {
            const onSelectMock = vi.fn();
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetQueue
                    assets={[asset]}
                    selectedAssetId={null}
                    onSelectAsset={onSelectMock}
                    locations={[]}
                    searchQuery=""
                    onSearchChange={vi.fn()}
                    categoryFilter="all"
                    onCategoryFilterChange={vi.fn()}
                    counts={{
                        total: 1,
                        mobileCranes: 1,
                        ready: 1,
                        maintenance: 0,
                    }}
                    onClearFilters={vi.fn()}
                />,
            );

            // Asset item rendered via FleetAssetCard
            const assetBtn = screen.getByRole('button', { name: /crn-001/i });
            expect(assetBtn).toBeInTheDocument();
            fireEvent.click(assetBtn);

            expect(onSelectMock).toHaveBeenCalledWith(1);
        });

        it('supports 1-click exception filtering for lockouts, blocking orders, DVIR defects, and stale GPS in FleetSurface', () => {
            const asset1 = createAsset(1, 'CRN-001', 'crane', 'available');
            const asset2 = createAsset(2, 'CRN-002', 'crane', 'maintenance', {
                blocking_work_orders_count: 0,
                lockout: {
                    is_locked_out: true,
                    lockout_reason: 'Cable fray',
                    locked_at: '2026-09-07T08:00:00Z',
                    critical_defects_count: 1,
                    can_override: false,
                },
            });
            const asset3 = createAsset(3, 'TRK-003', 'truck', 'maintenance', {
                blocking_work_orders_count: 2,
            });
            const asset4 = createAsset(4, 'TRK-004', 'truck', 'available', {
                is_dispatchable: false,
                latest_dvir: {
                    id: 401,
                    status: 'critical_defect',
                    has_defects: true,
                    critical_defects_count: 1,
                    type: 'pre_trip',
                    completed_at: '2026-09-07T07:00:00Z',
                    inspector_name: 'Inspector',
                    photos: [
                        {
                            id: 1,
                            angle: 'front',
                            url: '/photos/defect.jpg',
                            file_name: 'defect.jpg',
                        },
                    ],
                },
            });
            const asset5 = createAsset(5, 'TRK-005', 'truck', 'available');

            const locations = [
                createLocation(1, 'fresh'),
                createLocation(5, 'stale'),
            ];

            render(
                <FleetSurface
                    assets={[asset1, asset2, asset3, asset4, asset5]}
                    locations={locations}
                    capabilities={createCapabilities()}
                />,
            );
            const fleetList = () =>
                screen.getByRole('list', { name: 'Fleet assets' });

            // The chip carries the accurate unique-asset count
            expect(
                screen.getByRole('button', {
                    name: /needs attention \(3\)/i,
                }),
            ).toBeInTheDocument();

            const openTriageMenu = () => {
                const trigger = screen.getByRole('button', {
                    name: 'Exceptions',
                });

                if (trigger.getAttribute('aria-expanded') !== 'true') {
                    fireEvent.click(trigger);
                }
            };

            // 1. Filter by Lockouts
            openTriageMenu();
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /lockouts \(1\)/i,
                }),
            );
            expect(
                screen.getAllByText('CRN-002').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                within(fleetList()).queryByText('CRN-001'),
            ).not.toBeInTheDocument();
            expect(
                within(fleetList()).queryByText('TRK-003'),
            ).not.toBeInTheDocument();

            // 2. Filter by Blocking Orders
            openTriageMenu();
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /blocking orders \(1\)/i,
                }),
            );
            expect(
                screen.getAllByText('TRK-003').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                within(fleetList()).queryByText('CRN-001'),
            ).not.toBeInTheDocument();

            // 3. Filter by DVIR Defects
            openTriageMenu();
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /dvir defects \(1\)/i,
                }),
            );
            expect(
                screen.getAllByText('TRK-004').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                within(fleetList()).queryByText('CRN-001'),
            ).not.toBeInTheDocument();

            // 4. Filter by Stale GPS
            openTriageMenu();
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /stale gps \(1\)/i,
                }),
            );
            expect(
                screen.getAllByText('TRK-005').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                within(fleetList()).queryByText('CRN-001'),
            ).not.toBeInTheDocument();

            // Clear the active triage filter from the compact menu
            openTriageMenu();
            fireEvent.click(
                screen.getByRole('menuitem', {
                    name: /clear exception filter/i,
                }),
            );
            expect(
                screen.getAllByText('CRN-001').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                screen.getAllByText('CRN-002').length,
            ).toBeGreaterThanOrEqual(1);
        });

        it('renders contextual quick-action toolbar in FleetDetailPane and supports 1-click workflows', () => {
            const assetWithPhotos = createAsset(
                1,
                'CRN-001',
                'crane',
                'available',
                {
                    latest_dvir: {
                        id: 401,
                        status: 'pre_trip_passed',
                        has_defects: false,
                        critical_defects_count: 0,
                        type: 'pre_trip',
                        completed_at: '2026-09-07T07:00:00Z',
                        inspector_name: 'Inspector',
                        photos: [
                            {
                                id: 10,
                                angle: 'front',
                                url: '/photos/front.jpg',
                                file_name: 'front.jpg',
                            },
                            {
                                id: 11,
                                angle: 'rear',
                                url: '/photos/rear.jpg',
                                file_name: 'rear.jpg',
                            },
                        ],
                    },
                },
            );
            const location = createLocation(1, 'fresh');
            const onViewFullTrackingMock = vi.fn();

            render(
                <FleetDetailPane
                    asset={assetWithPhotos}
                    assetLocation={location}
                    capabilities={createCapabilities({
                        update_asset_status: true,
                        inspect_asset: true,
                        maintain_asset: true,
                        safety_lockdown_asset: true,
                    })}
                    onViewFullTracking={onViewFullTrackingMock}
                />,
            );

            // Contextual quick-action toolbar is present
            const toolbar = screen.getByRole('toolbar', {
                name: /asset quick actions/i,
            });
            expect(toolbar).toBeInTheDocument();

            // Asset actions belong to the selected-asset header, not tab content.
            const detailContent = screen.getByRole('region', {
                name: 'Asset detail content',
            });
            expect(
                within(detailContent).queryByRole('toolbar', {
                    name: /asset quick actions/i,
                }),
            ).not.toBeInTheDocument();

            // Quick action: Track on Map
            const trackBtn = screen.getByRole('button', {
                name: /track on map/i,
            });
            fireEvent.click(trackBtn);
            expect(onViewFullTrackingMock).toHaveBeenCalledTimes(1);

            // Redundant quick action buttons are removed from toolbar (except safety lockdown)
            expect(
                screen.queryByRole('button', { name: /update status/i }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: /record inspection/i }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: /open work order/i }),
            ).not.toBeInTheDocument();

            // Tab switching occurs directly via standard tabs
            const statusTab = screen.getByRole('tab', {
                name: /readiness & status/i,
            });
            fireEvent.click(statusTab);
            expect(screen.getByText(/transitioning to/i)).toBeInTheDocument();

            const inspectTab = screen.getByRole('tab', {
                name: /inspections/i,
            });
            fireEvent.click(inspectTab);
            expect(inspectTab).toHaveAttribute('aria-selected', 'true');

            const maintainTab = screen.getByRole('tab', {
                name: /work orders/i,
            });
            fireEvent.click(maintainTab);
            expect(maintainTab).toHaveAttribute('aria-selected', 'true');

            // Quick action: Walkaround Photos opens DVIR modal
            const photosActionBtn = screen.getByRole('button', {
                name: /walkaround photos \(2\)/i,
            });
            fireEvent.click(photosActionBtn);
            expect(
                screen.getByText('DVIR Walkaround Inspection'),
            ).toBeInTheDocument();
        });

        it('SafetyLockoutBanner prevents empty submission and displays validation errors', () => {
            render(
                <SafetyLockoutBanner
                    lockout={{
                        is_locked_out: true,
                        lockout_reason: 'Weld crack',
                        locked_at: '2026-09-07T08:00:00Z',
                        critical_defects_count: 1,
                        can_override: true,
                        blocking_work_order_id: 888,
                    }}
                    assetCode="TRK-009"
                    maintenanceWorkOrders={[
                        {
                            id: 888,
                            defect: 'Weld crack',
                            status: 'open',
                            dispatch_blocking: true,
                            scheduled_at: null,
                            next_due_at: null,
                            remarks: null,
                            work_performed: [],
                            parts: [],
                            released_at: null,
                        },
                    ]}
                />,
            );

            fireEvent.click(
                screen.getByRole('button', { name: /release to service…/i }),
            );
            const dialog = screen.getByRole('dialog', {
                name: 'Release TRK-009 to service',
            });
            fireEvent.click(
                within(dialog).getByRole('button', {
                    name: 'Release to service',
                }),
            );
            fireEvent.click(
                within(dialog).getByRole('button', {
                    name: /release by managerial override/i,
                }),
            );

            expect(mockPost).not.toHaveBeenCalled();
            expect(
                screen.queryByRole('dialog', {
                    name: /by managerial override/i,
                }),
            ).not.toBeInTheDocument();
        });

        it('SafetyLockoutBanner resolves using lockout.blocking_work_order_id when work orders array is empty', () => {
            render(
                <SafetyLockoutBanner
                    lockout={{
                        is_locked_out: true,
                        lockout_reason: 'Weld crack',
                        locked_at: '2026-09-07T08:00:00Z',
                        critical_defects_count: 1,
                        can_override: true,
                        blocking_work_order_id: 888,
                    }}
                    assetCode="TRK-009"
                    maintenanceWorkOrders={[]}
                />,
            );

            fireEvent.click(
                screen.getByRole('button', { name: /release to service…/i }),
            );
            const dialog = screen.getByRole('dialog', {
                name: 'Release TRK-009 to service',
            });
            expect(dialog).toHaveTextContent(/work order #888/i);
            fireEvent.change(within(dialog).getByLabelText(/work performed/i), {
                target: { value: 'Weld ultrasound test passed' },
            });
            fireEvent.click(
                within(dialog).getByRole('button', {
                    name: /release by managerial override/i,
                }),
            );
            const confirm = screen.getByRole('dialog', {
                name: 'Release TRK-009 by managerial override',
            });
            fireEvent.click(
                within(confirm).getByRole('button', {
                    name: 'Release by override',
                }),
            );
            expect(mockPost).not.toHaveBeenCalled();

            fireEvent.change(
                within(confirm).getByLabelText(/override reason/i),
                { target: { value: 'Weld retested by supervisor' } },
            );
            fireEvent.change(
                within(confirm).getByLabelText(/type the unit code/i),
                { target: { value: 'TRK-009' } },
            );
            fireEvent.click(
                within(confirm).getByRole('button', {
                    name: 'Release by override',
                }),
            );

            expect(mockPost).toHaveBeenCalledWith(
                '/operations/maintenance/888/release',
                expect.any(Object),
            );
        });

        it('supports multi-facet combination filtering (triage + category + search) with empty state recovery', () => {
            const asset1 = createAsset(1, 'CRN-001', 'crane', 'available');
            const asset2 = createAsset(2, 'CRN-002', 'crane', 'maintenance', {
                blocking_work_orders_count: 1,
            });
            const asset3 = createAsset(3, 'TRK-003', 'truck', 'maintenance', {
                blocking_work_orders_count: 1,
            });

            render(
                <FleetSurface
                    assets={[asset1, asset2, asset3]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );
            const fleetList = () =>
                screen.getByRole('list', { name: 'Fleet assets' });

            // 1. Activate blocking_orders triage filter -> excludes CRN-001
            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Exceptions',
                }),
            );
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /blocking orders \(2\)/i,
                }),
            );
            expect(
                within(fleetList()).queryByText('CRN-001'),
            ).not.toBeInTheDocument();
            expect(
                screen.getAllByText('CRN-002').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                screen.getAllByText('TRK-003').length,
            ).toBeGreaterThanOrEqual(1);

            // 2. Further filter to "Transport" category -> excludes CRN-002
            fireEvent.click(
                screen.getByRole('button', {
                    name: /filter assets: all assets/i,
                }),
            );
            fireEvent.click(
                screen.getByRole('menuitemradio', {
                    name: /transport \(1\)/i,
                }),
            );
            expect(
                within(fleetList()).queryByText('CRN-002'),
            ).not.toBeInTheDocument();
            expect(
                screen.getAllByText('TRK-003').length,
            ).toBeGreaterThanOrEqual(1);

            // 3. Search query that matches nothing -> empty state
            const searchInput = screen.getByPlaceholderText(
                /search code, name, model/i,
            );
            fireEvent.change(searchInput, {
                target: { value: 'nonexistent-unit' },
            });
            expect(
                screen.getByText('No units match "nonexistent-unit"'),
            ).toBeInTheDocument();
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();

            // 4. Clear search button restores everything
            fireEvent.click(
                screen.getByRole('button', { name: /clear search/i }),
            );
            expect(
                screen.getAllByText('CRN-001').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                screen.getAllByText('CRN-002').length,
            ).toBeGreaterThanOrEqual(1);
            expect(
                screen.getAllByText('TRK-003').length,
            ).toBeGreaterThanOrEqual(1);
        });

        it('FleetQuickActionToolbar hides Track on Map when view_tracking capability is false', () => {
            const asset = createAsset(1, 'CRN-001', 'crane');
            const location = createLocation(1, 'fresh');

            render(
                <FleetDetailPane
                    asset={asset}
                    assetLocation={location}
                    capabilities={createCapabilities({
                        view_tracking: false,
                    })}
                    onViewFullTracking={vi.fn()}
                />,
            );

            expect(
                screen.queryByRole('button', { name: /track on map/i }),
            ).not.toBeInTheDocument();
        });

        it('FleetQuickActionToolbar supports DVIR without photos with fallback label', () => {
            const assetNoPhotos = createAsset(
                1,
                'CRN-001',
                'crane',
                'available',
                {
                    latest_dvir: {
                        id: 405,
                        status: 'critical_defect',
                        has_defects: true,
                        critical_defects_count: 1,
                        type: 'pre_trip',
                        completed_at: '2026-09-07T07:00:00Z',
                        inspector_name: 'Inspector',
                        photos: [],
                    },
                },
            );

            render(
                <FleetDetailPane
                    asset={assetNoPhotos}
                    capabilities={createCapabilities()}
                />,
            );

            // Scoped to quick action toolbar
            const toolbar = screen.getByRole('toolbar', {
                name: /asset quick actions/i,
            });
            const dvirBtn = within(toolbar).getByRole('button', {
                name: /walkaround photos/i,
            });
            expect(dvirBtn).toBeInTheDocument();
            fireEvent.click(dvirBtn);

            expect(
                screen.getByText('DVIR Walkaround Inspection'),
            ).toBeInTheDocument();
            expect(
                screen.getByText(
                    'No walkaround photos attached to this inspection',
                ),
            ).toBeInTheDocument();
        });

        it('FleetAssetCard supports keyboard selection via Enter and Space keys', () => {
            const onSelectMock = vi.fn();
            const asset = createAsset(1, 'CRN-001', 'crane');

            render(
                <FleetQueue
                    assets={[asset]}
                    selectedAssetId={null}
                    onSelectAsset={onSelectMock}
                    searchQuery=""
                    onSearchChange={vi.fn()}
                    categoryFilter="all"
                    onCategoryFilterChange={vi.fn()}
                    counts={{
                        total: 1,
                        mobileCranes: 1,
                        ready: 1,
                        maintenance: 0,
                    }}
                    onClearFilters={vi.fn()}
                />,
            );

            const card = screen.getByRole('button', { name: /crn-001/i });
            fireEvent.keyDown(card, { key: 'Enter' });
            expect(onSelectMock).toHaveBeenCalledWith(1);

            fireEvent.keyDown(card, { key: ' ' });
            expect(onSelectMock).toHaveBeenCalledWith(1);
        });

        it('FleetSurface does not infer stale GPS from operator duty activity when tracking is missing', () => {
            const assetWithStaleOperator = createAsset(
                1,
                'CRN-001',
                'crane',
                'available',
                {
                    active_operator: {
                        id: 99,
                        name: 'Bob Operator',
                        hours_elapsed: 4.5,
                        shift_started_at: '2026-09-07T04:00:00Z',
                        telemetry_status: 'stale',
                    },
                },
            );

            render(
                <FleetSurface
                    assets={[assetWithStaleOperator]}
                    locations={[]}
                    capabilities={createCapabilities()}
                />,
            );

            const needsAttention = screen.getByRole('button', {
                name: /needs attention \(0\)/i,
            });
            expect(needsAttention).toBeInTheDocument();

            fireEvent.click(needsAttention);
            expect(
                screen.queryByRole('menuitemcheckbox', {
                    name: /stale gps/i,
                }),
            ).not.toBeInTheDocument();
        });
    });
    describe('Equipment permits', () => {
        const permitItem = (
            overrides: Partial<AssetPermitItemViewModel>,
        ): AssetPermitItemViewModel => ({
            category: 'insurance',
            label: 'Comprehensive / Third-Party Insurance',
            state: 'valid',
            document_id: 900,
            expires_at: '2027-06-30',
            days_left: 270,
            blocks_dispatch: false,
            ...overrides,
        });
        const withPermits = (
            id: number,
            code: string,
            state: AssetPermitComplianceViewModel['state'],
            items: AssetPermitItemViewModel[],
        ) =>
            createAsset(id, code, 'crane', 'available', {
                is_dispatchable: !items.some((item) => item.blocks_dispatch),
                permit_compliance: {
                    state,
                    blocks_dispatch: items.some((item) => item.blocks_dispatch),
                    items,
                },
            });

        const expiredAsset = withPermits(1, 'CRN-EXP', 'expired', [
            permitItem({
                category: 'registrations',
                label: 'Registration / LTO',
                state: 'expired',
                expires_at: '2026-09-20',
                days_left: -9,
                blocks_dispatch: true,
            }),
            permitItem({}),
        ]);
        const expiringAsset = withPermits(2, 'CRN-SOON', 'expiring', [
            permitItem({ expires_at: '2026-10-11', days_left: 12 }),
        ]);
        const missingAsset = withPermits(3, 'CRN-MISS', 'missing', [
            permitItem({
                state: 'missing',
                document_id: null,
                expires_at: null,
                days_left: null,
            }),
        ]);
        const validAsset = withPermits(4, 'CRN-OK', 'valid', [permitItem({})]);

        it('shows the most urgent permit issue on each asset card', () => {
            render(
                <FleetSurface
                    assets={[
                        expiredAsset,
                        expiringAsset,
                        missingAsset,
                        validAsset,
                    ]}
                    capabilities={createCapabilities()}
                />,
            );
            const list = screen.getByRole('list', { name: 'Fleet assets' });

            expect(
                within(list).getByText(
                    "Can't be dispatched: LTO registration expired",
                ),
            ).toBeInTheDocument();
            expect(
                within(list).getByText('Insurance expires in 12 days'),
            ).toBeInTheDocument();
            expect(
                within(list).getByText('Reminder: Insurance not recorded'),
            ).toBeInTheDocument();
            expect(within(list).queryByText(/CRN-OK.*expire/)).toBeNull();
        });

        it('filters the fleet list from the permit chips and exceptions', () => {
            render(
                <FleetSurface
                    assets={[
                        expiredAsset,
                        expiringAsset,
                        missingAsset,
                        validAsset,
                    ]}
                    capabilities={createCapabilities()}
                />,
            );
            // Missing permits live in the Exceptions menu, not a chip of their own.
            fireEvent.click(screen.getByRole('button', { name: 'Exceptions' }));
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /permit missing \(1\)/i,
                }),
            );

            const list = screen.getByRole('list', { name: 'Fleet assets' });
            expect(within(list).getByText('CRN-MISS')).toBeInTheDocument();
            expect(within(list).queryByText('CRN-EXP')).toBeNull();

            fireEvent.click(screen.getByRole('button', { name: 'Exceptions' }));
            fireEvent.click(
                screen.getByRole('menuitemcheckbox', {
                    name: /permit expired \(1\)/i,
                }),
            );

            expect(within(list).getByText('CRN-EXP')).toBeInTheDocument();
            expect(within(list).queryByText('CRN-SOON')).toBeNull();
            expect(within(list).queryByText('CRN-OK')).toBeNull();
        });

        it('counts only permits that block dispatch as needing attention', () => {
            render(
                <FleetSurface
                    assets={[
                        expiredAsset,
                        expiringAsset,
                        missingAsset,
                        validAsset,
                    ]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('button', { name: /needs attention \(1\)/i }),
            ).toBeInTheDocument();
        });

        it('lists required permits and opens a renewal that supersedes the expired permit', () => {
            const asset = {
                ...expiredAsset,
                documents: [
                    {
                        id: 900,
                        category: 'registrations',
                        category_label: 'Registration / LTO',
                        title: 'LTO OR/CR',
                        document_number: 'LTO-1',
                        issuing_authority: 'Land Transportation Office',
                        expires_at: '2026-09-20',
                        status: 'active',
                        validity_status: 'expired' as const,
                        is_expired: true,
                        expires_soon: false,
                    },
                ],
                permit_compliance: {
                    ...expiredAsset.permit_compliance!,
                    items: [
                        {
                            ...expiredAsset.permit_compliance!.items[0],
                            document_id: 900,
                        },
                    ],
                },
            };

            render(
                <FleetDetailPane
                    asset={asset}
                    capabilities={createCapabilities()}
                />,
            );
            fireEvent.click(
                screen.getByRole('tab', { name: /permits & compliance/i }),
            );

            const checklist = screen.getByRole('region', {
                name: 'Required permits',
            });
            expect(
                within(checklist).getByText("Can't be dispatched"),
            ).toBeInTheDocument();

            fireEvent.click(
                within(checklist).getByRole('button', {
                    name: 'Renew Registration / LTO',
                }),
            );

            expect(
                screen.getByRole('dialog', {
                    name: 'Renew Registration / LTO',
                }),
            ).toBeInTheDocument();
        });
    });
});

describe('Fleet workbench (UI Phase 4)', () => {
    beforeEach(() => {
        mockPageUrl = '/operations?view=assets';
        window.history.replaceState({}, '', '/?view=assets');
    });

    const missingPermits = {
        permit_compliance: {
            state: 'missing',
            blocks_dispatch: true,
            items: [
                {
                    category: 'registrations',
                    label: 'Registration / LTO',
                    state: 'missing',
                    blocks_dispatch: true,
                },
            ],
        } as unknown as AssetPermitComplianceViewModel,
    };

    it('shows the list first and the map only on request', async () => {
        render(
            <FleetSurface
                assets={[
                    createAsset(1, 'CRN-001', 'crane'),
                    createAsset(2, 'TRK-002', 'truck'),
                ]}
                locations={[createLocation(1, 'fresh')]}
                capabilities={createCapabilities()}
            />,
        );

        expect(screen.queryByTestId('live-tracking-map')).toBeNull();
        expect(
            screen.getByRole('list', { name: 'Fleet assets' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Show map' }));

        expect(
            await screen.findByTestId('live-tracking-map'),
        ).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Fleet assets' })).toBeNull();
        expect(window.location.search).toContain('asset_view=map');

        fireEvent.click(screen.getByRole('button', { name: 'Show list' }));

        expect(screen.queryByTestId('live-tracking-map')).toBeNull();
        expect(window.location.search).not.toContain('asset_view');
    });

    it('opens on the map when the tracking section asks for it', async () => {
        render(
            <FleetSurface
                assets={[createAsset(1, 'CRN-001', 'crane')]}
                locations={[createLocation(1, 'fresh')]}
                capabilities={createCapabilities()}
                initialViewMode="map"
            />,
        );

        expect(
            await screen.findByTestId('live-tracking-map'),
        ).toBeInTheDocument();
    });

    it('filters with counted chips instead of permit summary cards', () => {
        render(
            <FleetSurface
                assets={[
                    createAsset(1, 'CRN-001', 'crane'),
                    createAsset(2, 'TRK-002', 'truck', 'available', {
                        ...missingPermits,
                        is_dispatchable: false,
                    }),
                    createAsset(3, 'CRN-003', 'crane', 'maintenance'),
                ]}
                capabilities={createCapabilities()}
            />,
        );

        expect(screen.queryByText('Permit renewals')).toBeNull();
        const chips = screen.getByRole('group', { name: 'Fleet filters' });
        const all = within(chips).getByRole('button', { name: 'All (3)' });
        const attention = within(chips).getByRole('button', {
            name: 'Needs attention (2)',
        });
        expect(
            within(chips).queryByRole('button', { name: /Missing permits/ }),
        ).toBeNull();
        expect(all).toHaveAttribute('aria-pressed', 'true');

        fireEvent.click(screen.getByRole('button', { name: 'Exceptions' }));
        fireEvent.click(
            screen.getByRole('menuitemcheckbox', { name: /permit missing/i }),
        );

        const list = screen.getByRole('list', { name: 'Fleet assets' });
        expect(within(list).getByText('TRK-002')).toBeInTheDocument();
        expect(within(list).queryByText('CRN-001')).toBeNull();

        fireEvent.click(attention);

        expect(within(list).getByText('TRK-002')).toBeInTheDocument();
        expect(within(list).getByText('CRN-003')).toBeInTheDocument();
        expect(within(list).queryByText('CRN-001')).toBeNull();

        fireEvent.click(all);

        expect(within(list).getByText('CRN-001')).toBeInTheDocument();
    });

    it('leads the detail with each blocker and the action that fixes it', () => {
        const blocked = createAsset(4, 'TRK-004', 'truck', 'available', {
            is_dispatchable: false,
            dispatchability: {
                is_dispatchable: false,
                blockers: [
                    {
                        code: 'inspection',
                        label: 'Workshop inspection required before activation',
                        detail: 'A completed passing workshop inspection is required before activation.',
                    },
                    {
                        code: 'maintenance',
                        label: 'Dispatch-blocking maintenance is open',
                        detail: '1 open maintenance order(s) block dispatch.',
                    },
                ],
            },
        });

        render(
            <FleetDetailPane
                asset={blocked}
                assetLocation={null}
                capabilities={createCapabilities()}
            />,
        );

        const blockers = screen.getByRole('region', {
            name: 'Why TRK-004 cannot be dispatched',
        });
        expect(
            within(blockers).getByText(
                'Workshop inspection required before activation',
            ),
        ).toBeInTheDocument();

        fireEvent.click(
            within(blockers).getByRole('button', { name: 'View work orders' }),
        );
        expect(
            screen.getByRole('tab', { name: /Work orders/ }),
        ).toHaveAttribute('aria-selected', 'true');

        // The header's gold action fixes the first blocker, so the strip
        // does not repeat it.
        expect(
            within(blockers).queryByRole('button', {
                name: 'Record inspection',
            }),
        ).toBeNull();
        fireEvent.click(
            within(
                screen.getByRole('toolbar', { name: 'Asset quick actions' }),
            ).getByRole('button', { name: 'Record inspection' }),
        );
        expect(
            screen.getByRole('tab', { name: /Inspections/ }),
        ).toHaveAttribute('aria-selected', 'true');
        expect(
            screen.getByRole('dialog', { name: 'Record workshop inspection' }),
        ).toBeInTheDocument();
    });

    it('offers to view inspections when the role cannot record one, and shows no blockers for a ready asset', () => {
        const blocked = createAsset(5, 'TRK-005', 'truck', 'available', {
            is_dispatchable: false,
            dispatchability: {
                is_dispatchable: false,
                blockers: [
                    {
                        code: 'inspection',
                        label: 'Workshop inspection required before activation',
                        detail: 'Required before activation.',
                    },
                ],
            },
        });
        const { rerender } = render(
            <FleetDetailPane
                asset={blocked}
                assetLocation={null}
                capabilities={createCapabilities({ inspect_asset: false })}
            />,
        );

        const blockers = screen.getByRole('region', {
            name: 'Why TRK-005 cannot be dispatched',
        });
        expect(
            within(blockers).queryByRole('button', {
                name: 'Record inspection',
            }),
        ).toBeNull();
        expect(
            within(blockers).getByRole('button', { name: 'View inspections' }),
        ).toBeInTheDocument();

        rerender(
            <FleetDetailPane
                asset={createAsset(6, 'CRN-006', 'crane')}
                assetLocation={null}
                capabilities={createCapabilities()}
            />,
        );

        expect(
            screen.queryByRole('region', { name: /cannot be dispatched/ }),
        ).toBeNull();
    });
});

describe('Fleet blockers and warnings', () => {
    it('shows blockers in red and warnings in amber, each with its fix', () => {
        const onOpenTab = vi.fn();
        const asset = createAsset(5, 'TWR-5', 'tower_crane', 'available', {
            is_dispatchable: false,
            dispatchability: {
                blockers: [
                    {
                        code: 'inspection',
                        label: 'Workshop inspection required',
                        detail: 'Record a passing inspection.',
                    },
                ],
            },
            latest_dvir: {
                has_defects: true,
                critical_defects_count: 0,
            },
        } as unknown as Partial<AssetViewModel>);

        render(
            <FleetBlockerStrip
                asset={asset}
                capabilities={createCapabilities({ inspect_asset: false })}
                onOpenTab={onOpenTab}
                onRecordInspection={vi.fn()}
            />,
        );

        const strip = screen.getByRole('region', {
            name: 'Why TWR-5 cannot be dispatched',
        });
        const [blocker, warning] = within(strip).getAllByRole('listitem');

        expect(blocker).toHaveTextContent(
            'Blocks dispatch: Workshop inspection required',
        );
        expect(blocker).toHaveClass('bg-danger-soft/50');
        expect(blocker).not.toHaveClass('border-l-danger');
        expect(warning).toHaveTextContent(
            'Warning: The last DVIR flagged a defect',
        );
        expect(warning).toHaveClass('bg-warning-soft/50');
        expect(warning).not.toHaveClass('border-l-warning');

        fireEvent.click(
            within(warning).getByRole('button', { name: 'View DVIR' }),
        );
        expect(onOpenTab).toHaveBeenCalledWith('dvir');
    });

    it('shows only warnings on an asset that can be dispatched', () => {
        const asset = createAsset(6, 'CRN-6', 'crane', 'available', {
            is_dispatchable: true,
            permit_compliance: { state: 'expiring', blocks_dispatch: false },
        } as unknown as Partial<AssetViewModel>);

        render(
            <FleetBlockerStrip
                asset={asset}
                capabilities={createCapabilities()}
                onOpenTab={vi.fn()}
                onRecordInspection={vi.fn()}
            />,
        );

        expect(
            screen.getByRole('region', { name: 'Warnings for CRN-6' }),
        ).toHaveTextContent('A permit expires soon');
    });

    it('includes under_inspection assets in Needs attention triage count and filter without requiring lockout', () => {
        const failedInspectionAsset = createAsset(
            7,
            'TRK-007',
            'truck',
            'available',
            {
                is_dispatchable: false,
                status: {
                    value: 'under_inspection',
                    label: 'Under inspection',
                },
                lockout: {
                    is_locked_out: false,
                    lockout_reason: null,
                    critical_defects_count: 0,
                    can_override: true,
                    blocking_work_order_id: null,
                },
            },
        );
        const healthyAsset = createAsset(8, 'CRN-008', 'crane', 'available');

        render(
            <FleetSurface
                assets={[failedInspectionAsset, healthyAsset]}
                capabilities={createCapabilities()}
            />,
        );

        const chips = screen.getByRole('group', { name: 'Fleet filters' });
        const attentionChip = within(chips).getByRole('button', {
            name: 'Needs attention (1)',
        });
        expect(attentionChip).toBeInTheDocument();

        fireEvent.click(attentionChip);

        const list = screen.getByRole('list', { name: 'Fleet assets' });
        expect(within(list).getByText('TRK-007')).toBeInTheDocument();
        expect(within(list).queryByText('CRN-008')).toBeNull();
    });
});

describe('Operational asset profile', () => {
    beforeEach(() => {
        mockPageUrl = '/operations';
        window.history.replaceState({}, '', '/operations');
    });

    it('shows serial number and purchase date in the Asset profile', () => {
        const asset = createAsset(1, 'TRK-SER', 'truck', 'available', {
            serial_number: 'SN-123',
            purchase_date: '2024-03-15',
        });

        render(
            <FleetDetailPane
                asset={asset}
                capabilities={createCapabilities()}
            />,
        );

        expect(screen.getByText('Serial number')).toBeInTheDocument();
        expect(screen.getByText('SN-123')).toBeInTheDocument();
        expect(screen.getByText('Purchase date')).toBeInTheDocument();
        expect(
            screen.getByText(
                new Intl.DateTimeFormat(undefined, {
                    dateStyle: 'medium',
                }).format(new Date('2024-03-15T00:00:00')),
            ),
        ).toBeInTheDocument();
    });

    it('keeps a single primary blocker CTA in the constant action bar and allows changing status directly from Overview', () => {
        const blockedCrane = createAsset(
            10,
            'CRN-BLK',
            'crane',
            'maintenance',
            {
                is_dispatchable: false,
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [
                        {
                            code: 'inspection',
                            label: 'Workshop inspection required',
                            detail: 'Annual inspection is overdue.',
                        },
                    ],
                },
            },
        );

        const { rerender } = render(
            <FleetDetailPane
                asset={blockedCrane}
                capabilities={createCapabilities()}
            />,
        );

        const toolbar = screen.getByRole('toolbar', {
            name: 'Asset quick actions',
        });
        const recordBtn = within(toolbar).getByRole('button', {
            name: 'Record inspection',
        });
        expect(recordBtn.className).toMatch(/\bbg-brand\b/);

        const changeStatusBtn = within(toolbar).getByRole('button', {
            name: 'Change status…',
        });
        expect(changeStatusBtn.className).not.toMatch(/\bbg-brand\b/);

        // Opening Change status… from the Overview tab opens FleetStatusModal without navigating away.
        fireEvent.click(changeStatusBtn);
        const statusDialog = screen.getByRole('dialog', {
            name: 'Change status',
        });
        expect(statusDialog).toBeInTheDocument();
        expect(statusDialog).toHaveTextContent('CRN-BLK');

        const dispatchableCrane = createAsset(
            11,
            'CRN-OK',
            'crane',
            'available',
            {
                is_dispatchable: true,
            },
        );
        rerender(
            <FleetDetailPane
                asset={dispatchableCrane}
                capabilities={createCapabilities()}
            />,
        );
        const okToolbar = screen.getByRole('toolbar', {
            name: 'Asset quick actions',
        });

        for (const button of within(okToolbar).getAllByRole('button')) {
            expect(button.className).not.toMatch(/\bbg-brand\b/);
        }
    });

    it('allows overriding lockout release via Class C BreakGlassDialog from the More menu', () => {
        vi.mocked(router.post).mockClear();
        const asset = createAsset(12, 'CRN-OVR', 'crane', 'maintenance', {
            is_dispatchable: false,
            blocking_work_orders_count: 1,
            lockout: {
                is_locked_out: true,
                lockout_reason: 'Boom limit switch fault',
                critical_defects_count: 1,
                can_override: true,
                blocking_work_order_id: 42,
            },
            maintenance_work_orders: [
                {
                    id: 42,
                    defect: 'Boom limit switch fault',
                    status: 'completed',
                    dispatch_blocking: true,
                    scheduled_at: null,
                    next_due_at: null,
                    remarks: 'Awaiting post-repair inspection',
                    work_performed: ['Replaced limit switch'],
                    parts: [],
                    completed_at: '2026-09-08T08:00:00Z',
                    released_at: null,
                },
            ],
        });

        render(
            <FleetDetailPane
                asset={asset}
                capabilities={createCapabilities({ maintain_asset: true })}
            />,
        );

        expect(
            screen.queryByRole('button', { name: 'More asset actions' }),
        ).not.toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: /release to service…/i }),
        );
        const release = screen.getByRole('dialog', {
            name: 'Release CRN-OVR to service',
        });
        fireEvent.change(within(release).getByLabelText(/work performed/i), {
            target: { value: 'Replaced limit switch' },
        });
        fireEvent.click(
            within(release).getByRole('button', {
                name: /release by managerial override/i,
            }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Release CRN-OVR by managerial override',
        });
        expect(within(dialog).getByLabelText(/override reason/i)).toHaveValue(
            '',
        );
        fireEvent.change(within(dialog).getByLabelText(/override reason/i), {
            target: { value: 'Emergency typhoon demobilization clearance' },
        });
        fireEvent.change(
            within(dialog).getByLabelText(/type the unit code to confirm/i),
            { target: { value: 'CRN-OVR' } },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Release by override' }),
        );

        expect(mockPost).toHaveBeenCalledWith(
            '/operations/maintenance/42/release',
            expect.any(Object),
        );
    });

    it('applies Free in window filter parameters via partial Inertia reload', () => {
        vi.mocked(router.get).mockClear();

        render(
            <FleetSurface
                assets={[createAsset(1, 'CRN-001', 'crane', 'available')]}
                locations={[]}
                capabilities={createCapabilities()}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: /free in window/i }),
        );

        fireEvent.change(screen.getByLabelText('Window start'), {
            target: { value: '2026-10-01T08:00' },
        });
        fireEvent.change(screen.getByLabelText('Window end'), {
            target: { value: '2026-10-01T12:00' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Apply window' }));

        const expectedFrom = encodeURIComponent(
            new Date(2026, 9, 1, 8, 0).toISOString(),
        );
        const expectedUntil = encodeURIComponent(
            new Date(2026, 9, 1, 12, 0).toISOString(),
        );

        expect(window.location.search).toContain(
            `asset_free_from=${expectedFrom}`,
        );
        expect(window.location.search).toContain(
            `asset_free_until=${expectedUntil}`,
        );
        expect(vi.mocked(router.get)).toHaveBeenCalledWith(
            expect.stringContaining(`asset_free_from=${expectedFrom}`),
            {},
            expect.objectContaining({
                only: [
                    'assets',
                    'assets_total',
                    'assets_pagination',
                    'selectedAsset',
                ],
                preserveState: true,
                preserveScroll: true,
                replace: true,
            }),
        );
    });

    it('renders FleetQueue ListPager without truncated banner when pagination is provided and displays deep-linked selectedAsset', () => {
        mockPageUrl = '/?view=assets&asset_page=1&asset=99';
        window.history.replaceState({}, '', mockPageUrl);

        render(
            <FleetSurface
                assets={[createAsset(1, 'CRN-001', 'crane', 'available')]}
                assetsTotal={75}
                pagination={{
                    current_page: 1,
                    last_page: 2,
                    per_page: 50,
                    total: 75,
                }}
                selectedAsset={createAsset(99, 'TRK-099', 'truck', 'available')}
                locations={[]}
                capabilities={createCapabilities()}
            />,
        );

        expect(screen.queryByText('Fleet list truncated')).toBeNull();
        expect(
            screen.getByRole('navigation', { name: 'Fleet asset pages' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('heading', { level: 2, name: 'Asset TRK-099' }),
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
        expect(vi.mocked(router.get)).toHaveBeenCalledWith(
            expect.stringContaining('asset_page=2'),
            {},
            expect.objectContaining({
                only: [
                    'assets',
                    'assets_total',
                    'assets_pagination',
                    'selectedAsset',
                ],
            }),
        );
    });

    it('shows whole-list server counts and filters needs attention through the URL', () => {
        mockPageUrl = '/?view=assets';
        window.history.replaceState({}, '', mockPageUrl);
        vi.mocked(router.get).mockClear();

        render(
            <FleetSurface
                assets={[createAsset(1, 'CRN-001', 'crane', 'available')]}
                assetsTotal={75}
                pagination={{
                    current_page: 1,
                    last_page: 2,
                    per_page: 50,
                    total: 75,
                    counts: {
                        listed: 75,
                        total: 75,
                        needs_attention: 7,
                        register_total: 75,
                        register_needs_attention: 7,
                        scopes: { all: 75, fleet: 60, equipment: 15 },
                        by_category: { all: 75, available: 40 },
                        exceptions: { lockouts: 2 },
                    },
                }}
                locations={[]}
                capabilities={createCapabilities()}
            />,
        );

        expect(screen.queryByText(/on this page|this page only/i)).toBeNull();
        expect(
            screen.getByRole('button', { name: 'All (75)' }),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Needs attention (7)' }),
        );

        expect(vi.mocked(router.get)).toHaveBeenCalledWith(
            expect.stringContaining('asset_attention=needs_attention'),
            {},
            expect.objectContaining({
                only: expect.arrayContaining(['assets', 'assets_pagination']),
            }),
        );
    });

    it('keeps the stale GPS filter on a paged list and says it covers this page only', async () => {
        mockPageUrl = '/?view=assets';
        window.history.replaceState({}, '', mockPageUrl);
        vi.mocked(router.get).mockClear();

        render(
            <FleetSurface
                assets={[
                    createAsset(1, 'CRN-001', 'crane', 'available'),
                    createAsset(2, 'CRN-002', 'crane', 'available'),
                ]}
                assetsTotal={75}
                pagination={{
                    current_page: 1,
                    last_page: 2,
                    per_page: 50,
                    total: 75,
                    counts: {
                        listed: 75,
                        total: 75,
                        needs_attention: 7,
                        register_total: 75,
                        register_needs_attention: 7,
                        scopes: { all: 75, fleet: 60, equipment: 15 },
                        by_category: { all: 75, available: 40 },
                        exceptions: { lockouts: 2 },
                    },
                }}
                locations={[createLocation(2, 'stale')]}
                capabilities={createCapabilities()}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Exceptions' }));
        fireEvent.click(
            screen.getByRole('menuitemcheckbox', {
                name: 'Stale GPS on this page (1)',
            }),
        );

        expect(screen.queryByText('CRN-001')).not.toBeInTheDocument();
        expect(screen.getAllByText('CRN-002').length).toBeGreaterThan(0);
        expect(vi.mocked(router.get)).not.toHaveBeenCalled();
    });

    it('displays open_unit_link without active shift and submits non-destructive Force-release unit link modal', () => {
        vi.mocked(router.post).mockClear();

        const linkedAsset = createAsset(12, 'CRN-LINK', 'crane', 'available', {
            active_operator: null,
            open_unit_link: {
                id: 77,
                user_id: 5,
                operator_name: 'Carlos Linked',
                dispatch_job_id: 301,
                linked_at: '2026-12-20T06:00:00Z',
            },
        });

        render(
            <FleetSurface
                assets={[linkedAsset]}
                locations={[]}
                capabilities={createCapabilities({ release_unit_link: true })}
            />,
        );

        expect(screen.getByText('Carlos Linked')).toBeInTheDocument();
        expect(
            screen.getByText(/No active shift running on this unit link/i),
        ).toBeInTheDocument();

        fireEvent.click(
            screen.getByRole('button', { name: 'Force-release unit link…' }),
        );
        const dialog = screen.getByRole('dialog', {
            name: 'Force-release unit link for CRN-LINK?',
        });

        // Short reason shows inline accessible error and does not post
        fireEvent.change(within(dialog).getByLabelText(/Reason/i), {
            target: { value: 'short' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Force-release unit link',
            }),
        );
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            'at least 6 characters',
        );
        expect(vi.mocked(router.post)).not.toHaveBeenCalled();

        fireEvent.change(within(dialog).getByLabelText(/Reason/i), {
            target: { value: 'Operator ended shift without unlinking tablet' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Force-release unit link',
            }),
        );
        expect(vi.mocked(router.post)).toHaveBeenCalledWith(
            '/operations/admin/assets/12/release-unit-link',
            { reason: 'Operator ended shift without unlinking tablet' },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('shows Preventive maintenance overdue badge and View work orders blocker action', () => {
        const pmAsset = {
            ...createAsset(99, 'TRK-PM-99', 'truck', 'available'),
            is_dispatchable: false,
            blocking_work_orders_count: 0,
            dispatchability: {
                is_dispatchable: false,
                blockers: [
                    {
                        code: 'preventive_maintenance',
                        label: 'Preventive maintenance overdue',
                        detail: 'Scheduled service date has passed.',
                    },
                ],
            },
        };

        render(
            <FleetDetailPane
                asset={pmAsset}
                capabilities={createCapabilities({ maintain_asset: true })}
            />,
        );

        expect(
            screen.getAllByText('Preventive maintenance overdue').length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.getByRole('button', { name: 'View work orders' }),
        ).toBeInTheDocument();
    });

    it('shows Show available assets recovery button when selected asset is unavailable', () => {
        mockPageUrl = '/?view=assets&asset=9999';
        window.history.replaceState({}, '', mockPageUrl);
        render(
            <FleetSurface
                assets={[createAsset(1, 'CRN-001', 'crane', 'available')]}
                capabilities={createCapabilities()}
                pagination={{
                    current_page: 1,
                    last_page: 1,
                    per_page: 25,
                    total: 1,
                    from: 1,
                    to: 1,
                }}
            />,
        );

        expect(
            screen.getByText('Selected asset is no longer available'),
        ).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Show available assets' }),
        );
        expect(vi.mocked(router.replace)).toHaveBeenCalled();
    });
});
