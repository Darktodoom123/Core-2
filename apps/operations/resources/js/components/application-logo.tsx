import type { SVGProps } from 'react';
import { cn } from '@/lib/utils';

export interface ApplicationLogoProps extends SVGProps<SVGSVGElement> {
    variant?: 'mark' | 'full' | 'badge';
    badgeClassName?: string;
}

export function ApplicationLogo({
    variant = 'mark',
    className,
    badgeClassName,
    ...props
}: ApplicationLogoProps) {
    if (variant === 'badge') {
        return (
            <div
                className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand p-1.5 text-brand-contrast shadow-sm',
                    badgeClassName,
                )}
            >
                <ApplicationMark
                    className={cn('h-full w-full', className)}
                    {...props}
                />
            </div>
        );
    }

    if (variant === 'full') {
        return (
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="100 70 300 350"
                fill="none"
                className={cn('h-auto w-full', className)}
                {...props}
            >
                <image
                    href="/images/logo-mark.svg"
                    x="120"
                    y="83"
                    width="240"
                    height="203"
                />
                <g fill="#111111" textAnchor="middle">
                    <text
                        x="250"
                        y="328"
                        fontFamily="Montserrat, 'Arial Black', sans-serif"
                        fontWeight="900"
                        fontSize="37"
                        letterSpacing="1.5"
                    >
                        ALIBATON
                    </text>
                    <text
                        x="250"
                        y="370"
                        fontFamily="'Montserrat Light', Arial, sans-serif"
                        fontWeight="300"
                        fontSize="20.5"
                        letterSpacing="6.2"
                    >
                        CONSTRUCTION
                    </text>
                    <text
                        x="250"
                        y="403"
                        fontFamily="'Montserrat Light', Arial, sans-serif"
                        fontWeight="300"
                        fontSize="20.5"
                        letterSpacing="6.1"
                    >
                        INCORPORATED
                    </text>
                </g>
            </svg>
        );
    }

    return <ApplicationMark className={className} {...props} />;
}

export function ApplicationMark({
    className,
    ...props
}: SVGProps<SVGSVGElement>) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 628 531"
            fill="none"
            className={cn('h-full w-full', className)}
            {...props}
        >
            <image
                href="/images/logo-mark.svg"
                x="0"
                y="0"
                width="628"
                height="531"
            />
        </svg>
    );
}
