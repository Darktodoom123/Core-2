import { fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveWorkspaceSection } from '@/components/workspace/live-workspace-sections';
import { ReportsSurface } from '@/components/workspace/reports-workspace-section';
import type {
    AssetViewModel,
    JobReportViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

let mockPageErrors: Record<string, string> = {};

vi.mock('@inertiajs/react', () => {
    return {
        usePage: () => ({
            props: {
                auth: { user: { id: 1, name: 'Operations Manager' } },
                flash: {},
                errors: mockPageErrors,
            },
            url: window.location.pathname + window.location.search,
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
            replace: vi.fn(({ url }: { url: string }) => {
                window.history.replaceState(window.history.state, '', url);
            }),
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
        create_client: true,
        create_service_request: true,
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
        maintenance_work_orders: [],
        ...overrides,
    };
}

function createReport(
    id: number,
    workSummary: string,
    overrides: Partial<JobReportViewModel> = {},
): JobReportViewModel {
    return {
        id,
        dispatch_job_id: 1000 + id,
        job: {
            id: 1000 + id,
            reference: `JOB-${1000 + id}`,
            title: `Job Title ${id}`,
        },
        author: {
            id: 200 + id,
            name: `Operator ${id}`,
        },
        work_summary: workSummary,
        remarks: `Remarks for ${id}`,
        started_at: '2026-09-01T08:00:00Z',
        ended_at: '2026-09-01T12:00:00Z',
        submitted_at: '2026-09-01T12:30:00Z',
        attachments: [],
        ...overrides,
    };
}

const reportDetail = () =>
    screen.queryByRole('region', { name: 'Completion record details' });

function reports101And102() {
    return [
        createReport(101, 'Crane setup at North Pier Alpha'),
        createReport(102, 'Foundation concrete pour at Beta Site'),
    ];
}

describe('Phase 1 Empirical Challenge: Selection Invariants & State Isolation', () => {
    beforeEach(() => {
        mockPageErrors = {};
        window.history.replaceState({}, '', '/operations');
    });

    describe('Invariant 1: AssetsSurface Selection and Filtering Invariant', () => {
        it('keeps the selected detail visible and explains when a category filter hides it', () => {
            const assets: AssetViewModel[] = [
                createAsset(1, 'CRN-001', 'crane', 'available'),
                createAsset(2, 'TRK-002', 'truck', 'available'),
                createAsset(3, 'TRK-003', 'truck', 'available'),
            ];

            render(
                <LiveWorkspaceSection
                    section="assets"
                    assets={assets}
                    fuelRequests={[]}
                    locations={[]}
                    approvals={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // Initially CRN-001 is selected (first asset)
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();

            // Filter by "Transport" (excludes CRN-001 from the visible queue)
            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Filter assets: All assets',
                }),
            );
            fireEvent.click(
                screen.getByRole('menuitemradio', { name: 'Transport (2)' }),
            );

            // The map/list selection remains authoritative and the mismatch is explicit.
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByText('Selected asset is outside the filtered list'),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: 'Show selected asset' }),
            );
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();
            expect(
                screen.queryByText(
                    'Selected asset is outside the filtered list',
                ),
            ).not.toBeInTheDocument();
        });

        it('keeps the selected detail available and explains when search excludes it', () => {
            const assets: AssetViewModel[] = [
                createAsset(1, 'CRN-001', 'crane', 'available'),
                createAsset(2, 'TRK-002', 'truck', 'available'),
            ];

            render(
                <LiveWorkspaceSection
                    section="assets"
                    assets={assets}
                    fuelRequests={[]}
                    locations={[]}
                    approvals={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();

            // Search for an asset code that does not exist
            const searchInput = screen.getByPlaceholderText(
                /search code, name, model/i,
            );
            fireEvent.change(searchInput, {
                target: { value: 'NONEXISTENT-CODE-999' },
            });

            // Keep current detail context and explain why the matching queue is empty.
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByText('No units match "NONEXISTENT-CODE-999"'),
            ).toBeInTheDocument();
            expect(
                screen.getByText('Selected asset is outside the filtered list'),
            ).toBeInTheDocument();

            // The recovery action restores the selected row in the queue.
            fireEvent.click(
                screen.getByRole('button', { name: 'Show selected asset' }),
            );
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();
            expect(
                screen.queryByText(
                    'Selected asset is outside the filtered list',
                ),
            ).not.toBeInTheDocument();
        });
    });

    describe('Invariant 2: ReportsSurface Selection and Filtering Invariant', () => {
        it('closes the open record when the server answers without it', () => {
            window.history.replaceState(
                {},
                '',
                '/?view=reports&job_report=101',
            );
            const reports: JobReportViewModel[] = [
                createReport(101, 'Crane setup at North Pier Alpha'),
                createReport(102, 'Foundation concrete pour at Beta Site'),
                createReport(103, 'Girder placement at Gamma Site'),
            ];

            const { rerender } = render(
                <ReportsSurface
                    reports={reports}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );
            expect(reportDetail()).toHaveTextContent(
                'Crane setup at North Pier Alpha',
            );

            rerender(
                <ReportsSurface
                    reports={reports.slice(1)}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // No zombie Report 101, and no other report silently put in its place.
            expect(reportDetail()).toBeNull();
            expect(screen.queryByText('JOB-1101')).not.toBeInTheDocument();
            expect(screen.getByText('JOB-1102')).toBeInTheDocument();
        });

        it('shows the filter empty state when the server finds no match', () => {
            window.history.replaceState(
                {},
                '',
                '/?view=reports&report_search=Z_IMPOSSIBLE_QUERY_9999&job_report=101',
            );

            render(
                <ReportsSurface
                    reports={[]}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(reportDetail()).toBeNull();
            expect(
                screen.getByText('No records match this search'),
            ).toBeInTheDocument();
            expect(
                screen.getByRole('button', { name: 'Clear search' }),
            ).toBeInTheDocument();
        });
    });

    describe('State Isolation 2: Rejection Validation Errors do NOT Pop Open Submit Modal', () => {
        it('does not open the submit report drawer when global page errors exist', () => {
            // Simulate global page errors (e.g. returned by server on rejection error)
            mockPageErrors = {
                reason: 'The decision reason must be at least 10 characters.',
                general: 'Failed to process report review action.',
            };

            render(
                <ReportsSurface
                    reports={reports101And102().slice(0, 1)}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.queryByText('Submit Job Completion Report'),
            ).not.toBeInTheDocument();
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });
    describe('Adversarial Stress Harness: Edge Cases & Rapid State Transitions', () => {
        it('handles dynamic prop removal of selected asset without throwing or retaining stale reference', () => {
            const initialAssets: AssetViewModel[] = [
                createAsset(1, 'CRN-001', 'crane', 'available'),
                createAsset(2, 'CRN-002', 'crane', 'available'),
                createAsset(3, 'TRK-003', 'truck', 'available'),
            ];

            const { rerender } = render(
                <LiveWorkspaceSection
                    section="assets"
                    assets={initialAssets}
                    fuelRequests={[]}
                    locations={[]}
                    approvals={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // Explicitly select Asset 2 (CRN-002)
            const asset2Btn = screen.getByRole('button', {
                name: /Asset CRN-002/i,
            });
            fireEvent.click(asset2Btn);
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-002',
                }),
            ).toBeInTheDocument();

            // Simulate realtime websocket update where Asset 2 is deleted / removed from array
            const updatedAssets = [
                createAsset(1, 'CRN-001', 'crane', 'available'),
                createAsset(3, 'TRK-003', 'truck', 'available'),
            ];

            rerender(
                <LiveWorkspaceSection
                    section="assets"
                    assets={updatedAssets}
                    fuelRequests={[]}
                    locations={[]}
                    approvals={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // Asset 2 no longer exists. Do not silently replace its details with another asset.
            expect(
                screen.queryByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-002',
                }),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).not.toBeInTheDocument();
            expect(
                screen.getByText('Selected asset is no longer available'),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: /Asset CRN-001/i }),
            );
            expect(
                screen.getByRole('heading', {
                    level: 2,
                    name: 'Asset CRN-001',
                }),
            ).toBeInTheDocument();
        });

        it('renders graceful initial EmptyState when assets or reports collections are completely empty', () => {
            const { unmount } = render(
                <LiveWorkspaceSection
                    section="assets"
                    assets={[]}
                    fuelRequests={[]}
                    locations={[]}
                    approvals={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(screen.getByText('No assets available')).toBeInTheDocument();
            unmount();

            render(
                <ReportsSurface
                    reports={[]}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            expect(
                screen.getByText('No completion records yet'),
            ).toBeInTheDocument();
        });

        it('handles a search with no match without retaining zombie selections', () => {
            window.history.replaceState(
                {},
                '',
                '/?view=reports&report_search=Beta%20Site&job_report=101',
            );

            render(
                <ReportsSurface
                    reports={[]}
                    exports={[]}
                    capabilities={createCapabilities()}
                />,
            );

            // The server found nothing for the search: no zombie Report 101.
            expect(reportDetail()).toBeNull();
            expect(
                screen.getByText('No records match this search'),
            ).toBeInTheDocument();
        });
    });
});
