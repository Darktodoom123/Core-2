import { fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetMaintenanceSection } from '@/components/workspace/fleet/fleet-maintenance-section';
import type { AssetViewModel } from '@/types/workspace';

let mockPost = vi.fn();
let serverErrors: Record<string, string> = {};

vi.mock('@inertiajs/react', () => {
    return {
        useForm: (initialValues: any) => {
            const [data, setDataState] = useState(initialValues);
            const [errors, setErrors] = useState<Record<string, string>>({});
            const [processing, setProcessing] = useState(false);
            let transformer: (d: any) => any = (d) => d;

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
                post: (url: string, options?: any) => {
                    mockPost(url, { data: transformer(data), options });
                    options?.onSuccess?.();
                },
                errors: { ...errors, ...serverErrors },
                setErrors,
                processing,
                setProcessing,
                reset: vi.fn(),
                clearErrors: vi.fn(),
                setError: (key: string, message: string) => {
                    setErrors((prev) => ({ ...prev, [key]: message }));
                },
                transform: (callback: any) => {
                    transformer = callback;
                },
            };
        },
    };
});

function createMockAsset(
    overrides: Partial<AssetViewModel> = {},
): AssetViewModel {
    return {
        id: 1,
        code: 'CRN-001',
        name: 'Test Crane',
        kind: 'crane',
        status: {
            value: 'under_maintenance',
            label: 'Under maintenance',
            badge_color: 'amber',
            allows_dispatch: false,
        },
        blocking_work_orders_count: 1,
        maintenance_work_orders: [
            {
                id: 101,
                defect: 'Hydraulic boom seal leak',
                status: 'open',
                dispatch_blocking: true,
                scheduled_at: null,
                next_due_at: null,
                completed_at: null,
                work_performed: [],
                parts: [],
                released_at: null,
                remarks: 'Requires cylinder overhaul',
            },
        ],
        inspections: [],
        dvir_inspections: [],
        fuel_logs: [],
        ...overrides,
    } as unknown as AssetViewModel;
}

