import { describe, expect, it } from 'vitest';
import {
    deskNextStep,
    deskReadiness,
    formatDeskDate,
    formatDeskTime,
} from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import type { DerivedConflict } from '@/components/workspace/live-dispatch-workspace';
import type { DispatchJobViewModel } from '@/types/workspace';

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

function conflict(overrides: Partial<DerivedConflict>): DerivedConflict {
    return {
        id: 'c1',
        type: 'maintenance',
        severity: 'danger',
        title: 'Asset has a dispatch blocker',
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
                }),
                [],
            ),
        ).toEqual({ label: 'Ready to activate', tone: 'ready' });
    });

    it('puts a recorded blocker ahead of readiness', () => {
        const assigned = job({
            personnel_assignments: [person],
            asset_assignments: [truck],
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
            deskNextStep(assigned, [conflict({ type: 'response' })]),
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
        ).toEqual({ label: 'Monitor field acceptance', tone: 'info' });
    });
});

describe('desk readiness lines', () => {
    it('lists the saved crew and equipment and the recorded blockers', () => {
        const checks = deskReadiness(
            job({
                personnel_assignments: [person],
                asset_assignments: [truck],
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
        expect(checks[1]).toMatchObject({ state: 'blocked', detail: 'TRK-01' });
        expect(checks[2]).toMatchObject({
            state: 'blocked',
            detail: 'Asset has a dispatch blocker',
        });
    });

    it('says what is needed when nothing is saved and leaves the full check to the job page', () => {
        const checks = deskReadiness(
            job({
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
