import { describe, expect, it } from 'vitest';
import {
    blockerArea,
    deriveNextAction,
    deriveReadiness,
    describeNeeds,
} from '@/components/dispatch-detail/next-action';
import type { DispatchDetailPageProps } from '@/types/workspace';

type Job = DispatchDetailPageProps['job'];
type Capabilities = DispatchDetailPageProps['capabilities'];

const manager: Capabilities = {
    assign_resources: true,
    reassign_resources: true,
    view_assignment_candidates: true,
    activate: true,
    cancel: true,
    reopen: false,
    archive: false,
    restore: false,
};
const viewer: Capabilities = {
    ...manager,
    assign_resources: false,
    reassign_resources: false,
    activate: false,
};

function job(overrides: Partial<Job> = {}): Job {
    return {
        id: 1,
        reference: 'R6-BROWSER-001',
        client: 'Browser Acceptance Client',
        title: 'Acceptance lift',
        site: 'Fixture site',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'draft', label: 'Draft' },
        scheduled_start: '2026-10-08T13:42:00+08:00',
        scheduled_end: '2026-10-08T17:42:00+08:00',
        requirements: [],
        resource_requirements: {
            personnel: { crane_operator: 1 },
            assets: { crane: 1 },
        },
        version: 3,
        updated_at: null,
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

const savedOperator = {
    id: 11,
    user_id: 2,
    name: 'Alex Reyes',
    type: 'crane_operator',
    response_status: { value: 'pending' as const, label: 'Pending' },
    responded_at: null,
    response_reason: null,
};
const savedCrane = {
    id: 21,
    operational_asset_id: 5,
    code: 'CRN-01',
    name: '50T Mobile Crane',
    type: 'crane',
};
const nothingPicked = { personnel: [], assets: [] };

describe('blocker areas', () => {
    it('sorts server blockers into crew, equipment and other checks', () => {
        expect(blockerArea('Requires 1 crane operator crew; 0 assigned.')).toBe(
            'crew',
        );
        expect(blockerArea('Assign at least one active field worker.')).toBe(
            'crew',
        );
        expect(
            blockerArea('Alex Reyes is no longer eligible: Licence expired.'),
        ).toBe('crew');
        expect(blockerArea('Requires 1 crane equipment; 0 assigned.')).toBe(
            'equipment',
        );
        expect(blockerArea('Assign at least one active asset.')).toBe(
            'equipment',
        );
        expect(
            blockerArea(
                'TRK-01 is not currently safe for dispatch: Inspection required.',
            ),
        ).toBe('equipment');
        expect(
            blockerArea('This dispatch is no longer in an activatable state.'),
        ).toBe('other');
        expect(blockerArea('Confirm the project baseline.')).toBe('other');
    });
});

describe('job needs', () => {
    it('describes recorded requirements in plain words', () => {
        expect(describeNeeds(job(), 'personnel')).toBe('1 crane operator');
        expect(
            describeNeeds(
                job({
                    resource_requirements: {
                        personnel: { driver: 2, crane_operator: 1 },
                        assets: { mobile_crane: 1, truck: 1 },
                    },
                }),
                'personnel',
            ),
        ).toBe('2 drivers and 1 crane operator');
        expect(
            describeNeeds(
                job({
                    resource_requirements: {
                        personnel: {},
                        assets: { mobile_crane: 1, truck: 1 },
                    },
                }),
                'assets',
            ),
        ).toBe('1 truck and 1 mobile crane');
        expect(
            describeNeeds(job({ resource_requirements: null }), 'personnel'),
        ).toBe('at least one field worker');
        expect(
            describeNeeds(job({ resource_requirements: null }), 'assets'),
        ).toBe('at least one asset');
    });
});

describe('next action state table', () => {
    it('nothing selected: Select crew and equipment, disabled, says what the job needs', () => {
        expect(
            deriveNextAction({
                job: job(),
                activation: {
                    ready: false,
                    blockers: ['Assign at least one active field worker.'],
                },
                capabilities: manager,
                picked: nothingPicked,
            }),
        ).toEqual({
            kind: 'select',
            label: 'Select crew and equipment',
            enabled: false,
            reason: 'This job needs 1 crane operator and 1 crane.',
        });
    });

    it('unsaved changes: Save assignment', () => {
        expect(
            deriveNextAction({
                job: job({ personnel_assignments: [savedOperator] }),
                activation: {
                    ready: false,
                    blockers: ['Assign at least one active asset.'],
                },
                capabilities: manager,
                picked: { personnel: [], assets: ['CRN-01'] },
            }),
        ).toEqual({
            kind: 'save',
            label: 'Save assignment',
            enabled: true,
            reason: 'Saving checks availability again. You can activate straight after.',
        });
    });

    it('saved but crew or equipment incomplete: Activate dispatch, disabled, names what is missing', () => {
        expect(
            deriveNextAction({
                job: job({ personnel_assignments: [savedOperator] }),
                activation: {
                    ready: false,
                    blockers: [
                        'Requires 1 crane equipment; 0 assigned.',
                        'Assign at least one active asset.',
                    ],
                },
                capabilities: manager,
                picked: nothingPicked,
            }),
        ).toEqual({
            kind: 'activate',
            label: 'Activate dispatch',
            enabled: false,
            reason: 'Requires 1 crane equipment; 0 assigned.',
        });
    });

    it('saved with a pre-activation constraint: Activate dispatch, disabled, names the constraint and its fix', () => {
        const action = deriveNextAction({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [{ ...savedCrane, code: 'TRK-01' }],
            }),
            activation: {
                ready: false,
                blockers: [
                    'TRK-01 is not currently safe for dispatch: A passing workshop inspection is still required.',
                ],
            },
            capabilities: manager,
            picked: nothingPicked,
        });

        expect(action).toEqual({
            kind: 'activate',
            label: 'Activate dispatch',
            enabled: false,
            reason: 'TRK-01 is not currently safe for dispatch: A passing workshop inspection is still required.',
            fix: {
                label: 'Open TRK-01 in Cranes & equipment',
                href: '/?view=assets&asset_scope=equipment&asset_search=TRK-01',
            },
        });
    });

    it('saved and clear: Activate dispatch, enabled', () => {
        expect(
            deriveNextAction({
                job: job({
                    personnel_assignments: [savedOperator],
                    asset_assignments: [savedCrane],
                }),
                activation: { ready: true, blockers: [] },
                capabilities: manager,
                picked: nothingPicked,
            }),
        ).toEqual({
            kind: 'activate',
            label: 'Activate dispatch',
            enabled: true,
            reason: 'Every check has passed. Activating sends the job to the crew.',
        });
    });

    it('view-only role: no action', () => {
        expect(
            deriveNextAction({
                job: job(),
                activation: { ready: false, blockers: [] },
                capabilities: viewer,
                picked: nothingPicked,
            }),
        ).toEqual({
            kind: 'none',
            label: null,
            enabled: false,
            reason: 'You can view this dispatch but not change it.',
        });
    });

    it('never offers activation for a dispatch that is no longer activatable', () => {
        expect(
            deriveNextAction({
                job: job({
                    status: { value: 'cancelled', label: 'Cancelled' },
                }),
                activation: {
                    ready: false,
                    blockers: [
                        'This dispatch is no longer in an activatable state.',
                    ],
                },
                capabilities: manager,
                picked: nothingPicked,
            }),
        ).toEqual({
            kind: 'none',
            label: null,
            enabled: false,
            reason: 'This dispatch is cancelled, so it cannot be activated.',
        });
    });

    it('lets a role that can assign but not activate save, then explains who activates', () => {
        const assignOnly = { ...manager, activate: false };

        expect(
            deriveNextAction({
                job: job({
                    personnel_assignments: [savedOperator],
                    asset_assignments: [savedCrane],
                }),
                activation: { ready: true, blockers: [] },
                capabilities: assignOnly,
                picked: nothingPicked,
            }),
        ).toEqual({
            kind: 'none',
            label: null,
            enabled: false,
            reason: 'Ready to activate. Your role cannot activate dispatches.',
        });
    });

    it('never mentions approval in any state', () => {
        const states = [
            { ready: false, blockers: [] },
            { ready: true, blockers: [] },
            {
                ready: false,
                blockers: ['Requires 1 crane equipment; 0 assigned.'],
            },
        ];

        for (const activation of states) {
            for (const capabilities of [manager, viewer]) {
                const action = deriveNextAction({
                    job: job({ personnel_assignments: [savedOperator] }),
                    activation,
                    capabilities,
                    picked: nothingPicked,
                });

                expect(`${action.label} ${action.reason}`).not.toMatch(
                    /approv/i,
                );
            }
        }
    });
});

