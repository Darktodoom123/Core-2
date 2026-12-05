import type { PropsWithChildren } from 'react';

export interface AuthShellProps extends PropsWithChildren {
    /** Kept for backwards-compatible call sites; Penpot M00 uses the crane photography hero panel. */
    illustration?: string;
    compactIllustration?: boolean;
}

/**
 * Penpot M00 Auth Shell: 1008px left crane hero (`auth-hero-crane.png`) +
 * 432px pure white sign-in/recovery panel on desktop, stacked cleanly on mobile.
 */
export function AuthShell({ children }: AuthShellProps) {
    return (
        <main className="min-h-dvh bg-surface text-ink">
            <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_432px]">
                <aside
                    aria-hidden="true"
                    className="relative hidden overflow-clip bg-ink lg:block dark:bg-canvas"
                >
                    <img
                        src="/images/auth-hero-crane.png"
                        alt=""
                        aria-hidden="true"
                        width={1008}
                        height={1000}
                        fetchPriority="high"
                        className="absolute inset-0 block h-full w-full object-cover object-[25%_15%] select-none"
                    />
                </aside>

                <section
                    className="relative flex min-h-dvh flex-col justify-center-safe bg-surface px-6 py-10 sm:px-10 lg:border-l lg:border-line"
                    aria-labelledby="auth-title"
                >
                    <div className="mx-auto w-full max-w-[352px]">
                        <picture>
                            <source
                                type="image/webp"
                                srcSet="/images/alibaton-logo-black.webp"
                            />
                            <img
                                src="/images/alibaton-logo-black.png"
                                alt="Alibaton Construction Incorporated"
                                width={704}
                                height={302}
                                fetchPriority="high"
                                className="block h-auto w-[212px] max-w-full dark:brightness-0 dark:invert"
                            />
                        </picture>

                        <div className="mt-8">{children}</div>
                    </div>
                </section>
            </div>
        </main>
    );
}
