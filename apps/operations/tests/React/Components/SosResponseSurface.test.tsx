import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SOS_ESCALATED_COPY } from '@/components/sos/sos-helpers';
import { SosIncidentDetail } from '@/components/sos/sos-incident-detail';
import type { SosIncidentViewModel } from '@/types/workspace';

vi.mock('@inertiajs/react', () => ({
    router: {
        visit: vi.fn(),
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn(),
        reload: vi.fn(),
        replace: vi.fn(),
    },
    Link: ({ children, href, ...props }: any) =>
        React.createElement('a', { href, ...props }, children),
    Head: ({ children }: any) =>
        React.createElement(React.Fragment, null, children),
}));

function createIncident(
    overrides: Partial<SosIncidentViewModel> = {},
): SosIncidentViewModel {
    return {
        id: 'sos-1001-abcdef',
        category: {
            value: 'vehicular_accident',
            label: 'Vehicular accident',
        },
        status: {
            value: 'active',
            label: 'Active',
        },
        note: 'Hydraulic hose ruptured near pier 4.',
        worker: {
            id: 22,
            name: 'Carlos Reyes',
            phone: '+639171234567',
        },
        received_at: '2026-09-10T08:00:00Z',
        device_activated_at: '2026-09-10T07:59:55Z',
        escalation_due_at: '2026-09-10T08:03:00Z',
        escalated_at: null,
        acknowledged_at: null,
        acknowledged_by: null,
        resolved_at: null,
        resolved_by: null,
        resolution_code: null,
        resolution_notes: null,
        cancelled_at: null,
        cancellation_reason: null,
        dispatch: {
            id: 77,
            reference: 'DISP-0077',
            title: 'North Port Heavy Lift',
            site: 'Pier 4 Berth',
        },
        asset: {
            id: 5,
            code: 'CRN-005',
            name: 'Liebherr LTM 1100',
        },
        location: {
            latitude: 14.5995,
            longitude: 120.9842,
            accuracy_metres: 8,
            captured_at: '2026-09-10T08:00:00Z',
            freshness_status: 'fresh',
            context: 'Pier 4 Access Gate',
            place: {
                status: 'resolved',
                primary: 'Manila North Harbor',
                secondary: 'Tondo, Manila',
                provider: 'stadia',
            },
        },
        delivery_attempts: [
            {
                channel: 'database',
                target: 'operations_manager',
                status: 'delivered',
                attempted_at: '2026-09-10T08:00:01Z',
                delivered_at: '2026-09-10T08:00:02Z',
                failure_code: null,
            },
        ],
        can_acknowledge: true,
        can_resolve: true,
        can_cancel: true,
        ...overrides,
    };
}

describe('SOS incident response detail (Wave 5)', () => {
    beforeEach(() => {
        vi.mocked(router.post).mockClear();
    });

    it('uses a calm white header with 4px red left edge, gates resolution until acknowledged, and announces one-click acknowledgement', () => {
        const incident = createIncident();
        const { container } = render(<SosIncidentDetail incident={incident} />);

        const header = container.querySelector(
            '.border-l-4.border-l-danger-solid.bg-surface',
        );
        expect(header).not.toBeNull();

        expect(
            screen.getByText('Resolve after you acknowledge.'),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: /resolve incident/i }),
        ).toBeNull();

        fireEvent.click(
            screen.getByRole('button', { name: 'Acknowledge emergency' }),
        );

        expect(vi.mocked(router.post)).toHaveBeenCalledWith(
            '/operations/sos-incidents/sos-1001-abcdef/acknowledge',
            {},
            expect.objectContaining({
                preserveScroll: true,
                onSuccess: expect.any(Function),
            }),
        );

        const options = vi.mocked(router.post).mock.calls[0][2] as {
            onSuccess?: () => void;
        };
        act(() => {
            options.onSuccess?.();
        });

        const notice = screen.getByText('Emergency acknowledged.');
        expect(notice).toHaveAttribute('role', 'status');
        expect(notice).toHaveAttribute('aria-live', 'assertive');
    });

    it('opens Cancel as false alarm Class B DestructiveDialog from the More menu and requires a reason', () => {
        render(<SosIncidentDetail incident={createIncident()} />);

        fireEvent.click(
            screen.getByRole('button', { name: 'More emergency actions' }),
        );
        fireEvent.click(
            screen.getByRole('menuitem', { name: 'Cancel as false alarm…' }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Cancel as false alarm?',
        });
        expect(
            within(dialog).getByRole('button', {
                name: 'Keep incident active',
            }),
        ).toHaveFocus();

        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Cancel as false alarm',
            }),
        );
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            /enter a reason/i,
        );
        expect(vi.mocked(router.post)).not.toHaveBeenCalled();

        fireEvent.change(within(dialog).getByLabelText(/reason/i), {
            target: { value: 'Triggered accidentally in pocket' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', {
                name: 'Cancel as false alarm',
            }),
        );

        expect(vi.mocked(router.post)).toHaveBeenCalledWith(
            '/operations/sos-incidents/sos-1001-abcdef/cancel',
            { cancellation_reason: 'Triggered accidentally in pocket' },
            expect.objectContaining({ preserveScroll: true }),
        );
    });

    it('shows the calm SOS escalated copy banner, missing phone contact note, and admin view-only banner when applicable', () => {
        const escalatedNoPhoneAdminView = createIncident({
            status: { value: 'escalated', label: 'Escalated' },
            escalated_at: '2026-09-10T08:03:05Z',
            worker: { id: 22, name: 'Carlos Reyes', phone: null },
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });

        render(<SosIncidentDetail incident={escalatedNoPhoneAdminView} />);

        expect(screen.getByText(SOS_ESCALATED_COPY)).toBeInTheDocument();
        expect(
            screen.getByText(
                /No phone number is held here\. Contact the operator through your usual company channel\./i,
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText('View only for System Administrators'),
        ).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: 'Acknowledge emergency' }),
        ).toBeNull();
    });
});
