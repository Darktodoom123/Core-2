import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';
import TwoFactorChallenge from '@/pages/auth/two-factor-challenge';

describe('TwoFactorChallenge Page Component', () => {
    it('renders challenge prompt with masked email and submit button', () => {
        render(<TwoFactorChallenge email_obfuscated="ja**e@example.com" />);

        const eyebrow = screen.getByText('Security verification');
        expect(eyebrow).toBeInTheDocument();
        expect(eyebrow).not.toHaveClass('uppercase', 'tracking-wider');
        expect(screen.getByText('Enter verification code')).toBeInTheDocument();
        expect(screen.getByText('ja**e@example.com')).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: /Verify and sign in/i }),
        ).toBeInTheDocument();
    });

    it('displays status feedback and errors when provided', () => {
        render(
            <TwoFactorChallenge
                email_obfuscated="ja**e@example.com"
                status="A fresh code was sent."
                errors={{ code: 'The verification code is incorrect.' }}
            />,
        );

        expect(screen.getByText('A fresh code was sent.')).toBeInTheDocument();
        expect(
            screen.getByText('The verification code is incorrect.'),
        ).toBeInTheDocument();
    });

    it('renders one numeric OTP input overlaid across six visual boxes and enables Verify only at 6 digits', () => {
        const { container } = render(
            <TwoFactorChallenge email_obfuscated="e•••••@alibaton.ph" />,
        );

        const boxes = container.querySelectorAll('[data-otp-box="true"]');
        expect(boxes).toHaveLength(6);

        const codeInput = screen.getByLabelText('Sign-in code');
        expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');
        expect(codeInput).toHaveAttribute('inputmode', 'numeric');
        expect(codeInput).toHaveAttribute('maxlength', '6');
        expect(codeInput).toHaveAttribute('placeholder', '000000');

        const verifyBtn = screen.getByRole('button', {
            name: 'Verify and sign in',
        });
        expect(verifyBtn).toBeDisabled();

        fireEvent.change(codeInput, { target: { value: '12a34' } });
        expect(codeInput).toHaveValue('1234');
        expect(boxes[0]).toHaveTextContent('1');
        expect(boxes[3]).toHaveTextContent('4');
        expect(verifyBtn).toBeDisabled();

        fireEvent.change(codeInput, { target: { value: '123456' } });
        expect(boxes[5]).toHaveTextContent('6');
        expect(verifyBtn).toBeEnabled();

        const images = container.querySelectorAll(
            'img[src="/images/auth-hero-crane.png"]',
        );
        expect(images.length).toBeGreaterThanOrEqual(1);

        for (const img of images) {
            expect(img).toHaveAttribute('alt', '');
            expect(img).toHaveAttribute('aria-hidden', 'true');
        }
    });

    it('shows expiry notice and promotes Send a new code when expired', () => {
        render(
            <TwoFactorChallenge
                email_obfuscated="e•••••@alibaton.ph"
                expires_in_seconds={0}
            />,
        );

        expect(screen.getByText('This code expired.')).toBeInTheDocument();
        expect(
            screen.getByText('Send a new code to continue.'),
        ).toBeInTheDocument();

        const sendNewBtn = screen.getByRole('button', {
            name: 'Send a new code',
        });
        expect(sendNewBtn).toBeEnabled();
        expect(sendNewBtn.className).toContain('bg-brand');
        expect(
            screen.queryByRole('button', { name: 'Verify and sign in' }),
        ).toBeNull();
    });
});
