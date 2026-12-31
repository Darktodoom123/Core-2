import { describe, expect, it } from 'vitest';
import { getFleetPermitReminder } from '@/components/workspace/fleet/fleet-permit-status';
import { getFleetReadiness } from '@/components/workspace/fleet/fleet-readiness';
import type { AssetViewModel } from '@/types/workspace';

const asset = (overrides: Partial<AssetViewModel> = {}) =>
    ({
        status: { value: 'available', label: 'Available' },
        is_dispatchable: true,
        blocking_work_orders_count: 0,
        ...overrides,
    }) as AssetViewModel;

const missing = (category: string) => ({
    category,
    label: category,
    state: 'missing' as const,
    document_id: null,
    expires_at: null,
    days_left: null,
    blocks_dispatch: false,
});

describe('getFleetReadiness', () => {
    it('names the first blocker and counts the rest', () => {
        const readiness = getFleetReadiness(
            asset({
                is_dispatchable: false,
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [
                        {
                            code: 'maintenance',
                            label: 'A',
                            detail: '',
                            reason: '1 open blocking work order',
                        },
                        {
                            code: 'status',
                            label: 'B',
                            detail: '',
                            reason: 'under maintenance',
                        },
                    ],
                },
            }),
        );

        expect(readiness).toEqual({
            state: 'blocked',
            label: "Can't be dispatched: 1 open blocking work order, +1 more",
        });
    });

    it('treats a unit that is only out on a job as in use, not as a problem', () => {
        const status = {
            code: 'status',
            label: 'B',
            detail: '',
            reason: 'in use (working)',
        };
        const working = asset({
            status: { value: 'working', label: 'Working' },
            is_dispatchable: false,
            dispatchability: { is_dispatchable: false, blockers: [status] },
        });

        expect(getFleetReadiness(working)).toEqual({
            state: 'in_use',
            label: 'In use: Working',
        });
        expect(
            getFleetReadiness({
                ...working,
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [
                        {
                            code: 'permit',
                            label: 'P',
                            detail: '',
                            reason: 'Insurance expired',
                        },
                        status,
                    ],
                },
            }).state,
        ).toBe('blocked');
    });

    it('says the unit is in use when a live job holds it', () => {
        const readiness = getFleetReadiness(
            asset({
                dispatch_occupancy: {
                    state: 'on_job',
                    label: 'On job',
                    job: {
                        reference: 'DSP-1',
                        status: { value: 'working', label: 'Working' },
                    },
                } as AssetViewModel['dispatch_occupancy'],
            }),
        );

        expect(readiness).toEqual({
            state: 'in_use',
            label: 'In use: Working · DSP-1',
        });
    });

    it('keeps a missing permit that does not block out of the readiness answer', () => {
        const unit = asset({
            permit_compliance: {
                state: 'missing',
                blocks_dispatch: false,
                items: [missing('registrations'), missing('insurance')],
            },
        });

        expect(getFleetReadiness(unit).label).toBe('Can be dispatched');
        expect(getFleetPermitReminder(unit)).toEqual({
            tone: 'neutral',
            label: 'Reminder: LTO registration not recorded, +1 more',
        });
    });
});
