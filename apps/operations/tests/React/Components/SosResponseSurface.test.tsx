import { router } from '@inertiajs/react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    describeSosStrip,
    SOS_ESCALATED_COPY,
} from '@/components/sos/sos-helpers';
import { SosIncidentDetail } from '@/components/sos/sos-incident-detail';
import { SosResponseQueue } from '@/components/sos/sos-response-queue';
import { stripSegments } from '@/components/sos/sos-top-strip';
import type { SosIncidentViewModel } from '@/types/workspace';
import { stubSosHistory } from '../support/sos-history-fetch';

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

vi.mock('@/components/sos/sos-history-map', () => {
    const MockSosHistoryMap = ({
        incidents,
        selectedIncidentId,
        onSelectIncident,
    }: {
        incidents: SosIncidentViewModel[];
        selectedIncidentId: string | null;
        onSelectIncident: (incidentId: string) => void;
    }) => {
        const mapped = incidents.filter(
            (item) =>
                item.location?.latitude !== null &&
                item.location?.latitude !== undefined &&
                item.location?.longitude !== null &&
                item.location?.longitude !== undefined,
        );

        return React.createElement(
            'div',
            { 'data-testid': 'mock-sos-history-map' },
            mapped.map((item) =>
                React.createElement(
                    'button',
                    {
                        key: item.id,
                        type: 'button',
                        'data-testid': `history-pin-${item.id}`,
                        'aria-pressed': item.id === selectedIncidentId,
                        onClick: () => onSelectIncident(item.id),
                    },
                    item.worker.name,
                ),
            ),
        );
    };

    return {
        SosHistoryMap: MockSosHistoryMap,
        default: MockSosHistoryMap,
    };
});

vi.mock('@/components/sos/sos-precise-map', () => {
    const MockSosPreciseMap = ({ workerName }: { workerName: string }) =>
        React.createElement(
            'div',
            { 'data-testid': 'mock-sos-precise-map' },
            workerName,
        );

    return {
        SosPreciseMap: MockSosPreciseMap,
        default: MockSosPreciseMap,
    };
});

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

afterEach(() => vi.unstubAllGlobals());

