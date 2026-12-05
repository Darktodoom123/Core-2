import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ForgotPassword from '@/pages/auth/forgot-password';
import Login from '@/pages/auth/login';
import ResetPassword from '@/pages/auth/reset-password';

let mockFlash: { tone?: string; message?: string } | null = null;
let mockFormState: {
    processing?: boolean;
    errors?: Record<string, string>;
} = {};

const mockPost = vi.fn();
const mockReset = vi.fn();

vi.mock('@inertiajs/react', () => ({
    usePage: () => ({
        props: {
            auth: { user: null },
            flash: mockFlash,
            errors: {},
        },
    }),
    Link: ({
        children,
        href,
        ...props
    }: {
        children?: React.ReactNode;
        href?: string;
        [key: string]: unknown;
    }) => React.createElement('a', { href, ...props }, children),
    Head: ({ children }: { children?: React.ReactNode }) =>
        React.createElement(React.Fragment, null, children),
    useForm: (initialValues: Record<string, unknown> = {}) => {
        const [data, setDataState] = useState(initialValues);

        return {
            data,
            setData: (
                keyOrFn:
                    | string
                    | Record<string, unknown>
                    | ((
                          prev: Record<string, unknown>,
                      ) => Record<string, unknown>),
                val?: unknown,
            ) => {
                if (typeof keyOrFn === 'function') {
                    setDataState(keyOrFn);
                } else if (typeof keyOrFn === 'string') {
                    setDataState((prev) => ({
                        ...prev,
                        [keyOrFn]: val,
                    }));
                } else {
                    setDataState(keyOrFn);
                }
            },
            errors: mockFormState.errors ?? {},
            setError: vi.fn(),
            clearErrors: vi.fn(),
            reset: mockReset,
            defaults: vi.fn(),
            isDirty: false,
            processing: mockFormState.processing ?? false,
            recentlySuccessful: false,
            post: mockPost,
            patch: vi.fn(),
            put: vi.fn(),
            delete: vi.fn(),
            get: vi.fn(),
        };
    },
}));

