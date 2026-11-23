import type { PropsWithChildren } from 'react';
import { V3Illustration } from '@/components/ui/v3-illustration';
import type { V3IllustrationName } from '@/components/ui/v3-illustration';
import { cn } from '@/lib/utils';

export interface AuthShellProps extends PropsWithChildren {
    illustration?: V3IllustrationName;
    compactIllustration?: boolean;
}

export function AuthShell({
    children,
    illustration = 'hero-signin-crane-site',
    compactIllustration = false,
}: AuthShellProps) {
    const isHero = illustration === 'hero-signin-crane-site';

    return (
        <main className="min-h-screen bg-canvas text-ink">
            <div className="grid min-h-screen min-[900px]:grid-cols-[minmax(22rem,1fr)_minmax(0,1.05fr)]">
                <section
                    className="relative flex min-h-screen flex-col justify-center bg-surface px-6 py-10 min-[900px]:border-r min-[900px]:border-border-raised sm:px-10 lg:px-14"
                    aria-labelledby="auth-title"
                >
                    <div className="mx-auto w-full max-w-[28rem]">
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
                                className="block h-auto w-[min(100%,16rem)]"
                            />
                        </picture>

                        {compactIllustration && (
                            <div className="mt-6 hidden min-[900px]:hidden min-[360px]:[@media(min-height:760px)]:block">
                                <V3Illustration
                                    name={illustration}
                                    width={112}
                                    height={112}
                                    className="h-28 w-28"
                                />
                            </div>
                        )}

                        <div className="mt-8">{children}</div>
                    </div>
                </section>

                <aside
                    aria-hidden="true"
                    className="hidden items-center justify-center bg-canvas p-10 min-[900px]:flex xl:p-14"
                >
                    <V3Illustration
                        name={illustration}
                        className={cn(
                            'h-auto max-w-full',
                            isHero
                                ? 'w-[min(100%,17.5rem)] xl:w-[min(100%,30rem)]'
                                : 'w-[12.5rem]',
                        )}
                    />
                </aside>
            </div>
        </main>
    );
}
