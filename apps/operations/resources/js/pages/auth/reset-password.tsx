import { Head, useForm } from '@inertiajs/react';
import { Eye, EyeOff } from 'lucide-react';
import { useId, useState } from 'react';
import { Button, FormField, Input } from '@/components/ui';
import { cn } from '@/lib/utils';
import { AuthShell } from './auth-shell';

export default function ResetPassword({
    email,
    token,
}: {
    email: string;
    token: string;
}) {
    const form = useForm({
        email,
        token,
        password: '',
        password_confirmation: '',
    });
    const [showPassword, setShowPassword] = useState(false);

    const emailId = useId();
    const passwordId = useId();
    const passwordErrorId = `${passwordId}-error`;
    const confirmId = useId();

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
            </p>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    form.post('/reset-password', {
                        onFinish: () =>
                            form.reset('password', 'password_confirmation'),
                    });
                }}
                className="mt-6 space-y-4"
            >
                <FormField label="Email" htmlFor={emailId}>
                    <Input
                        id={emailId}
                        name="email"
                        type="email"
                        readOnly
                        value={form.data.email}
                        autoComplete="username"
                        className="bg-surface-subtle text-ink-soft"
                    />
                </FormField>

                <FormField
                    label="New password"
                    htmlFor={passwordId}
                    error={form.errors.password}
                    errorId={form.errors.password ? passwordErrorId : undefined}
                >
                    <div className="relative">
                        <Input
                            id={passwordId}
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={form.data.password}
                            onChange={(e) =>
                                form.setData('password', e.target.value)
                            }
                            autoComplete="new-password"
                            enterKeyHint="next"
                            error={form.errors.password}
                            aria-describedby={
                                form.errors.password
                                    ? passwordErrorId
                                    : undefined
                            }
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

                <FormField label="Confirm password" htmlFor={confirmId}>
                    <Input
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
                    />
                </FormField>

                <Button
                    type="submit"
                    variant="primary"
                    disabled={form.processing}
                    aria-busy={form.processing}
                    className="w-full"
                >
                    {form.processing ? 'Updating password…' : 'Update password'}
                </Button>
            </form>
        </AuthShell>
    );
}