describe('ResetPassword Page', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFlash = null;
        mockFormState = {};
    });

    it('renders accessible reset form with proper action, method, autofill attributes, and hint placed before the password input', () => {
        const { container } = render(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        const form = container.querySelector('form');
        expect(form).not.toBeNull();
        expect(form).toHaveAttribute('action', '/reset-password');
        expect(form).toHaveAttribute('method', 'POST');

        const hiddenToken = container.querySelector<HTMLInputElement>(
            'input[type="hidden"][name="token"]',
        );
        expect(hiddenToken).not.toBeNull();
        expect(hiddenToken?.value).toBe('valid-reset-token');

        const emailInput = screen.getByLabelText(/^Email/i);
        expect(emailInput).toHaveAttribute('type', 'email');
        expect(emailInput).toHaveAttribute('readonly');
        expect(emailInput).toHaveValue('manager@alibaton.ph');
        expect(emailInput).toHaveAttribute('autocomplete', 'email');
        expect(emailInput).toHaveAttribute('autocorrect', 'off');
        expect(emailInput).toHaveAttribute('autocapitalize', 'none');
        expect(emailInput).toHaveAttribute('spellcheck', 'false');
        expect(emailInput).toHaveAttribute('aria-invalid', 'false');
        expect(emailInput).not.toHaveAttribute('aria-describedby');

        const hint = screen.getByText(
            'Use at least 12 characters with uppercase, lowercase, a number, and a symbol.',
        );
        const passwordInput = screen.getByLabelText(/^New password/i);
        const confirmInput = screen.getByLabelText(/^Confirm password/i);

        expect(
            hint.compareDocumentPosition(passwordInput) &
                Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(passwordInput).toHaveAttribute('aria-describedby', hint.id);
        expect(passwordInput).toHaveAttribute('autocomplete', 'new-password');
        expect(passwordInput).toHaveAttribute('minlength', '12');
        expect(passwordInput).toBeRequired();
        expect(passwordInput).toHaveAttribute('aria-invalid', 'false');

        expect(confirmInput).toHaveAttribute('autocomplete', 'new-password');
        expect(confirmInput).toBeRequired();
        expect(confirmInput).toHaveAttribute('aria-invalid', 'false');
        expect(confirmInput).not.toHaveAttribute('aria-describedby');

        const toggleBtn = screen.getByRole('button', { name: 'Show password' });
        expect(toggleBtn).toHaveAttribute('type', 'button');
        expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

        fireEvent.click(toggleBtn);
        expect(passwordInput).toHaveAttribute('type', 'text');
        expect(confirmInput).toHaveAttribute('type', 'text');
        expect(
            screen.getByRole('button', { name: 'Hide password' }),
        ).toHaveAttribute('aria-pressed', 'true');

        expect(screen.getByText(/sign in with your/i)).toHaveTextContent(
            /username/i,
        );

        const requestLink = screen.getByRole('link', {
            name: 'Request a new reset link',
        });
        expect(requestLink).toHaveAttribute('href', '/forgot-password');

        const signInLink = screen.getByRole('link', {
            name: 'Return to sign in',
        });
        expect(signInLink).toHaveAttribute('href', '/login');
    });

    it('adjusts password policy hint and minLength when strict_password_policy is false', () => {
        render(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
                strict_password_policy={false}
            />,
        );

        const hint = screen.getByText('Use at least 8 characters.');
        const passwordInput = screen.getByLabelText(/^New password/i);

        expect(passwordInput).toHaveAttribute('aria-describedby', hint.id);
        expect(passwordInput).not.toHaveAttribute('minlength');
    });

    it('surfaces server email errors in a single role="alert" banner with a recovery link (regression for silent failure)', () => {
        mockFormState.errors = {
            email: 'This password reset token is invalid.',
        };

        render(
            <ResetPassword email="manager@alibaton.ph" token="expired-token" />,
        );

        const alerts = screen.getAllByRole('alert');
        expect(alerts).toHaveLength(1);

        const alert = alerts[0];
        expect(alert).toHaveAttribute('tabindex', '-1');
        expect(alert).toHaveTextContent(
            'This password reset token is invalid.',
        );

        const recoveryLink = within(alert).getByRole('link', {
            name: 'Request a new reset link',
        });
        expect(recoveryLink).toHaveAttribute('href', '/forgot-password');

        const emailInput = screen.getByLabelText(/^Email/i);
        expect(emailInput).toHaveAttribute('aria-invalid', 'true');

        const describedById = emailInput.getAttribute('aria-describedby');
        expect(describedById).toBeTruthy();

        const descriptionEl = document.getElementById(describedById!);
        expect(descriptionEl).toHaveTextContent(
            'This password reset token is invalid.',
        );
        expect(descriptionEl?.querySelector('a')).toBeNull();
    });

    it('surfaces server token errors in role="alert" with a link to request a new reset link', () => {
        mockFormState.errors = {
            token: 'This password reset link has expired.',
        };

        render(
            <ResetPassword email="manager@alibaton.ph" token="expired-token" />,
        );

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(
            'This password reset link has expired.',
        );
        expect(
            within(alert).getByRole('link', {
                name: 'Request a new reset link',
            }),
        ).toHaveAttribute('href', '/forgot-password');
    });

    it('renders password and password_confirmation validation errors visibly and sets aria-invalid="true"', () => {
        mockFormState.errors = {
            password: 'The password field must be at least 12 characters.',
            password_confirmation: 'The password confirmation does not match.',
        };

        render(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        const alerts = screen.getAllByRole('alert');
        const alertTexts = alerts.map((el) => el.textContent);

        expect(alertTexts).toContain(
            'The password field must be at least 12 characters.',
        );
        expect(alertTexts).toContain(
            'The password confirmation does not match.',
        );

        const passwordInput = screen.getByLabelText(/^New password/i);
        const confirmInput = screen.getByLabelText(/^Confirm password/i);

        expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
        const passwordDescribedBy = (
            passwordInput.getAttribute('aria-describedby') ?? ''
        ).split(/\s+/);
        expect(passwordDescribedBy).toHaveLength(2);
        expect(
            document.getElementById(passwordDescribedBy[1]),
        ).toHaveTextContent(
            'The password field must be at least 12 characters.',
        );

        expect(confirmInput).toHaveAttribute('aria-invalid', 'true');
        const confirmErrorId = confirmInput.getAttribute('aria-describedby');
        expect(confirmErrorId).toBeTruthy();
        expect(document.getElementById(confirmErrorId!)).toHaveTextContent(
            'The password confirmation does not match.',
        );
    });

    it('renders expired/invalid link notice with recovery CTAs and hides the password form when link_valid is false', () => {
        const { container } = render(
            <ResetPassword
                email="manager@alibaton.ph"
                token="stale-token"
                link_valid={false}
            />,
        );

        const alert = screen.getByRole('alert');
        expect(alert).toHaveTextContent(
            /This password reset link is invalid or has expired/i,
        );
        expect(alert).toHaveTextContent(/only the newest link works/i);

        expect(
            screen.getByRole('link', { name: 'Request a new reset link' }),
        ).toHaveAttribute('href', '/forgot-password');
        expect(
            screen.getByRole('link', { name: 'Return to sign in' }),
        ).toHaveAttribute('href', '/login');

        expect(container.querySelector('form')).toBeNull();
        expect(screen.queryByLabelText(/^New password/i)).toBeNull();
        expect(screen.queryByLabelText(/^Confirm password/i)).toBeNull();
    });

    it('renders shared flash messages visibly for warning and status tones', () => {
        mockFlash = {
            tone: 'warning',
            message: 'Your session expired. Please refresh and try again.',
        };

        const { rerender } = render(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Your session expired. Please refresh and try again.',
        );

        mockFlash = {
            tone: 'info',
            message: 'Please choose a new password to continue.',
        };

        rerender(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        expect(screen.getByRole('status')).toHaveTextContent(
            'Please choose a new password to continue.',
        );
    });

    it('posts to /reset-password, blocks double submission while processing, and routes focus in onError', () => {
        const { rerender } = render(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        const passwordInput = screen.getByLabelText(/^New password/i);
        const confirmInput = screen.getByLabelText(/^Confirm password/i);
        const submitBtn = screen.getByRole('button', {
            name: 'Update password',
        });

        fireEvent.change(passwordInput, {
            target: { value: 'StrongPass#2026' },
        });
        fireEvent.change(confirmInput, {
            target: { value: 'StrongPass#2026' },
        });
        fireEvent.click(submitBtn);

        expect(mockPost).toHaveBeenCalledTimes(1);
        expect(mockPost).toHaveBeenCalledWith(
            '/reset-password',
            expect.objectContaining({
                onError: expect.any(Function),
            }),
        );

        const onError = mockPost.mock.calls[0][1].onError as (
            errors: Record<string, string>,
        ) => void;

        // 1. Password error resets both password fields and focuses New password
        act(() => {
            onError({ password: 'Password is too weak.' });
        });
        expect(mockReset).toHaveBeenCalledWith(
            'password',
            'password_confirmation',
        );
        expect(passwordInput).toHaveFocus();

        mockReset.mockClear();

        // 2. Confirmation error focuses Confirm password
        act(() => {
            onError({
                password_confirmation:
                    'The password confirmation does not match.',
            });
        });
        expect(mockReset).toHaveBeenCalledWith(
            'password',
            'password_confirmation',
        );
        expect(confirmInput).toHaveFocus();

        mockReset.mockClear();

        // 3. Email/token error focuses top alert banner once mounted
        act(() => {
            onError({ email: 'This password reset token is invalid.' });
        });
        expect(mockReset).toHaveBeenCalledWith(
            'password',
            'password_confirmation',
        );

        mockFormState.errors = {
            email: 'This password reset token is invalid.',
        };
        rerender(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        expect(screen.getByRole('alert')).toHaveFocus();

        // 4. Mid-session expiry transition (link_valid true -> false after onError) focuses the expired link alert wrapper
        act(() => {
            onError({ email: 'This password reset token is invalid.' });
        });
        mockFormState.errors = {
            email: 'This password reset token is invalid.',
        };
        rerender(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
                link_valid={false}
            />,
        );
        const expiredAlertWrapper = screen
            .getByRole('alert')
            .closest('[tabindex="-1"]');
        expect(expiredAlertWrapper).not.toBeNull();
        expect(expiredAlertWrapper).toHaveFocus();

        // 5. Processing state disables submit button and blocks double-post
        mockPost.mockClear();
        mockFormState = { processing: true };
        rerender(
            <ResetPassword
                email="manager@alibaton.ph"
                token="valid-reset-token"
            />,
        );

        const busyBtn = screen.getByRole('button', {
            name: /Updating password…/i,
        });
        expect(busyBtn).toBeDisabled();
        expect(busyBtn).toHaveAttribute('aria-busy', 'true');

        const form = busyBtn.closest('form');
        expect(form).not.toBeNull();
        fireEvent.submit(form!);
        expect(mockPost).not.toHaveBeenCalled();
    });
});

describe('ForgotPassword Page recovery & flash behavior', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFlash = null;
        mockFormState = {};
    });

    it('renders form semantics, identifier attributes, newest-link helper text, and shared flash alert', () => {
        mockFlash = {
            tone: 'warning',
            message: 'Your session expired. Please request the link again.',
        };

        const { container } = render(<ForgotPassword />);

        const form = container.querySelector('form');
        expect(form).toHaveAttribute('action', '/forgot-password');
        expect(form).toHaveAttribute('method', 'POST');

        const emailInput = screen.getByLabelText(/^Email/i);
        expect(emailInput).toHaveAttribute('autocomplete', 'email');
        expect(emailInput).toHaveAttribute('autocorrect', 'off');
        expect(emailInput).toHaveAttribute('autocapitalize', 'none');
        expect(emailInput).toHaveAttribute('spellcheck', 'false');

        const hint = screen.getByText(
            'If you request more than one email, only the newest reset link will work.',
        );
        expect(emailInput).toHaveAttribute('aria-describedby', hint.id);

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Your session expired. Please request the link again.',
        );
    });
});

