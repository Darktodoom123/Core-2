import { cleanup, fireEvent, render } from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React, { act } from 'react';
import { StyleSheet } from 'react-native';
import { EmailChangeModal } from '../screens/profile/components/EmailChangeModal';
import { formatCooldown } from '../screens/profile/components/format-cooldown';
import type { FieldApiClient } from '../services/apiClient';
import { lightThemeColors } from '../theme/tokens';

const apiClient = {
    requestEmailChange: jest.fn().mockResolvedValue({
        challenge_id: 'challenge-1',
        cooldown_seconds: 42,
    }),
} as unknown as FieldApiClient;

const renderModal = () =>
    render(
        <EmailChangeModal
            apiClient={apiClient}
            currentEmail="name@company.com"
            onClose={jest.fn()}
            onSuccess={jest.fn()}
            visible
        />,
    );

describe('EmailChangeModal (frames 53, 67)', () => {
    afterEach(async () => {
        await cleanup();
        jest.clearAllMocks();
    });

    it('frame 53: shows the current email and where the code goes', async () => {
        const view = await renderModal();

        expect(view.getByText('Current email')).toBeTruthy();
        expect(view.getByText('name@company.com')).toBeTruthy();
        expect(
            view.getByText("We'll send a 6-digit code to this address."),
        ).toBeTruthy();
    });

    it('frame 67: heads the code step and counts the resend down as 0:42', async () => {
        const view = await renderModal();

        await fireEvent.changeText(
            view.getByTestId('email-change-password-input'),
            'current-secret',
        );
        await fireEvent.changeText(
            view.getByTestId('email-change-new-email-input'),
            'you@company.com',
        );
        await act(async () => {
            fireEvent.press(view.getByTestId('email-change-request-btn'));
        });

        expect(view.getByText('Check your new inbox')).toBeTruthy();
        expect(view.getByText('Resend code in 0:42')).toBeTruthy();
        expect(
            StyleSheet.flatten(view.getByText('you@company.com').props.style)
                .color,
        ).toBe(lightThemeColors.brandAmberText);
    });

    it('uses compliant brandAmberText on light resend action', async () => {
        const instantClient = {
            requestEmailChange: jest.fn().mockResolvedValue({
                challenge_id: 'challenge-instant',
                cooldown_seconds: 0,
            }),
        } as unknown as FieldApiClient;

        const view = await render(
            <EmailChangeModal
                apiClient={instantClient}
                currentEmail="name@company.com"
                onClose={jest.fn()}
                onSuccess={jest.fn()}
                visible
            />,
        );

        await fireEvent.changeText(
            view.getByTestId('email-change-password-input'),
            'current-secret',
        );
        await fireEvent.changeText(
            view.getByTestId('email-change-new-email-input'),
            'you@company.com',
        );
        await act(async () => {
            fireEvent.press(view.getByTestId('email-change-request-btn'));
        });

        expect(
            StyleSheet.flatten(view.getByText('Resend code').props.style).color,
        ).toBe(lightThemeColors.brandAmberText);
    });

    it('formats a resend wait as minutes and seconds', () => {
        expect(formatCooldown(42)).toBe('0:42');
        expect(formatCooldown(65)).toBe('1:05');
        expect(formatCooldown(-3)).toBe('0:00');
    });

    it('exposes accessible button roles and live alert role on validation errors', async () => {
        const view = await renderModal();

        expect(
            view.getByTestId('email-change-eye-btn').props.accessibilityRole,
        ).toBe('button');
        expect(
            view.getByTestId('email-change-cancel-btn').props.accessibilityRole,
        ).toBe('button');

        await fireEvent.changeText(
            view.getByTestId('email-change-password-input'),
            'secret',
        );
        await fireEvent.changeText(
            view.getByTestId('email-change-new-email-input'),
            'invalid-email',
        );
        await act(async () => {
            fireEvent.press(view.getByTestId('email-change-request-btn'));
        });

        const banner = view.getByTestId('email-change-error-banner');
        expect(banner.props.accessibilityRole).toBe('alert');
        expect(banner.props.accessibilityLiveRegion).toBe('polite');
    });
});
