import type { PropsWithChildren } from 'react';

export function AuthShell({ children }: PropsWithChildren) {
    return (
        <main className="min-h-screen bg-surface text-ink">
            <div className="grid min-h-screen lg:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
                <section
                    className="relative min-h-[18rem] overflow-hidden bg-[#111214] sm:min-h-[26rem] lg:min-h-screen"
                    aria-label="Core 2 operations platform"
                >
                    <picture>
                        <source
                            type="image/webp"
                            srcSet="/images/core2-auth-wide-backdrop-800.webp 800w, /images/core2-auth-wide-backdrop.webp 1536w"
                            sizes="(min-width: 1024px) 70vw, 100vw"
                        />
                        <img
                            src="/images/core2-auth-wide-backdrop.png"
                            alt=""
                            aria-hidden="true"
                            width={1536}
                            height={1024}
                            fetchPriority="high"
                            decoding="async"
                            className="absolute inset-0 h-full w-full object-cover object-[center_20%] lg:object-[35%_center] xl:object-center"
                        />
                    </picture>
                </section>
                <section
                    className="relative flex min-h-[calc(100vh-18rem)] flex-col justify-center bg-surface px-6 py-12 sm:px-10 lg:min-h-screen lg:px-14 xl:px-6 2xl:px-8"
                    aria-labelledby="auth-title"
                >
                    <div className="mx-auto w-full max-w-[30rem]">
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
                                className="block h-auto w-[min(100%,22rem)]"
                            />
                        </picture>
                        <div className="mt-10">{children}</div>
                    </div>
                </section>
            </div>
        </main>
    );
}
