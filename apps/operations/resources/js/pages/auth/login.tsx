import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import type { FormEvent } from 'react';
import { useRef, useState } from 'react';
import { InlineNotice } from '@/components/ui';
import { cn } from '@/lib/utils';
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

export default function Login({ status }: { status?: string }) {
    const page = usePage();
    const flash = resolveFlashNotice(
        page.props.flash as AuthFlash | null | undefined,
    );
    const form = useForm({ username: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const usernameInputRef = useRef<HTMLInputElement>(null);
    const passwordInputRef = useRef<HTMLInputElement>(null);

    const submit = (event: FormEvent) => {
        event.preventDefault();

        if (form.processing) {
            return;
        }

        form.post('/login', {
            onError: (errors) => {
                if (errors.username) {
                    usernameInputRef.current?.focus();
                } else if (errors.password) {
                    passwordInputRef.current?.focus();
                }
            },
            onFinish: () => form.reset('password'),
        });
    };

    const formErrors = form.errors as Record<string, string | undefined>;
    const topError =
        formErrors.username ||
        formErrors.password ||
        formErrors.email ||
        Object.values(formErrors).find(Boolean);
    const usernameDescribedBy = form.errors.username
        ? topError === form.errors.username
            ? 'auth-error'
            : 'username-error'
        : undefined;
    const passwordDescribedBy = form.errors.password
        ? topError === form.errors.password
            ? 'auth-error'
            : 'password-error'
        : undefined;

    return (
        <AuthShell>
            <Head title="Sign in" />
            <h1
                id="auth-title"
                className="text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] text-ink"
            >
                Sign in
            </h1>
            <p className="mt-1.5 text-sm text-muted">Core 2 · Operations</p>

            {status && (
                <p
                    role="status"
                    className="mt-5 rounded-lg border border-toast-success-border/35 bg-toast-success-bg px-3.5 py-2.5 text-sm font-medium text-toast-success-fg"
                >
                    {status}
                </p>
            )}

            {flash && flash.message !== status && (
                <InlineNotice
                    tone={flash.tone}
                    role={flash.role}
                    title={flash.message}
                    className="mt-5"
                />
            )}

            {topError && (
                <div
                    id="auth-error"
                    role="alert"
                    className="mt-5 flex items-start gap-2 rounded-lg bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger-strong"
                >
                    <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span>{topError}</span>
                </div>
            )}

            <form
                action="/login"
                method="POST"
                onSubmit={submit}
                className="mt-6 space-y-4"
            >
                <div className="space-y-1.5">
                    <label
                        htmlFor="username"
                        className="block text-[13px] font-medium text-ink"
                    >
                        Username
                    </label>
                    <input
                        ref={usernameInputRef}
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
                        aria-describedby={usernameDescribedBy}
                        className={cn(
                            'h-12 w-full rounded-lg border bg-surface px-3.5 text-sm text-ink transition-colors placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2',
                            form.errors.username
                                ? 'border-danger focus:border-danger focus-visible:outline-danger'
                                : 'border-border-control hover:border-line-strong focus-visible:border-focus-ring focus-visible:outline-focus-ring',
                        )}
                    />
                    {form.errors.username &&
                        usernameDescribedBy === 'username-error' && (
                            <span id="username-error" className="sr-only">
                                {form.errors.username}
                            </span>
                        )}
                </div>

                {/* The link sits beside the label but follows the field in the tab order. */}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5">
                    <label
                        htmlFor="password"
                        className="block text-[13px] font-medium text-ink"
                    >
                        Password
                    </label>
                    <div className="relative col-span-2">
                        <input
                            ref={passwordInputRef}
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
                            aria-describedby={passwordDescribedBy}
                            className={cn(
                                'h-12 w-full rounded-lg border bg-surface px-3.5 pr-12 text-sm text-ink transition-colors placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2',
                                form.errors.password
                                    ? 'border-danger focus:border-danger focus-visible:outline-danger'
                                    : 'border-border-control hover:border-line-strong focus-visible:border-focus-ring focus-visible:outline-focus-ring',
                            )}
                        />
                        <button
                            type="button"
                            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-focus-ring"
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
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                    {form.errors.password &&
                        passwordDescribedBy === 'password-error' && (
                            <span id="password-error" className="sr-only">
                                {form.errors.password}
                            </span>
                        )}
                    <Link
                        href="/forgot-password"
                        className="col-start-2 row-start-1 rounded px-0.5 text-xs font-semibold text-brand-link transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Forgot?
                    </Link>
                </div>

                <button
                    type="submit"
                    disabled={form.processing}
                    aria-busy={form.processing}
                    className="mt-2 flex h-12 w-full items-center justify-center rounded-[9px] bg-brand px-4 text-sm font-semibold text-brand-contrast shadow-(--shadow-control) transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring active:bg-brand-active disabled:cursor-wait disabled:opacity-60"
                >
                    {form.processing ? 'Signing in…' : 'Sign in'}
                </button>
            </form>
        </AuthShell>
    );
}
