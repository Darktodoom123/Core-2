import { Head, Link, useForm } from '@inertiajs/react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { AuthShell } from './auth-shell';

export default function Login({ status }: { status?: string }) {
    const form = useForm({ username: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.post('/login', { onFinish: () => form.reset('password') });
    };

    return (
        <AuthShell illustration="hero-signin-crane-site">
            <Head title="Sign in" />
            <h1
                id="auth-title"
                className="text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-ink sm:text-[2.25rem]"
            >
                Welcome back.
            </h1>
            <p className="mt-2 text-lg leading-7 font-medium tracking-[-0.015em] text-ink-soft">
                Sign in to Core 2
            </p>
            {status && (
                <p
                    role="status"
                    className="mt-6 rounded-lg border border-success-strong/20 bg-success-soft px-3.5 py-2.5 text-sm font-medium text-success-strong"
                >
                    {status}
                </p>
            )}
            <form onSubmit={submit} className="mt-8">
                <div className="space-y-1.5">
                    <label
                        htmlFor="username"
                        className="block text-sm font-semibold text-ink"
                    >
                        Username
                    </label>
                    <input
                        id="username"
                        name="username"
                        type="text"
                        required
                        value={form.data.username}
                        onChange={(e) =>
                            form.setData('username', e.target.value)
                        }
                        autoComplete="username"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="next"
                        autoFocus
                        aria-invalid={Boolean(form.errors.username)}
                        aria-describedby={
                            form.errors.username ? 'username-error' : undefined
                        }
                        className={cn(
                            'h-12 w-full rounded-lg border bg-surface px-3.5 text-base text-ink transition-colors placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            form.errors.username
                                ? 'border-danger focus-visible:outline-danger'
                                : 'border-border-control hover:border-line-strong focus:border-focus-ring',
                        )}
                    />
                    {form.errors.username && (
                        <span
                            id="username-error"
                            className="flex items-start gap-1.5 text-sm font-medium text-danger-strong"
                            role="alert"
                        >
                            <AlertCircle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{form.errors.username}</span>
                        </span>
                    )}
                </div>

                <div className="mt-5 space-y-1.5">
                    <label
                        htmlFor="password"
                        className="block text-sm font-semibold text-ink"
                    >
                        Password
                    </label>
                    <div className="relative">
                        <input
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={form.data.password}
                            onChange={(e) =>
                                form.setData('password', e.target.value)
                            }
                            autoComplete="current-password"
                            enterKeyHint="done"
                            aria-invalid={Boolean(form.errors.password)}
                            aria-describedby={
                                form.errors.password
                                    ? 'password-error'
                                    : undefined
                            }
                            className={cn(
                                'h-12 w-full rounded-lg border bg-surface px-3.5 pr-12 text-base text-ink transition-colors placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                form.errors.password
                                    ? 'border-danger focus-visible:outline-danger'
                                    : 'border-border-control hover:border-line-strong focus:border-focus-ring',
                            )}
                        />
                        <button
                            type="button"
                            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-ink-soft transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-focus-ring"
                            onClick={() =>
                                setShowPassword((visible) => !visible)
                            }
                            aria-label={
                                showPassword ? 'Hide password' : 'Show password'
                            }
                            aria-pressed={showPassword}
                        >
                            {showPassword ? (
                                <EyeOff
                                    className="h-5 w-5"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Eye className="h-5 w-5" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                    {form.errors.password && (
                        <span
                            id="password-error"
                            className="flex items-start gap-1.5 text-sm font-medium text-danger-strong"
                            role="alert"
                        >
                            <AlertCircle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{form.errors.password}</span>
                        </span>
                    )}
                </div>

                <div className="mt-2 flex justify-end">
                    <Link
                        href="/forgot-password"
                        className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-brand-link underline decoration-transparent underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Forgot password?
                    </Link>
                </div>

                <button
                    type="submit"
                    disabled={form.processing}
                    aria-busy={form.processing}
                    className="mt-3 flex min-h-12 w-full items-center justify-center rounded-lg border border-brand-edge bg-brand px-4 text-base font-semibold text-brand-contrast shadow-xs transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring active:bg-brand-active disabled:cursor-wait disabled:opacity-60"
                >
                    {form.processing ? 'Signing in…' : 'Sign in'}
                </button>
            </form>
        </AuthShell>
    );
}
