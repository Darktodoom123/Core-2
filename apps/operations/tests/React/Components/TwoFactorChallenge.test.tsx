import { router } from '@inertiajs/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TwoFactorChallenge from '@/pages/auth/two-factor-challenge';

describe('TwoFactorChallenge Page Component', () => {
    beforeEach(() => {
        vi.mocked(router.post).mockReset();
    });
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

    it('resets countdown to the fresh server TTL when Send a new code succeeds after expiry', () => {
        const postMock = vi.mocked(router.post);

        render(
            <TwoFactorChallenge
                email_obfuscated="e•••••@alibaton.ph"
                expires_in_seconds={0}
            />,
        );

        fireEvent.click(
            screen.getByRole('button', { name: 'Send a new code' }),
        );

        expect(postMock).toHaveBeenCalledWith(
            '/login/challenge/resend',
            {},
            expect.objectContaining({
                onSuccess: expect.any(Function),
            }),
        );

        const options = postMock.mock.calls[0]?.[2] as {
            onSuccess?: (page: unknown) => void;
            onFinish?: () => void;
        };

        act(() => {
            options.onSuccess?.({
                props: { expires_in_seconds: 295 },
            });
            options.onFinish?.();
        });

        expect(screen.queryByText('This code expired.')).toBeNull();
        expect(
            screen.getByRole('button', { name: 'Verify and sign in' }),
        ).toBeInTheDocument();
    });

    it('clears stale code errors on resend start so new resend errors surface cleanly', () => {
        const postMock = vi.mocked(router.post);

        const { rerender } = render(
            <TwoFactorChallenge
                email_obfuscated="e•••••@alibaton.ph"
                expires_in_seconds={0}
                errors={{ code: 'Old wrong code.' }}
            />,
        );

        expect(screen.getByText('Old wrong code.')).toBeInTheDocument();
        fireEvent.click(
            screen.getByRole('button', { name: 'Send a new code' }),
        );

        const options = postMock.mock.calls[0]?.[2] as {
            onError?: () => void;
            onFinish?: () => void;
        };

        act(() => {
            options.onError?.();
            options.onFinish?.();
        });

        rerender(
            <TwoFactorChallenge
                email_obfuscated="e•••••@alibaton.ph"
                expires_in_seconds={0}
                errors={{ email: 'Could not deliver verification code.' }}
            />,
        );

        expect(
            screen.getByText('Could not deliver verification code.'),
        ).toBeInTheDocument();
    });
});
