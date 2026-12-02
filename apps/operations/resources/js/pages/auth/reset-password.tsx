import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
    Button,
    buttonVariants,
    FormField,
    InlineNotice,
    Input,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import { AuthShell } from './auth-shell';

interface ResetPasswordProps {
    email: string;
    token: string;
    link_valid?: boolean;
    strict_password_policy?: boolean;
}

interface AuthFlash {
    tone?: string;
    message?: string;
}

function resolveFlashNotice(flash: AuthFlash | null | undefined): {
    message: string;
    tone: 'info' | 'warning' | 'success' | 'danger';
    role: 'alert' | 'status';
} | null {
    const message = flash?.message?.trim();

    if (!message) {
        return null;
    }

    const tone = flash?.tone;

    if (tone === 'danger' || tone === 'error') {
        return { message, tone: 'danger', role: 'alert' };
    }

    if (tone === 'warning') {
        return { message, tone: 'warning', role: 'alert' };
    }

    if (tone === 'success') {
        return { message, tone: 'success', role: 'status' };
    }

    return { message, tone: 'info', role: 'status' };
}

export default function ResetPassword({
    email,
    token,
    link_valid = true,
    strict_password_policy = true,
}: ResetPasswordProps) {
    const page = usePage();
    const flash = resolveFlashNotice(
        page.props.flash as AuthFlash | null | undefined,
    );

    const form = useForm({
        email,
        token,
        password: '',
        password_confirmation: '',
    });
    const [showPassword, setShowPassword] = useState(false);

    const linkErrorRef = useRef<HTMLDivElement>(null);
    const passwordInputRef = useRef<HTMLInputElement>(null);
    const confirmInputRef = useRef<HTMLInputElement>(null);
    const [focusRequest, setFocusRequest] = useState<{
        target: 'linkError' | 'password' | 'password_confirmation';
        attempt: number;
    }>({ target: 'password', attempt: 0 });
    const handledFocusAttemptRef = useRef(0);
    const prevLinkValidRef = useRef(link_valid);

    const emailId = useId();
    const linkErrorTextId = useId();
    const passwordId = useId();
    const passwordHintId = `${passwordId}-hint`;
    const passwordErrorId = `${passwordId}-error`;
    const confirmId = useId();
    const confirmErrorId = `${confirmId}-error`;

    const linkError = form.errors.email || form.errors.token;

    useEffect(() => {
        const transitionedToInvalid = prevLinkValidRef.current && !link_valid;
        prevLinkValidRef.current = link_valid;

        if (transitionedToInvalid && linkErrorRef.current) {
            handledFocusAttemptRef.current = focusRequest.attempt;
            linkErrorRef.current.focus();

            return;
        }

        if (
            focusRequest.attempt === 0 ||
            focusRequest.attempt === handledFocusAttemptRef.current
        ) {
            return;
        }

        if (focusRequest.target === 'linkError' && !linkError && link_valid) {
            return;
        }

        const targetEl =
            focusRequest.target === 'linkError'
                ? linkErrorRef.current
                : focusRequest.target === 'password'
                  ? passwordInputRef.current
                  : confirmInputRef.current;

        if (targetEl) {
            handledFocusAttemptRef.current = focusRequest.attempt;
            targetEl.focus();
        }
    }, [focusRequest, linkError, link_valid]);

    const passwordRequirements = strict_password_policy
        ? 'Use at least 12 characters with uppercase, lowercase, a number, and a symbol.'
        : 'Use at least 8 characters.';

    const passwordDescribedBy = [
        passwordHintId,
        form.errors.password ? passwordErrorId : null,
    ]
        .filter(Boolean)
        .join(' ');

    if (!link_valid) {
        return (
            <AuthShell illustration="key-reset">
                <Head title="Reset link expired" />
                <h1
                    id="auth-title"
                    className="text-2xl font-semibold tracking-[-0.02em] text-ink"
                >
                    Reset link unavailable
                </h1>
                {flash && (
                    <InlineNotice
                        tone={flash.tone}
                        role={flash.role}
                        title={flash.message}
                        className="mt-4"
                    />
                )}
                <div
                    key="expired-link-alert"
                    ref={linkErrorRef}
                    tabIndex={-1}
                    className="mt-5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <InlineNotice
                        tone="warning"
                        role="alert"
                        title="Invalid or expired reset link"
                    >
                        This password reset link is invalid or has expired. If
                        you requested more than one email, only the newest link
                        works.
                    </InlineNotice>
                </div>
                <div key="expired-link-actions" className="mt-6 space-y-3">
                    <Link
                        href="/forgot-password"
                        className={cn(
                            buttonVariants({ variant: 'primary', size: 'xl' }),
                            'w-full',
                        )}
                    >
                        Request a new reset link
                    </Link>
                    <Link
                        href="/login"
                        className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-ink-soft underline underline-offset-4 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Return to sign in
                    </Link>
                </div>
            </AuthShell>
        );
    }

    return (
        <AuthShell illustration="key-reset">
            <Head title="Choose password" />
            <h1
                id="auth-title"
                className="text-2xl font-semibold tracking-[-0.02em] text-ink"
            >
                Choose a new password
            </h1>
            <p className="mt-2 text-sm leading-6 text-ink-soft">
                Set a strong new password for your Core 2 operations account.
                After resetting, you&apos;ll sign in with your{' '}
                <strong className="font-semibold text-ink">username</strong>.
            </p>
            {flash && (
                <InlineNotice
                    tone={flash.tone}
                    role={flash.role}
                    title={flash.message}
                    className="mt-4"
                />
            )}
            {linkError && (
                <div
                    key="link-error-alert"
                    ref={linkErrorRef}
                    tabIndex={-1}
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft p-3.5 text-sm text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                        <p
                            id={linkErrorTextId}
                            className="leading-5 font-medium"
                        >
                            {linkError}
                        </p>
                        <Link
                            href="/forgot-password"
                            className="inline-flex min-h-11 items-center rounded-md px-1 font-semibold underline underline-offset-4 transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            Request a new reset link
                        </Link>
                    </div>
                </div>
            )}
            <form
                action="/reset-password"
                method="POST"
                onSubmit={(event) => {
                    event.preventDefault();

                    if (form.processing) {
                        return;
                    }

                    form.post('/reset-password', {
                        onError: (errors) => {
                            form.reset('password', 'password_confirmation');

                            if (errors.email || errors.token) {
                                setFocusRequest((prev) => ({
                                    target: 'linkError',
                                    attempt: prev.attempt + 1,
                                }));
                            } else if (errors.password) {
                                passwordInputRef.current?.focus();
                            } else if (errors.password_confirmation) {
                                confirmInputRef.current?.focus();
                            }
                        },
                    });
                }}
                className="mt-6 space-y-4"
            >
                <input type="hidden" name="token" value={form.data.token} />

                <FormField label="Email" htmlFor={emailId}>
                    <Input
                        id={emailId}
                        name="email"
                        type="email"
                        readOnly
                        value={form.data.email}
                        autoComplete="email"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        error={Boolean(form.errors.email)}
                        aria-describedby={
                            form.errors.email ? linkErrorTextId : undefined
                        }
                        className="bg-surface-subtle text-ink-soft"
                    />
                </FormField>

                <FormField
                    label="New password"
                    htmlFor={passwordId}
                    required
                    error={form.errors.password}
                    errorId={form.errors.password ? passwordErrorId : undefined}
                >
                    <p
                        id={passwordHintId}
                        className="text-xs leading-5 text-ink-soft"
                    >
                        {passwordRequirements}
                    </p>
                    <div className="relative">
                        <Input
                            ref={passwordInputRef}
                            id={passwordId}
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={strict_password_policy ? 12 : undefined}
                            value={form.data.password}
                            onChange={(e) =>
                                form.setData('password', e.target.value)
                            }
                            autoComplete="new-password"
                            enterKeyHint="next"
                            error={form.errors.password}
                            aria-describedby={passwordDescribedBy}
                            className="pr-12"
                        />
                        <button
                            type="button"
                            onClick={() =>
                                setShowPassword((visible) => !visible)
                            }
                            aria-label={
                                showPassword ? 'Hide password' : 'Show password'
                            }
                            aria-pressed={showPassword}
                            className={cn(
                                'absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-focus-ring',
                            )}
                        >
                            {showPassword ? (
                                <EyeOff
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </FormField>

                <FormField
                    label="Confirm password"
                    htmlFor={confirmId}
                    required
                    error={form.errors.password_confirmation}
                    errorId={
                        form.errors.password_confirmation
                            ? confirmErrorId
                            : undefined
                    }
                >
                    <Input
                        ref={confirmInputRef}
                        id={confirmId}
                        name="password_confirmation"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={form.data.password_confirmation}
                        onChange={(e) =>
                            form.setData(
                                'password_confirmation',
                                e.target.value,
                            )
                        }
                        autoComplete="new-password"
                        enterKeyHint="done"
                        error={form.errors.password_confirmation}
                        aria-describedby={
                            form.errors.password_confirmation
                                ? confirmErrorId
                                : undefined
                        }
                    />
                </FormField>

                <Button
                    type="submit"
                    variant="primary"
                    size="xl"
                    disabled={form.processing}
                    aria-busy={form.processing}
                    className="w-full"
                >
                    {form.processing ? 'Updating password…' : 'Update password'}
                </Button>
            </form>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-line pt-4">
                <Link
                    href="/forgot-password"
                    className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-brand-link underline underline-offset-4 transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    Request a new reset link
                </Link>
                <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-ink-soft underline underline-offset-4 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    Return to sign in
                </Link>
            </div>
        </AuthShell>
    );
}
