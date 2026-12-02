import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { useId, useRef } from 'react';
import { Button, FormField, InlineNotice, Input } from '@/components/ui';
import { AuthShell } from './auth-shell';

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

export default function ForgotPassword({ status }: { status?: string }) {
    const page = usePage();
    const flash = resolveFlashNotice(
        page.props.flash as AuthFlash | null | undefined,
    );
    const form = useForm({ email: '' });
    const emailInputRef = useRef<HTMLInputElement>(null);
    const emailId = useId();
    const emailHintId = `${emailId}-hint`;
    const emailErrorId = `${emailId}-error`;

    const emailDescribedBy = [
        emailHintId,
        form.errors.email ? emailErrorId : null,
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <AuthShell illustration="key-reset">
            <Head title="Reset password" />
            <h1
                id="auth-title"
                className="text-2xl font-semibold tracking-[-0.02em] text-ink"
            >
                Reset your password
            </h1>
            <p className="mt-2 text-sm leading-6 text-ink-soft">
                Enter your company email and we&apos;ll send a time-limited
                reset link.
            </p>
            {status && (
                <p
                    role="status"
                    className="mt-4 rounded-lg border border-success-strong/20 bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-strong"
                >
                    {status}
                </p>
            )}
            {flash && flash.message !== status && (
                <InlineNotice
                    tone={flash.tone}
                    role={flash.role}
                    title={flash.message}
                    className="mt-4"
                />
            )}
            <form
                action="/forgot-password"
                method="POST"
                onSubmit={(event) => {
                    event.preventDefault();

                    if (form.processing) {
                        return;
                    }

                    form.post('/forgot-password', {
                        onError: () => {
                            emailInputRef.current?.focus();
                        },
                    });
                }}
                className="mt-6 space-y-4"
            >
                <FormField
                    label="Email"
                    htmlFor={emailId}
                    error={form.errors.email}
                    errorId={form.errors.email ? emailErrorId : undefined}
                >
                    <p
                        id={emailHintId}
                        className="text-xs leading-5 text-ink-soft"
                    >
                        If you request more than one email, only the newest
                        reset link will work.
                    </p>
                    <Input
                        ref={emailInputRef}
                        id={emailId}
                        name="email"
                        type="email"
                        required
                        value={form.data.email}
                        onChange={(e) => form.setData('email', e.target.value)}
                        autoComplete="email"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="send"
                        autoFocus
                        error={form.errors.email}
                        aria-describedby={emailDescribedBy}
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
                    {form.processing
                        ? 'Sending reset link…'
                        : 'Send reset link'}
                </Button>
            </form>
            <Link
                href="/login"
                className="mt-5 inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium text-ink-soft underline underline-offset-4 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
                Return to sign in
            </Link>
        </AuthShell>
    );
}
