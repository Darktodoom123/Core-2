import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import { lightThemeColors as theme } from '../theme/tokens';
import type { DispatchJob, DispatchStatus } from '../types/index';

const jobWith = (
    id: number,
    status: DispatchStatus,
    response: 'pending' | 'accepted' = 'accepted',
): DispatchJob => ({
    id,
    reference: `DSP-2026-0${id}`,
    title: `Job ${id}`,
    client: 'Mabini Steel Fabricators',
    site: 'Mabini Steel Yard, Calamba',
    scheduled_start: '2026-10-20T07:00:00Z',
    priority: { value: 'routine', label: 'Routine' },
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    status: { value: status, label: status },
    version: 2,
    my_assignment: {
        id: id * 10,
        response_status: response,
        response_status_label: response,
        assigned_at: '2026-10-20T06:30:00Z',
    },
    asset_assignments: [],
});

const flat = (node: { props: { style?: unknown } }) => {
    const raw = node.props.style;

    return StyleSheet.flatten(
        (typeof raw === 'function' ? raw({ pressed: false }) : raw) as never,
    ) as Record<string, unknown>;
};

describe('Dispatch reply bar', () => {
    it('asks for the reply in the bar: Decline, then a gold Accept', async () => {
        const onAccept = jest.fn();
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(104, 'dispatched', 'pending')]}
                onAcceptAssignment={onAccept}
                onRejectAssignment={jest.fn()}
            />,
        );
        const bar = within(view.getByTestId('dispatch-reply-bar'));

        expect(bar.getByText('Reply to DSP-2026-0104')).toBeTruthy();
        expect(
            flat(bar.getByTestId('accept-assignment-btn-104')).backgroundColor,
        ).toBe(theme.brandAmber);
        expect(
            flat(bar.getByTestId('accept-assignment-btn-104')).minHeight,
        ).toBe(56);
        expect(
            flat(bar.getByTestId('decline-assignment-btn-104')).borderColor,
        ).toBe(theme.borderStrong);
        expect(view.queryByTestId('assignment-response-card')).toBeNull();
        // The card explains what each answer does.
        expect(
            within(view.getByTestId('dispatch-job-context-104')).getByText(
                'Accept to add this job to your schedule. If you decline, tell dispatch why so they can reassign it.',
            ),
        ).toBeTruthy();

        await fireEvent.press(bar.getByTestId('accept-assignment-btn-104'));
        expect(onAccept).toHaveBeenCalledWith(104, 1040, 2);
    });

    it('declines through the reason sheet, never without a reason', async () => {
        const onReject = jest.fn();
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(104, 'dispatched', 'pending')]}
                onAcceptAssignment={jest.fn()}
                onRejectAssignment={onReject}
            />,
        );

        await fireEvent.press(view.getByTestId('decline-assignment-btn-104'));
        expect(view.getByTestId('decline-reason-sheet')).toBeTruthy();
        await fireEvent.press(
            view.getByTestId('decline-reason-Hours conflict'),
        );
        await fireEvent.press(view.getByTestId('decline-reason-confirm'));

        expect(onReject).toHaveBeenCalledWith(104, 1040, 'Hours conflict', 2);
    });

    it('leaves other waiting jobs their own Accept and Decline', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[
                    jobWith(1, 'dispatched', 'pending'),
                    jobWith(2, 'dispatched', 'pending'),
                ]}
                onAcceptAssignment={jest.fn()}
                onRejectAssignment={jest.fn()}
            />,
        );

        expect(
            within(view.getByTestId('dispatch-reply-bar')).getByTestId(
                'accept-assignment-btn-1',
            ),
        ).toBeTruthy();
        expect(
            within(view.getByTestId('dispatch-job-context-2')).getByTestId(
                'accept-assignment-btn-2',
            ),
        ).toBeTruthy();
    });

    it.each([
        ['pending', jobWith(1, 'dispatched', 'pending'), 'Needs your reply'],
        ['scheduled', jobWith(2, 'accepted'), 'Soonest first'],
        ['active', jobWith(3, 'arrived'), 'Under way'],
    ] as const)(
        'heads the %s list with its section label',
        async (_tab, job, label) => {
            const view = await render(
                <DispatchOrdersScreen
                    jobs={[job]}
                    onAcceptAssignment={jest.fn()}
                    onRejectAssignment={jest.fn()}
                    onTransitionStatus={jest.fn()}
                />,
            );

            expect(
                view.getByTestId('dispatch-section-label'),
            ).toHaveTextContent(label);
        },
    );

    it('puts Directions and Report delay side by side as text buttons', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(5, 'accepted')]}
                onReportDelay={jest.fn()}
                onTransitionStatus={jest.fn()}
            />,
        );
        const row = within(view.getByTestId('job-secondary-actions-5'));

        expect(row.getByText('Directions')).toBeTruthy();
        expect(row.getByText('Report delay')).toBeTruthy();
        expect(
            flat(row.getByTestId('report-delay-btn-5')).borderWidth ?? 0,
        ).toBe(0);
    });
});
