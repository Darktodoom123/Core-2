import { fireEvent, render, screen, within } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetDetailPane } from '@/components/workspace/fleet/fleet-detail-pane';
import { FleetQueue } from '@/components/workspace/fleet/fleet-queue';
import { FuelRequestDetail } from '@/components/workspace/fuel/fuel-request-detail';
import { FuelSurface } from '@/components/workspace/fuel/fuel-surface';
import { ReportsSurface } from '@/components/workspace/reports-workspace-section';
import type {
    AssetViewModel,
    FuelRequestViewModel,
    JobReportViewModel,
    LocationUpdateViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    jsonResponse,
    weeklyFuelLogRow,
    weeklyFuelSummary,
    weeklyFuelUnit,
} from '../fixtures/weekly-fuel-summary';

let mockAuthUser: { id: number; name: string } | null = {
    id: 1,
    name: 'Manager Alice',
};

vi.mock('@inertiajs/react', () => {
    return {
        usePage: () => ({
            props: {
                auth: mockAuthUser ? { user: mockAuthUser } : undefined,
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
                clearErrors: () => setErrors({}),
                reset: () => {
                    setDataState(initialValues);
                    setErrors({});
                },
                processing,
                setProcessing,
                post: vi.fn(),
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

describe('Phase 2 Factual Truth & 5-Stage Machine Challenger', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockAuthUser = { id: 1, name: 'Manager Alice' };
    });

    describe('Claim 1: GPS telemetry never claims stale coordinates as live GPS; null location renders "Location not recorded"', () => {
        const asset: AssetViewModel = {
            id: 1,
            code: 'CRN-CHALLENGE',
            name: 'Challenger Crane 100T',
            kind: 'crane',
            subtype: 'all-terrain',
            registration_number: 'REG-CHALLENGE',
            manufacturer: 'Liebherr',
            model: 'LTM-1100',
            rated_capacity: 100,
            capacity_unit: 'Tons',
            meter_type: 'Hours',
            meter_value: 2000,
            baseline_burn_rate: 18,
            burn_rate_unit: 'L/h',
            location: null, // null location!
            specifications: {},
            status: { value: 'available', label: 'Available' },
            blocking_work_orders_count: 0,
            is_dispatchable: true,
            active_operator: null,
            hos: null,
            latest_dvir: null,
            lockout: null,
            inspections: [],
            maintenance_work_orders: [],
        };

        it('never displays "Live GPS active" or "GPS Live" when telemetry is stale, even with valid coordinates', () => {
            const staleLoc: LocationUpdateViewModel = {
                id: 99,
                user: { id: 10, name: 'Driver 10' },
                job: null,
                asset: {
                    id: 1,
                    code: 'CRN-CHALLENGE',
                    name: 'Challenger Crane 100T',
                    kind: 'crane',
                },
                latitude: 14.5995,
                longitude: 120.9842,
                speed: 30,
                remarks: null,
                accuracy_metres: 5,
                source: 'gps',
                sharing_enabled: true,
                captured_at: '2026-09-06T10:00:00Z',
                received_at: '2026-09-06T10:00:05Z',
                freshness_status: 'stale',
            };

            // 1. FleetDetailPane
            const { rerender } = render(
                <FleetDetailPane
                    asset={asset}
                    assetLocation={staleLoc}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.queryByText(/Live GPS active/i),
            ).not.toBeInTheDocument();
            expect(
                screen.getByText(/^(Tracker|Phone) position, /),
            ).toBeInTheDocument();

            // 2. FleetQueue
            rerender(
                <FleetQueue
                    assets={[asset]}
                    selectedAssetId={1}
                    onSelectAsset={vi.fn()}
                    locations={[staleLoc]}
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

            expect(screen.queryByText(/GPS Live/i)).not.toBeInTheDocument();
            expect(
                screen.getByText(/^(Tracker|Phone) position, /),
            ).toBeInTheDocument();
        });

        it('renders "Location not recorded" (never "Base Yard") when asset location and telemetry are null', () => {
            render(
                <FleetDetailPane
                    asset={{ ...asset, location: null }}
                    assetLocation={null}
                    capabilities={createCapabilities()}
                />,
            );

            const where = within(
                screen.getByRole('region', { name: /at a glance$/ }),
            ).getByText('Where').parentElement!;
            expect(where).toHaveTextContent('WhereNot recorded');
            expect(screen.queryByText(/Base Yard/i)).not.toBeInTheDocument();
        });
    });

    describe('Claim 2: Fuel state machine strictly requires "verified" before logging; "approved" cannot log fuel', () => {
        const approvedRequest: FuelRequestViewModel = {
            id: 201,
            reference: 'FUEL-REQ-201',
            requester: { id: 5, name: 'Requester Bob' },
            job: null,
            asset: { id: 1, code: 'CRN-01' },
            quantity_litres: '250',
            fuel_type: 'diesel',
            purpose: 'Site work',
            status: { value: 'approved', label: 'Approved' },
            logs: [],
        };

        it('strictly blocks "Record Fuel Log" on approved request, showing only "Release fuel"', () => {
            const onTransition = vi.fn();

            render(
                <FuelRequestDetail
                    request={approvedRequest}
                    capabilities={createCapabilities({
                        verify_fuel: true,
                    })}
                    onTransition={onTransition}
                />,
            );

            // "Record Fuel Log" MUST NOT BE PRESENT
            expect(
                screen.queryByRole('button', { name: /record fuel log/i }),
            ).not.toBeInTheDocument();

            // "Release fuel" MUST BE PRESENT
            const verifyBtn = screen.getByRole('button', {
                name: /release fuel/i,
            });
            expect(verifyBtn).toBeInTheDocument();

            fireEvent.click(verifyBtn);
            expect(onTransition).toHaveBeenCalledWith(201, 'verified');
        });
    });

    describe('Claim 3: Self-review is strictly blocked when actor is requester', () => {
        const forwardedRequest: FuelRequestViewModel = {
            id: 301,
            reference: 'FUEL-REQ-301',
            requester: { id: 42, name: 'Self Operator' },
            job: null,
            asset: { id: 1, code: 'CRN-01' },
            quantity_litres: '180',
            fuel_type: 'diesel',
            purpose: 'Self-requested fuel',
            status: { value: 'forwarded', label: 'Forwarded' },
            logs: [],
        };

        it('hides approve and reject and explains the self-review block when currentUserId === requester.id', () => {
            mockAuthUser = { id: 42, name: 'Self Operator' };

            render(
                <FuelRequestDetail
                    request={forwardedRequest}
                    capabilities={createCapabilities({ approve_fuel: true })}
                    onTransition={vi.fn()}
                    currentUserId={42}
                />,
            );

            // The requester sees why they cannot decide, and no decision buttons.
            expect(screen.getByTestId('self-review-guard')).toHaveTextContent(
                /another manager has to approve or reject it/i,
            );
            expect(
                screen.queryByRole('button', { name: /approve request/i }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('button', { name: /reject request/i }),
            ).not.toBeInTheDocument();
        });
    });

    describe('Claim 4: Requested vs dispensed fuel quantities are distinguished', () => {
        it('strictly distinguishes requested litres from dispensed logs and flags missing consumption data', async () => {
            const requests: FuelRequestViewModel[] = [
                {
                    id: 401,
                    reference: 'REQ-401',
                    requester: { id: 1, name: 'Alice' },
                    job: null,
                    asset: null,
                    quantity_litres: '500',
                    fuel_type: 'diesel',
                    purpose: 'Mobilization',
                    status: { value: 'submitted', label: 'Submitted' },
                    logs: [],
                },
                {
                    id: 402,
                    reference: 'REQ-402',
                    requester: { id: 2, name: 'Bob' },
                    job: null,
                    asset: null,
                    quantity_litres: '300',
                    fuel_type: 'diesel',
                    purpose: 'Haul',
                    status: { value: 'logged', label: 'Logged' },
                    logs: [
                        {
                            id: 901,
                            quantity_litres: '290',
                            total_cost: '18850',
                            price_per_litre: '65.00',
                            hour_meter: null,
                            odometer_km: 12000,
                            is_anomaly: false,
                            effective_burn_rate: null, // no prior meter!
                            recorded_at: '2026-09-06T10:00:00Z',
                            recorded_by: { id: 2, name: 'Bob' },
                            receipt_path: null,
                            fuel_station: null,
                            remarks: null,
                        },
                    ],
                },
            ];

            window.history.replaceState(
                {},
                '',
                '/?view=fuel&fuel_tab=consumption&fuel_status=logged',
            );
            vi.stubGlobal(
                'fetch',
                vi.fn().mockResolvedValue(
                    jsonResponse(
                        weeklyFuelSummary({
                            over_expected: [],
                            by_asset: [
                                weeklyFuelUnit({
                                    total_litres: 290,
                                    average_burn_rate: null,
                                    baseline_burn_rate: null,
                                    over_percent: null,
                                }),
                            ],
                            logs: {
                                data: [
                                    weeklyFuelLogRow(
                                        {
                                            quantity_litres: '290',
                                            display_burn_rate: null,
                                        },
                                        { quantity_litres: '800' },
                                    ),
                                ],
                                meta: {
                                    current_page: 1,
                                    last_page: 1,
                                    per_page: 25,
                                    total: 1,
                                },
                            },
                        }),
                    ),
                ),
            );
            render(
                <FuelSurface
                    requests={requests}
                    capabilities={createCapabilities()}
                />,
            );

            // Received litres come from the log, never from the request.
            const consumption = await screen.findByRole('region', {
                name: 'Refuels logged this week',
            });
            expect(consumption).toHaveTextContent('290 L');
            expect(consumption).not.toHaveTextContent('800');

            // Without an expected rate the week is not called normal.
            expect(
                screen.getByText('No unit could be checked this week.'),
            ).toBeInTheDocument();
            expect(screen.queryByText(/No unit used 15%/)).toBeNull();
            vi.unstubAllGlobals();
            window.history.replaceState({}, '', '/');
        });
    });

    describe('Claim 5 & 6: Job report attachments and work intervals truthfulness', () => {
        beforeEach(() => {
            window.history.replaceState(
                {},
                '',
                '/operations?report=jobs&days=all',
            );
        });

        const report: JobReportViewModel = {
            id: 501,
            dispatch_job_id: 1501,
            job: {
                id: 1501,
                reference: 'JOB-501',
                title: 'Adversarial Report Test',
            },
            author: { id: 88, name: 'Operator Jack' },
            work_summary: 'Erected crane section',
            remarks: null,
            started_at: '2026-09-01T08:00:00Z',
            ended_at: '2026-09-01T14:15:00Z',
            submitted_at: '2026-09-01T15:00:00Z',
            ending_meter_value: 4500,
            meter_type: 'engine_hours',
            latitude: null,
            longitude: null,
            signer_name: null,
            signer_role: null,
            signed_at: null,
            delay_logs: [],
            attachments: [
                {
                    id: 1,
                    kind: 'site_photo',
                    original_filename: 'job_site.jpg',
                    size_bytes: 102400,
                    mime_type: 'image/jpeg',
                    checksum_sha256: 'abc123sha256',
                    download_url: '/download/1',
                },
            ],
            cross_references: {},
        };

        it('labels attachments as "attachments" / "field documentation files", never "verified attachments"', () => {
            render(
                <ReportsSurface
                    reports={[report]}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(screen.getByRole('button', { name: /JOB-501/ }));
            const detail = screen.getByRole('region', {
                name: 'Completion record details',
            });

            // Files are listed with their recorded checksum, never "verified"
            expect(detail).toHaveTextContent('Files (1)');
            expect(detail).toHaveTextContent('SHA-256');
            expect(detail).not.toHaveTextContent(/verified|validated/i);

            // Client sign-off missing -> the warning is shown
            expect(detail).toHaveTextContent('No client sign-off recorded.');
        });

        it('strictly labels duration as elapsed time, not billable or productive hours', () => {
            render(
                <ReportsSurface
                    reports={[report]}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            fireEvent.click(screen.getByRole('button', { name: /JOB-501/ }));
            const detail = screen.getByRole('region', {
                name: 'Completion record details',
            });

            expect(detail).toHaveTextContent('Elapsed6h 15m');
            expect(
                screen.queryByText(/billable hours/i),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByText(/productive hours/i),
            ).not.toBeInTheDocument();
        });
    });
});
