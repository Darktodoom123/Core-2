import { fireEvent, render, screen, within } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetChecklistSummary } from '@/components/workspace/fleet/fleet-checklist-summary';
import { FleetInspectionsSection } from '@/components/workspace/fleet/fleet-inspections-section';
import { FleetMaintenanceSection } from '@/components/workspace/fleet/fleet-maintenance-section';
import {
    awaitsPostRepairCheck,
    returnToServiceSteps,
} from '@/components/workspace/fleet/fleet-next-step';
import { postRepairCheck } from '@/components/workspace/fleet/maintenance/post-repair-check';
import type {
    AssetViewModel,
    InspectionViewModel,
    MaintenanceWorkOrderViewModel,
} from '@/types/workspace';

const post = vi.fn();
let refusal: Record<string, string> | null = null;

vi.mock('@inertiajs/react', () => ({
    useForm: (initial: any) => {
        const [data, setData] = useState(initial);
        const [errors, setErrors] = useState<Record<string, string>>({});
        const change = React.useRef((value: any) => value);

        return {
            data,
            errors,
            processing: false,
            setData: (key: any, value?: any) =>
                setData((current: any) =>
                    typeof key === 'string'
                        ? { ...current, [key]: value }
                        : key,
                ),
            setError: (key: string, message: string) =>
                setErrors((current) => ({ ...current, [key]: message })),
            clearErrors: (...keys: string[]) =>
                setErrors((current) =>
                    Object.fromEntries(
                        Object.entries(current).filter(
                            ([key]) => keys.length > 0 && !keys.includes(key),
                        ),
                    ),
                ),
            reset: () => setData(initial),
            transform: (callback: any) => {
                change.current = callback;
            },
            post: (url: string, options: any) => {
                post(url, change.current(data));

                if (refusal) {
                    setErrors(refusal);
                    options.onError?.(refusal);
                } else {
                    options.onSuccess?.();
                }
            },
        };
    },
}));

const STANDARD = [
    'Brakes',
    'Steering',
    'Tires or tracks',
    'Hydraulics',
    'Lights and signals',
];
const REPAIRED_AT = '2026-12-20T08:00:00Z';

function order(
    overrides: Partial<MaintenanceWorkOrderViewModel> = {},
): MaintenanceWorkOrderViewModel {
    return {
        id: 12,
        defect: 'Hydraulic hose burst at the boom',
        status: 'under_maintenance',
        dispatch_blocking: true,
        scheduled_at: null,
        next_due_at: null,
        completed_at: null,
        work_performed: [],
        parts: [],
        released_at: null,
        remarks: null,
        ...overrides,
    };
}

function verification(
    overrides: Partial<InspectionViewModel> = {},
): InspectionViewModel {
    return {
        id: 9,
        type: 'post_repair',
        result: 'passed',
        checklist: { brakes: true },
        findings: null,
        completed_at: '2026-12-21T08:00:00Z',
        ...overrides,
    };
}

function unit(overrides: Partial<AssetViewModel> = {}): AssetViewModel {
    return {
        id: 1,
        code: 'CRN-1',
        name: 'Test crane',
        kind: 'crane',
        subtype: null,
        status: { value: 'under_maintenance', label: 'Under maintenance' },
        blocking_work_orders_count: 1,
        inspections: [],
        inspections_count: 0,
        maintenance_work_orders: [],
        ...overrides,
    } as unknown as AssetViewModel;
}

function openInspection(asset = unit()): HTMLElement {
    render(<FleetInspectionsSection asset={asset} canInspect />);
    fireEvent.click(
        screen.getByRole('button', { name: /record workshop inspection/i }),
    );

    return screen.getByRole('dialog');
}

function choose(dialog: HTMLElement, type: string, result: string): void {
    fireEvent.change(within(dialog).getByLabelText('Inspection type'), {
        target: { value: type },
    });
    fireEvent.change(within(dialog).getByLabelText(/result \*/i), {
        target: { value: result },
    });
}

function tick(dialog: HTMLElement, ...names: string[]): void {
    names.forEach((name) =>
        fireEvent.click(within(dialog).getByRole('checkbox', { name })),
    );
}

function save(dialog: HTMLElement): void {
    fireEvent.click(
        within(dialog).getByRole('button', { name: 'Save inspection record' }),
    );
}

beforeEach(() => {
    post.mockClear();
    refusal = null;
});

