import {
    act,
    cleanup,
    fireEvent,
    render,
    within,
} from '@testing-library/react-native/pure';
import React from 'react';
import { StyleSheet } from 'react-native';
import { RentalHandoverScreen } from '../screens/RentalHandoverScreen';
import { lightThemeColors as theme } from '../theme/tokens';

const flat = (node: { props: { style?: unknown } }) => {
    const raw = node.props.style;

    return StyleSheet.flatten(
        (typeof raw === 'function' ? raw({ pressed: false }) : raw) as never,
    ) as Record<string, unknown>;
};

const screen = (
    props: Partial<React.ComponentProps<typeof RentalHandoverScreen>> = {},
) => (
    <RentalHandoverScreen
        assetCode="CRN-2504"
        assetName="Zoomlion 25T Truck Crane"
        clientName="Mabini Steel Fabricators"
        mode="checkout"
        reservationReference="DSP-2026-0104"
        {...props}
    />
);

describe('Rental handover, UX v2 (frames 10, 40, 90, 91)', () => {
    afterEach(async () => {
        await cleanup();
    });

    it('frame 10: checkout reads as plain sections with the save action pinned below', async () => {
        const view = await render(screen());

        expect(view.getByText('Rental checkout')).toBeTruthy();
        expect(view.getByTestId('tile-screen-context')).toHaveTextContent(
            'CRN-2504 · DSP-2026-0104',
        );
        expect(view.queryByText('DOLE-OSHC CERTIFIED')).toBeNull();
        expect(view.getByText('Handover')).toBeTruthy();
        expect(flat(view.getByTestId('tab-checkout')).backgroundColor).toBe(
            theme.selectionFill,
        );
        expect(view.getByText('Unit and client')).toBeTruthy();
        expect(view.getByText('Client: Mabini Steel Fabricators')).toBeTruthy();
        expect(view.getByText('Readings from the machine')).toBeTruthy();
        expect(view.getByText('Hour meter')).toBeTruthy();
        expect(view.getByText('Fuel level')).toBeTruthy();
        expect(
            view.getByText(
                'Read both off the machine. Fuel is a whole number from 0 to 100.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Baseline photos')).toBeTruthy();
        expect(
            view.getByText(
                'Unit condition, hour meter and attachments. Up to 4 photos.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Remarks')).toBeTruthy();
        expect(
            view.getByPlaceholderText(
                'Tyres, outriggers, fluid leaks, boom condition',
            ),
        ).toBeTruthy();
        expect(view.getByText('Client sign-off')).toBeTruthy();
        expect(view.getByText('Client representative')).toBeTruthy();
        expect(view.getByPlaceholderText('Full name')).toBeTruthy();
        expect(view.getByText('Capture signature')).toBeTruthy();

        const bar = within(view.getByTestId('rental-action-bar'));
        expect(
            bar.getByText(
                'Saved on this phone first, then sent to the office when online.',
            ),
        ).toBeTruthy();
        const save = view.getByTestId('confirm-handover-button');
        expect(flat(save).backgroundColor).toBe(theme.brandAmber);
        expect(flat(save).minHeight).toBe(56);
    });

    it('frame 40: return asks about condition and labels photos and notes for it', async () => {
        const view = await render(screen({ mode: 'return' }));

        expect(view.getByText('Rental return')).toBeTruthy();
        expect(view.getByText('Condition on return')).toBeTruthy();
        expect(view.getByText('No new damage')).toBeTruthy();

        await act(async () => {
            fireEvent.press(view.getByTestId('toggle-damage-diff'));
        });
        expect(
            flat(view.getByTestId('toggle-damage-diff')).backgroundColor,
        ).toBe(theme.selectionFill);
        expect(
            view.getByText(
                'Photograph the damage and describe it in the notes. The client signs off below.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Return photos')).toBeTruthy();
        expect(view.getByText('0 of 4')).toBeTruthy();
        expect(view.getByText('Remarks and damage notes')).toBeTruthy();
    });

    it('frames 90 and 91: saved and failed read in sentence case', async () => {
        const saved = await render(screen({ syncStatus: 'queued' }));
        expect(saved.getByText('Saved on this phone')).toBeTruthy();
        await cleanup();

        const failed = await render(
            screen({ onRetrySync: jest.fn(), syncStatus: 'failed' }),
        );
        expect(failed.getByText('Submission failed')).toBeTruthy();
        expect(
            failed.getByText(
                'Unable to complete submission. Tap retry to re-attempt.',
            ),
        ).toBeTruthy();
        expect(failed.getByText('Retry')).toBeTruthy();
    });
});
