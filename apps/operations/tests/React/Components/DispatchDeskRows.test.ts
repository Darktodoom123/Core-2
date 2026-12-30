import { describe, expect, it } from 'vitest';
import {
    currentDelay,
    declinedNames,
    deriveDispatchDeskConflicts,
    deskNextStep,
    deskReadiness,
    formatDeskDate,
    formatDeskTime,
    missingTag,
    needsAttention,
    sortByStart,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import type { DerivedConflict } from '@/components/workspace/live-dispatch/live-dispatch-helpers';
import type { AssetViewModel, DispatchJobViewModel } from '@/types/workspace';

const NUMERIC_DAY_MONTH = /\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/;

function job(
    overrides: Partial<DispatchJobViewModel> = {},
): DispatchJobViewModel {
    return {
        id: 5,
        reference: 'DSP-5',
        client: 'Northwind Logistics',
        title: 'Tower crane climb',
        site: 'Northpoint',
        site_notes: null,
        source: null,
        priority: { value: 'routine', label: 'Routine' },
        status: { value: 'draft', label: 'Draft' },
        scheduled_start: new Date(2026, 9, 8, 8, 0).toISOString(),
        scheduled_end: new Date(2026, 9, 8, 12, 0).toISOString(),
        requirements: [],
        version: 1,
        updated_at: null,
        personnel_assignments: [],
        asset_assignments: [],
        ...overrides,
    };
}

const person = {
    id: 1,
    user_id: 3,
    name: 'Alex Reyes',
    type: 'crane_operator',
    response_status: { value: 'pending', label: 'Pending' },
} as unknown as DispatchJobViewModel['personnel_assignments'][number];

const truck = {
    id: 2,
    operational_asset_id: 9,
    code: 'TRK-01',
    type: 'truck',
} as unknown as DispatchJobViewModel['asset_assignments'][number];

const decline = {
    assignment_id: 3,
    user_id: 9,
    name: 'Noel Castillo',
    type: 'crane_operator',
    type_label: 'Crane operator',
    reason: 'Sick today',
    responded_at: null,
} as const;

function conflict(overrides: Partial<DerivedConflict>): DerivedConflict {
    return {
        id: 'c1',
        type: 'maintenance',
        severity: 'danger',
        title: "Unit TRK-01 can't be dispatched",
        description: 'TRK-01 is recorded as unavailable for dispatch on DSP-5.',
        actionRequired: 'Choose another eligible asset.',
        jobId: 5,
        ...overrides,
    };
}

describe('desk dates', () => {
    const today = new Date(2026, 9, 7, 10, 0);

    it('names today, tomorrow and yesterday and never uses a numeric day and month', () => {
        expect(formatDeskDate('2026-10-07', today)).toBe('Today, Wed 7 Oct');
        expect(formatDeskDate('2026-10-08', today)).toBe('Tomorrow, Thu 8 Oct');
        expect(formatDeskDate('2026-10-06', today)).toBe(
            'Yesterday, Tue 6 Oct',
        );
        expect(formatDeskDate('2026-10-12', today)).toBe('Mon 12 Oct');
        expect(formatDeskDate('2027-01-04', today)).toBe('Mon 4 Jan 2027');

        for (const key of ['2026-10-07', '2026-10-12', '2027-01-04']) {
            expect(formatDeskDate(key, today)).not.toMatch(NUMERIC_DAY_MONTH);
        }
    });

    it('shows clock times for a dispatch inside the selected day and the full window otherwise', () => {
        expect(formatDeskTime(job(), '2026-10-08')).toBe('08:00–12:00');
        expect(formatDeskTime(job(), null)).toBe('Thu 8 Oct, 08:00–12:00');
        expect(
            formatDeskTime(
                job({
                    scheduled_start: new Date(2026, 9, 8, 22, 0).toISOString(),
                    scheduled_end: new Date(2026, 9, 9, 6, 0).toISOString(),
                }),
                '2026-10-08',
            ),
        ).toBe('Thu 8 Oct, 22:00 – Fri 9 Oct, 06:00');
        expect(
            formatDeskTime(
                job({ scheduled_start: null, scheduled_end: null }),
                '2026-10-08',
            ),
        ).toBe('Not scheduled');
    });
});

describe('list order', () => {
    it('goes by start time whatever the status, with undated drafts last', () => {
        const starting = (id: number, hour: number | null, status: string) =>
            job({
                id,
                status: { value: status, label: status } as never,
                scheduled_start:
                    hour === null
                        ? null
                        : new Date(2026, 9, 8, hour, 0).toISOString(),
            });

        expect(
            sortByStart([
                starting(1, null, 'draft'),
                starting(2, 19, 'working'),
                starting(3, 17, 'scheduled'),
            ]).map((item) => item.id),
        ).toEqual([3, 2, 1]);
    });
});

describe('desk next step', () => {
    it('names what is missing before a dispatch can be activated', () => {
        expect(deskNextStep(job(), [])).toEqual({
            label: 'Needs crew and equipment',
            tone: 'attention',
        });
        expect(
            deskNextStep(job({ personnel_assignments: [person] }), []),
        ).toEqual({ label: 'Needs equipment', tone: 'attention' });
        expect(deskNextStep(job({ asset_assignments: [truck] }), [])).toEqual({
            label: 'Needs crew',
            tone: 'attention',
        });
    });

    it('marks a fully assigned, clear dispatch as ready to activate', () => {
        expect(
            deskNextStep(
                job({
                    status: { value: 'scheduled', label: 'Scheduled' },
                    personnel_assignments: [person],
                    asset_assignments: [truck],
                    attention_causes: [],
                }),
                [],
            ),
        ).toEqual({ label: 'Ready to activate', tone: 'ready' });
    });

    it('does not call a dispatch ready before the server has checked it', () => {
        const unchecked = job({
            personnel_assignments: [person],
            asset_assignments: [truck],
        });

        expect(deskNextStep(unchecked, [])).toEqual({
            label: 'Not checked yet',
            tone: 'info',
        });
        expect(deskReadiness(unchecked, [])[2]).toMatchObject({
            state: 'blocked',
            detail: 'Not checked yet',
        });
    });

    it('puts a recorded blocker ahead of readiness', () => {
        const assigned = job({
            personnel_assignments: [person],
            asset_assignments: [truck],
            attention_causes: [],
        });

        expect(deskNextStep(assigned, [conflict({})])).toEqual({
            label: 'Replace blocked equipment',
            tone: 'attention',
        });
        expect(
            deskNextStep(assigned, [
                conflict({ type: 'overlap', title: 'Personnel overlap' }),
            ]),
        ).toEqual({ label: 'Resolve schedule overlap', tone: 'attention' });
        expect(
            deskNextStep({ ...assigned, declined_assignments: [decline] }, []),
        ).toEqual({ label: 'Replace declined crew', tone: 'attention' });
        expect(deskNextStep(assigned, [conflict({ jobId: 99 })])).toEqual({
            label: 'Ready to activate',
            tone: 'ready',
        });
    });

    it('keeps the field step for dispatches already sent', () => {
        expect(
            deskNextStep(
                job({ status: { value: 'dispatched', label: 'Dispatched' } }),
                [],
            ),
        ).toEqual({ label: 'Crew to accept the job', tone: 'info' });
    });

    it('waits for the crew to set off once everyone on a dispatched job accepted', () => {
        expect(
            deskNextStep(
                job({
                    status: { value: 'dispatched', label: 'Dispatched' },
                    personnel_assignments: [
                        {
                            ...person,
                            response_status: {
                                value: 'accepted',
                                label: 'Accepted',
                            },
                        },
                    ],
                }),
                [],
            ),
        ).toEqual({ label: 'Crew to set off', tone: 'info' });
    });
});

describe('desk readiness lines', () => {
    it('lists the saved crew and equipment and the recorded blockers', () => {
        const checks = deskReadiness(
            job({
                personnel_assignments: [person],
                asset_assignments: [truck],
                attention_causes: ['unit_problem'],
            }),
            [conflict({})],
        );

        expect(checks.map((check) => check.id)).toEqual([
            'crew',
            'equipment',
            'before',
        ]);
        expect(checks[0]).toMatchObject({
            state: 'done',
            detail: 'Alex Reyes',
        });
        expect(checks[1]).toMatchObject({
            state: 'blocked',
            detail: "Unit TRK-01 can't be dispatched",
        });
        // The unit's problem is stated once, on the equipment line.
        expect(checks[2]).toMatchObject({ state: 'missing' });
        expect(
            deskReadiness(job(), [
                conflict({ type: 'overlap', title: 'Alex is booked twice' }),
            ])[2],
        ).toMatchObject({ state: 'blocked', detail: 'Alex is booked twice' });
    });

    it('says what is needed when nothing is saved and leaves the full check to the job page', () => {
        const checks = deskReadiness(
            job({
                attention_causes: ['crew_missing', 'equipment_missing'],
                resource_requirements: {
                    personnel: { crane_operator: 2 },
                    assets: { truck: 1 },
                },
            }),
            [],
        );

        expect(checks[0]).toMatchObject({
            state: 'missing',
            detail: 'Needs 2 crane operators',
        });
        expect(checks[1]).toMatchObject({
            state: 'missing',
            detail: 'Needs 1 truck',
        });
        expect(checks[2]).toMatchObject({
            state: 'missing',
            detail: 'Checked again when you activate',
        });
    });

    it('reports a short crew against the recorded quantity', () => {
        const checks = deskReadiness(
            job({
                personnel_assignments: [person],
                resource_requirements: {
                    personnel: { crane_operator: 2 },
                    assets: {},
                },
            }),
            [],
        );

        expect(checks[0]).toMatchObject({
            state: 'missing',
            detail: 'Needs 2 crane operators · 1 saved',
        });
    });
});

describe('declined crew', () => {
    const declined = job({
        personnel_assignments: [],
        asset_assignments: [truck],
        declined_assignments: [decline],
        attention_causes: ['crew_declined', 'crew_missing'],
    });

    it('is told as declined, with the reason, and never as missing crew too', () => {
        expect(missingTag(declined)).toBeNull();
        expect(deskReadiness(declined, [])[0]).toMatchObject({
            state: 'blocked',
            detail: 'Noel Castillo declined: Sick today',
        });
    });

    it('still says what else is missing, and is over once the job has ended', () => {
        expect(
            missingTag({
                ...declined,
                asset_assignments: [],
                attention_causes: undefined,
            }),
        ).toBe('Needs equipment');
        expect(
            declinedNames({
                ...declined,
                status: { value: 'cancelled', label: 'Cancelled' },
            }),
        ).toBeNull();
    });

    it('names two people and counts the rest', () => {
        const people = ['Ana Cruz', 'Ben Uy'].map((name, index) => ({
            ...decline,
            assignment_id: index + 10,
            name,
        }));

        expect(
            declinedNames({
                ...declined,
                declined_assignments: [decline, people[0]],
            }),
        ).toBe('Noel Castillo and Ana Cruz');
        expect(
            declinedNames({
                ...declined,
                declined_assignments: [decline, ...people],
            }),
        ).toBe('Noel Castillo and 2 others');
    });
});

describe('needs attention', () => {
    const complete = job({
        status: { value: 'working', label: 'Working' },
        personnel_assignments: [person],
        asset_assignments: [truck],
    });
    const unit = {
        id: 9,
        code: 'TRK-01',
        status: { value: 'working', label: 'Working' },
        is_dispatchable: false,
        blocking_work_orders_count: 0,
    } as unknown as AssetViewModel;
    const conflictsOf = (
        jobs: DispatchJobViewModel[],
        assets: AssetViewModel[],
    ) =>
        deriveDispatchDeskConflicts({
            jobs,
            assets,
            approvals: [],
        });

    it('leaves a job alone when the server found nothing', () => {
        const checked = { ...complete, attention_causes: [] };

        // Not even for a unit that looks unavailable: the server has decided.
        expect(
            conflictsOf(
                [checked, { ...checked, id: 6 }],
                [{ ...unit, blocking_work_orders_count: 1 }],
            ),
        ).toEqual([]);
        expect(needsAttention(checked)).toBe(false);
    });

    it('names the unit behind a unit problem', () => {
        const flagged: DispatchJobViewModel = {
            ...complete,
            attention_causes: ['unit_problem'],
        };

        expect(
            conflictsOf(
                [flagged],
                [{ ...unit, blocking_work_orders_count: 1 }],
            ),
        ).toMatchObject([
            { type: 'maintenance', title: "Unit TRK-01 can't be dispatched" },
        ]);
        expect(needsAttention(flagged)).toBe(true);

        // Two units and neither is loaded: it does not guess which one.
        expect(
            conflictsOf(
                [
                    {
                        ...flagged,
                        asset_assignments: [
                            ...complete.asset_assignments,
                            {
                                ...complete.asset_assignments[0],
                                operational_asset_id: 99,
                                code: 'CRN-99',
                            },
                        ],
                    },
                ],
                [],
            ),
        ).toMatchObject([{ title: "A unit on this job can't be dispatched" }]);
    });

    it('shows a delay only while the server counts it', () => {
        const delayed = {
            ...complete,
            latest_delay: { id: 1 },
        } as unknown as DispatchJobViewModel;

        expect(
            currentDelay({ ...delayed, attention_causes: ['delayed'] }),
        ).toMatchObject({ id: 1 });
        expect(currentDelay({ ...delayed, attention_causes: [] })).toBeNull();
    });

    it('reports an overlap, an approval and advice the page has not loaded', () => {
        expect(
            conflictsOf(
                [
                    {
                        ...complete,
                        attention_causes: [
                            'schedule_overlap',
                            'approval_pending',
                            'advice_conflict',
                        ],
                    },
                ],
                [unit],
            ).map((conflict) => [conflict.type, conflict.jobId]),
        ).toEqual([
            ['overlap', 5],
            ['approval', 5],
            ['advisory', 5],
        ]);
    });
});
