import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { DispatchOrdersScreen } from '../screens/DispatchOrdersScreen';
import type { DispatchJob, DispatchStatus } from '../types/index';

const jobWith = (
    id: number,
    status: DispatchStatus,
    reference = `DSP-2026-0${id}`,
): DispatchJob => ({
    id,
    reference,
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
    version: 3,
    my_assignment: {
        id: id * 10,
        response_status: 'accepted',
        response_status_label: 'Accepted',
        assigned_at: '2026-10-20T06:30:00Z',
    },
    asset_assignments: [],
});

describe('Dispatch bottom action bar', () => {
    it('moves the on-site job’s Begin work into a bar fixed under the list', async () => {
        const onTransitionStatus = jest.fn();
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(104, 'arrived', 'DSP-2026-0104')]}
                onTransitionStatus={onTransitionStatus}
            />,
        );
        const bar = within(view.getByTestId('dispatch-action-bar'));

        expect(bar.getByText('DSP-2026-0104 · you are on site')).toBeTruthy();
        expect(bar.getByText('Begin work')).toBeTruthy();
        expect(
            within(view.getByTestId('dispatch-job-context-104')).queryByTestId(
                'action-start-work-btn-104',
            ),
        ).toBeNull();

        await fireEvent.press(bar.getByTestId('action-start-work-btn-104'));
        expect(onTransitionStatus).toHaveBeenCalledWith(104, 'working', 3);
    });

    it('keeps the action in the card for every job the bar does not feature', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(1, 'accepted'), jobWith(2, 'accepted')]}
                onTransitionStatus={jest.fn()}
            />,
        );
        const bar = within(view.getByTestId('dispatch-action-bar'));

        expect(bar.getByTestId('action-en-route-btn-1')).toBeTruthy();
        expect(
            within(view.getByTestId('dispatch-job-context-2')).getByTestId(
                'action-en-route-btn-2',
            ),
        ).toBeTruthy();
    });

    it('opens client sign-off from Complete job in the bar', async () => {
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(7, 'working')]}
                onTransitionStatus={jest.fn()}
            />,
        );
        const bar = within(view.getByTestId('dispatch-action-bar'));

        expect(
            bar.getByText(
                'DSP-2026-07 · next: work summary and client sign-off',
            ),
        ).toBeTruthy();
        await fireEvent.press(bar.getByTestId('action-complete-btn-7'));
        expect(view.getByTestId('dispatch-completion-signature')).toBeTruthy();
    });

    it('shows no bar when the open tab has nothing to act on', async () => {
        const view = await render(
            <DispatchOrdersScreen jobs={[]} onTransitionStatus={jest.fn()} />,
        );

        expect(view.queryByTestId('dispatch-action-bar')).toBeNull();
    });

    it('shows a brief-tap hold hint when Start transit is released early (V3-05H)', async () => {
        const onTransitionStatus = jest.fn();
        const view = await render(
            <DispatchOrdersScreen
                jobs={[jobWith(1, 'accepted')]}
                onTransitionStatus={onTransitionStatus}
            />,
        );
        const btn = view.getByTestId('action-en-route-btn-1');

        await fireEvent(btn, 'pressIn');
        await fireEvent(btn, 'pressOut');
        await fireEvent.press(btn);

        expect(onTransitionStatus).not.toHaveBeenCalled();
        expect(view.getByTestId('hold-to-confirm-hint')).toHaveTextContent(
            'Hold for 0.5s to confirm',
        );
    });
});
