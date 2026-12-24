import { describe, expect, it } from 'vitest';
import { resolveRequestedSection } from '@/lib/workspace-section';

const managerNav = [{ id: 'overview' }, { id: 'reports' }, { id: 'fuel' }];
const adminNav = [{ id: 'overview' }, { id: 'users' }, { id: 'audit' }];

describe('resolveRequestedSection', () => {
    it('opens Job reports for the exports view when the user has it', () => {
        expect(resolveRequestedSection('exports', managerNav)).toBe('reports');
    });

    it('opens the audit trail for the exports view when the user has no Job reports', () => {
        expect(resolveRequestedSection('exports', adminNav)).toBe('audit');
    });

    it('keeps a section the user can see', () => {
        expect(resolveRequestedSection('fuel', managerNav)).toBe('fuel');
    });

    it('falls back to the first section for one the user cannot see', () => {
        expect(resolveRequestedSection('reports', adminNav)).toBe('overview');
        expect(resolveRequestedSection(null, adminNav)).toBe('overview');
    });

    it('returns null when there is no navigation', () => {
        expect(resolveRequestedSection('fuel', [])).toBeNull();
    });

    it('permits notifications, sos, approvals, and tracking when authorized', () => {
        expect(resolveRequestedSection('notifications', managerNav)).toBe(
            'notifications',
        );
        expect(
            resolveRequestedSection('sos', managerNav, { canViewSos: true }),
        ).toBe('sos');
        expect(
            resolveRequestedSection('approvals', managerNav, {
                canViewApprovals: true,
            }),
        ).toBe('approvals');
        expect(
            resolveRequestedSection('tracking', managerNav, {
                canViewTracking: true,
            }),
        ).toBe('tracking');

        expect(
            resolveRequestedSection('approvals', adminNav, {
                canViewApprovals: false,
            }),
        ).toBe('overview');
        expect(
            resolveRequestedSection('tracking', adminNav, {
                canViewTracking: false,
            }),
        ).toBe('overview');
    });
});
