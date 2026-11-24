import { Head, Link, router } from '@inertiajs/react';
import {
    Check,
    Clock,
    Copy,
    FileQuestion,
    Home,
    RefreshCw,
    ServerCrash,
    ShieldAlert,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ApplicationLogo } from '@/components/application-logo';
import { Button, buttonVariants } from '@/components/ui';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { cn } from '@/lib/utils';
import { navigationUrl } from '@/lib/workspace-navigation';
import type { WorkspaceNavigationItem } from '@/types/workspace';

interface ErrorPageProps {
    status: number;
    message?: string;
    requestId?: string;
    navigation?: WorkspaceNavigationItem[];
}

function ReferenceIdBlock({ requestId }: { requestId: string }) {
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                await navigator.clipboard.writeText(requestId);
            }
        } catch {
            // Clipboard may be unavailable in restricted contexts; select-all still allows manual copy.
        }

        setCopied(true);
    };

    return (
        <div className="mt-6 rounded-lg border border-line bg-surface-subtle px-3.5 py-3 text-left">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                    <span className="text-xs font-medium text-ink-soft">
                        Reference ID{' '}
                    </span>
                    <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs font-semibold text-ink select-all">
                        {requestId}
                    </code>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCopy()}
                >
                    {copied ? (
                        <Check
                            className="h-3.5 w-3.5 text-success-strong"
                            aria-hidden="true"
                        />
                    ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                </Button>
            </div>
            <p className="mt-1.5 text-xs text-ink-soft">
                Quote this ID if you contact a System Administrator.
            </p>
            <span role="status" aria-live="polite" className="sr-only">
                {copied ? 'Copied' : ''}
            </span>
        </div>
    );
}

function resolveErrorBadge(status: number): {
    Icon: LucideIcon;
    toneClass: string;
} {
    if (status === 404) {
        return {
            Icon: FileQuestion,
            toneClass: 'bg-pill-neutral text-ink-soft',
        };
    }

    if (status === 419 || status === 429) {
        return {
            Icon: Clock,
            toneClass: 'bg-warning-soft text-warning',
        };
    }

    if (status === 500 || status === 503) {
        return {
            Icon: ServerCrash,
            toneClass:
                status === 503
                    ? 'bg-info-soft text-info'
                    : 'bg-danger-soft text-danger',
        };
    }

    return {
        Icon: ShieldAlert,
        toneClass: 'bg-danger-soft text-danger',
    };
}