describe('recording a workshop inspection', () => {
    it('starts with nothing ticked, own items included', () => {
        const dialog = openInspection();
        const own = within(dialog).getByLabelText('Custom checklist item');

        fireEvent.change(own, { target: { value: 'Boom pins' } });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Add item' }),
        );

        const boxes = within(dialog).getAllByRole('checkbox');
        expect(boxes).toHaveLength(6);
        boxes.forEach((box) => expect(box).not.toBeChecked());
        expect(
            within(dialog).queryByRole('button', { name: 'Remove Brakes' }),
        ).not.toBeInTheDocument();

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Remove Boom pins' }),
        );
        expect(within(dialog).getAllByRole('checkbox')).toHaveLength(5);
        expect(own).toHaveFocus();
    });

    it('says why Passed cannot be saved, goes to the checklist and sends nothing', () => {
        const dialog = openInspection();
        choose(dialog, 'safety', 'passed');
        tick(dialog, 'Brakes', 'Steering', 'Tires or tracks');
        save(dialog);

        const message =
            'Passed needs every checklist item ticked. Not ticked: Hydraulics, Lights and signals. Tick an item only if you checked it and it is OK, or choose Failed or Conditional.';
        const checklist = within(dialog).getByRole('group', {
            name: 'Inspection checklist',
        });
        expect(post).not.toHaveBeenCalled();
        expect(checklist).toHaveFocus();
        expect(checklist).toHaveAccessibleDescription(
            expect.stringContaining(message),
        );
        expect(
            within(dialog).getByRole('checkbox', { name: 'Hydraulics' }),
        ).toBeInvalid();
        expect(
            within(dialog).getByRole('checkbox', { name: 'Brakes' }),
        ).toBeValid();
        expect(
            within(dialog).getByRole('button', {
                name: 'Save inspection record',
            }),
        ).toBeEnabled();
    });

    it('sends Passed once every item is ticked and starts the next one unticked', () => {
        const dialog = openInspection();
        choose(dialog, 'safety', 'passed');
        tick(dialog, ...STANDARD);
        save(dialog);

        expect(post).toHaveBeenCalledWith(
            '/operations/assets/1/inspections',
            expect.objectContaining({
                result: 'passed',
                checklist: {
                    brakes: true,
                    steering: true,
                    tires_or_tracks: true,
                    hydraulics: true,
                    lights_and_signals: true,
                },
            }),
        );

        fireEvent.click(
            screen.getByRole('button', { name: /record workshop inspection/i }),
        );
        screen
            .getAllByRole('checkbox')
            .forEach((box) => expect(box).not.toBeChecked());
    });

    it.each(['failed', 'conditional'])(
        'sends %s with items left unticked',
        (result) => {
            const dialog = openInspection();
            choose(dialog, 'maintenance', result);
            save(dialog);

            expect(post).toHaveBeenCalledWith(
                '/operations/assets/1/inspections',
                expect.objectContaining({
                    result,
                    checklist: expect.objectContaining({ hydraulics: false }),
                }),
            );
        },
    );

    it('asks a post-repair check to confirm each repaired defect, first and unticked', () => {
        const dialog = openInspection(
            unit({
                repaired_blocking_orders: [
                    { id: 12, defect: 'Hydraulic hose burst at the boom' },
                ],
            }),
        );
        const row =
            'Defect on work order #12 is fixed: Hydraulic hose burst at the boom';

        choose(dialog, 'safety', 'passed');
        expect(
            within(dialog).queryByRole('checkbox', { name: row }),
        ).not.toBeInTheDocument();

        choose(dialog, 'post_repair', 'passed');
        expect(within(dialog).getAllByRole('checkbox')[0]).toBe(
            within(dialog).getByRole('checkbox', { name: row }),
        );
        tick(dialog, ...STANDARD);
        save(dialog);
        expect(post).not.toHaveBeenCalled();
        expect(
            within(dialog).getByText(
                'Confirm that the defect on work order #12 is fixed, or choose Failed or Conditional.',
            ),
        ).toBeInTheDocument();

        tick(dialog, row);
        save(dialog);
        expect(post).toHaveBeenCalledWith(
            '/operations/assets/1/inspections',
            expect.objectContaining({
                checklist: expect.objectContaining({
                    work_order_12: true,
                    hydraulics: true,
                }),
            }),
        );
    });

    it('never lets an own item stand in for a work order', () => {
        const dialog = openInspection();
        fireEvent.change(
            within(dialog).getByLabelText('Custom checklist item'),
            { target: { value: 'Work order 12' } },
        );
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Add item' }),
        );

        expect(
            within(dialog).getByRole('checkbox', {
                name: 'Item work order 12',
            }),
        ).toBeInTheDocument();
    });

    it('shows a refusal by the server at the checklist', () => {
        refusal = {
            checklist:
                'Confirm that the defect on work order #14 is fixed, or choose Failed or Conditional.',
        };
        const dialog = openInspection();
        choose(dialog, 'post_repair', 'passed');
        tick(dialog, ...STANDARD);
        save(dialog);

        expect(post).toHaveBeenCalledTimes(1);
        expect(within(dialog).getByText(refusal.checklist)).toBeInTheDocument();
        expect(
            within(dialog).getByRole('group', { name: 'Inspection checklist' }),
        ).toHaveFocus();
    });
});