describe('Login Page flash & form semantics', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockFlash = null;
        mockFormState = {};
    });

    it('sets action and method on the sign-in form and announces flash tones appropriately', () => {
        mockFlash = {
            tone: 'danger',
            message: 'Your session was revoked. Please sign in again.',
        };

        const { container, rerender } = render(<Login />);

        const form = container.querySelector('form');
        expect(form).toHaveAttribute('action', '/login');
        expect(form).toHaveAttribute('method', 'POST');

        expect(screen.getByLabelText('Username')).toHaveAttribute(
            'aria-invalid',
            'false',
        );
        expect(screen.getByLabelText('Password')).toHaveAttribute(
            'aria-invalid',
            'false',
        );
        expect(
            screen.queryByRole('checkbox', {
                name: /Keep me signed in on this computer/i,
            }),
        ).not.toBeInTheDocument();

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Your session was revoked. Please sign in again.',
        );

        mockFlash = {
            tone: 'info',
            message: 'Signed out cleanly.',
        };
        rerender(<Login />);

        expect(screen.getByRole('status')).toHaveTextContent(
            'Signed out cleanly.',
        );
    });

    it('keeps the AuthShell hero image out of grid flow so the desktop sign-in column stays vertically centered', () => {
        const { container } = render(<Login />);

        const heroAside = container.querySelector('aside[aria-hidden="true"]');
        const heroImg = heroAside?.querySelector(
            'img[src="/images/auth-hero-crane.png"]',
        );
        const loginSection = container.querySelector(
            'section[aria-labelledby="auth-title"]',
        );

        expect(heroAside).toHaveClass('relative', 'overflow-clip');
        expect(heroImg).toHaveClass(
            'absolute',
            'inset-0',
            'h-full',
            'w-full',
            'object-cover',
        );
        expect(loginSection).toHaveClass('min-h-dvh', 'justify-center-safe');

        // Tailwind v4: focus:outline-none sets --tw-outline-style: none and breaks focus-visible:outline-2.
        expect(screen.getByLabelText('Username')).not.toHaveClass(
            'focus:outline-none',
        );
        expect(screen.getByLabelText('Password')).not.toHaveClass(
            'focus:outline-none',
        );
    });
});