describe('FleetMaintenanceSection UI', () => {
    beforeEach(() => {
        mockPost = vi.fn();
        serverErrors = {};
        vi.clearAllMocks();
    });

    it('shows who opened and released a work order and an override reason', () => {
        const asset = createMockAsset({
            maintenance_work_orders: [
                {
                    id: 102,
                    defect: 'Beacon wire loose',
                    status: 'ready_for_service',
                    dispatch_blocking: false,
                    scheduled_at: null,
                    next_due_at: null,
                    completed_at: '2026-11-20T08:00:00Z',
                    work_performed: ['Tied down harness'],
                    parts: [],
                    released_at: '2026-11-20T09:00:00Z',
                    remarks: null,
                    technician_name: 'Shop Technician',
                    release_verified_by_name: 'Office Manager',
                    release_override_reason: 'Emergency mobilization approved.',
                },
            ],
        });

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        expect(
            screen.getByText(
                'Opened by Shop Technician · Released by Office Manager',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Released by managerial override'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Emergency mobilization approved.', {
                exact: false,
            }),
        ).toBeInTheDocument();
    });
    it.each([
        'safety',
        'maintenance',
        'pre_operation',
        'post_operation',
    ] as const)(
        'does not treat a passing %s inspection as post-repair verification',
        (type) => {
            const asset = createMockAsset();
            asset.maintenance_work_orders[0].completed_at =
                '2026-09-17T10:30:00Z';
            asset.inspections = [
                {
                    id: 1,
                    type,
                    result: 'passed',
                    checklist: { brakes: true },
                    findings: null,
                    completed_at: '2026-09-17T11:00:00Z',
                },
            ];
            render(
                <FleetMaintenanceSection asset={asset} canMaintain={true} />,
            );
            expect(
                screen.getByText('Post-Repair: Awaiting Verification'),
            ).toBeInTheDocument();
            expect(
                screen.queryByText('Post-Repair: Verified'),
            ).not.toBeInTheDocument();
        },
    );

    it.each(['workshop', 'dvir'] as const)(
        'invalidates verification after a later %s defect and accepts a fresh verification',
        (source) => {
            const asset = createMockAsset();
            asset.maintenance_work_orders[0].completed_at =
                '2026-09-17T10:30:00Z';
            asset.inspections = [
                {
                    id: 1,
                    type: 'post_repair',
                    result: 'passed',
                    checklist: { brakes: true },
                    findings: null,
                    completed_at: '2026-09-17T11:00:00Z',
                },
            ];

            if (source === 'workshop') {
                asset.inspections.push({
                    id: 2,
                    type: 'safety',
                    result: 'failed',
                    checklist: { brakes: false },
                    findings: 'Brake defect',
                    completed_at: '2026-09-17T11:05:00Z',
                });
            } else {
                asset.dvir_inspections = [
                    {
                        id: 2,
                        reference: 'DVIR-2',
                        type: 'post_trip',
                        status: 'defect_flagged',
                        has_defects: true,
                        critical_defects_count: 0,
                        completed_at: '2026-09-17T11:05:00Z',
                        inspector_name: 'Driver',
                        photos: [],
                    },
                ];
            }

            const { rerender } = render(
                <FleetMaintenanceSection asset={asset} canMaintain={true} />,
            );
            expect(
                screen.getByText('Post-Repair: Awaiting Verification'),
            ).toBeInTheDocument();

            // Keep the older pass first to verify that ordering is not assumed.
            asset.inspections.push({
                ...asset.inspections[0],
                id: 3,
                completed_at: '2026-09-17T11:10:00Z',
            });
            rerender(
                <FleetMaintenanceSection asset={asset} canMaintain={true} />,
            );
            expect(
                screen.getByText('Post-Repair: Verified'),
            ).toBeInTheDocument();
        },
    );

    it('displays "Pending Repair Completion" and provides "Record repair completion" action for authorized maintainers', () => {
        const asset = createMockAsset();

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        expect(
            screen.getByText('Hydraulic boom seal leak'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Pending Repair Completion'),
        ).toBeInTheDocument();

        const recordBtn = screen.getByRole('button', {
            name: /record repair completion/i,
        });
        expect(recordBtn).toBeInTheDocument();
    });

    it('does not display maintenance action buttons for non-maintainers', () => {
        const asset = createMockAsset();

        render(<FleetMaintenanceSection asset={asset} canMaintain={false} />);

        expect(
            screen.queryByRole('button', { name: /record repair completion/i }),
        ).not.toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /release to service…/i }),
        ).not.toBeInTheDocument();
    });

    it('shows each refused repair field its own server error', () => {
        serverErrors = {
            work_performed: 'Describe the work.',
            parts: 'Too many parts.',
            completed_at: 'Cannot be in the future.',
        };
        render(
            <FleetMaintenanceSection
                asset={createMockAsset()}
                canMaintain={true}
            />,
        );
        fireEvent.click(
            screen.getByRole('button', { name: /record repair completion/i }),
        );

        expect(
            screen.getByLabelText(/work performed \*/i),
        ).toHaveAccessibleDescription('Describe the work.');
        expect(
            screen.getByLabelText(/parts used/i),
        ).toHaveAccessibleDescription(/Too many parts\./);
        expect(
            screen.getByLabelText(/completion timestamp/i),
        ).toHaveAccessibleDescription(/Cannot be in the future\./);
    });

    it('opens repair completion form and posts to /operations/maintenance/:id/complete', () => {
        const asset = createMockAsset();

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        const recordBtn = screen.getByRole('button', {
            name: /record repair completion/i,
        });
        fireEvent.click(recordBtn);

        expect(
            screen.getByText(/record the physical repair first/i),
        ).toBeInTheDocument();

        const workPerformedTextarea =
            screen.getByLabelText(/work performed \*/i);
        fireEvent.change(workPerformedTextarea, {
            target: {
                value: 'Replaced boom hydraulic seal\nPressure tested at 250 bar',
            },
        });

        const partsInput = screen.getByLabelText(/parts used/i);
        fireEvent.change(partsInput, {
            target: { value: 'SEAL-HYD-99, O-RING-22' },
        });

        const timestampInput = screen.getByLabelText(/completion timestamp/i);
        expect(timestampInput).toBeInTheDocument();
        fireEvent.change(timestampInput, {
            target: { value: '2026-09-17 10:30:00' },
        });

        const submitBtn = screen.getByRole('button', {
            name: /^record repair completion$/i,
        });
        fireEvent.click(submitBtn);

        expect(mockPost).toHaveBeenCalledWith(
            '/operations/maintenance/101/complete',
            expect.objectContaining({
                data: expect.objectContaining({
                    work_performed: [
                        'Replaced boom hydraulic seal',
                        'Pressure tested at 250 bar',
                    ],
                    parts: ['SEAL-HYD-99', 'O-RING-22'],
                    completed_at: '2026-09-17 10:30:00',
                }),
            }),
        );
    });

    it('displays "Repair Completed" badge and enables "Release to service" action when repair is already completed', () => {
        const asset = createMockAsset({
            maintenance_work_orders: [
                {
                    id: 102,
                    defect: 'Brake cylinder failure',
                    status: 'repair_completed',
                    dispatch_blocking: true,
                    scheduled_at: null,
                    next_due_at: null,
                    completed_at: '2026-09-17T10:30:00.000Z',
                    work_performed: ['Replaced master cylinder'],
                    parts: ['CYL-900'],
                    released_at: null,
                    remarks: null,
                },
            ],
        });

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        expect(screen.getByText(/repair completed/i)).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /release to service…/i }),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /record repair completion/i }),
        ).not.toBeInTheDocument();
    });

    it('displays "Post-Repair: Awaiting Verification" when repair completed but no qualifying inspection exists', () => {
        const asset = createMockAsset({
            maintenance_work_orders: [
                {
                    id: 102,
                    defect: 'Brake cylinder failure',
                    status: 'repair_completed',
                    dispatch_blocking: true,
                    scheduled_at: null,
                    next_due_at: null,
                    completed_at: '2026-09-17T10:30:00.000Z',
                    work_performed: ['Replaced master cylinder'],
                    parts: ['CYL-900'],
                    released_at: null,
                    remarks: null,
                },
            ],
            inspections: [],
        });

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        expect(
            screen.getByText('Post-Repair: Awaiting Verification'),
        ).toBeInTheDocument();
        expect(
            screen.queryByText('Post-Repair: Verified'),
        ).not.toBeInTheDocument();
    });

    it('displays "Post-Repair: Verified" when an authoritative post_repair inspection occurred after repair completion', () => {
        const asset = createMockAsset({
            maintenance_work_orders: [
                {
                    id: 102,
                    defect: 'Brake cylinder failure',
                    status: 'repair_completed',
                    dispatch_blocking: true,
                    scheduled_at: null,
                    next_due_at: null,
                    completed_at: '2026-09-17T10:30:00.000Z',
                    work_performed: ['Replaced master cylinder'],
                    parts: ['CYL-900'],
                    released_at: null,
                    remarks: null,
                },
            ],
            inspections: [
                {
                    id: 501,
                    type: 'post_repair',
                    result: 'passed',
                    checklist: { brakes: true },
                    findings: 'Certified safe for service',
                    completed_at: '2026-09-17T11:00:00.000Z',
                },
            ],
        });

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        expect(screen.getByText('Post-Repair: Verified')).toBeInTheDocument();
        expect(
            screen.queryByText('Post-Repair: Awaiting Verification'),
        ).not.toBeInTheDocument();

        // F38 · Release to service opens as a modal overlay with the BEFORE RELEASE checklist
        fireEvent.click(
            screen.getByRole('button', { name: /release to service…/i }),
        );
        const releaseDialog = screen.getByRole('dialog', {
            name: /Release CRN-001 to service/i,
        });
        expect(releaseDialog).toBeInTheDocument();
        expect(releaseDialog).toHaveTextContent(
            /Passing post-repair verification inspection recorded/i,
        );
        const work = screen.getByLabelText(/work performed \*/i);
        expect(work).toHaveValue('Replaced master cylinder');
        expect(releaseDialog).not.toHaveTextContent(/managerial override/i);
        fireEvent.change(work, { target: { value: 'Pressure tested' } });
        fireEvent.click(
            screen.getByRole('button', { name: 'Release to service' }),
        );
        expect(mockPost).toHaveBeenCalledWith(
            '/operations/maintenance/102/release',
            expect.any(Object),
        );
    });

    it('never says a released work order is still awaiting verification', () => {
        const asset = createMockAsset({
            maintenance_work_orders: [
                {
                    id: 103,
                    defect: 'Brake cylinder failure',
                    status: 'ready_for_service',
                    dispatch_blocking: true,
                    scheduled_at: null,
                    next_due_at: null,
                    completed_at: '2026-09-17T10:30:00.000Z',
                    work_performed: ['Replaced master cylinder'],
                    parts: [],
                    released_at: '2026-09-18T10:30:00.000Z',
                    remarks: null,
                },
            ],
            inspections: [],
        });

        render(<FleetMaintenanceSection asset={asset} canMaintain={true} />);

        expect(screen.getByText('All released')).toBeInTheDocument();
        expect(screen.queryByText(/awaiting/i)).not.toBeInTheDocument();
    });
});