describe('SOS incident response detail (Wave 5)', () => {
    beforeEach(() => {
        vi.mocked(router.post).mockClear();
    });

    it('gives no instruction about a contact that is not loaded yet', () => {
        const { container } = render(
            <SosIncidentDetail incident={createIncident()} />,
        );

        expect(container).toHaveTextContent(
            'No answer? Send someone on site. The company emergency contacts are still loading.',
        );
        expect(container).not.toHaveTextContent('escalation contact #1');
    });

    it('uses the Penpot crimson emergency header on active SOS, gates resolution until acknowledged, and announces one-click acknowledgement', () => {
        const incident = createIncident();
        const { container } = render(<SosIncidentDetail incident={incident} />);

        const header = container.querySelector('.bg-danger-solid.text-white');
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
            {
                cancellation_reason: 'Triggered accidentally in pocket',
                repeat_count: 0,
            },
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

    it('opens F39 Resolve SOS incident modal after acknowledgement, validates required fields, and posts resolution', () => {
        const acknowledged = createIncident({
            status: { value: 'acknowledged', label: 'Acknowledged' },
            acknowledged_at: '2026-09-10T08:01:00Z',
            acknowledged_by: { id: 1, name: 'Rene Hamill', phone: null },
        });

        render(<SosIncidentDetail incident={acknowledged} />);

        fireEvent.click(
            screen.getByRole('button', { name: 'Resolve incident' }),
        );

        const dialog = screen.getByRole('dialog', {
            name: 'Resolve SOS incident',
        });
        expect(dialog).toBeInTheDocument();

        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Resolve incident' }),
        );
        expect(within(dialog).getByRole('alert')).toHaveTextContent(
            /choose an outcome/i,
        );
        expect(vi.mocked(router.post)).not.toHaveBeenCalled();

        fireEvent.click(within(dialog).getByLabelText('Worker safe'));
        fireEvent.change(within(dialog).getByLabelText(/what happened/i), {
            target: { value: 'Operator cleared site safely; hose isolated.' },
        });
        fireEvent.click(
            within(dialog).getByRole('button', { name: 'Resolve incident' }),
        );

        expect(vi.mocked(router.post)).toHaveBeenCalledWith(
            '/operations/sos-incidents/sos-1001-abcdef/resolve',
            {
                resolution_code: 'worker_safe',
                resolution_notes:
                    'Operator cleared site safely; hose isolated.',
                repeat_count: 0,
            },
            expect.objectContaining({ preserveScroll: true }),
        );
    });
});

describe('SOS response queue tabs & closed incident history', () => {
    it('provides an accessible tablist with valid panel links, keyboard tab navigation, and an empty-state CTA to past incidents', async () => {
        const resolvedIncident = createIncident({
            id: 'sos-2001-resolved',
            status: { value: 'resolved', label: 'Resolved' },
            worker: { id: 30, name: 'Elena Santos', phone: '+639181112233' },
            acknowledged_at: '2026-09-09T10:02:00Z',
            acknowledged_by: { id: 2, name: 'Marco Lim', phone: null },
            resolved_at: '2026-09-09T10:25:00Z',
            resolved_by: { id: 2, name: 'Marco Lim', phone: null },
            resolution_code: 'worker_safe',
            resolution_code_label: 'Worker safe',
            resolution_notes: 'Operator evacuated safely from cab.',
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });
        const cancelledIncident = createIncident({
            id: 'sos-2002-cancelled',
            status: { value: 'cancelled', label: 'Cancelled' },
            worker: { id: 31, name: 'Jun Dela Cruz', phone: null },
            cancelled_at: '2026-09-08T14:10:00Z',
            cancelled_by: { id: 2, name: 'Marco Lim', phone: null },
            cancellation_reason: 'Pocket press during rig inspection.',
            location: null,
            location_pruned_at: '2026-10-10T00:00:00Z',
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });

        stubSosHistory([resolvedIncident, cancelledIncident]);
        render(<SosResponseQueue incidents={[]} />);

        const tablist = screen.getByRole('tablist', {
            name: 'SOS incident views',
        });
        const activeTab = within(tablist).getByRole('tab', {
            name: 'Active',
        });
        const historyTab = within(tablist).getByRole('tab', {
            name: 'History',
        });

        expect(activeTab).toHaveAttribute('aria-selected', 'true');
        expect(historyTab).toHaveAttribute('aria-selected', 'false');
        expect(activeTab).toHaveAttribute('aria-controls', 'sos-panel-active');
        expect(historyTab).toHaveAttribute(
            'aria-controls',
            'sos-panel-history',
        );
        expect(document.getElementById('sos-panel-active')).not.toBeNull();
        expect(document.getElementById('sos-panel-history')).not.toBeNull();

        expect(screen.getByText('No open SOS incidents')).toBeInTheDocument();

        // Empty state shortcut switches directly to History
        fireEvent.click(
            await screen.findByRole('button', { name: 'Show resolved (2)' }),
        );
        expect(historyTab).toHaveAttribute('aria-selected', 'true');

        // Keyboard ArrowLeft returns to Active, ArrowRight returns to History
        fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
        expect(activeTab).toHaveAttribute('aria-selected', 'true');
        expect(activeTab).toHaveFocus();

        fireEvent.keyDown(tablist, { key: 'End' });
        expect(historyTab).toHaveAttribute('aria-selected', 'true');
        expect(historyTab).toHaveFocus();

        // Resolved detail shows Closure record and omits active controls & admin notice
        expect(screen.getByText('Closure record')).toBeInTheDocument();
        expect(
            screen.getByText('Operator evacuated safely from cab.'),
        ).toBeInTheDocument();
        expect(
            screen.queryByText('View only for System Administrators'),
        ).toBeNull();
        expect(
            screen.queryByRole('button', { name: 'Acknowledge emergency' }),
        ).toBeNull();

        // Filter to False alarms & inspect pruned-coordinate retention state
        fireEvent.click(screen.getByRole('button', { name: 'False alarms' }));
        expect(
            await screen.findByRole('heading', {
                name: 'False alarm cancellation',
            }),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Pocket press during rig inspection.'),
        ).toBeInTheDocument();
        expect(
            screen.getByText('Location coordinates pruned'),
        ).toBeInTheDocument();

        // Search across All
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        fireEvent.change(
            screen.getByRole('searchbox', {
                name: 'Search past SOS incidents',
            }),
            { target: { value: 'Elena' } },
        );
        await waitFor(() => {
            const pastList = screen.getByRole('list', {
                name: 'Past SOS incidents',
            });
            expect(within(pastList).getAllByRole('button')).toHaveLength(1);
            expect(
                within(pastList).getByText('Elena Santos'),
            ).toBeInTheDocument();
        });
    });

    it('switches between History List and Map views, avoids duplicate maps, and syncs pin clicks with the list and detail pane', async () => {
        const firstMapped = createIncident({
            id: 'sos-map-1',
            status: { value: 'resolved', label: 'Resolved' },
            worker: { id: 41, name: 'Elena Santos', phone: '+639181112233' },
            resolved_at: '2026-09-09T10:25:00Z',
            resolution_code: 'worker_safe',
            resolution_code_label: 'Worker safe',
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });
        const secondMapped = createIncident({
            id: 'sos-map-2',
            status: { value: 'resolved', label: 'Resolved' },
            worker: { id: 42, name: 'Carlo Mendoza', phone: '+639181119988' },
            resolved_at: '2026-09-09T09:15:00Z',
            resolution_code: 'medical_clear',
            resolution_code_label: 'Medical clear',
            location: {
                latitude: 14.83215,
                longitude: 120.89234,
                accuracy_metres: 8,
                captured_at: '2026-09-09T09:00:00Z',
                freshness_status: 'fresh',
                context: 'Bulacan yard gate',
            },
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });
        const prunedCancelled = createIncident({
            id: 'sos-map-3-pruned',
            status: { value: 'cancelled', label: 'Cancelled' },
            worker: { id: 43, name: 'Jun Dela Cruz', phone: null },
            cancelled_at: '2026-09-08T14:10:00Z',
            cancellation_reason: 'Pocket press.',
            location: null,
            location_pruned_at: '2026-10-10T00:00:00Z',
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });

        stubSosHistory([firstMapped, secondMapped, prunedCancelled]);
        render(<SosResponseQueue incidents={[]} initialTab="history" />);

        const viewGroup = screen.getByRole('group', {
            name: 'History view mode',
        });
        const listButton = within(viewGroup).getByRole('button', {
            name: 'List',
        });
        const mapButton = within(viewGroup).getByRole('button', {
            name: 'Map',
        });

        expect(listButton).toHaveAttribute('aria-pressed', 'true');
        expect(mapButton).toHaveAttribute('aria-pressed', 'false');

        // Default List view shows the single per-incident map for the selected record.
        expect(
            await screen.findByTestId('mock-sos-precise-map'),
        ).toBeInTheDocument();
        expect(
            screen.queryByTestId('mock-sos-history-map'),
        ).not.toBeInTheDocument();

        const pastList = screen.getByRole('list', {
            name: 'Past SOS incidents',
        });
        expect(within(pastList).getAllByText('Pinned')).toHaveLength(2);
        expect(
            within(pastList).getByText('GPS pruned (30d)'),
        ).toBeInTheDocument();

        // Switch to History Map view.
        fireEvent.click(mapButton);
        expect(mapButton).toHaveAttribute('aria-pressed', 'true');
        expect(listButton).toHaveAttribute('aria-pressed', 'false');

        expect(
            await screen.findByTestId('mock-sos-history-map'),
        ).toBeInTheDocument();
        // Avoid duplicate WebGL map below the History Map.
        expect(
            screen.queryByTestId('mock-sos-precise-map'),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText('2 of 3 incidents on this page pinned on map'),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                '1 without GPS or pruned after 30 days (BR-SOS-008)',
            ),
        ).toBeInTheDocument();

        // Clicking a pin on the History Map synchronizes list selection and detail pane.
        fireEvent.click(screen.getByTestId('history-pin-sos-map-2'));
        expect(
            within(pastList).getByRole('button', { name: /Carlo Mendoza/i }),
        ).toHaveAttribute('aria-pressed', 'true');
        expect(
            screen.getByRole('heading', { name: 'Carlo Mendoza' }),
        ).toBeInTheDocument();

        // Filtering to False alarms updates the mapped count cleanly.
        const outcomeGroup = screen.getByRole('group', {
            name: 'Filter past SOS incidents by outcome',
        });
        fireEvent.click(
            within(outcomeGroup).getByRole('button', { name: 'False alarms' }),
        );
        expect(
            await screen.findByText(
                '0 of 1 incidents on this page pinned on map',
            ),
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                '1 without GPS or pruned after 30 days (BR-SOS-008)',
            ),
        ).toBeInTheDocument();
    });
    it('renders What to do now with Acknowledge first, zero-phone company emergency contacts, SOS reference, and a single Resolve incident CTA', () => {
        const active = createIncident({
            reference: 'SOS-2026-0014',
            acknowledged_at: null,
        });
        const contacts = [
            {
                id: 1,
                name: 'Engr. Victor Santos',
                role_label: 'Safety Director',
                escalation_order: 1,
            },
            {
                id: 2,
                name: 'Elena Morales',
                role_label: 'Operations Manager',
                escalation_order: 2,
            },
        ];

        const { rerender, container } = render(
            <SosIncidentDetail
                incident={active}
                escalationContacts={contacts}
            />,
        );

        expect(screen.getByText(/Emergency SOS-2026-0014/)).toBeInTheDocument();
        const whatToDo = screen.getByRole('region', { name: 'What to do now' });
        const steps = within(whatToDo).getAllByRole('listitem');
        expect(steps.length).toBeGreaterThanOrEqual(2);
        expect(steps[0]).toHaveTextContent(
            /Acknowledge first to take ownership and stop escalation/i,
        );
        expect(
            screen.getByRole('heading', { name: 'Company emergency contacts' }),
        ).toBeInTheDocument();
        expect(screen.getByText('Engr. Victor Santos')).toBeInTheDocument();
        expect(screen.getAllByText('Number saved')).toHaveLength(2);
        // Zero tel: links on company emergency contacts (worker Call button only).
        const telLinks = Array.from(
            container.querySelectorAll('a[href^="tel:"]'),
        );
        expect(telLinks).toHaveLength(1);
        expect(telLinks[0]).toHaveTextContent(/Call /);

        // Once acknowledged, only a single Resolve incident button opens the F39 modal (no duplicate inline form).
        rerender(
            <SosIncidentDetail
                incident={createIncident({
                    reference: 'SOS-2026-0014',
                    status: { value: 'acknowledged', label: 'Acknowledged' },
                    acknowledged_at: '2026-09-10T08:01:00Z',
                    acknowledged_by: {
                        id: 9,
                        name: 'Elena Morales',
                        phone: null,
                    },
                    can_acknowledge: false,
                    can_resolve: true,
                })}
                escalationContacts={contacts}
            />,
        );
        expect(
            screen.getAllByRole('button', { name: /resolve incident/i }),
        ).toHaveLength(1);
        expect(
            screen.queryByRole('heading', { name: 'Resolve emergency' }),
        ).not.toBeInTheDocument();
    });
});
describe('SOS history tab while loading', () => {
    it('shows no number until the past incidents have arrived', async () => {
        stubSosHistory([]);
        render(<SosResponseQueue incidents={[]} />);
        const tab = () => screen.getByRole('tab', { name: /History/ });

        expect(tab()).not.toHaveTextContent('0');

        await waitFor(() => expect(tab()).toHaveTextContent('0'));
    });
});

