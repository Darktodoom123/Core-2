import { Head, Link, router, useForm } from '@inertiajs/react';
import { ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import { OtpCodeInput } from '@/components/ui/otp-code-input';
import { AuthShell } from './auth-shell';

interface TwoFactorChallengeProps {
    email_obfuscated: string;
    expires_in_seconds?: number;
    can_trust_device?: boolean;
    status?: string;
    errors?: Record<string, string>;
}

export default function TwoFactorChallenge({
    email_obfuscated,
    expires_in_seconds = 300,
    can_trust_device = false,
    status,
    errors,
}: TwoFactorChallengeProps) {
    const form = useForm({ code: '', trust_device: false });
    const [cooldown, setCooldown] = useState(45);
    const [secondsUntilExpiry, setSecondsUntilExpiry] =
        useState(expires_in_seconds);
    const [prevExpiresInSeconds, setPrevExpiresInSeconds] =
        useState(expires_in_seconds);
    const [resending, setResending] = useState(false);
    const [hasResentCode, setHasResentCode] = useState(false);

    if (prevExpiresInSeconds !== expires_in_seconds) {
        setPrevExpiresInSeconds(expires_in_seconds);
        setSecondsUntilExpiry(expires_in_seconds);
    }

    useEffect(() => {
        if (cooldown <= 0) {
            return;
        }

        const timer = window.setInterval(() => {
            setCooldown((prev) => Math.max(0, prev - 1));
        }, 1000);

        return () => window.clearInterval(timer);
    }, [cooldown]);

    useEffect(() => {
        if (secondsUntilExpiry <= 0) {
            return;
        }

        const timer = window.setInterval(() => {
            setSecondsUntilExpiry((prev) => Math.max(0, prev - 1));
        }, 1000);

        return () => window.clearInterval(timer);
    }, [secondsUntilExpiry]);

    const isExpired = secondsUntilExpiry <= 0;

    const fallbackError =
        errors && Object.keys(errors).length > 0 && !hasResentCode
            ? Object.values(errors)[0]
            : undefined;
    const codeError = form.errors.code ?? fallbackError;

    const submit = (event: FormEvent) => {
        event.preventDefault();

        if (isExpired || form.data.code.length !== 6) {
            return;
        }

        form.post('/login/challenge');
    };

    const handleResend = () => {
        if ((!isExpired && cooldown > 0) || resending) {
            return;
        }

        form.clearErrors('code');
        setHasResentCode(false);
        setResending(true);
        router.post(
            '/login/challenge/resend',
            {},
            {
                onSuccess: (page) => {
                    const nextProps = (
                        page as { props?: Partial<TwoFactorChallengeProps> }
                    )?.props;
                    const nextExpires = Number(nextProps?.expires_in_seconds);

                    form.reset('code');
                    form.clearErrors('code');
                    setHasResentCode(true);
                    setCooldown(45);
                    setSecondsUntilExpiry(
                        Number.isFinite(nextExpires) && nextExpires > 0
                            ? nextExpires
                            : 300,
                    );
                },
                onError: () => setHasResentCode(false),
                onHttpException: () => setHasResentCode(false),
                onNetworkError: () => setHasResentCode(false),
                onFinish: () => {
                    setResending(false);
                },
            },
        );
    };

    const validityMinutes =
        expires_in_seconds > 0
            ? Math.max(1, Math.ceil(expires_in_seconds / 60))
            : 5;

    return (
        <AuthShell illustration="envelope-code" compactIllustration>
            <Head title="Two-factor verification" />
            <div className="flex items-center gap-2 text-brand-link">
                <ShieldCheck
                    className="h-5 w-5 text-brand-link"
                    aria-hidden="true"
                />
                <span className="text-xs font-semibold text-brand-link">
                    Security verification
                </span>
            </div>
            <h1
                id="auth-title"
                className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-ink"
            >
                Enter verification code
            </h1>

            {status && (
                <p
                    role="status"
                    aria-live="polite"
                    className="mt-4 rounded-lg border border-success-strong/20 bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-strong"
                >
                    {status}
                </p>
            )}

            {isExpired && (
                <InlineNotice
                    tone="warning"
                    title="This code expired."
                    className="mt-4"
                >
                    Send a new code to continue.
                </InlineNotice>
            )}

            <form onSubmit={submit} className="mt-5 space-y-5">
                <OtpCodeInput
                    label="Sign-in code"
                    hint={
                        <>
                            A 6-digit code has been sent to{' '}
                            <strong className="font-semibold break-all text-ink">
                                {email_obfuscated}
                            </strong>
                            . Valid for {validityMinutes}{' '}
                            {validityMinutes === 1 ? 'minute' : 'minutes'}.
                        </>
                    }
                    value={form.data.code}
                    onChange={(digits) => form.setData('code', digits)}
                    error={codeError}
                    busy={form.processing}
                    expired={isExpired}
                    placeholder="000000"
                    autoFocus
                />

                {can_trust_device && (
                    <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-subtle p-3">
                        <input
                            type="checkbox"
                            id="trust_device"
                            checked={form.data.trust_device}
                            onChange={(e) =>
                                form.setData('trust_device', e.target.checked)
                            }
                            className="mt-0.5 h-4 w-4 rounded border-border-control accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                        <label
                            htmlFor="trust_device"
                            className="cursor-pointer text-sm font-medium text-ink"
                        >
                            <span>Trust this device for 30 days.</span>
                            <span className="block text-xs font-normal text-ink-soft">
                                Only on a device you control.
                            </span>
                        </label>
                    </div>
                )}

                {isExpired ? (
                    <Button
                        type="button"
                        variant="primary"
                        disabled={resending}
                        onClick={handleResend}
                        className="w-full"
                    >
                        {resending ? 'Sending new code…' : 'Send a new code'}
                    </Button>
                ) : (
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={
                            form.processing || form.data.code.length !== 6
                        }
                        aria-busy={form.processing}
                        className="w-full"
                    >
                        {form.processing ? (
                            <>
                                <Loader2
                                    className="h-4 w-4 animate-spin"
                                    aria-hidden="true"
                                />
                                Verifying…
                            </>
                        ) : (
                            'Verify and sign in'
                        )}
                    </Button>
                )}
            </form>

            <div className="mt-6 flex flex-col items-center gap-3 border-t border-line pt-4 text-sm text-ink-soft">
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <span>Didn&apos;t receive the code?</span>
                    <button
                        type="button"
                        onClick={handleResend}
                        disabled={(!isExpired && cooldown > 0) || resending}
                        className="min-h-11 rounded-md px-1 font-semibold text-brand-link transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:text-ink-soft/60 disabled:no-underline"
                    >
                        {!isExpired && cooldown > 0
                            ? `Resend in ${cooldown}s`
                            : resending
                              ? 'Sending…'
                              : 'Resend code'}
                    </button>
                </div>

                <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Back to sign in
                </Link>
            </div>
        </AuthShell>
    );
}
