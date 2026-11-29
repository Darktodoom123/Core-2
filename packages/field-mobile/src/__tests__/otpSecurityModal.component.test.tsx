import { cleanup, fireEvent, render } from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React, { act } from 'react';
import { StyleSheet } from 'react-native';
import { OtpSecurityModal } from '../screens/profile/components/OtpSecurityModal';
import type { FieldApiClient } from '../services/apiClient';
import { lightThemeColors } from '../theme/tokens';

const apiClient = {
    requestEnableOtp: jest.fn().mockResolvedValue({
        challenge_id: 'challenge-1',
        cooldown_seconds: 45,
    }),
    requestDisableOtp: jest.fn().mockResolvedValue({
        challenge_id: 'challenge-2',
        cooldown_seconds: 45,
    }),
} as unknown as FieldApiClient;

const openCodeStep = async (action: 'enable' | 'disable', email?: string) => {
    const view = await render(
        <OtpSecurityModal
            action={action}
            apiClient={apiClient}
            email={email}
            onClose={jest.fn()}
            onSuccess={jest.fn()}
            visible
        />,
    );

    await fireEvent.changeText(
        view.getByTestId('otp-modal-password-input'),
        'current-secret',
    );
    await act(async () => {
        fireEvent.press(view.getByTestId('otp-modal-request-btn'));
    });

    return view;
};

describe('OtpSecurityModal code step', () => {
    afterEach(async () => {
        await cleanup();
        jest.clearAllMocks();
    });

    it.each([
        [
            'enable',
            'We sent a 6-digit code to your email to turn on two-factor sign-in.',
        ],
        [
            'disable',
            'We sent a 6-digit code to your email to turn off two-factor sign-in.',
        ],
    ] as const)(
        'says what the code does when you %s two-factor sign-in',
        async (action, copy) => {
            const view = await openCodeStep(action);

            expect(view.getByText(copy)).toBeTruthy();
            expect(view.queryByText(/confirm this change/)).toBeNull();
        },
    );

    it('frame 54: heads the step and names the address the code went to', async () => {
        const view = await openCodeStep('enable', 'name@company.com');

        expect(view.getByText('Enter the code from your email')).toBeTruthy();
        expect(
            view.getByText(
                'We sent a 6-digit code to name@company.com to turn on two-factor sign-in.',
            ),
        ).toBeTruthy();
        expect(view.getByText('Resend code in 0:45')).toBeTruthy();
    });

    it('uses compliant brandAmberText on light resend action', async () => {
        const instantClient = {
            requestEnableOtp: jest.fn().mockResolvedValue({
                challenge_id: 'challenge-instant',
                cooldown_seconds: 0,
            }),
        } as unknown as FieldApiClient;

        const view = await render(
            <OtpSecurityModal
                action="enable"
                apiClient={instantClient}
                email="name@company.com"
                onClose={jest.fn()}
                onSuccess={jest.fn()}
                visible
            />,
        );

        await fireEvent.changeText(
            view.getByTestId('otp-modal-password-input'),
            'current-secret',
        );
        await act(async () => {
            fireEvent.press(view.getByTestId('otp-modal-request-btn'));
        });

        expect(
            StyleSheet.flatten(view.getByText('Resend code').props.style).color,
        ).toBe(lightThemeColors.brandAmberText);
    });

    it('exposes accessible button roles and live alert role on validation errors', async () => {
        const failingClient = {
            requestEnableOtp: jest
                .fn()
                .mockRejectedValue(new Error('Incorrect current password')),
        } as unknown as FieldApiClient;

        const view = await render(
            <OtpSecurityModal
                action="enable"
                apiClient={failingClient}
                email="name@company.com"
                onClose={jest.fn()}
                onSuccess={jest.fn()}
                visible
            />,
        );

        expect(
            view.getByTestId('otp-modal-eye-btn').props.accessibilityRole,
        ).toBe('button');
        expect(
            view.getByTestId('otp-modal-cancel-btn').props.accessibilityRole,
        ).toBe('button');

        await fireEvent.changeText(
            view.getByTestId('otp-modal-password-input'),
            'wrong-secret',
        );
        await act(async () => {
            fireEvent.press(view.getByTestId('otp-modal-request-btn'));
        });

        const banner = view.getByTestId('otp-modal-error-banner');
        expect(banner.props.accessibilityRole).toBe('alert');
        expect(banner.props.accessibilityLiveRegion).toBe('polite');
        expect(banner).toHaveTextContent('Incorrect current password');
    });
});
