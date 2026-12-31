import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationsOverviewDashboard } from '@/components/dashboards/operations-overview-dashboard';
import type {
    AssetViewModel,
    SosIncidentViewModel,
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

    it('gives operations managers the v3 Today: Next decision, the agenda and readiness', async () => {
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

        // No decision and no total until today's jobs are checked: they move.
        expect(
            screen.getByRole('region', { name: 'Checking what needs you…' }),
        ).toHaveTextContent(/Next decision(?! ·)/);
        expect(
            screen.queryByRole('region', { name: /^Fuel request/ }),
        ).not.toBeInTheDocument();
        expect(
            screen.getByRole('region', { name: 'Readiness' }),
        ).toHaveTextContent(/\d+ of \d+ ready now · \d+ free · \d+ on a job/);
        expect(
            await screen.findByText('No dispatches are scheduled for today.'),
        ).toBeInTheDocument();
        // The waiting fuel request is a decision for this manager.
        expect(
            await screen.findByRole('region', {
                name: /^Fuel request · 150 L diesel$/,
            }),
        ).toHaveTextContent(/Next decision · 1 of \d/);

        // The old dashboard pieces are gone from Today.
        expect(
            screen.queryByRole('heading', { name: /operation dashboard/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /Users & Credentials/i }),
        ).not.toBeInTheDocument();
    });

    it('names the units and people nobody can send out, with a way to each list', () => {
        mockAuthRole = 'operations_manager';
        const blockedCrane = {
            ...mockAssets[0],
            id: 204,
            code: 'CRN-204',
            kind: 'mobile_crane',
            status: { value: 'available', label: 'Available' },
            is_dispatchable: false,
            blocking_work_orders_count: 0,
            dispatchability: {
                is_dispatchable: false,
                blockers: [
                    {
                        code: 'inspection',
                        label: 'Workshop inspection required',
                        detail: '',
                    },
                ],
            },
        } as unknown as AssetViewModel;

        render(
            <OperationsOverviewDashboard
                jobs={[]}
                assets={[blockedCrane]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                users={[]}
                crewStanding={{
                    total: 22,
                    held: [
                        {
                            id: 14,
                            name: 'Ernesto Villanueva',
                            state: 'blocked',
                            reason: 'No driver licence recorded',
                        },
                    ],
                }}
                heldUnitTotal={7}
                capabilities={capabilities}
                availableSections={['overview', 'assets', 'assign']}
                onSectionChange={mockOnSectionChange}
            />,
        );

        const card = screen.getByRole('region', { name: 'Readiness' });
        expect(card).toHaveTextContent("7 units can't go out");
        expect(card).toHaveTextContent('and 6 more');
        expect(card).toHaveTextContent('CRN-204: Workshop inspection required');
        expect(card).toHaveTextContent("1 of 22 operators can't be assigned");
        expect(card).toHaveTextContent(
            'Ernesto Villanueva: No driver licence recorded',
        );

        fireEvent.click(screen.getByRole('button', { name: 'See units' }));
        expect(mockOnSectionChange).toHaveBeenLastCalledWith('assets', {
            params: { asset_attention: 'needs_attention' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'See operators' }));
        expect(mockOnSectionChange).toHaveBeenLastCalledWith(
            'assign',
            undefined,
        );
    });

    it('opens Fleet from the readiness card', () => {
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

        screen.getByRole('button', { name: 'Fleet →' }).click();

        expect(mockOnSectionChange).toHaveBeenCalledWith('assets', undefined);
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

    it('leaves an active SOS to the strip and does not call the day all clear', () => {
        render(
            <OperationsOverviewDashboard
                jobs={[]}
                assets={[]}
                fuelRequests={[]}
                locations={[]}
                approvals={[]}
                users={[]}
                activeSosIncidents={[
                    {
                        id: 'sos-1',
                        status: { value: 'active', label: 'Active' },
                        category: { value: 'medical', label: 'Medical' },
                        worker: { id: 9, name: 'Rey Santos' },
                        received_at: new Date().toISOString(),
                    } as unknown as SosIncidentViewModel,
                ]}
                capabilities={capabilities}
                availableSections={['overview', 'sos']}
                onSectionChange={mockOnSectionChange}
            />,
        );

        const doNow = screen.getByRole('region', { name: 'Do now' });

        expect(doNow).not.toHaveTextContent('Rey Santos');
        expect(
            within(doNow).queryByRole('button', { name: /View incident/ }),
        ).not.toBeInTheDocument();
        expect(doNow).not.toHaveTextContent('All clear');
        expect(doNow).toHaveTextContent('Nothing else is waiting');
    });
});
