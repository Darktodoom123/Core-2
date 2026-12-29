import { describe, expect, it } from 'vitest';
import { crewRoleFocus } from '@/components/dispatch-detail/crew-need';
import {
    assignedCount,
    blockerArea,
    deriveNextAction,
    deriveOverviewAction,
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

describe('the role that is missing', () => {
    const declinedOperator = {
        assignment_id: 71,
        user_id: 8,
        name: 'Noel Castillo',
        type: 'crane_operator' as const,
        type_label: 'Crane operator',
        reason: 'sick today',
        responded_at: null,
    };

    it('is the role that declined when no requirements are recorded', () => {
        const open = job({
            resource_requirements: null,
            declined_assignments: [declinedOperator],
        });

        expect(describeNeeds(open, 'personnel')).toBe('1 crane operator');
        expect(crewRoleFocus(open)).toEqual({
            order: ['crane_operator', 'driver'],
            only: 'crane_operator',
        });
    });

    it('is what the plan asks for and is not saved yet', () => {
        const planned = {
            resource_requirements: {
                personnel: { driver: 1, crane_operator: 1 },
                assets: {},
            },
        };

        expect(crewRoleFocus(job(planned)).only).toBeNull();
        expect(
            crewRoleFocus(
                job({ ...planned, personnel_assignments: [savedOperator] }),
            ),
        ).toEqual({ order: ['driver', 'crane_operator'], only: 'driver' });
    });

    it('comes first, unfiltered, when only the written requirements name it', () => {
        expect(
            crewRoleFocus(
                job({
                    resource_requirements: null,
                    requirements: ['Certified crane operator'],
                }),
            ),
        ).toEqual({ order: ['crane_operator', 'driver'], only: null });
    });
});

describe('next action state table', () => {
    it('nothing selected: Save assignment, disabled, says what the job needs', () => {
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
            label: 'Save assignment',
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

    it('saved with a pre-activation constraint: Activate dispatch, disabled, names the constraint', () => {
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

    it('lists every blocker of a side under its own check, each once', () => {
        const [crew, equipment, before] = deriveReadiness({
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
            }),
            activation: {
                ready: false,
                blockers: [
                    'Requires 2 crane operator crew; 1 assigned.',
                    'Alex Reyes is no longer eligible: Licence expired.',
                    'CRN-01 is not currently safe for dispatch: Inspection required.',
                    'Confirm the project baseline.',
                    'Assign the site supervisor.',
                ],
            },
            picked: nothingPicked,
        });

        expect(crew).toMatchObject({
            state: 'blocked',
            detail: 'Alex Reyes is no longer eligible: Licence expired.',
            more: ['Needs 2 crane operators · 1 saved'],
        });
        expect(equipment.more).toBeUndefined();
        expect(before).toMatchObject({
            state: 'blocked',
            detail: 'Confirm the project baseline.',
            more: ['Assign the site supervisor.'],
        });
    });

    it('names every blocked unit, also while another one is being picked', () => {
        const blockers = [
            'CRN-01 is not currently safe for dispatch: Inspection required.',
            'TRK-02 is not currently safe for dispatch: Under maintenance.',
        ];
        const twoUnits = job({
            personnel_assignments: [savedOperator],
            asset_assignments: [
                savedCrane,
                { ...savedCrane, id: 22, code: 'TRK-02' },
            ],
        });
        const equipmentFor = (assets: string[]) =>
            deriveReadiness({
                job: twoUnits,
                activation: { ready: false, blockers },
                picked: { personnel: [], assets },
            })[1];

        expect(equipmentFor([])).toMatchObject({
            state: 'blocked',
            detail: blockers[0],
            more: [blockers[1]],
        });
        expect(equipmentFor(['TRK-03'])).toMatchObject({
            state: 'selected',
            detail: 'TRK-03 selected · not saved',
            more: blockers,
        });
    });

    it('shows other open blockers even while crew is still missing', () => {
        const [, , before] = deriveReadiness({
            job: job(),
            activation: {
                ready: false,
                blockers: [
                    'Record required crew roles and equipment types before activation.',
                    'Assign at least one active field worker.',
                ],
            },
            picked: nothingPicked,
        });

        expect(before).toMatchObject({
            state: 'blocked',
            detail: 'Record required crew roles and equipment types before activation.',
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

    it('a caution about saved crew is said, and never as "every check has passed"', () => {
        const input = {
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
            }),
            activation: {
                ready: true,
                blockers: [],
                warnings: [
                    {
                        user_id: 2,
                        name: 'Alex Reyes',
                        code: 'hos_warning_9h' as const,
                        severity: 'warning' as const,
                        message:
                            'At 9.6 h of 10 h DOLE-OSHC shift limit today (9 h warning).',
                        summary: 'Alex Reyes has 9.6 of 10 h today',
                    },
                ],
            },
            capabilities: manager,
            picked: nothingPicked,
        };
        const checks = deriveReadiness(input);

        expect(checks[0]).toMatchObject({
            state: 'done',
            detail: 'Alex Reyes',
            more: [
                'Alex Reyes: At 9.6 h of 10 h DOLE-OSHC shift limit today (9 h warning).',
            ],
        });
        expect(checks[2]).toMatchObject({
            state: 'done',
            detail: 'Nothing blocks activation',
        });
        const reason =
            'Ready, with 1 caution: Alex Reyes has 9.6 of 10 h today';
        expect(deriveNextAction(input)).toMatchObject({
            kind: 'activate',
            enabled: true,
            reason,
        });
        expect(
            deriveOverviewAction({
                ...input,
                can: { assign: true, requirements: true, schedule: true },
            }),
        ).toEqual({ kind: 'activate', label: 'Activate dispatch', reason });
    });

    it('puts a danger caution first and never beside "nothing blocks activation"', () => {
        const input = {
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
            }),
            activation: {
                ready: true,
                blockers: [],
                warnings: [
                    {
                        user_id: 3,
                        name: 'Ben Cruz',
                        code: 'hos_warning_9h' as const,
                        severity: 'warning' as const,
                        message: 'At 9.6 h of 10 h',
                        summary: 'Ben Cruz has 9.6 of 10 h today',
                    },
                    {
                        user_id: 2,
                        name: 'Arturo Domingo',
                        code: 'hos_cap_reached_10h' as const,
                        severity: 'danger' as const,
                        message:
                            '12.2 of 10 h today: the phone will not let them start work.',
                        summary: 'Arturo Domingo is over the 10 h limit today',
                    },
                ],
            },
            capabilities: manager,
            picked: nothingPicked,
        };
        const checks = deriveReadiness(input);
        const reason =
            'Arturo Domingo is over the 10 h limit today. Ben Cruz has 9.6 of 10 h today.';

        expect(checks[0]).toMatchObject({
            danger: [
                'Arturo Domingo: 12.2 of 10 h today: the phone will not let them start work.',
            ],
            more: ['Ben Cruz: At 9.6 h of 10 h'],
        });
        expect(checks[2]).toMatchObject({
            detail: 'Read the crew warning first',
            danger: [],
        });
        expect(deriveNextAction(input)).toMatchObject({
            kind: 'activate',
            enabled: true,
            reason,
            danger: true,
        });
        expect(
            deriveOverviewAction({
                ...input,
                can: { assign: true, requirements: true, schedule: true },
            }),
        ).toEqual({
            kind: 'activate',
            label: 'Activate dispatch',
            reason,
            danger: true,
        });
        expect(JSON.stringify(checks)).not.toMatch(
            /Nothing blocks activation|Every check has passed/,
        );
    });
});

describe('more than the job asks for', () => {
    const extraCrew = '2 crane operators are assigned; the job asks for 1';
    const extraUnit = '2 trucks are assigned; the job asks for 1';
    const caution = (code: 'extra_crew' | 'extra_equipment', text: string) => ({
        user_id: null,
        name: '',
        code,
        severity: 'warning' as const,
        message: text,
        summary: text,
    });

    it('is a caution on its own line and never "every check has passed"', () => {
        const input = {
            job: job({
                personnel_assignments: [savedOperator],
                asset_assignments: [savedCrane],
            }),
            activation: {
                ready: true,
                blockers: [],
                warnings: [
                    caution('extra_crew', extraCrew),
                    caution('extra_equipment', extraUnit),
                ],
            },
            capabilities: manager,
            picked: nothingPicked,
        };
        const checks = deriveReadiness(input);

        expect(checks[0].more).toEqual([extraCrew]);
        expect(checks[1].more).toEqual([extraUnit]);
        expect(checks[2].detail).toBe('Nothing blocks activation');
        expect(deriveNextAction(input)).toMatchObject({
            kind: 'activate',
            enabled: true,
            reason: `Ready, with 2 cautions: ${extraCrew}; ${extraUnit}`,
        });
    });

    const planned = job({
        personnel_assignments: [savedOperator],
        resource_requirements: {
            personnel: { crane_operator: 1 },
            assets: {},
        },
    });
    const notesFor = (
        people: Array<{ name: string; type: string }>,
        on = planned,
    ) =>
        deriveReadiness({
            job: on,
            activation: { ready: false, blockers: [] },
            picked: {
                personnel: people.map(({ name }) => name),
                assets: [],
                people,
            },
        })[0].notes;
    const operatorPick = (name: string) => ({ name, type: 'crane_operator' });

    it('is said before saving, with what to do', () => {
        expect(notesFor([operatorPick('Noel Castillo')])).toEqual([
            'This job asks for 1 crane operator; 2 are chosen. Untick one, or save to send both.',
        ]);
        expect(
            notesFor([operatorPick('Noel Castillo'), operatorPick('Lee Ong')]),
        ).toEqual([
            'This job asks for 1 crane operator; 3 are chosen. Untick 2, or save to send all 3.',
        ]);
        expect(notesFor([{ name: 'Lee Ong', type: 'driver' }])).toEqual([
            'This job asks for no drivers; 1 is chosen. Untick them, or save to send them too.',
        ]);
    });

    it('is not said while the plan has room or none is recorded', () => {
        expect(
            notesFor(
                [operatorPick('Noel Castillo')],
                job({
                    resource_requirements: {
                        personnel: { crane_operator: 1 },
                        assets: {},
                    },
                }),
            ),
        ).toBeUndefined();
        expect(
            notesFor(
                [operatorPick('Noel Castillo')],
                job({
                    personnel_assignments: [savedOperator],
                    resource_requirements: null,
                }),
            ),
        ).toBeUndefined();
    });

    it('is said the same way for units of a kind the job asks for', () => {
        const units = [
            { code: 'TRK-01', type: 'truck' },
            { code: 'TRK-02', type: 'truck' },
        ];
        const checks = deriveReadiness({
            job: job({
                resource_requirements: { personnel: {}, assets: { truck: 1 } },
            }),
            activation: { ready: false, blockers: [] },
            picked: {
                personnel: [],
                assets: units.map(({ code }) => code),
                units,
            },
        });

        expect(checks[1].notes).toEqual([
            'This job asks for 1 truck; 2 are chosen. Untick one, or save to send both.',
        ]);
    });
});

describe('selected and needed counts', () => {
    it('does not call more than needed "2 of 1"', () => {
        expect(
            assignedCount(
                job({
                    personnel_assignments: [savedOperator],
                    resource_requirements: {
                        personnel: { crane_operator: 1 },
                        assets: {},
                    },
                }),
                'personnel',
                1,
            ),
        ).toBe('2 chosen, 1 asked for');
    });

    it('counts saved and picked against the recorded need', () => {
        const twoOperators = job({
            personnel_assignments: [savedOperator],
            resource_requirements: {
                personnel: { crane_operator: 1, driver: 1 },
                assets: { crane: 1 },
            },
        });

        expect(assignedCount(twoOperators, 'personnel', 0)).toBe(
            '1 of 2 selected',
        );
        expect(assignedCount(twoOperators, 'personnel', 1)).toBe(
            '2 of 2 selected',
        );
        expect(assignedCount(twoOperators, 'assets', 0)).toBe(
            '0 of 1 selected',
        );
    });

    it('does not invent a need that is not recorded', () => {
        expect(
            assignedCount(job({ resource_requirements: null }), 'assets', 1),
        ).toBe('1 selected');
    });
});

describe('overview action: the one gold button before activation', () => {
    const allowed = { assign: true, requirements: true, schedule: true };
    const complete = job({
        personnel_assignments: [savedOperator],
        asset_assignments: [savedCrane],
    });

    it('ready: Activate dispatch', () => {
        expect(
            deriveOverviewAction({
                job: complete,
                activation: { ready: true, blockers: [] },
                capabilities: manager,
                can: allowed,
            }),
        ).toEqual({
            kind: 'activate',
            label: 'Activate dispatch',
            reason: 'Every check has passed.',
        });
    });

    it('missing crew or equipment: Assign crew & equipment, says what is missing', () => {
        expect(
            deriveOverviewAction({
                job: job(),
                activation: {
                    ready: false,
                    blockers: [
                        'Record required crew roles and equipment types before activation.',
                        'Assign at least one active field worker.',
                        'Assign at least one active asset.',
                    ],
                },
                capabilities: manager,
                can: allowed,
            }),
        ).toEqual({
            kind: 'assign',
            label: 'Assign crew & equipment',
            reason: "Can't activate yet: crew and equipment missing.",
        });
        expect(
            deriveOverviewAction({
                job: complete,
                activation: {
                    ready: false,
                    blockers: [
                        'CRN-01 is not currently safe for dispatch: Inspection required.',
                    ],
                },
                capabilities: manager,
                can: allowed,
            }),
        ).toMatchObject({
            kind: 'assign',
            reason: "Can't activate yet: equipment blocked.",
        });
    });

    it('no schedule: Set schedule comes before crew', () => {
        expect(
            deriveOverviewAction({
                job: job({ scheduled_start: null, scheduled_end: null }),
                activation: {
                    ready: false,
                    blockers: ['Assign at least one active field worker.'],
                },
                capabilities: manager,
                can: { ...allowed, assign: false },
            }),
        ).toEqual({
            kind: 'schedule',
            label: 'Set schedule',
            reason: "Can't activate yet: no start and end time.",
        });
    });

    it('requirements not recorded: Edit requirements', () => {
        for (const blocker of [
            'Record required crew roles and equipment types before activation.',
            'Record at least one required crew type before activation.',
        ]) {
            expect(
                deriveOverviewAction({
                    job: complete,
                    activation: { ready: false, blockers: [blocker] },
                    capabilities: manager,
                    can: allowed,
                }),
            ).toEqual({
                kind: 'requirements',
                label: 'Edit requirements',
                reason: "Can't activate yet: required crew and equipment not recorded.",
            });
        }
    });

    it('offers nothing the user may not do', () => {
        expect(
            deriveOverviewAction({
                job: job(),
                activation: {
                    ready: false,
                    blockers: ['Assign at least one active field worker.'],
                },
                capabilities: viewer,
                can: { assign: false, requirements: false, schedule: false },
            }),
        ).toEqual({
            kind: 'none',
            label: null,
            reason: "Can't activate yet: crew missing.",
        });
        expect(
            deriveOverviewAction({
                job: complete,
                activation: { ready: true, blockers: [] },
                capabilities: { ...manager, activate: false },
                can: allowed,
            }),
        ).toEqual({
            kind: 'none',
            label: null,
            reason: 'Ready to activate. Your role cannot activate dispatches.',
        });
    });

    it('another open check: points to it without a button that cannot help', () => {
        expect(
            deriveOverviewAction({
                job: complete,
                activation: {
                    ready: false,
                    blockers: ['Confirm the project baseline.'],
                },
                capabilities: manager,
                can: allowed,
            }),
        ).toEqual({
            kind: 'none',
            label: null,
            reason: "Can't activate yet: one check is still open.",
        });
    });
});