describe('SOS location and contacts wording', () => {
    it('names the reported position in the strip, and says so when it only knows the job site', () => {
        const strip = (incident: SosIncidentViewModel) =>
            stripSegments([incident], false, '2:43 left', null)
                ?.locationContext;

        expect(strip(createIncident())).toBe('Manila North Harbor');
        expect(strip(createIncident({ location: null }))).toBe(
            'Job site: Pier 4 Berth',
        );
        expect(
            describeSosStrip([createIncident({ location: null })]).detail,
        ).toBe('Carlos Reyes · Job site: Pier 4 Berth');
    });

    it('names the unit on the job when the phone did not, and says so', () => {
        const incident = createIncident({
            asset: null,
            dispatch: {
                id: 77,
                reference: 'DISP-0077',
                title: 'Lift',
                site: 'Pier 4 Berth',
                units: [{ id: 5, code: 'CRN-005', name: 'Liebherr' }],
            },
        });

        expect(
            stripSegments([incident], false, '2:43 left', null)?.primaryContext,
        ).toBe('Carlos Reyes · DISP-0077 · CRN-005');
        render(<SosIncidentDetail incident={incident} />);
        expect(
            screen.getByText(
                'CRN-005 · Liebherr (on the same job; the phone named no unit)',
            ),
        ).toBeInTheDocument();
    });

    it('does not send anyone to a company contact that is not set up', () => {
        const { rerender } = render(
            <SosIncidentDetail incident={createIncident()} />,
        );

        expect(
            screen.queryByText(/No company emergency contact/),
        ).not.toBeInTheDocument();

        rerender(
            <SosIncidentDetail
                incident={createIncident()}
                escalationContacts={[]}
            />,
        );

        const steps = within(
            screen.getByRole('region', { name: 'What to do now' }),
        );
        expect(steps.queryByText(/escalation contact/)).not.toBeInTheDocument();
        expect(
            steps.getByText(/No company emergency contact is set up/),
        ).toBeInTheDocument();
    });
});

