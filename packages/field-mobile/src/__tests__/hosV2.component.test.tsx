import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { HosScreen } from '../screens/HosScreen';
import { lightThemeColors as theme } from '../theme/tokens';
import type { ShiftInfo } from '../types/index';

const onShift: ShiftInfo = {
    status: 'on_shift',
    dutyStatus: 'operating',
    startedAt: '12:36 PM',
    hoursElapsed: 0.5,
    shiftElapsedMinutes: 30,
    operatingMinutes: 10,
    drivingMinutes: 10,
    standbyMinutes: 52,
    breakMinutes: 0,
    limitCounterMinutes: 20,
};

const flat = (node: { props: { style?: unknown } }) =>
    StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

describe('Hours of Service, UX v2 (frames 7, 35-37, 81-83)', () => {
    it('names the screen and the operator and unit in the context strip', async () => {
        const view = await render(
            <HosScreen
                linkedAssetCode="CRN-2504"
                operatorName="BJ Bello"
                shiftInfo={onShift}
            />,
        );

        expect(view.getByText('Hours of Service')).toBeTruthy();
        expect(view.getByTestId('tile-screen-context')).toHaveTextContent(
            'BJ Bello · CRN-2504',
        );
    });

    it('says no unit is linked when there is none', async () => {
        const view = await render(
            <HosScreen operatorName="BJ Bello" shiftInfo={onShift} />,
        );

        expect(view.getByTestId('tile-screen-context')).toHaveTextContent(
            'BJ Bello · No unit linked',
        );
    });

    it('lists duty statuses as plain rows with what each covers', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        expect(view.getByText('Duty status')).toBeTruthy();

        for (const [title, subtitle] of [
            ['Operating', 'Lifting, rigging, crane work'],
            ['Driving', 'Moving the crane, carrier or escort'],
            ['Standby', 'Waiting on client, concrete, permits or weather'],
            ['Break', 'Meal or rest'],
            ['Off duty', 'End your shift and clock out'],
        ]) {
            expect(view.getByText(subtitle)).toBeTruthy();
            expect(view.getAllByText(title).length).toBeGreaterThan(0);
        }

        expect(view.getByTestId('duty-current-operating')).toHaveTextContent(
            'Current status',
        );
    });

    it('marks Operating and Driving as blocked at the 10-hour limit', async () => {
        const view = await render(
            <HosScreen
                shiftInfo={{
                    ...onShift,
                    dutyStatus: 'standby',
                    limitCounterMinutes: 602,
                }}
            />,
        );

        expect(view.getByTestId('duty-option-driving')).toHaveTextContent(
            /Blocked · 10h limit reached this shift/,
        );
        expect(view.getByText('10-hour limit reached')).toBeTruthy();
        expect(
            flat(view.getByTestId('hos-relief-handover-btn')).backgroundColor,
        ).toBe(theme.surface);
    });

    it('warns at 9 hours with a neutral Relief handover button', async () => {
        const view = await render(
            <HosScreen shiftInfo={{ ...onShift, limitCounterMinutes: 552 }} />,
        );

        expect(view.getByText('Close to the 10-hour limit')).toBeTruthy();
        expect(
            view.getByText(
                'Plan a relief handover or end your shift before 10h.',
            ),
        ).toBeTruthy();
        expect(
            within(view.getByTestId('hos-relief-handover-btn')).getByText(
                'Relief handover',
            ),
        ).toBeTruthy();
    });

    it('keeps remarks in their own optional field', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        expect(view.getByText('Remarks')).toBeTruthy();
        expect(
            view.getByPlaceholderText('e.g. Lift done at Taguig site'),
        ).toBeTruthy();
    });

    it('confirms from a bar at the bottom: the statement, then a gold 56dp change', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        await fireEvent.press(view.getByTestId('duty-option-driving'));
        const bar = within(view.getByTestId('hos-action-bar'));

        expect(
            bar.getByText('I confirm these hours are correct for this shift.'),
        ).toBeTruthy();
        expect(bar.getByText('Change to driving')).toBeTruthy();
        expect(flat(bar.getByTestId('confirm-hos-btn')).minHeight).toBe(56);
    });

    it('tells the operator a sent change waits for the server, in words', async () => {
        const view = await render(
            <HosScreen
                onUpdateDutyStatus={jest.fn()}
                pendingDutyState="queued"
                shiftInfo={onShift}
            />,
        );

        await fireEvent.press(view.getByTestId('duty-option-driving'));
        await fireEvent.press(view.getByTestId('hos-cert-check'));
        await fireEvent.press(view.getByTestId('confirm-hos-btn'));

        expect(view.getByTestId('hos-confirmed-stamp')).toHaveTextContent(
            /Waiting for the server/,
        );
        expect(
            view.getByText(
                'Driving is saved on this phone — sends when online. Operating stays your status until the server accepts it.',
            ),
        ).toBeTruthy();
    });

    it('keeps the timeline and shift log behind two History rows', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        expect(view.getByText('History')).toBeTruthy();
        expect(view.getByText('Today and the last 8 days')).toBeTruthy();
        expect(
            view.getByText('Every duty change, with time and remarks'),
        ).toBeTruthy();
        expect(view.queryByTestId('hos-timeline-graph')).toBeNull();

        await fireEvent.press(view.getByTestId('hos-history-timeline'));
        expect(view.getByTestId('hos-timeline-graph')).toBeTruthy();
    });
});
