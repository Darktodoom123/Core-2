import { render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationsOverviewDashboard } from '@/components/dashboards/operations-overview-dashboard';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    FuelRequestViewModel,
    LocationUpdateViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
    WorkspaceUserViewModel,
} from '@/types/workspace';

let mockAuthRole = 'system_administrator';
let mockAuthRoleLabel = 'System Administrator';

vi.mock('@inertiajs/react', () => ({
    Link: ({
        children,
        href,
        ...props
    }: {
        children: React.ReactNode;
        href: string;
        [key: string]: unknown;
    }) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
    usePage: () => ({
        props: {
            auth: {
                user: { id: 1, name: 'Admin User' },
                role: mockAuthRole,
                role_label: mockAuthRoleLabel,
            },
            flash: {},
            errors: {},
        },
        url: '/?view=overview',
        component: 'Operations',
        version: null,
    }),
}));

vi.mock('@/components/dashboards/live-tracking-preview', () => ({
    LiveTrackingPreview: ({
        onOpenTracking,
    }: {
        onOpenTracking?: () => void;
    }) => (
        <div data-testid="live-tracking-preview">
            <button onClick={onOpenTracking}>Mock Live Tracking</button>
        </div>
    ),
}));

describe('OperationsOverviewDashboard', () => {
    const mockOnSectionChange = vi.fn();

    const capabilities: WorkspaceCapabilities = {
        manage_dispatch: true,
        view_analytics: true,
        approve_requests: true,
        execute_actions: true,
    } as unknown as WorkspaceCapabilities;

    const availableSections: WorkspaceSection[] = [
        'overview',
        'dispatch',
        'assets',
        'fuel',
        'approvals',
        'users',
        'audit',
        'gpt-recommendations',
        'sos',
    ];

    const mockJobs: DispatchJobViewModel[] = [
        {
            id: 1,
            reference: 'JOB-101',
            title: 'Downtown Crane Lift',
            client: 'Metro Builders',
            site: 'Tower 4',
            status: { value: 'dispatched', label: 'Dispatched' },
            priority: { value: 'priority', label: 'Priority' },
            scheduled_start: '2026-09-13T09:00:00Z',
            scheduled_end: '2026-09-13T17:00:00Z',
            personnel_assignments: [],
            asset_assignments: [],
            requirements: [],
            version: 1,
            updated_at: '2026-09-13T08:00:00Z',
        } as unknown as DispatchJobViewModel,
    ];

    const mockAssets: AssetViewModel[] = [
        {
            id: 10,
            code: 'CR-01',
            name: 'Liebherr LTM 1050',
            kind: 'crane',
            status: { value: 'assigned', label: 'Assigned' },
            blocking_work_orders_count: 0,
        } as unknown as AssetViewModel,
    ];

    const mockFuelRequests: FuelRequestViewModel[] = [
        {
            id: 20,
            asset: { id: 10, code: 'CR-01' },
            quantity_litres: '150',
            status: { value: 'submitted', label: 'Submitted' },
        } as unknown as FuelRequestViewModel,
    ];

    const mockLocations: LocationUpdateViewModel[] = [
        {
            id: 30,
            user: { id: 1, name: 'Field Operator' },
            asset: { id: 10, code: 'CR-01', name: 'Crane 01', kind: 'crane' },
            freshness_status: 'fresh',
            recorded_at: '2026-09-13T12:00:00Z',
        } as unknown as LocationUpdateViewModel,
    ];

    const mockUsers: WorkspaceUserViewModel[] = [
        {
            id: 1,
            name: 'Admin User',
            email: 'admin@core2.test',
            role: 'system_administrator',
            role_label: 'System Administrator',
            is_active: true,
            credentials: [
                {
                    id: 101,
                    kind: 'Driver License',
                    credential_type: 'Class A CDL',
                    is_expired: true,
                    expires_soon: false,
                    expires_at: '2026-08-01',
                },
                {
                    id: 102,
                    kind: 'OSHA 30',
                    credential_type: 'Safety Certification',
                    is_expired: false,
                    expires_soon: true,
                    expires_at: '2026-09-20',
                },
            ],
        } as unknown as WorkspaceUserViewModel,
        {
            id: 2,
            name: 'Suspended Operator',
            email: 'operator@core2.test',
            role: 'driver',
            role_label: 'Field Operator',
            is_active: false,
            suspended_at: '2026-09-01T00:00:00Z',
            credentials: [],
        } as unknown as WorkspaceUserViewModel,
    ];

    beforeEach(() => {
        vi.clearAllMocks();
        mockAuthRole = 'system_administrator';
        mockAuthRoleLabel = 'System Administrator';

        vi.stubGlobal(
            'fetch',
            vi.fn().mockImplementation((url: string) => {
                if (url.includes('/operations/admin/health')) {
                    return Promise.resolve({
                        ok: true,
                        json: () =>
                            Promise.resolve({
                                status: 'healthy',
                                services: {
                                    database: {
                                        status: 'Operational',
                                        latency_ms: 1.4,
                                    },
                                    cache: {
                                        status: 'Operational',
                                        latency_ms: 0.8,
                                    },
                                    outbox: {
                                        status: 'Operational',
                                        failed: 0,
                                        pending: 0,
                                        delivered: 12,
                                    },
                                    queues: {
                                        status: 'Operational',
                                        failed_jobs: 0,
                                        pending_jobs: 0,
                                    },
                                },
                            }),
                    });
                }

                if (url.includes('/operations/dispatch-desk/jobs')) {
                    return Promise.resolve({
                        ok: true,
                        status: 200,
                        json: () =>
                            Promise.resolve({
                                jobs: [],
                                total: 0,
                                last_page: 1,
                            }),
                    });
                }

                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve({}),
                });
            }),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('gives operations managers Today: Do now, the agenda and readiness', async () => {
        mockAuthRole = 'operations_manager';
        mockAuthRoleLabel = 'Operations Manager';

        render(
            <OperationsOverviewDashboard
                jobs={mockJobs}
                assets={mockAssets}
                fuelRequests={[
                    {
                        ...mockFuelRequests[0],
                        reference: 'FR-20',
                        fuel_type: 'diesel',
                        requester: { id: 3, name: 'Field Operator' },
                        logs: [],
                    } as unknown as FuelRequestViewModel,
                ]}
                locations={mockLocations}
                approvals={[]}
                users={mockUsers}
                capabilities={
                    {
                        ...capabilities,
                        forward_fuel: true,
                    } as WorkspaceCapabilities
                }
                availableSections={availableSections}
                onSectionChange={mockOnSectionChange}
            />,
        );

        const doNow = screen.getByRole('region', { name: 'Do now' });

        // The waiting fuel request is a decision for this manager.
        expect(doNow).toHaveTextContent('150 L');
        expect(
            screen.getByRole('region', { name: 'Readiness' }),
        ).toHaveTextContent('Live tracking · 1 of 1 reporting now');
        expect(
            await screen.findByText('No dispatches are scheduled for today.'),
        ).toBeInTheDocument();

        // The old dashboard pieces and the map are gone from Today.
        expect(
            screen.queryByRole('heading', { name: /operation dashboard/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByTestId('live-tracking-preview'),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Users & Credentials/i }),
        ).not.toBeInTheDocument();
    });

    it('opens the map with its view param from the readiness card', () => {
        mockAuthRole = 'operations_manager';

        render(
            <OperationsOverviewDashboard
                jobs={[]}
                assets={mockAssets}
                fuelRequests={[]}
                locations={mockLocations}
                approvals={[]}
                capabilities={capabilities}
                availableSections={availableSections}
                onSectionChange={mockOnSectionChange}
            />,
        );

        screen.getByRole('button', { name: 'Open map' }).click();

        expect(mockOnSectionChange).toHaveBeenCalledWith('assets', {
            params: { asset_view: 'map' },
        });
    });

    it('gives administrators Today with credential and account items', async () => {
        render(
            <OperationsOverviewDashboard
                jobs={[]}
                assets={[]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                users={mockUsers}
                capabilities={capabilities}
                availableSections={['overview', 'users']}
                onSectionChange={mockOnSectionChange}
            />,
        );

        const doNow = screen.getByRole('region', { name: 'Do now' });

        expect(doNow).toHaveTextContent('1 credential expired');
        expect(doNow).toHaveTextContent('1 account suspended');
        expect(await screen.findByText('System health')).toBeInTheDocument();
    });
});
