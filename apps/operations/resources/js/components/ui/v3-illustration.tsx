import type { ImgHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export type V3IllustrationTier = 'spot' | 'medium' | 'hero';

export type V3IllustrationName =
    | 'checklist-done'
    | 'export-doc'
    | 'fuel-bowser'
    | 'hourglass'
    | 'server-maintenance'
    | 'shield-lock'
    | 'empty-incoming-tray'
    | 'envelope-code'
    | 'key-reset'
    | 'map-pin-lost'
    | 'hero-signin-crane-site';

export interface V3IllustrationMeta {
    src: string;
    tier: V3IllustrationTier;
    width: number;
    height: number;
}

export const V3_ILLUSTRATIONS: Record<V3IllustrationName, V3IllustrationMeta> =
    {
        'checklist-done': {
            src: '/images/illustrations/checklist-done.svg',
            tier: 'spot',
            width: 96,
            height: 96,
        },
        'export-doc': {
            src: '/images/illustrations/export-doc.svg',
            tier: 'spot',
            width: 96,
            height: 96,
        },
        'fuel-bowser': {
            src: '/images/illustrations/fuel-bowser.svg',
            tier: 'spot',
            width: 96,
            height: 96,
        },
        hourglass: {
            src: '/images/illustrations/hourglass.svg',
            tier: 'spot',
            width: 96,
            height: 96,
        },
        'server-maintenance': {
            src: '/images/illustrations/server-maintenance.svg',
            tier: 'spot',
            width: 96,
            height: 96,
        },
        'shield-lock': {
            src: '/images/illustrations/shield-lock.svg',
            tier: 'spot',
            width: 96,
            height: 96,
        },
        'empty-incoming-tray': {
            src: '/images/illustrations/empty-incoming-tray.svg',
            tier: 'medium',
            width: 200,
            height: 200,
        },
        'envelope-code': {
            src: '/images/illustrations/envelope-code.svg',
            tier: 'medium',
            width: 200,
            height: 200,
        },
        'key-reset': {
            src: '/images/illustrations/key-reset.svg',
            tier: 'medium',
            width: 200,
            height: 200,
        },
        'map-pin-lost': {
            src: '/images/illustrations/map-pin-lost.svg',
            tier: 'medium',
            width: 200,
            height: 200,
        },
        'hero-signin-crane-site': {
            src: '/images/illustrations/hero-signin-crane-site.svg',
            tier: 'hero',
            width: 480,
            height: 360,
        },
    };

export interface V3IllustrationProps
    extends Omit<
        ImgHTMLAttributes<HTMLImageElement>,
        'src' | 'alt' | 'width' | 'height'
    > {
    name: V3IllustrationName;
    width?: number;
    height?: number;
}

/**
 * Renders a finalized decorative v3 SVG illustration with intrinsic dimensions
 * reserved upfront to prevent layout shifts.
 */
export function V3Illustration({
    name,
    width,
    height,
    className,
    decoding = 'async',
    draggable = false,
    ...props
}: V3IllustrationProps) {
    const meta = V3_ILLUSTRATIONS[name];
    const resolvedWidth = width ?? meta.width;
    const resolvedHeight = height ?? meta.height;

    return (
        <img
            src={meta.src}
            alt=""
            aria-hidden="true"
            width={resolvedWidth}
            height={resolvedHeight}
            decoding={decoding}
            draggable={draggable}
            className={cn('pointer-events-none shrink-0 select-none', className)}
            {...props}
        />
    );
}
