import { fireEvent, render } from '@testing-library/react-native/pure';
import React from 'react';
import { StyleSheet } from 'react-native';
import { DigitalSignatureModal } from '../components/signature/DigitalSignatureModal';

describe('DigitalSignatureModal', () => {
    it('renders modal form inputs, canvas area, and close trigger', async () => {
        const onClose = jest.fn();
        const onConfirm = jest.fn();

        const view = await render(
            <DigitalSignatureModal
                clientName="Acme Industrial Corp"
                jobReference="JOB-2026-8812"
                onClose={onClose}
                onConfirmSignature={onConfirm}
                visible={true}
            />,
        );

        // Frame 41: plain title, then ref · client.
        expect(view.getByText('Complete job')).toBeTruthy();
        expect(
            view.getByText('JOB-2026-8812 · Acme Industrial Corp'),
        ).toBeTruthy();
        expect(view.getByText('Signer full name')).toBeTruthy();
        expect(view.getByText('Signer role')).toBeTruthy();
        expect(view.getByText('Work summary')).toBeTruthy();
        expect(view.getByText('Ending meter')).toBeTruthy();
        expect(view.getByText('Engine hours (hrs)')).toBeTruthy();
        expect(view.getByText('Client signature')).toBeTruthy();
        expect(view.getByText('Sign & complete job')).toBeTruthy();
        expect(
            view.getByTestId('digital-signature-modal-name-input'),
        ).toBeTruthy();
        expect(
            view.getByTestId('digital-signature-modal-role-input'),
        ).toBeTruthy();
        expect(view.getByTestId('digital-signature-modal-canvas')).toBeTruthy();

        // Close modal
        fireEvent.press(view.getByTestId('digital-signature-modal-close'));
        expect(onClose).toHaveBeenCalled();
    });

    it('requires signer name and drawing strokes before enabling submission', async () => {
        const onClose = jest.fn();
        const onConfirm = jest.fn();

        const view = await render(
            <DigitalSignatureModal
                clientName="Acme Industrial Corp"
                jobReference="JOB-2026-8812"
                onClose={onClose}
                onConfirmSignature={onConfirm}
                visible={true}
            />,
        );

        const submitBtn = view.getByTestId('digital-signature-modal-submit');
        expect(submitBtn.props.accessibilityState.disabled).toBe(true);
        // Frame 41: the actions are pinned 56dp buttons.
        expect(StyleSheet.flatten(submitBtn.props.style).minHeight).toBe(56);
        expect(
            StyleSheet.flatten(
                view.getByTestId('digital-signature-modal-cancel').props.style,
            ).minHeight,
        ).toBe(56);

        // Fill in signer name
        fireEvent.changeText(
            view.getByTestId('digital-signature-modal-name-input'),
            'Johnathan Doe',
        );

        // Submit remains disabled until canvas has signature strokes
        fireEvent.press(submitBtn);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('lets a job complete with no client on site once the operator says why', async () => {
        const onConfirm = jest.fn();

        const view = await render(
            <DigitalSignatureModal
                allowNoClient
                clientName="Acme Industrial Corp"
                jobReference="JOB-2026-8812"
                onClose={jest.fn()}
                onConfirmSignature={onConfirm}
                requireWorkSummary
                visible={true}
            />,
        );

        await fireEvent.changeText(
            view.getByTestId('digital-signature-modal-summary-input'),
            'Six trusses set and bolted.',
        );
        await fireEvent.press(
            view.getByTestId('digital-signature-modal-no-client'),
        );

        // The signer fields and the pad go away; the reason is still required.
        expect(
            view.queryByTestId('digital-signature-modal-name-input'),
        ).toBeNull();
        expect(view.queryByTestId('digital-signature-modal-canvas')).toBeNull();
        const submitBtn = view.getByTestId('digital-signature-modal-submit');
        expect(submitBtn.props.accessibilityState.disabled).toBe(true);
        expect(submitBtn).toHaveTextContent(/Complete job$/);
        // Frame 66: the reason is labelled, with the requirement beside it.
        expect(view.getByText('Why no sign-off?')).toBeTruthy();
        expect(
            view.getByText('Complete the job without a signature'),
        ).toBeTruthy();

        await fireEvent.changeText(
            view.getByTestId('digital-signature-modal-no-client-reason'),
            'Night shift, site unattended',
        );
        await fireEvent.press(
            view.getByTestId('digital-signature-modal-submit'),
        );

        expect(onConfirm).toHaveBeenCalledWith(
            expect.objectContaining({
                signerName: '',
                strokes: [],
                noClientReason: 'Night shift, site unattended',
                workSummary: 'Six trusses set and bolted.',
            }),
        );
    });

    it('keeps the client signature required outside job completion', async () => {
        const view = await render(
            <DigitalSignatureModal
                jobReference="RNT-1"
                onClose={jest.fn()}
                onConfirmSignature={jest.fn()}
                visible={true}
            />,
        );

        expect(
            view.queryByTestId('digital-signature-modal-no-client'),
        ).toBeNull();
    });

    it('exposes accessibility state on meter choice buttons and accessibility summary on signature canvas', async () => {
        const view = await render(
            <DigitalSignatureModal
                jobReference="JOB-2026-8812"
                onClose={jest.fn()}
                onConfirmSignature={jest.fn()}
                visible={true}
            />,
        );

        expect(
            view.getByRole('button', { name: 'Select Odometer (km)' }).props
                .accessibilityState,
        ).toMatchObject({ selected: true });
        expect(
            view.getByRole('button', { name: 'Select Engine Hours' }).props
                .accessibilityState,
        ).toMatchObject({ selected: false });

        await fireEvent.press(
            view.getByRole('button', { name: 'Select Engine Hours' }),
        );

        expect(
            view.getByRole('button', { name: 'Select Odometer (km)' }).props
                .accessibilityState,
        ).toMatchObject({ selected: false });
        expect(
            view.getByRole('button', { name: 'Select Engine Hours' }).props
                .accessibilityState,
        ).toMatchObject({ selected: true });

        const canvas = view.getByTestId('digital-signature-modal-canvas');
        expect(canvas.props.accessible).toBe(true);
        expect(canvas.props.accessibilityLabel).toBe(
            'Client signature pad, empty',
        );
        expect(canvas.props.accessibilityHint).toBe(
            'Draw client signature with your finger',
        );
    });
});
