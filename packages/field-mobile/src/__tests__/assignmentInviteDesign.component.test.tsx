import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DeclineReasonSheet } from '../components/sheets/DeclineReasonSheet';
import { NotificationsSheet } from '../components/sheets/notifications-sheet';
import { ThemeProvider, lightThemeColors as theme } from '../theme';
import type { DispatchJob } from '../types/index';

const invite: DispatchJob = {
    id: 104,
    reference: 'DSP-2026-0104',
    title: 'Steel truss installation – fabrication shed',
    client: 'Mabini Steel Fabricators',
    site: 'Mabini Steel Yard, Calamba, Laguna',
    scheduled_start: '2026-10-20T07:00:00Z',
    priority: { value: 'routine', label: 'Routine' },
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    status: { value: 'dispatched', label: 'Dispatched' },
    version: 2,
    my_assignment: {
        id: 1040,
        response_status: 'pending',
        response_status_label: 'Pending',
        assigned_at: '2026-10-20T06:30:00Z',
    },
    asset_assignments: [],
};

const flat = (node: { props: { style?: unknown } }) => {
    const raw = node.props.style;

    return StyleSheet.flatten(
        (typeof raw === 'function' ? raw({ pressed: false }) : raw) as never,
    ) as Record<string, unknown>;
};

describe('Assignment invite in the notifications sheet (frame 17)', () => {
    it('shows the job, where it is, what each answer does, then Decline and a gold Accept', async () => {
        const view = await render(
            <ThemeProvider initialMode="light">
                <NotificationsSheet
                    onAcceptJob={jest.fn()}
                    onClose={jest.fn()}
                    onDeclineJob={jest.fn()}
                    pendingJobs={[invite]}
                    pendingResponseCount={1}
                    visible
                />
            </ThemeProvider>,
        );

        expect(view.getByText('1 action')).toBeTruthy();
        expect(view.getByText('New assignment invites')).toBeTruthy();

        const card = within(view.getByTestId('notification-invite-104'));
        expect(
            card.getByText('Steel truss installation – fabrication shed'),
        ).toBeTruthy();
        expect(
            card.getByText(
                'DSP-2026-0104 · Mabini Steel Yard, Calamba, Laguna',
            ),
        ).toBeTruthy();
        expect(
            card.getByText(
                'Accept to add this job to your schedule. If you decline, dispatch asks why and reassigns it.',
            ),
        ).toBeTruthy();
        expect(card.queryByText('Invite')).toBeNull();

        const accept = card.getByTestId('notification-accept-job-104');
        expect(flat(accept).backgroundColor).toBe(theme.brandAmber);
        expect(flat(accept).minHeight).toBe(52);
        expect(
            flat(card.getByTestId('notification-decline-job-104')).borderColor,
        ).toBe(theme.borderStrong);

        // Decline comes first, Accept takes the wider right-hand slot.
        const labels = card
            .getAllByRole('button')
            .map((button) => button.props.accessibilityLabel);
        expect(labels).toEqual([
            'Decline assignment DSP-2026-0104',
            'Accept dispatch DSP-2026-0104',
        ]);
    });
});

describe('Decline reason sheet (frame 18)', () => {
    const renderSheet = () =>
        render(
            <ThemeProvider initialMode="light">
                <DeclineReasonSheet
                    jobReference="DSP-2026-0104"
                    onCancel={jest.fn()}
                    onConfirm={jest.fn()}
                    visible
                />
            </ThemeProvider>,
        );

    it('updates the note label and placeholder to Required when Other is selected', async () => {
        const view = await renderSheet();

        expect(view.getByText('Anything dispatch should know')).toBeTruthy();
        expect(view.getByTestId('decline-note-requirement')).toHaveTextContent(
            'Optional',
        );
        expect(view.getByPlaceholderText('Add a short note')).toBeTruthy();
        expect(
            view.getByText('Required when the reason is Other.'),
        ).toBeTruthy();

        await fireEvent.press(view.getByTestId('decline-reason-Other'));
        expect(view.getByTestId('decline-note-requirement')).toHaveTextContent(
            'Required',
        );
        expect(
            view.getByPlaceholderText(
                'Explain why you are declining (required)',
            ),
        ).toBeTruthy();
        expect(view.getByTestId('decline-reason-confirm')).toBeDisabled();

        await fireEvent.press(view.getByTestId('decline-reason-Sick leave'));
        expect(view.getByTestId('decline-note-requirement')).toHaveTextContent(
            'Optional',
        );
        expect(view.getByPlaceholderText('Add a short note')).toBeTruthy();
        expect(view.getByTestId('decline-reason-confirm')).toBeEnabled();
    });

    it('uses 64dp reason rows with a 24dp ring and 56dp actions', async () => {
        const view = await renderSheet();

        expect(
            flat(view.getByTestId('decline-reason-Sick leave')).minHeight,
        ).toBe(64);
        expect(flat(view.getByTestId('decline-reason-confirm')).minHeight).toBe(
            56,
        );
        expect(flat(view.getByTestId('decline-reason-cancel')).minHeight).toBe(
            56,
        );
        expect(
            flat(view.getByTestId('decline-reason-ring-Sick leave')).width,
        ).toBe(24);
    });

    it('wraps the decline sheet in KeyboardAvoidingView and respects bottom safe-area insets', async () => {
        const view = await render(
            <SafeAreaProvider
                initialMetrics={{
                    frame: { x: 0, y: 0, width: 390, height: 844 },
                    insets: { top: 24, left: 0, right: 0, bottom: 34 },
                }}
            >
                <ThemeProvider initialMode="light">
                    <DeclineReasonSheet
                        jobReference="DSP-2026-0104"
                        onCancel={jest.fn()}
                        onConfirm={jest.fn()}
                        visible
                    />
                </ThemeProvider>
            </SafeAreaProvider>,
        );

        const overlay = view.getByTestId('decline-reason-sheet');
        expect(typeof overlay.props.onLayout).toBe('function');
        const dialog = overlay.children[0] as unknown as {
            props: { style: unknown };
        };
        expect(StyleSheet.flatten(dialog.props.style as never)).toMatchObject({
            paddingBottom: 34,
        });
    });
});
