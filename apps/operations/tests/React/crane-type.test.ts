import { describe, expect, it } from 'vitest';
import {
    craneAsks,
    craneErrors,
    craneStatus,
    craneTypeKey,
    craneTypesOnJob,
    withServerAsks,
} from '@/lib/crane-type';
import type { CraneType } from '@/types/workspace-planning';

const mobileUnit = {
    id: 5,
    assignment_type: 'mobile_crane',
    crane_type: 'mobile_cranes' as const,
};

const ramon = {
    userId: 12,
    name: 'Ramon Tower',
    certificate: {
        status: 'mismatch' as const,
        types: ['tower_cranes' as const],
        names: ['Tower crane operation'],
    },
    added: true,
};

describe('crane types of a job after the save', () => {
    it('joins the units with the planned cranes no unit fills yet', () => {
        expect(
            craneTypesOnJob([mobileUnit], { tower_crane: 1, mobile_crane: 1 }),
        ).toEqual(['mobile_cranes', 'tower_cranes']);
        expect(craneTypesOnJob([mobileUnit], { mobile_crane: 1 })).toEqual([
            'mobile_cranes',
        ]);
    });

    it('names no type for a plain crane in the plan or a unit without one', () => {
        expect(
            craneTypesOnJob([{ assignment_type: 'truck', crane_type: null }], {
                crane: 2,
            }),
        ).toEqual([]);
    });

    it('sorts and joins the value to send', () => {
        expect(craneTypeKey(['tower_cranes', 'mobile_cranes'])).toBe(
            'mobile_cranes+tower_cranes',
        );
        expect(craneTypeKey([])).toBeNull();
    });
});

describe('a person against the job', () => {
    it('compares sets only', () => {
        const certificate = (types: ('tower_cranes' | 'other_cranes')[]) => ({
            status: 'not_compared' as const,
            types,
            names: ['anything'],
        });

        expect(
            craneStatus(certificate(['tower_cranes']), ['tower_cranes']),
        ).toBe('match');
        expect(
            craneStatus(certificate(['other_cranes']), ['mobile_cranes']),
        ).toBe('mismatch');
        expect(craneStatus(certificate([]), ['mobile_cranes'])).toBe(
            'not_stated',
        );
        expect(craneStatus(certificate(['tower_cranes']), [])).toBe(
            'not_compared',
        );
        expect(craneStatus(null, ['mobile_cranes'])).toBeNull();
    });

    it('keeps the kinds of mobile crane apart, but not from a plain "mobile crane"', () => {
        const status = (named: CraneType, job: CraneType) =>
            craneStatus(
                { status: 'not_compared', types: [named], names: ['anything'] },
                [job],
            );

        expect(status('crawler_cranes', 'crawler_cranes')).toBe('match');
        expect(status('crawler_cranes', 'truck_cranes')).toBe('mismatch');
        expect(status('rough_terrain_cranes', 'truck_cranes')).toBe('mismatch');
        expect(status('mobile_cranes', 'truck_cranes')).toBe('match');
        expect(status('crawler_cranes', 'mobile_cranes')).toBe('match');
        expect(status('tower_cranes', 'crawler_cranes')).toBe('mismatch');
    });

    it('asks for a picked mismatch, with person, certificate and crane in the words', () => {
        const [ask] = craneAsks({
            people: [ramon],
            jobTypes: ['mobile_cranes'],
        });

        expect(ask).toMatchObject({
            userId: 12,
            craneType: 'mobile_cranes',
            warning:
                "Ramon Tower's certificate (Tower crane operation) names a tower crane; this job is for a mobile crane.",
        });
    });

    it('asks for a saved person only when a crane is picked and nobody confirmed it', () => {
        const saved = { ...ramon, added: false };
        const jobTypes = ['mobile_cranes' as const];
        const confirmed = {
            user_id: 12,
            code: 'crane_type_mismatch' as const,
            crane_type: 'mobile_cranes' as const,
            confirmed_by: { name: 'Maria', at: null },
        };

        expect(craneAsks({ people: [saved], jobTypes })).toEqual([]);
        expect(
            craneAsks({ people: [saved], jobTypes, craneAdded: true }),
        ).toHaveLength(1);
        expect(
            craneAsks({
                people: [saved],
                jobTypes,
                craneAdded: true,
                cautions: [confirmed],
            }),
        ).toEqual([]);
    });
});

describe('the server refusal', () => {
    const errors = {
        'crane_type_confirmations.12.mobile_cranes': 'Server says tick it.',
        version: 'Stale.',
    };

    it('reads the person and crane from the error key', () => {
        expect(craneErrors(errors)).toEqual([
            {
                userId: 12,
                craneType: 'mobile_cranes',
                message: 'Server says tick it.',
            },
        ]);
    });

    it('reads every kind of crane, alone or together', () => {
        const keys = ['crawler_cranes', 'rough_terrain_cranes+truck_cranes'];

        expect(
            keys.map(
                (key) =>
                    craneErrors({
                        [`crane_type_confirmations.3.${key}`]: 'Tick it.',
                    })[0]?.craneType,
            ),
        ).toEqual(keys);
        expect(
            craneErrors({ 'crane_type_confirmations.3.other_cranes': 'No.' }),
        ).toEqual([]);
    });

    it('opens a tick the page did not expect, for someone still on the job', () => {
        expect(
            withServerAsks([], craneErrors(errors), [
                { userId: 12, name: 'Ramon Tower' },
            ]),
        ).toEqual([
            expect.objectContaining({
                userId: 12,
                name: 'Ramon Tower',
                craneType: 'mobile_cranes',
                warning: 'Server says tick it.',
            }),
        ]);
        expect(withServerAsks([], craneErrors(errors), [])).toEqual([]);
    });
});
