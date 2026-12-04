import { Head, useForm } from '@inertiajs/react';
import { Button } from '@/components/ui';
import { signOut } from '@/lib/auth-sync';
import { AuthShell } from './auth-shell';

export default function VerifyEmail({ status }: { status?: string }) {
    const form = useForm({});

    return (
        <AuthShell illustration="key-reset">
            <Head title="Verify email" />
            <h1
                id="auth-title"
                className="text-2xl font-semibold tracking-[-0.02em] text-ink"
            >
                Verify your email
            </h1>
            <p className="mt-2 text-sm leading-6 text-ink-soft">
                Open the verification link sent to your company email before
                entering operational data.
            </p>
            {status === 'verification-link-sent' && (
                <p
                    role="status"
                    className="mt-4 rounded-lg border border-success-strong/20 bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-strong"
                >
                    A new verification link was sent.
                </p>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <Button
                    type="button"
                    variant="primary"
                    onClick={() =>
                        form.post('/email/verification-notification')
                    }
                    disabled={form.processing}
                    aria-busy={form.processing}
                    className="flex-1"
                >
                    {form.processing ? 'Resending…' : 'Resend verification'}
                </Button>
                <Button
                    type="button"
                    variant="secondary"
                    onClick={() => signOut()}
                    className="flex-1"
                >
                    Sign out
                </Button>
            </div>
        </AuthShell>
    );
}
