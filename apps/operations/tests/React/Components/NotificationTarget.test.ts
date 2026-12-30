import { describe, expect, it } from 'vitest';
import { notificationTarget } from '@/components/workspace/notification-center-popover';
import { presentNotification } from '@/components/workspace/notification-center-popover.helpers';
import type { NotificationViewModel } from '@/types/workspace';

function notification(
    event: string,
    data: Record<string, unknown> = {},
    dispatchJob: NotificationViewModel['dispatch_job'] = null,
): NotificationViewModel {
    return {
        id: event,
        type: event,
        status: 'unread',
        data: { event, ...data },
        read_at: null,
        created_at: null,
        dispatch_job: dispatchJob,
    };
}

describe('notificationTarget', () => {
    it('opens the dispatch job a notification names', () => {
        expect(
            notificationTarget(
                notification(
                    'dispatch.delayed',
                    {},
                    {
                        id: 42,
                        reference: 'DSP-42',
                        title: 'Lift',
                    },
                ),
            ),
        ).toEqual({ section: 'dispatch', params: { dispatch_job: '42' } });
    });

    it('opens the fuel request a fuel notification names', () => {
        expect(
            notificationTarget(
                notification('fuel.submitted', { fuel_request_id: 7 }),
            ),
        ).toEqual({ section: 'fuel', params: { fuel_request: '7' } });
    });

    it('opens the SOS incident a safety alert names', () => {
        expect(
            notificationTarget(
                notification('safety.sos_received', { incident_id: 'abc-1' }),
            ),
        ).toEqual({ section: 'sos', params: { sos_incident: 'abc-1' } });
    });

    it('searches the fleet for the asset an inspection alert names', () => {
        expect(
            notificationTarget(
                notification('inspection.failed', { asset_code: 'CRN-01' }),
            ),
        ).toEqual({ section: 'assets', params: { asset_search: 'CRN-01' } });
    });

    it('falls back to the section when no record id is present', () => {
        expect(notificationTarget(notification('fuel.status_changed'))).toEqual(
            { section: 'fuel' },
        );
        expect(
            notificationTarget(
                notification('fuel.submitted', { fuel_request_id: 'bogus' }),
            ),
        ).toEqual({ section: 'fuel' });
    });

    it('opens that operator in the Reports hours log for an HoS cap alert', () => {
        expect(
            notificationTarget(
                notification('safety.hos_cap_reached', { operator_id: 5 }),
            ),
        ).toEqual({
            section: 'reports',
            params: { report: 'hours', operator_id: '5' },
        });
        expect(
            notificationTarget(notification('safety.hos_cap_reached')),
        ).toEqual({ section: 'reports', params: { report: 'hours' } });
    });

    it('avoids hidden sections for HoS cap alerts when user lacks reports navigation', () => {
        expect(
            notificationTarget(
                notification('safety.hos_cap_reached', { operator_id: 5 }),
                ['overview', 'dispatch', 'assets', 'sos'],
            ),
        ).toBeNull();

        expect(
            notificationTarget(
                notification(
                    'safety.hos_cap_reached',
                    { operator_id: 5 },
                    { id: 42, reference: 'DSP-42', title: 'Crane lift' },
                ),
                ['overview', 'dispatch', 'assets', 'sos'],
            ),
        ).toEqual({ section: 'dispatch', params: { dispatch_job: '42' } });

        expect(
            notificationTarget(
                notification('safety.hos_cap_reached', {
                    operator_id: 5,
                    asset_code: 'CRN-09',
                }),
                ['overview', 'dispatch', 'assets', 'sos'],
            ),
        ).toEqual({ section: 'assets', params: { asset_search: 'CRN-09' } });
    });

    it('opens the locked-out asset for a DVIR lockout alert', () => {
        expect(
            notificationTarget(
                notification('inspection.dvir_lockout', {
                    asset_code: 'CRN-LOCK-01',
                }),
            ),
        ).toEqual({
            section: 'assets',
            params: { asset_search: 'CRN-LOCK-01' },
        });
    });

    it('opens the exact unit a maintenance or permit alert names', () => {
        expect(
            notificationTarget(
                notification('maintenance.permit_expiring', {
                    asset_code: 'CRN-07',
                    operational_asset_id: 7,
                    due_on: '2027-01-10',
                }),
            ),
        ).toEqual({ section: 'assets', params: { asset: '7' } });
    });

    it('falls back to a code search when the unit id is unusable', () => {
        expect(
            notificationTarget(
                notification('maintenance.pm_overdue', {
                    asset_code: 'CRN-07',
                    operational_asset_id: 'x',
                }),
            ),
        ).toEqual({ section: 'assets', params: { asset_search: 'CRN-07' } });
    });

    it('returns null for notifications with no destination', () => {
        expect(
            notificationTarget(notification('system.maintenance')),
        ).toBeNull();
    });
});

describe('presentNotification for fleet due dates', () => {
    it.each([
        ['maintenance.pm_due_soon', 'Maintenance due soon', 'warning'],
        ['maintenance.pm_overdue', 'Maintenance overdue', 'critical'],
        ['maintenance.permit_expiring', 'Permit expires soon', 'warning'],
        ['maintenance.permit_expired', 'Permit expired', 'critical'],
    ])('titles %s in plain words', (event, title, tone) => {
        expect(
            presentNotification(
                notification(event, { message: 'CRN-07 needs a look.' }),
            ),
        ).toMatchObject({
            title,
            tone,
            message: 'CRN-07 needs a look.',
            category: 'safety',
        });
    });
});
