import { Head, Link, useForm } from '@inertiajs/react';
import { useId } from 'react';
import { Button, FormField, Input } from '@/components/ui';
import { AuthShell } from './auth-shell';

export default function ForgotPassword({ status }: { status?: string }) {
    const form = useForm({ email: '' });
    const emailId = useId();
    const emailErrorId = `${emailId}-error`;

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
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    form.post('/forgot-password');
                }}
                className="mt-6 space-y-4"
            >
                <FormField
                    label="Email"
                    htmlFor={emailId}
                    error={form.errors.email}
                    errorId={form.errors.email ? emailErrorId : undefined}
                >
                    <Input
                        id={emailId}
                        name="email"
                        type="email"
                        required
                        value={form.data.email}
                        onChange={(e) => form.setData('email', e.target.value)}
                        autoComplete="email"
                        spellCheck={false}
                        enterKeyHint="send"
                        autoFocus
                        error={form.errors.email}
                        aria-describedby={
                            form.errors.email ? emailErrorId : undefined
                        }
                    />
                </FormField>

                <Button
                    type="submit"
                    variant="primary"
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
