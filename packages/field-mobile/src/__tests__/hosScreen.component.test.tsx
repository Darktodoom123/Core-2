import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { HOS_CERTIFICATION_STATEMENT } from '../screens/hos/hos-constants';
import { HosScreen } from '../screens/HosScreen';
import type { ShiftInfo } from '../types/index';
import { TIMELINE_HISTORY_DAYS } from './hos-test-fixtures';

const onShift: ShiftInfo = {
    status: 'on_shift',
    dutyStatus: 'operating',
    startedAt: '08:00 AM',
    hoursElapsed: 4.5,
    shiftElapsedMinutes: 270,
    operatingMinutes: 120,
    drivingMinutes: 60,
    standbyMinutes: 30,
    breakMinutes: 60,
    limitCounterMinutes: 180,
};

const offShift: ShiftInfo = {
    status: 'off_shift',
    dutyStatus: 'off_duty',
    startedAt: null,
    hoursElapsed: null,
};

describe('HosScreen', () => {
    it('shows the server status in the header and the DOLE clock during a shift', async () => {
        const view = await render(
            <HosScreen operatorName="BJ Bello" shiftInfo={onShift} />,
        );

        expect(view.getByText('Hours of Service')).toBeTruthy();
        expect(view.getByText('BJ Bello · No unit linked')).toBeTruthy();
        expect(view.getByText('Since 08:00 AM')).toBeTruthy();
        expect(view.getByTestId('hos-limit-counter-value')).toHaveTextContent(
            '3h 00m',
        );
        expect(view.getByTestId('duty-current-operating')).toBeTruthy();

        for (const usRule of [/ELD/, /70-Hr/, /DOT/, /Shift Window/]) {
            expect(view.queryByText(usRule)).toBeNull();
        }
    });

    it('is honest when no shift is running: one empty state, no wall of Unavailable', async () => {
        const view = await render(
            <HosScreen operatorName="BJ Bello" shiftInfo={offShift} />,
        );

        expect(view.getByText('No shift running')).toBeTruthy();
        expect(view.getByTestId('hos-clocks-empty')).toBeTruthy();
        expect(view.queryByText(/Unavailable/)).toBeNull();
        expect(view.getByTestId('duty-current-off_duty')).toBeTruthy();
    });

    it('invents no operator, shift or history when props are missing', async () => {
        const view = await render(<HosScreen />);

        expect(view.queryByText(/Alex Rivera/)).toBeNull();
        // Only the shift clock says it; the strip names no operator.
        expect(view.getAllByText('No shift running')).toHaveLength(1);
        expect(view.getByText('No unit linked')).toBeTruthy();
        expect(view.getByTestId('duty-current-off_duty')).toBeTruthy();
    });

    it('never starts with the legal certification ticked', async () => {
        const onUpdateDutyStatus = jest.fn();
        const view = await render(
            <HosScreen
                onUpdateDutyStatus={onUpdateDutyStatus}
                shiftInfo={onShift}
            />,
        );

        await fireEvent.press(view.getByTestId('duty-option-driving'));

        const certCheck = view.getByTestId('hos-cert-check');
        expect(certCheck.props.accessibilityState).toMatchObject({
            checked: false,
        });
        expect(
            view.getByTestId('confirm-hos-btn').props.accessibilityState,
        ).toMatchObject({ disabled: true });

        await fireEvent.press(certCheck);
        expect(
            view.getByTestId('confirm-hos-btn').props.accessibilityState,
        ).toMatchObject({ disabled: false });
    });

    it('sends the change, then waits for the server instead of claiming it was accepted', async () => {
        const onUpdateDutyStatus = jest.fn();
        const view = await render(
            <HosScreen
                onUpdateDutyStatus={onUpdateDutyStatus}
                shiftInfo={onShift}
            />,
        );

        await fireEvent.changeText(
            view.getByTestId('hos-remarks-input'),
            'Lift complete; heading back to the yard.',
        );
        await fireEvent.press(view.getByTestId('duty-option-driving'));
        await fireEvent.press(view.getByTestId('hos-cert-check'));
        expect(view.getByText('Change to driving')).toBeTruthy();
        await fireEvent.press(view.getByTestId('confirm-hos-btn'));

        expect(onUpdateDutyStatus).toHaveBeenCalledWith(
            'driving',
            undefined,
            'Lift complete; heading back to the yard.',
        );
        expect(view.getByTestId('hos-confirmed-stamp')).toHaveTextContent(
            /Waiting for the server/,
        );
        expect(view.queryByText(/Accepted by the server/)).toBeNull();
    });

    it('offers one way to end a shift: Off Duty, then End shift & go off duty', async () => {
        const onUpdateDutyStatus = jest.fn();
        const view = await render(
            <HosScreen
                onUpdateDutyStatus={onUpdateDutyStatus}
                shiftInfo={onShift}
            />,
        );

        expect(view.queryByTestId('hos-end-shift-card')).toBeNull();

        await fireEvent.press(view.getByTestId('duty-option-off_duty'));
        await fireEvent.press(view.getByTestId('hos-cert-check'));
        expect(view.getByText('End shift & go off duty')).toBeTruthy();

        await fireEvent.press(view.getByTestId('confirm-hos-btn'));
        expect(onUpdateDutyStatus).toHaveBeenCalledWith(
            'off_duty',
            undefined,
            undefined,
        );
    });

    it('does not offer to change to the status you are already in', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        await fireEvent.press(view.getByTestId('hos-cert-check'));

        expect(view.getByText('This is your current status')).toBeTruthy();
        expect(
            view.getByTestId('confirm-hos-btn').props.accessibilityState,
        ).toMatchObject({ disabled: true });
    });

    it('shows standby reasons only for Standby, using the server codes', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        await fireEvent.press(view.getByTestId('duty-option-standby'));
        expect(view.getByTestId('standby-reason-section')).toBeTruthy();
        expect(
            view.getByTestId('standby-reason-waiting_on_client'),
        ).toBeTruthy();

        await fireEvent.press(view.getByTestId('duty-option-driving'));
        expect(view.queryByTestId('standby-reason-section')).toBeNull();
    });

    it('blocks Operating and Driving at the DOLE 10h limit, leaving Standby, Break and Off Duty', async () => {
        const view = await render(
            <HosScreen
                shiftInfo={{
                    ...onShift,
                    dutyStatus: 'standby',
                    limitCounterMinutes: 600,
                }}
            />,
        );

        for (const blocked of ['operating', 'driving']) {
            const option = view.getByTestId(`duty-option-${blocked}`);
            expect(option.props.accessibilityState).toMatchObject({
                disabled: true,
            });
            expect(option).toHaveTextContent(/10h limit reached/);
        }

        for (const allowed of ['on_break', 'off_duty']) {
            expect(
                view.getByTestId(`duty-option-${allowed}`).props
                    .accessibilityState,
            ).toMatchObject({ disabled: false });
        }
    });

    it('offers only general standby reasons until the operator links to a machine', async () => {
        const view = await render(<HosScreen shiftInfo={onShift} />);

        await fireEvent.press(view.getByTestId('duty-option-standby'));

        expect(view.getByTestId('standby-reason-helper')).toHaveTextContent(
            "Choose why you're on standby.",
        );
        // What the operator ticks is exactly what the shift record stores.
        expect(view.getByText(HOS_CERTIFICATION_STATEMENT)).toBeTruthy();
        expect(view.queryByTestId('standby-reason-rigging_recheck')).toBeNull();
        expect(
            view.queryByTestId('standby-reason-waiting_on_concrete'),
        ).toBeNull();
    });

    it("offers the linked machine's reasons, picks none, and needs one before confirming", async () => {
        const onUpdateDutyStatus = jest.fn();
        const view = await render(
            <HosScreen
                linkedAssetCode="CRN-501"
                linkedAssetType="mobile_crane"
                onUpdateDutyStatus={onUpdateDutyStatus}
                shiftInfo={onShift}
            />,
        );

        await fireEvent.press(view.getByTestId('duty-option-standby'));
        await fireEvent.press(view.getByTestId('hos-cert-check'));

        expect(view.getByTestId('standby-reason-helper')).toHaveTextContent(
            "Choose why you're on standby with CRN-501 · Mobile crane.",
        );
        expect(view.getByTestId('standby-reason-rigging_recheck')).toBeTruthy();
        expect(
            view.getByTestId('standby-billable-waiting_on_client'),
        ).toBeTruthy();

        for (const item of ['waiting_on_client', 'rigging_recheck', 'other']) {
            expect(
                view.getByTestId(`standby-reason-${item}`).props
                    .accessibilityState,
            ).toMatchObject({ checked: false });
        }

        expect(view.getByText('Choose a standby reason')).toBeTruthy();
        expect(
            view.getByTestId('confirm-hos-btn').props.accessibilityState,
        ).toMatchObject({ disabled: true });

        await fireEvent.press(
            view.getByTestId('standby-reason-rigging_recheck'),
        );
        await fireEvent.press(view.getByTestId('confirm-hos-btn'));

        expect(onUpdateDutyStatus).toHaveBeenCalledWith(
            'standby',
            'rigging_recheck',
            undefined,
        );
    });

    it('offers a truck its own reasons, not rigging or a concrete pour', async () => {
        const view = await render(
            <HosScreen
                linkedAssetCode="TRK-202"
                linkedAssetType="carrier"
                shiftInfo={{ ...onShift, dutyStatus: 'driving' }}
            />,
        );

        await fireEvent.press(view.getByTestId('duty-option-standby'));

        expect(view.getByText('Waiting to load or unload')).toBeTruthy();
        expect(view.queryByTestId('standby-reason-rigging_recheck')).toBeNull();
        expect(
            view.queryByTestId('standby-reason-waiting_on_concrete'),
        ).toBeNull();
    });

    it('calls onBack when back button is pressed', async () => {
        const onBack = jest.fn();
        const view = await render(<HosScreen onBack={onBack} />);

        await fireEvent.press(view.getByTestId('hos-back-btn'));

        expect(onBack).toHaveBeenCalled();
    });

    it('navigates the day history it is given', async () => {
        const view = await render(
            <HosScreen
                shiftInfo={onShift}
                timelineHistory={TIMELINE_HISTORY_DAYS}
            />,
        );

        await fireEvent.press(view.getByTestId('hos-history-timeline'));
        expect(view.getByText('TIMELINE')).toBeTruthy();
        // Today is the newest day, so there is no Next button to fade out.
        expect(view.queryByTestId('hos-next-day-btn')).toBeNull();

        await fireEvent.press(view.getByTestId('hos-prev-day-btn'));
        expect(view.getByText('Thu, Sep 4 (Yesterday)')).toBeTruthy();

        await fireEvent.press(view.getByTestId('hos-next-day-btn'));
        expect(view.queryByTestId('hos-next-day-btn')).toBeNull();
    });

    it('renders a neutral empty state when a day has no accepted duty events', async () => {
        const customHistory = [
            {
                id: 'day-empty',
                dayLabel: 'Sun, Aug 24',
                dateFormatted: 'Sunday, Aug 24, 2026',
                shortDate: 'Aug 24',
                isToday: false,
                driveHoursFormatted: '0h 00m',
                onDutyHoursFormatted: '0h 00m',
                offDutyHoursFormatted: '24h 00m',
                totalShiftFormatted: '0h 00m',
                certificationStatus: 'restart' as const,
                certifiedByText: 'Off duty all day',
                segments: {
                    off: [{ left: '0%' as never, width: '100%' as never }],
                    brk: [],
                    drv: [],
                    on: [],
                },
                events: [],
            },
        ];

        const view = await render(
            <HosScreen timelineHistory={customHistory} />,
        );

        await fireEvent.press(view.getByTestId('hos-history-log'));
        expect(view.getByText('No server-accepted duty events')).toBeTruthy();
        await fireEvent.press(view.getByTestId('hos-history-timeline'));
        expect(view.getByText('Rest day')).toBeTruthy();
    });
});
