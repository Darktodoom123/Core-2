import { describe, expect, it } from 'vitest';
import {
    describeAssetLocation,
    describeUnmappedLocation,
    formatAge,
} from '@/components/workspace/fleet/fleet-location-labels';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
} from '@/types/workspace';

const now = new Date('2026-12-28T12:00:00+08:00');
const asset = (location: string | null = 'North Yard') =>
    ({ id: 7, location }) as AssetViewModel;
const update = (overrides: Partial<LocationUpdateViewModel> = {}) =>
    ({
        id: 1,
        latitude: 14.6,
        longitude: 121,
        captured_at: '2026-12-28T11:48:00+08:00',
        received_at: '2026-12-28T11:49:00+08:00',
        reported_via_phone: true,
        freshness_status: 'delayed',
        job: null,
        place: null,
        ...overrides,
    }) as LocationUpdateViewModel;

describe('describeAssetLocation', () => {
    it('names the phone as the source, with the age of the position', () => {
        expect(
            describeAssetLocation(
                asset(),
                update({
                    place: {
                        status: 'resolved',
                        primary: 'Bonifacio High Street',
                        secondary: 'Taguig, Metro Manila',
                        provider: 'stadia',
                    },
                }),
                now,
            ),
        ).toEqual({
            kind: 'position',
            place: 'Bonifacio High Street, Taguig',
            source: 'Phone position, 12 min ago',
        });
    });

    it('does not credit the phone for a position from another device', () => {
        expect(
            describeAssetLocation(
                asset(),
                update({ reported_via_phone: false }),
                now,
            ).source,
        ).toBe('Tracker position, 12 min ago');
    });

    it('says when a position has no recorded time', () => {
        expect(
            describeAssetLocation(
                asset(),
                update({ captured_at: null, received_at: null }),
                now,
            ).source,
        ).toBe('Phone position, time not recorded');
    });

    const onJob = (atSite?: boolean) =>
        update({
            latitude: null,
            longitude: null,
            job: {
                id: 9,
                reference: 'DSP-9',
                title: 'Lift',
                site: 'Pier 4',
                at_site: atSite,
            },
        });

    it('uses the job site when there is no position and the unit is there', () => {
        expect(describeAssetLocation(asset(), onJob(true), now)).toEqual({
            kind: 'job_site',
            place: 'Pier 4',
            source: 'Job site',
        });
    });

    it.each([
        ['has not gone there', false],
        ['is not known to be there', undefined],
    ])(
        'never gives the job site as the place when the unit %s',
        (_, atSite) => {
            expect(describeAssetLocation(asset(), onJob(atSite), now)).toEqual({
                kind: 'register',
                place: 'North Yard',
                source: 'Asset register',
            });
            expect(
                describeAssetLocation(asset(null), onJob(atSite), now),
            ).toEqual({
                kind: 'none',
                place: null,
                source: 'Not recorded',
            });
            expect(describeUnmappedLocation(onJob(atSite))).toBe(
                'No map position',
            );
        },
    );

    it('gives the same register location with and without a tracking row', () => {
        const recorded = {
            kind: 'register',
            place: 'North Yard',
            source: 'Asset register',
        };

        expect(describeAssetLocation(asset(), null, now)).toEqual(recorded);
        expect(
            describeAssetLocation(
                asset(),
                update({
                    latitude: null,
                    longitude: null,
                    recorded_location: 'North Yard',
                }),
                now,
            ),
        ).toEqual(recorded);
    });

    it('never invents a place', () => {
        expect(describeAssetLocation(asset(null), null, now)).toEqual({
            kind: 'none',
            place: null,
            source: 'Not recorded',
        });
    });
});

describe('formatAge', () => {
    it.each([
        ['2026-12-28T11:59:40+08:00', 'just now'],
        ['2026-12-28T11:01:00+08:00', '59 min ago'],
        ['2026-12-28T09:00:00+08:00', '3 h ago'],
    ])('reads %s as %s', (value, label) => {
        expect(formatAge(value, now)).toBe(label);
    });

    it('gives the date once a position is over a day old', () => {
        expect(formatAge('2026-12-20T09:00:00+08:00', now)).toMatch(/20 Dec/);
    });
});