export default function ErrorPage({
    status,
    message,
    requestId,
    navigation,
}: ErrorPageProps) {
    const headingRef = useRef<HTMLHeadingElement>(null);

    useEffect(() => {
        headingRef.current?.focus({ preventScroll: true });
    }, [status]);

    if (status === 403 && navigation && navigation.length > 0) {
        return (
            <>
                <Head title="403 - No access" />
                <LiveWorkspaceShell
                    navigation={navigation}
                    section={null}
                    stale={false}
                    refreshing={false}
                    title="No access"
                    showNotifications={false}
                    onNavigate={(item) =>
                        router.visit(
                            navigationUrl(
                                navigation,
                                item,
                                `${window.location.origin}/operations`,
                            ).toString(),
                        )
                    }
                    onSectionChange={(nextSection) =>
                        router.visit(
                            `/operations?view=${encodeURIComponent(nextSection)}`,
                        )
                    }
                    onRefresh={() => undefined}
                    onRefreshNotifications={() => undefined}
                >
                    <div className="mx-auto flex max-w-xl items-center justify-center px-4 py-12 sm:px-6">
                        <section
                            aria-labelledby="no-access-heading"
                            className="w-full rounded-xl border border-line bg-surface p-8 text-center shadow-(--shadow-card)"
                        >
                            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
                                <ShieldAlert
                                    className="h-6 w-6"
                                    aria-hidden="true"
                                />
                            </div>

                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-danger-strong uppercase">
                                Error 403
                            </span>

                            <h2
                                id="no-access-heading"
                                ref={headingRef}
                                tabIndex={-1}
                                className="mt-1.5 text-xl font-semibold tracking-tight text-ink focus:outline-none sm:text-2xl"
                            >
                                No access
                            </h2>

                            <p className="mt-3 text-sm leading-6 text-ink-soft">
                                You don&apos;t have access to this page — Your
                                role does not include it. Ask a System
                                Administrator if you need it.
                            </p>

                            {requestId && (
                                <ReferenceIdBlock requestId={requestId} />
                            )}

                            <div className="mt-6 flex justify-center">
                                <Button
                                    variant="primary"
                                    onClick={() => router.visit('/operations')}
                                >
                                    <Home
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                    Go to Today
                                </Button>
                            </div>
                        </section>
                    </div>
                </LiveWorkspaceShell>
            </>
        );
    }

    const errorDetails = {
        401: {
            title: 'Authentication Required',
            description:
                message ||
                'You must be signed in with a valid session to access this operational resource.',
            retryLabel: 'Reload page',
        },
        403: {
            title: 'No access',
            description:
                message ||
                'Your account does not have permission for this page. Ask a System Administrator if you need access.',
            retryLabel: 'Reload page',
        },
        404: {
            title: 'Page not found',
            description:
                message ||
                'That dispatch record, asset, or page could not be found.',
            retryLabel: 'Reload page',
        },
        419: {
            title: 'Session expired',
            description:
                message ||
                'Your session timed out due to inactivity. Reload and try again.',
            retryLabel: 'Reload page',
        },
        429: {
            title: 'Too many requests',
            description:
                message ||
                'You hit the request limit for a short window. Pause briefly and reload.',
            retryLabel: 'Try again',
        },
        500: {
            title: 'Something went wrong on our side',
            description:
                message ||
                'The server could not finish that request. Try again, or share the Reference ID below.',
            retryLabel: 'Try again',
        },
        503: {
            title: 'Core 2 is being updated',
            description:
                message ||
                'The service is temporarily unavailable during an update. Check again in a few moments.',
            retryLabel: 'Check again',
        },
    }[status] || {
        title: 'Unexpected Error',
        description:
            message || 'An error occurred while handling this request.',
        retryLabel: 'Try again',
    };

    const { Icon, toneClass } = resolveErrorBadge(status);
    const showEmergencyLine = status === 500 || status === 503;

    return (
        <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10 text-ink">
            <Head title={`${status} - ${errorDetails.title}`} />

            <div className="w-full max-w-[30rem] rounded-xl border border-line bg-surface p-8 text-center shadow-(--shadow-card)">
                <div className="mb-6 flex items-center justify-center gap-2 text-ink">
                    <ApplicationLogo
                        variant="badge"
                        badgeClassName="h-6 w-6 rounded-md"
                    />
                    <span className="text-sm font-semibold tracking-tight text-ink">
                        Core 2 · Operations
                    </span>
                </div>

                <div
                    className={cn(
                        'mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl',
                        toneClass,
                    )}
                >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted uppercase">
                    Error {status}
                </span>

                <h1
                    ref={headingRef}
                    tabIndex={-1}
                    className="mt-1.5 text-2xl font-semibold tracking-tight text-ink focus:outline-none"
                >
                    {errorDetails.title}
                </h1>

                <p className="mt-2.5 text-sm leading-6 text-ink-soft">
                    {errorDetails.description}
                </p>

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
                    {status === 401 ? (
                        <Link
                            href="/login"
                            className={cn(
                                buttonVariants({ variant: 'primary' }),
                                'w-full sm:w-auto',
                            )}
                        >
                            Sign in
                        </Link>
                    ) : (
                        <Link
                            href="/"
                            className={cn(
                                buttonVariants({ variant: 'primary' }),
                                'w-full sm:w-auto',
                            )}
                        >
                            <Home className="h-4 w-4" aria-hidden="true" />
                            Return to workspace
                        </Link>
                    )}

                    <Button
                        type="button"
                        variant="secondary"
                        className="w-full sm:w-auto"
                        onClick={() => {
                            if (typeof window !== 'undefined') {
                                window.location.reload();
                            }
                        }}
                    >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        {errorDetails.retryLabel}
                    </Button>
                </div>

                {requestId && <ReferenceIdBlock requestId={requestId} />}

                {showEmergencyLine && (
                    <p
                        role="note"
                        className="mt-5 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-3 text-left text-xs leading-5 font-medium text-danger-strong"
                    >
                        Emergency? Call your dispatcher or site supervisor
                        directly — this page can&apos;t show live SOS alerts.
                    </p>
                )}
            </div>
        </main>
    );
}
