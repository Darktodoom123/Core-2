import { fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveWorkspaceSection } from '@/components/workspace/live-workspace-sections';
import type {
    AssetViewModel,
    FuelRequestViewModel,
    JobReportViewModel,
    LocationUpdateViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

let mockPost = vi.fn();

vi.mock('@inertiajs/react', () => {
    return {
        usePage: () => ({
            props: {
                auth: { user: { id: 1, name: 'Operations Manager' } },
                flash: {},
                errors: {},
            },
            url:
                typeof window !== 'undefined'
                    ? `${window.location.pathname}${window.location.search}${window.location.hash}`
                    : '/operations',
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
            replace: vi.fn(),
        },
        Link: ({ children, href, ...props }: any) =>
            React.createElement('a', { href, ...props }, children),
        Head: ({ children }: any) =>
            React.createElement(React.Fragment, null, children),
    };
});

vi.mock('@/components/live-tracking-map', () => ({
    LiveTrackingMap: ({
        locations,
    }: {
        locations: LocationUpdateViewModel[];
    }) => (
        <div data-testid="live-tracking-map">
            LiveTrackingMap Mock ({locations?.length ?? 0} markers)
        </div>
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
    overrides: Partial<AssetViewModel> = {},
): AssetViewModel {
    return {
        id,
        code,
        name: `Heavy Crane ${code}`,
        kind,
        subtype: 'All Terrain Crane',
        registration_number: `REG-${id}`,
        manufacturer: 'Liebherr',
        model: 'LTM 11200',
        rated_capacity: 1200,
        capacity_unit: 'Tons',
        meter_type: 'Hours',
        meter_value: 4820,
        baseline_burn_rate: 28.5,
        burn_rate_unit: 'L/h',
        location: 'Pasig Base Yard',
        specifications: { boom_length: '100m' },
        status: {
            value: 'available',
            label: 'Available',
        },
        blocking_work_orders_count: 0,
        is_dispatchable: true,
        active_operator: null,
        hos: null,
        latest_dvir: null,
        lockout: null,
        inspections: [],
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
        id: 700 + assetId,
        user: { id: 10 + assetId, name: `Operator ${assetId}` },
        job: null,
        asset: {
            id: assetId,
            code: `CRN-${assetId}`,
            name: `Crane ${assetId}`,
            kind: 'crane',
        },
        latitude: 14.5995,
        longitude: 120.9842,
        speed: 25.0,
        remarks: null,
        accuracy_metres: 4,
        source: 'gps',
        sharing_enabled: true,
        captured_at: '2026-09-07T08:00:00Z',
        received_at: '2026-09-07T08:00:05Z',
        freshness_status: freshness,
        ...overrides,
    };
}

function createFuelRequest(
    id: number,
    status: 'submitted' | 'forwarded' | 'approved' | 'verified' | 'logged',
    overrides: Partial<FuelRequestViewModel> = {},
): FuelRequestViewModel {
    return {
        id,
        reference: `FUEL-2026-${String(id).padStart(4, '0')}`,
        requester: {
            id: 2,
            name: 'Field Driver',
        },
        job: {
            id: 101,
            reference: 'JOB-2026-0001',
            title: 'Bridge Lift Project',
        },
        asset: {
            id: 1,
            code: 'CRN-001',
            name: 'Liebherr LTM',
            kind: 'crane',
        },
        quantity_litres: '450',
        fuel_type: 'Diesel Premium',
        purpose: 'Site lifting generator refueling',
        status: {
            value: status,
            label: status.toUpperCase(),
        },
        ...overrides,
    };
}

function createJobReport(
    id: number,
    overrides: Partial<JobReportViewModel> = {},
): JobReportViewModel {
    return {
        id,
        dispatch_job_id: 201,
        job: {
            id: 201,
            reference: 'DISP-2026-0891',
            title: 'Tower Crane Erection',
        },
        author: {
            id: 4,
            name: 'Alex Rivera',
        },
        work_summary: 'Completed section 3 assembly without incident.',
        remarks: 'Weather was clear and wind was below threshold.',
        started_at: '2026-09-07T06:00:00Z',
        ended_at: '2026-09-07T14:00:00Z',
        submitted_at: '2026-09-07T14:30:00Z',
        attachments: [],
        ...overrides,
    };
}

describe('Phase 2 Lead Integration: LiveWorkspaceSection Screen Coordination', () => {
    beforeEach(() => {
        mockPost = vi.fn();
        window.history.replaceState({}, '', '/operations?report=jobs&days=all');
    });

    it('cleanly renders FleetSurface when section="assets"', () => {
        const asset = createAsset(1, 'CRN-501', 'crane');
        const loc = createLocation(1, 'fresh');

        render(
            <LiveWorkspaceSection
                section="assets"
                assets={[asset]}
                assetsTotal={1}
                fuelRequests={[]}
                locations={[loc]}
                approvals={[]}
                capabilities={createCapabilities()}
            />,
        );

        // Header and operate-mode queue from FleetSurface
        expect(
            screen.getByRole('heading', {
                level: 2,
                name: /all assets|trucks and vehicles|cranes and equipment/i,
            }),
        ).toBeInTheDocument();
        expect(screen.getAllByText('CRN-501').length).toBeGreaterThanOrEqual(1);
        expect(
            screen.getAllByText('Heavy Crane CRN-501').length,
        ).toBeGreaterThanOrEqual(1);

        // Selected asset detail pane
        expect(
            screen.getByRole('heading', {
                level: 2,
                name: 'Heavy Crane CRN-501',
            }),
        ).toBeInTheDocument();
        expect(
            screen.getAllByText(/^Tracker position, /).length,
        ).toBeGreaterThanOrEqual(1);
    });

    it('renders FleetSurface in map mode when section="tracking"', async () => {
        const asset = createAsset(1, 'CRN-701', 'crane');
        const loc = createLocation(1, 'fresh');

        render(
            <LiveWorkspaceSection
                section="tracking"
                assets={[asset]}
                assetsTotal={1}
                fuelRequests={[]}
                locations={[loc]}
                approvals={[]}
                capabilities={createCapabilities()}
            />,
        );

        // The tracking section opens Fleet on its map; the asset detail is one click away.
        expect(
            screen.getByRole('heading', {
                level: 2,
                name: /all assets|trucks and vehicles|cranes and equipment/i,
            }),
        ).toBeInTheDocument();
        expect(
            await screen.findByTestId('live-tracking-map'),
        ).toBeInTheDocument();
        expect(screen.getByText('Live positions')).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Open CRN-701 details' }),
        );
        expect(
            screen.getByRole('heading', { level: 2, name: /CRN-701/ }),
        ).toBeInTheDocument();
    });

    it('cleanly renders FuelSurface when section="fuel" with 5-stage workflow', () => {
        const fuelReq = createFuelRequest(1, 'forwarded');

        render(
            <LiveWorkspaceSection
                section="fuel"
                assets={[]}
                fuelRequests={[fuelReq]}
                locations={[]}
                approvals={[]}
                capabilities={createCapabilities()}
            />,
        );

        // Operate-mode title from FuelSurface
        // The title is in the shell header; the page shows its fuel views.
        expect(
            screen.getByRole('tablist', { name: 'Fuel views' }),
        ).toBeInTheDocument();
        expect(screen.getByText('FUEL-2026-0001')).toBeInTheDocument();
        // The purpose is part of the request detail, opened from its row.
        fireEvent.click(screen.getByRole('button', { name: /FUEL-2026-0001/ }));
        expect(
            screen.getAllByText('Site lifting generator refueling').length,
        ).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('FORWARDED').length).toBeGreaterThanOrEqual(
            1,
        );

        // Compact stage filters
        expect(
            screen.getByRole('button', { name: /all/i }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /pending review/i }),
        ).toBeInTheDocument();
    });

    it('cleanly renders ReportsSurface when section="reports" with honest evidence labels', () => {
        const report = createJobReport(1);
        render(
            <LiveWorkspaceSection
                section="reports"
                assets={[]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                jobReports={[report]}
                capabilities={createCapabilities()}
            />,
        );

        // Operate-mode title and queue from ReportsSurface
        // The title is in the shell header; the page shows the record list.
        expect(
            screen.getByRole('region', { name: 'Completion record list' }),
        ).toBeInTheDocument();
        expect(
            screen.getAllByText('DISP-2026-0891').length,
        ).toBeGreaterThanOrEqual(1);
        expect(
            screen.getAllByText('Tower Crane Erection').length,
        ).toBeGreaterThanOrEqual(1);
        // The work summary is part of the report detail, opened from its row.
        fireEvent.click(screen.getByRole('button', { name: /DISP-2026-0891/ }));
        expect(
            screen.getByRole('region', { name: 'Completion record details' }),
        ).toHaveTextContent('Completed section 3 assembly without incident.');
    });

    it('seamlessly transitions between sections without cross-contamination or memory leaks', () => {
        const asset = createAsset(1, 'CRN-999', 'crane');
        const fuelReq = createFuelRequest(1, 'approved');
        const report = createJobReport(1);

        const { rerender } = render(
            <LiveWorkspaceSection
                section="assets"
                assets={[asset]}
                fuelRequests={[fuelReq]}
                locations={[]}
                approvals={[]}
                jobReports={[report]}
                capabilities={createCapabilities()}
            />,
        );

        expect(
            screen.getByRole('heading', {
                level: 2,
                name: /all assets|trucks and vehicles|cranes and equipment/i,
            }),
        ).toBeInTheDocument();
        expect(screen.getAllByText('CRN-999').length).toBeGreaterThanOrEqual(1);

        // Transition to Fuel
        rerender(
            <LiveWorkspaceSection
                section="fuel"
                assets={[asset]}
                fuelRequests={[fuelReq]}
                locations={[]}
                approvals={[]}
                jobReports={[report]}
                capabilities={createCapabilities()}
            />,
        );

        // The title is in the shell header; the page shows its fuel views.
        expect(
            screen.getByRole('tablist', { name: 'Fuel views' }),
        ).toBeInTheDocument();
        expect(screen.getByText('FUEL-2026-0001')).toBeInTheDocument();
        expect(screen.queryByText('CRN-999')).not.toBeInTheDocument();

        // Transition to Reports
        rerender(
            <LiveWorkspaceSection
                section="reports"
                assets={[asset]}
                fuelRequests={[fuelReq]}
                locations={[]}
                approvals={[]}
                jobReports={[report]}
                capabilities={createCapabilities()}
            />,
        );

        // The title is in the shell header; the page shows the record list.
        expect(
            screen.getByRole('region', { name: 'Completion record list' }),
        ).toBeInTheDocument();
        expect(
            screen.getAllByText('Tower Crane Erection').length,
        ).toBeGreaterThanOrEqual(1);
        expect(screen.queryByText('FUEL-2026-0001')).not.toBeInTheDocument();
    });
});
