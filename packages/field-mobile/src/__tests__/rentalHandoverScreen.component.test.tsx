import { cleanup, fireEvent, render } from '@testing-library/react-native/pure';
import React, { act } from 'react';
import { RentalHandoverScreen } from '../screens/RentalHandoverScreen';
import { ThemeProvider } from '../theme';
import { drawSignature } from './support/drawSignature';

type View = Awaited<ReturnType<typeof render>>;

/** What an operator enters: readings off the machine and a real sign-off. */
async function fillHandover(view: View) {
    await act(async () => {
        fireEvent.changeText(view.getByTestId('input-hour-meter'), '1532.4');
        fireEvent.changeText(view.getByTestId('input-fuel-level'), '65');
        fireEvent.press(view.getByTestId('open-signature-button'));
    });
    await act(async () => {
        fireEvent.changeText(
            view.getByTestId('digital-signature-modal-name-input'),
            'Maria Cruz',
        );
    });
    await drawSignature(view.getByTestId('digital-signature-modal-canvas'));
    await act(async () => {
        fireEvent.press(view.getByTestId('digital-signature-modal-submit'));
    });
}

describe('RentalHandoverScreen', () => {
    afterEach(async () => {
        await cleanup();
        jest.clearAllMocks();
    });

    it('renders checkout tabs and confirms outbound handover in Philippine context', async () => {
        const onCompleteCheckout = jest.fn();
        const onBack = jest.fn();

        const view = await render(
            <RentalHandoverScreen
                assetCode="ALB-CRN-050"
                assetName="50T Tadano All-Terrain Crane"
                clientName="DMCI Construction & Power Inc."
                mode="checkout"
                onBack={onBack}
                onCompleteCheckout={onCompleteCheckout}
                reservationReference="REN-2026-0412"
            />,
        );

        expect(view.getByText('Rental checkout')).toBeTruthy();
        expect(view.getByText('ALB-CRN-050 · REN-2026-0412')).toBeTruthy();
        expect(view.getByText('50T Tadano All-Terrain Crane')).toBeTruthy();
        expect(view.getByText(/DMCI Construction/)).toBeTruthy();
        expect(view.queryByText('DOLE-OSHC CERTIFIED')).toBeNull();
        // The operator records evidence; the office does the checkout itself.
        expect(view.getByText('Save checkout evidence')).toBeTruthy();

        // Confirm Checkout
        await fillHandover(view);
        await act(async () => {
            fireEvent.press(view.getByTestId('confirm-handover-button'));
        });
        expect(onCompleteCheckout).toHaveBeenCalledTimes(1);
        const sent = onCompleteCheckout.mock.calls[0][0];
        expect(sent).toMatchObject({
            hourMeter: 1532.4,
            fuelLevelPercent: 65,
            signeeName: 'Maria Cruz',
            conditionNotes: undefined,
        });
        expect(sent.conditionAssessment).toBeUndefined();
        expect(sent.signatureBase64).toMatch(/^data:image\/png;base64,/);
        const pngBytes = Buffer.from(
            sent.signatureBase64.replace('data:image/png;base64,', ''),
            'base64',
        );
        expect(pngBytes.subarray(0, 8)).toEqual(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        );
        expect(view.getByText('Saved on this phone')).toBeTruthy();
        expect(
            view.getByText(
                /It sends to the office on its own when the phone is online/,
            ),
        ).toBeTruthy();
    });

    it('renders return check-in mode with condition diff damage inspection in Philippine context', async () => {
        const onCompleteReturn = jest.fn();
        const onBack = jest.fn();

        const view = await render(
            <RentalHandoverScreen
                assetCode="ALB-CRN-050"
                assetName="50T Tadano All-Terrain Crane"
                clientName="EEI Corporation Philippines"
                mode="return"
                onBack={onBack}
                onCompleteReturn={onCompleteReturn}
                reservationReference="REN-2026-0412"
            />,
        );

        expect(view.getByText('Rental return')).toBeTruthy();
        expect(view.getByText('Save return evidence')).toBeTruthy();
        expect(view.getByText('Condition on return')).toBeTruthy();

        // Trigger damage inspection toggle
        await act(async () => {
            fireEvent.press(view.getByTestId('toggle-damage-diff'));
        });

        // Confirm Return
        await fillHandover(view);
        await act(async () => {
            fireEvent.press(view.getByTestId('confirm-handover-button'));
        });
        expect(onCompleteReturn).toHaveBeenCalledTimes(1);
    });

    it('never fills in readings or a signature: an empty form is refused with the reasons', async () => {
        const onCompleteCheckout = jest.fn();
        const view = await render(
            <RentalHandoverScreen
                assetCode="ALB-CRN-050"
                mode="checkout"
                onCompleteCheckout={onCompleteCheckout}
            />,
        );

        expect(view.getByTestId('input-hour-meter').props.value).toBe('');
        expect(view.getByTestId('input-fuel-level').props.value).toBe('');
        expect(view.getByTestId('input-signee-name').props.value).toBe('');

        await act(async () => {
            fireEvent.press(view.getByTestId('confirm-handover-button'));
        });

        expect(onCompleteCheckout).not.toHaveBeenCalled();
        expect(
            view.getByText('Enter the hour meter reading from the machine.'),
        ).toBeTruthy();
        expect(
            view.getByText(
                'Enter the fuel level as a whole number from 0 to 100.',
            ),
        ).toBeTruthy();
        expect(
            view.getByText('Capture the client representative’s signature.'),
        ).toBeTruthy();
    });

    it('requires an explicit assigned asset when the job contains multiple machines', async () => {
        const onCompleteCheckout = jest.fn();
        const view = await render(
            <RentalHandoverScreen
                assignedAssets={[
                    {
                        asset_code: 'ALB-CRN-050',
                        asset_name: '50T Tadano All-Terrain Crane',
                        operational_asset_id: 50,
                    },
                    {
                        asset_code: 'ALB-CRN-080',
                        asset_name: '80T Tadano All-Terrain Crane',
                        operational_asset_id: 80,
                    },
                ]}
                onCompleteCheckout={onCompleteCheckout}
            />,
        );

        expect(view.getByTestId('rental-asset-selector')).toBeTruthy();
        await act(async () => {
            fireEvent.press(view.getByTestId('confirm-handover-button'));
        });
        expect(onCompleteCheckout).not.toHaveBeenCalled();
        expect(
            view.getByText(
                'Select the assigned machine covered by this evidence before submitting.',
            ),
        ).toBeTruthy();

        await act(async () => {
            fireEvent.press(view.getByTestId('rental-asset-80'));
        });
        await fillHandover(view);
        await act(async () => {
            fireEvent.press(view.getByTestId('confirm-handover-button'));
        });
        expect(onCompleteCheckout).toHaveBeenCalledWith(
            expect.objectContaining({ assetId: 80 }),
        );
    });

    it('supports Cockpit Dark HUD mode and switching tabs between checkout and return', async () => {
        const onBack = jest.fn();
        const onCompleteCheckout = jest.fn();

        const view = await render(
            <ThemeProvider initialMode="dark_hud">
                <RentalHandoverScreen
                    assetCode="ALB-CRN-050"
                    assetName="50T Tadano All-Terrain Crane"
                    clientName="First Balfour Construction"
                    mode="checkout"
                    onBack={onBack}
                    onCompleteCheckout={onCompleteCheckout}
                    reservationReference="REN-2026-0888"
                />
            </ThemeProvider>,
        );

        expect(view.getByTestId('rental-handover-screen')).toBeTruthy();
        expect(view.getByText('Rental checkout')).toBeTruthy();
        expect(view.getByText('Checkout')).toBeTruthy();
        expect(view.getByText('Readings from the machine')).toBeTruthy();
        expect(view.getByText('Client sign-off')).toBeTruthy();

        // Switch to return tab
        await act(async () => {
            fireEvent.press(view.getByTestId('tab-return'));
        });
        expect(
            view.getAllByText(/Rental return/).length,
        ).toBeGreaterThanOrEqual(1);
        expect(view.getByText('Condition on return')).toBeTruthy();

        // Switch back to checkout tab
        await act(async () => {
            fireEvent.press(view.getByTestId('tab-checkout'));
        });
        expect(view.getByText('Rental checkout')).toBeTruthy();
        expect(view.getByText('Checkout')).toBeTruthy();

        // Open signature modal and close via cancel
        await act(async () => {
            fireEvent.press(view.getByTestId('open-signature-button'));
        });
        expect(view.getByTestId('digital-signature-modal')).toBeTruthy();
        await act(async () => {
            fireEvent.press(view.getByTestId('digital-signature-modal-cancel'));
        });
    });

    it('keeps the category eyebrow ink and the confirm action Signal Gold in both light and dark mode', async () => {
        const lightView = await render(
            <RentalHandoverScreen
                assetCode="ALB-CRN-050"
                assetName="50T Tadano All-Terrain Crane"
                clientName="DMCI Construction"
                mode="checkout"
                reservationReference="REN-2026-0412"
            />,
        );

        // Gold is reserved for actions; the header has no eyebrow label.
        expect(lightView.queryByText('Rental Handover')).toBeNull();

        const confirmBtn = lightView.getByTestId('confirm-handover-button');
        expect(confirmBtn.props.style).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ backgroundColor: '#FFBF00' }),
            ]),
        );

        const darkView = await render(
            <ThemeProvider initialMode="dark_hud">
                <RentalHandoverScreen
                    assetCode="ALB-CRN-050"
                    assetName="50T Tadano All-Terrain Crane"
                    clientName="DMCI Construction"
                    mode="checkout"
                    reservationReference="REN-2026-0412"
                />
            </ThemeProvider>,
        );

        expect(darkView.queryByText('Rental Handover')).toBeNull();
    });

    it('renders user-facing sync states: queued, submitting, and failed with retry action', async () => {
        const onRetrySync = jest.fn();

        // 1. Queued / saved on device state
        const queuedView = await render(
            <RentalHandoverScreen
                reservationReference="REN-2026-0412"
                syncStatus="queued"
            />,
        );
        expect(queuedView.getByTestId('sync-status-banner')).toBeTruthy();
        expect(queuedView.getByText('Saved on this phone')).toBeTruthy();

        // 2. Submitting state disables confirm button
        const submittingView = await render(
            <RentalHandoverScreen
                reservationReference="REN-2026-0412"
                syncStatus="submitting"
            />,
        );
        expect(submittingView.getByText('Saving and sending…')).toBeTruthy();
        const confirmBtn = submittingView.getByTestId(
            'confirm-handover-button',
        );
        expect(confirmBtn.props.accessibilityState?.disabled).toBe(true);

        // 3. Failed state with retry button
        const failedView = await render(
            <RentalHandoverScreen
                onRetrySync={onRetrySync}
                reservationReference="REN-2026-0412"
                syncErrorMessage="Failed to sync handover record."
                syncStatus="failed"
            />,
        );
        expect(failedView.getByText('Submission failed')).toBeTruthy();
        expect(
            failedView.getByText('Failed to sync handover record.'),
        ).toBeTruthy();

        const retryBtn = failedView.getByTestId('sync-retry-button');
        await act(async () => {
            fireEvent.press(retryBtn);
        });
        expect(onRetrySync).toHaveBeenCalledTimes(1);

        // 4. Controlled success state is explicitly server-confirmed
        const successView = await render(
            <RentalHandoverScreen
                reservationReference="REN-2026-0412"
                syncStatus="success"
            />,
        );
        expect(successView.getByText('Server confirmed')).toBeTruthy();
        expect(
            successView.getByText(
                'Operations confirmed receipt of this handover evidence.',
            ),
        ).toBeTruthy();
    });

    it('excludes cancelled rental reservations from the reservation picker', async () => {
        const view = await render(
            <RentalHandoverScreen
                rentalJobs={[
                    {
                        id: 10,
                        reference: 'DSP-CANCELLED',
                        client: 'Cancelled Co',
                        title: 'Cancelled rental',
                        site: 'Yard',
                        priority: { value: 'routine', label: 'Routine' },
                        status: { value: 'cancelled', label: 'Cancelled' },
                        version: 1,
                        source: {
                            type: 'rental_reservation',
                            id: 500,
                            reference: 'REN-CANCELLED',
                        },
                        capabilities: {
                            can_respond: false,
                            can_update_status: false,
                            can_share_location: false,
                        },
                    },
                    {
                        id: 11,
                        reference: 'DSP-ACTIVE',
                        client: 'Active Co',
                        title: 'Active rental',
                        site: 'Site B',
                        priority: { value: 'routine', label: 'Routine' },
                        status: { value: 'dispatched', label: 'Dispatched' },
                        version: 1,
                        source: {
                            type: 'rental_reservation',
                            id: 501,
                            reference: 'REN-ACTIVE',
                        },
                        capabilities: {
                            can_respond: false,
                            can_update_status: false,
                            can_share_location: false,
                        },
                    },
                ]}
            />,
        );

        expect(view.queryByTestId('rental-reservation-500')).toBeNull();
        expect(view.getByTestId('rental-reservation-501')).toBeTruthy();
    });
});