describe('SosResponseQueue deep links', () => {
    it('opens the history tab on the incident named by ?sos_incident=', async () => {
        window.history.replaceState(
            null,
            '',
            '/operations?view=sos&sos_incident=sos-3002-cancelled',
        );
        const resolved = createIncident({
            id: 'sos-3001-resolved',
            status: { value: 'resolved', label: 'Resolved' },
            resolution_notes: 'First incident notes.',
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });
        const cancelled = createIncident({
            id: 'sos-3002-cancelled',
            status: { value: 'cancelled', label: 'Cancelled' },
            cancelled_at: '2026-09-08T14:10:00Z',
            cancellation_reason: 'Requested incident reason.',
            can_acknowledge: false,
            can_resolve: false,
            can_cancel: false,
        });

        try {
            stubSosHistory([resolved, cancelled]);
            render(
                <SosResponseQueue
                    incidents={[]}
                    history={[resolved, cancelled]}
                />,
            );
            await screen.findByRole('list', { name: 'Past SOS incidents' });

            expect(
                screen.getByRole('tab', { name: 'History' }),
            ).toHaveAttribute('aria-selected', 'true');
            expect(
                screen.getByText('Requested incident reason.'),
            ).toBeInTheDocument();
        } finally {
            window.history.replaceState(null, '', '/');
        }
    });
});
