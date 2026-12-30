import { describe, expect, it } from 'vitest';
import {
    releasableOrder,
    resolveNextStep,
    returnToServiceSteps,
} from '@/components/workspace/fleet/fleet-next-step';
import type {
    AssetViewModel,
    MaintenanceWorkOrderViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

const everything = {
    inspect_asset: true,
    maintain_asset: true,
    update_asset_status: true,
} as WorkspaceCapabilities;

function order(
    overrides: Partial<MaintenanceWorkOrderViewModel> = {},
): MaintenanceWorkOrderViewModel {
    return {
        id: 42,
        defect: 'Brake line leak',
        status: 'open',
        dispatch_blocking: true,
        scheduled_at: null,
        next_due_at: null,
        remarks: null,
        work_performed: [],
        parts: [],
        completed_at: null,
        released_at: null,
        ...overrides,
    };
}

function truck(
    orders: MaintenanceWorkOrderViewModel[],
    overrides: Partial<AssetViewModel> = {},
): AssetViewModel {
    return {
        id: 3,
        code: 'TRK-3',
        status: { value: 'under_maintenance', label: 'Under maintenance' },
        is_dispatchable: false,
        blocking_work_orders_count: orders.length,
        dispatchability: {
            is_dispatchable: false,
            blockers: [
                {
                    code: 'maintenance',
                    label: 'Dispatch-blocking maintenance is open',
                    detail: '1 open order',
                },
            ],
        },
        inspections: [],
        maintenance_work_orders: orders,
        lockout: null,
        ...overrides,
    } as unknown as AssetViewModel;
}

const completed = order({ completed_at: '2026-12-20T08:00:00Z' });
const passed = {
    id: 9,
    type: 'post_repair',
    result: 'passed',
    checklist: {},
    findings: null,
    completed_at: '2026-12-21T08:00:00Z',
};

function stepStates(asset: AssetViewModel): string[] {
    return returnToServiceSteps(asset).map(
        (step) => `${step.label}: ${step.state}`,
    );
}

describe('returning a unit to service', () => {
    it('asks for the repair first', () => {
        const asset = truck([order()]);

        expect(stepStates(asset)).toEqual([
            'Defect on record: done',
            'Repair completed: now',
            'Post-repair inspection passed: later',
            'Released to service: later',
        ]);
        expect(returnToServiceSteps(asset)[0].detail).toBe('Brake line leak');
        expect(resolveNextStep(asset, everything)).toEqual({
            kind: 'tab',
            tab: 'maintenance',
            label: 'Go to work order',
        });
    });

    it('then asks for a passing post-repair inspection, never the release', () => {
        const asset = truck([completed]);

        expect(stepStates(asset)).toEqual([
            'Defect on record: done',
            'Repair completed: done',
            'Post-repair inspection passed: now',
            'Released to service: later',
        ]);
        expect(resolveNextStep(asset, everything)).toEqual({
            kind: 'inspect',
            label: 'Record post-repair inspection',
        });
        expect(
            resolveNextStep(asset, { ...everything, inspect_asset: false }),
        ).toBeNull();
    });

    it('offers the release only once the inspection has passed', () => {
        const asset = truck([completed], {
            inspections: [passed],
        } as unknown as Partial<AssetViewModel>);

        expect(stepStates(asset).at(-1)).toBe('Released to service: now');
        expect(resolveNextStep(asset, everything)).toEqual({
            kind: 'release',
            label: 'Release to service',
        });
        expect(
            resolveNextStep(asset, { ...everything, maintain_asset: false }),
        ).toBeNull();
    });

    it('returns a unit under inspection by a passing inspection alone', () => {
        const asset = truck([], {
            status: { value: 'under_inspection', label: 'Under inspection' },
            dispatchability: {
                is_dispatchable: false,
                blockers: [
                    {
                        code: 'inspection',
                        label: 'A passing workshop inspection is required',
                        detail: '',
                    },
                ],
            },
        } as unknown as Partial<AssetViewModel>);

        expect(stepStates(asset)).toEqual([
            'Workshop inspection passed: now',
            'Back in service: later',
        ]);
        // The status can be set by hand, so no inspection need have failed.
        expect(returnToServiceSteps(asset)[0].detail).toBe(
            'Record a passing workshop inspection.',
        );
        expect(resolveNextStep(asset, everything)).toEqual({
            kind: 'inspect',
            label: 'Record inspection',
        });
    });

    it('sends the reader to work orders when the blocking order is not loaded', () => {
        const asset = truck([]);

        expect(returnToServiceSteps(asset)).toEqual([]);
        expect(resolveNextStep(asset, everything)).toEqual({
            kind: 'tab',
            tab: 'maintenance',
            label: 'Open work order',
        });
    });

    it('asks for a new work order when overdue maintenance has none open', () => {
        const overdue = {
            blocking_work_orders_count: 0,
            dispatchability: {
                is_dispatchable: false,
                blockers: [
                    {
                        code: 'preventive_maintenance',
                        label: 'Preventive maintenance is overdue',
                        detail: '',
                    },
                ],
            },
        } as unknown as Partial<AssetViewModel>;
        const step = (label: string) => ({
            kind: 'tab',
            tab: 'maintenance',
            label,
        });
        const released = truck(
            [order({ released_at: '2026-12-22T08:00:00Z' })],
            overdue,
        );

        expect(resolveNextStep(released, everything)).toEqual(
            step('Open work order'),
        );
        expect(
            resolveNextStep(released, { ...everything, maintain_asset: false }),
        ).toEqual(step('View work orders'));
        expect(
            resolveNextStep(
                truck([order({ dispatch_blocking: false })], overdue),
                everything,
            ),
        ).toEqual(step('View work orders'));
    });

    it('has no steps and no action for a unit that is only in use', () => {
        const asset = truck([], {
            status: { value: 'working', label: 'Working' },
            dispatchability: { is_dispatchable: false, blockers: [] },
        } as unknown as Partial<AssetViewModel>);

        expect(returnToServiceSteps(asset)).toEqual([]);
        expect(resolveNextStep(asset, everything)).toBeNull();
    });
});

describe('releasableOrder', () => {
    it('names the lockout order even when the list did not load it', () => {
        const asset = truck([], {
            lockout: {
                is_locked_out: true,
                lockout_reason: 'Weld crack',
                critical_defects_count: 1,
                can_override: true,
                blocking_work_order_id: 888,
            },
        } as unknown as Partial<AssetViewModel>);

        expect(releasableOrder(asset)).toMatchObject({
            id: 888,
            defect: 'Weld crack',
            released_at: null,
            post_repair_check: { state: 'repair_unknown' },
        });
    });

    it('ignores released orders', () => {
        expect(
            releasableOrder(
                truck([order({ released_at: '2026-12-22T08:00:00Z' })]),
            ),
        ).toBeNull();
    });
});