describe('readiness checks', () => {
    it('starts with every check missing and says what each needs', () => {
        const checks = deriveReadiness({
            job: job(),
            activation: {
                ready: false,
                blockers: [
                    'Requires 1 crane operator crew; 0 assigned.',
                    'Requires 1 crane equipment; 0 assigned.',
                    'Assign at least one active field worker.',
                    'Assign at least one active asset.',
                ],
            },
            picked: nothingPicked,
        });

        expect(checks).toEqual([
            {
                id: 'crew',
                title: 'Crew',
                state: 'missing',
                detail: 'Needs 1 crane operator',
            },
            {
                id: 'equipment',
                title: 'Equipment',
                state: 'missing',
                detail: 'Needs 1 crane',
            },
            {
                id: 'before',
                title: 'Before activation',
                state: 'missing',
                detail: 'Checked once crew and equipment are saved',
            },
        ]);
    });

    it('marks selections that are not saved yet', () => {
        const [crew, equipment] = deriveReadiness({
            job: job(),
            activation: { ready: false, blockers: [] },
            picked: {
                personnel: ['Alex Reyes'],
                assets: ['CRN-01', 'CRN-02', 'TRK-01'],
            },
        });

        expect(crew).toMatchObject({
            state: 'selected',
            detail: 'Alex Reyes selected · not saved',
        });
        expect(equipment).toMatchObject({
            state: 'selected',
            detail: 'CRN-01, CRN-02 and 1 more selected · not saved',
        });
    });

    it('shows saved crew as done and a saved shortfall as missing', () => {
        const [crew, equipment] = deriveReadiness({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
                resource_requirements: {
                    personnel: { crane_operator: 1 },
                    assets: { crane: 2 },
                },
            }),
            activation: {
                ready: false,
                blockers: ['Requires 2 crane equipment; 1 assigned.'],
            },
            picked: nothingPicked,
        });

        expect(crew).toMatchObject({ state: 'done', detail: 'Alex Reyes' });
        expect(equipment).toMatchObject({
            state: 'missing',
            detail: 'Needs 2 cranes · 1 saved',
        });
    });

    it('blocks the equipment check on an unsafe saved asset, naming it', () => {
        const [, equipment, before] = deriveReadiness({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [{ ...savedCrane, code: 'TRK-01' }],
            }),
            activation: {
                ready: false,
                blockers: [
                    'TRK-01 is not currently safe for dispatch: A passing workshop inspection is still required.',
                ],
            },
            picked: nothingPicked,
        });

        expect(equipment).toMatchObject({
            state: 'blocked',
            detail: 'TRK-01 is not currently safe for dispatch: A passing workshop inspection is still required.',
            fix: {
                label: 'Open TRK-01 in Cranes & equipment',
                href: '/?view=assets&asset_scope=equipment&asset_search=TRK-01',
            },
        });
        expect(before).toMatchObject({ state: 'missing' });
    });

    it('sends the fix for an unsafe truck to the Fleet page', () => {
        const [, equipment] = deriveReadiness({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [
                    { ...savedCrane, code: 'TRK-02', type: 'truck' },
                ],
            }),
            activation: {
                ready: false,
                blockers: [
                    'TRK-02 is not currently safe for dispatch: Inspection required.',
                ],
            },
            picked: nothingPicked,
        });

        expect(equipment.fix).toEqual({
            label: 'Open TRK-02 in Fleet',
            href: '/?view=assets&asset_scope=fleet&asset_search=TRK-02',
        });
    });

    it('blocks the last check on other recorded blockers once crew and equipment are saved', () => {
        const [, , before] = deriveReadiness({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
            }),
            activation: {
                ready: false,
                blockers: ['Confirm the project baseline.'],
            },
            picked: nothingPicked,
        });

        expect(before).toEqual({
            id: 'before',
            title: 'Before activation',
            state: 'blocked',
            detail: 'Confirm the project baseline.',
        });
    });

    it('marks everything done when activation is ready', () => {
        const checks = deriveReadiness({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
            }),
            activation: { ready: true, blockers: [] },
            picked: nothingPicked,
        });

        expect(checks.map((check) => check.state)).toEqual([
            'done',
            'done',
            'done',
        ]);
        expect(checks[2].detail).toBe('Every check has passed');
    });
});