describe('what a recorded inspection says was checked', () => {
    it('names the ticked and unticked items and warns about a Passed with gaps', () => {
        render(
            <FleetChecklistSummary
                inspection={{
                    result: 'passed',
                    checklist: {
                        work_order_12: true,
                        brakes: true,
                        hydraulics: false,
                    },
                }}
            />,
        );

        expect(
            screen.getByText('Ticked: Defect on work order #12, Brakes'),
        ).toBeInTheDocument();
        expect(screen.getByText('Not ticked: Hydraulics')).toBeInTheDocument();
        expect(
            screen.getByText('Saved as Passed with items not ticked.'),
        ).toBeInTheDocument();
    });

    it('does not warn on a Failed one', () => {
        render(
            <FleetChecklistSummary
                inspection={{
                    result: 'failed',
                    checklist: { hydraulics: false },
                }}
            />,
        );

        expect(screen.getByText('Not ticked: Hydraulics')).toBeInTheDocument();
        expect(screen.queryByText(/saved as passed/i)).not.toBeInTheDocument();
    });

    it('shows each phone answer with its status', () => {
        render(
            <FleetChecklistSummary
                inspection={{
                    result: 'conditional',
                    checklist: [
                        { id: 'boom', label: 'Boom crack', status: 'critical' },
                        { id: 'hook', status: 'good' },
                    ],
                }}
            />,
        );

        expect(
            screen.getByText('Checklist: Boom crack: critical, Hook: good'),
        ).toBeInTheDocument();
    });

    it.each([[{}], [[]]])('says when none was recorded', (checklist) => {
        render(
            <FleetChecklistSummary
                inspection={{ result: 'passed', checklist }}
            />,
        );

        expect(screen.getByText('Checklist: Not recorded')).toBeInTheDocument();
    });
});

describe('whether a repair is verified', () => {
    const repaired = order({ completed_at: REPAIRED_AT });

    it('needs a passing inspection with nothing marked as not OK', () => {
        expect(
            postRepairCheck(repaired, unit({ inspections: [verification()] })),
        ).toEqual({ state: 'verified' });
        expect(
            postRepairCheck(
                repaired,
                unit({ inspections: [verification({ checklist: {} })] }),
            ),
        ).toEqual({ state: 'verified' });
        expect(
            postRepairCheck(
                repaired,
                unit({
                    inspections: [
                        verification({ checklist: { hydraulics: false } }),
                    ],
                }),
            ),
        ).toEqual({ state: 'items_not_ticked', items: ['Hydraulics'] });
        expect(
            postRepairCheck(
                repaired,
                unit({
                    inspections: [
                        verification({
                            checklist: [{ id: 'hook', status: 'Attention' }],
                        }),
                    ],
                }),
            ),
        ).toEqual({ state: 'items_not_ticked', items: ['Hook'] });
    });

    it('does not survive a newer defective DVIR, loaded or not', () => {
        const inspected = { inspections: [verification()] };

        expect(
            postRepairCheck(
                repaired,
                unit({
                    ...inspected,
                    dvir_inspections: [],
                    latest_defective_dvir_at: '2026-12-22T08:00:00Z',
                }),
            ),
        ).toEqual({ state: 'defect_since' });
        expect(
            postRepairCheck(
                repaired,
                unit({
                    ...inspected,
                    latest_defective_dvir_at: '2026-12-19T08:00:00Z',
                }),
            ),
        ).toEqual({ state: 'verified' });
    });

    it('needs an inspection that covers the repair as the server recorded it', () => {
        // The phone said 20 December; the server heard of it on the 23rd.
        const late = order({
            completed_at: REPAIRED_AT,
            repair_recorded_at: '2026-12-23T08:00:00Z',
        });
        const check = (overrides: Partial<InspectionViewModel>) =>
            postRepairCheck(
                late,
                unit({ inspections: [verification(overrides)] }),
            );

        expect(check({})).toEqual({ state: 'recorded_later' });
        expect(check({ checklist: { work_order_13: true } })).toEqual({
            state: 'recorded_later',
        });
        expect(check({ checklist: { work_order_12: true } })).toEqual({
            state: 'verified',
        });
        expect(check({ completed_at: '2026-12-23T08:00:00Z' })).toEqual({
            state: 'verified',
        });
        expect(
            postRepairCheck(
                { ...late, repair_recorded_at: null },
                unit({ inspections: [verification()] }),
            ),
        ).toEqual({ state: 'verified' });
    });

    it('judges the latest inspection only, as the server does', () => {
        expect(
            postRepairCheck(
                order({
                    completed_at: REPAIRED_AT,
                    repair_recorded_at: '2026-12-23T08:00:00Z',
                }),
                unit({
                    inspections: [
                        verification({ checklist: { work_order_12: true } }),
                        verification({
                            id: 10,
                            completed_at: '2026-12-22T08:00:00Z',
                        }),
                    ],
                }),
            ),
        ).toEqual({ state: 'recorded_later' });
    });

    it('asks for a new inspection when the repair was recorded later', () => {
        const held = unit({
            maintenance_work_orders: [
                order({
                    completed_at: REPAIRED_AT,
                    repair_recorded_at: '2026-12-23T08:00:00Z',
                }),
            ],
            inspections: [verification()],
        });

        expect(returnToServiceSteps(held)[2]).toEqual({
            label: 'Post-repair inspection passed',
            detail: 'The repair was recorded in the system after the last post-repair inspection, so that inspection may not cover it. Record a new one before release.',
            state: 'now',
        });
        expect(awaitsPostRepairCheck(held)).toBe(true);
    });

    it('tells the reader why the inspection made does not count', () => {
        const steps = returnToServiceSteps(
            unit({
                maintenance_work_orders: [repaired],
                inspections: [
                    verification({ checklist: { hydraulics: false } }),
                ],
            }),
        );

        expect(steps[2]).toEqual({
            label: 'Post-repair inspection passed',
            detail: 'The post-repair verification was saved as Passed with items not ticked: Hydraulics. Record a new one before release.',
            state: 'now',
        });
    });
});

describe('releasing by managerial override', () => {
    function openOverride(asset: AssetViewModel): HTMLElement {
        render(<FleetMaintenanceSection asset={asset} canMaintain />);
        fireEvent.click(
            screen.getByRole('button', { name: 'Release to service…' }),
        );
        fireEvent.change(screen.getByLabelText(/work performed/i), {
            target: { value: 'New hose' },
        });
        fireEvent.click(
            screen.getByRole('button', {
                name: /release by managerial override/i,
            }),
        );

        return screen.getByRole('dialog', {
            name: 'Release CRN-1 by managerial override',
        });
    }

    it('names the open defect and the repair that nobody inspected', () => {
        const dialog = openOverride(
            unit({
                maintenance_work_orders: [order({ completed_at: REPAIRED_AT })],
            }),
        );

        expect(dialog).toHaveTextContent(
            'You are releasing this unit without a post-repair verification.',
        );
        expect(dialog).toHaveTextContent(
            'Open defect: Hydraulic hose burst at the boom',
        );
        expect(dialog).toHaveTextContent(
            /Repair recorded .+, but no passing inspection after it\./,
        );
        expect(dialog).toHaveTextContent(
            'This work order will no longer stop the unit from being dispatched.',
        );
        expect(
            within(dialog).getByRole('button', { name: 'Release by override' }),
        ).toBeInTheDocument();
    });

    it('says when a workshop inspection still holds the unit and why the last one fails', () => {
        const dialog = openOverride(
            unit({
                maintenance_work_orders: [order({ completed_at: REPAIRED_AT })],
                inspections: [
                    verification({ checklist: { hydraulics: false } }),
                ],
                dispatchability: {
                    is_dispatchable: false,
                    blockers: [{ code: 'inspection', label: '', detail: '' }],
                },
            }),
        );

        expect(dialog).toHaveTextContent(
            'saved as Passed with items not ticked: Hydraulics.',
        );
        expect(dialog).toHaveTextContent(
            'Dispatch stays blocked until a passing workshop inspection is recorded.',
        );
        expect(dialog).not.toHaveTextContent('will no longer stop the unit');
    });
});

describe('a work order released without a repair', () => {
    it('is not shown as repaired', () => {
        render(
            <FleetMaintenanceSection
                asset={unit({
                    maintenance_work_orders: [
                        order({
                            released_at: '2026-12-22T08:00:00Z',
                            release_override_reason: 'Road had to be cleared',
                        }),
                    ],
                })}
                canMaintain
            />,
        );

        expect(screen.getByText('No repair recorded')).toBeInTheDocument();
        expect(
            screen.queryByText('Pending Repair Completion'),
        ).not.toBeInTheDocument();
        expect(
            within(
                screen.getByRole('list', { name: 'Work order progress' }),
            ).getByText('Not repaired'),
        ).toBeInTheDocument();
    });
});
