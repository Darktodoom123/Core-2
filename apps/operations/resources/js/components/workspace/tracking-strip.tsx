import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { WorkspaceTrackingFreshness } from '@/types/workspace';

type TrackingState = Pick<
    WorkspaceTrackingFreshness,
    'service_available' | 'latest_received_at'
>;

export interface TrackingOutageText {
    headline: string;
    detail: string;
    short: string;
}

function clockTime(date: Date): string {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function sinceLabel(timestamp: number, now: number): string {
    const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));

    if (minutes < 1) {
        return 'just now';
    }

    if (minutes < 60) {
        return `${minutes} min ago`;
    }

    return `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`;
}

/**
 * Copy for a tracking outage, from `WorkspaceTrackingFreshness`: positions are
 * withheld (not stale) while the service is unavailable, so say that and when
 * the last position was received.
 */
export function describeTrackingOutage(
    latestReceivedAt: string | null,
    now = Date.now(),
): TrackingOutageText {
    const headline = 'Live tracking is offline.';
    const consequence =
        'Crew and equipment positions are hidden until it reconnects.';
    const received = latestReceivedAt ? new Date(latestReceivedAt) : null;

    if (received === null || Number.isNaN(received.getTime())) {
        return {
            headline,
            detail: `${consequence} No position has been received yet.`,
            short: 'Positions hidden.',
        };
    }

    const time = clockTime(received);

    return {
        headline,
        detail: `${consequence} Last position received ${time} (${sinceLabel(received.getTime(), now)}).`,
        short: `Positions hidden. Last ${time}.`,
    };
}

export function TrackingStrip({
    tracking,
    refreshing,
    onRetry,
    now: fixedNow,
}: {
    tracking: TrackingState | undefined;
    refreshing: boolean;
    onRetry: () => void;
    /** Fixes the clock for tests; otherwise the age updates every 30 seconds. */
    now?: number;
}) {
    const [clock, setClock] = useState(() => Date.now());

    useEffect(() => {
        if (fixedNow !== undefined) {
            return;
        }

        const timer = window.setInterval(() => setClock(Date.now()), 30_000);

        return () => window.clearInterval(timer);
    }, [fixedNow]);

    if (tracking?.service_available !== false) {
        return null;
    }

    const text = describeTrackingOutage(
        tracking.latest_received_at,
        fixedNow ?? clock,
    );

    return (
        <div
            role="status"
            className="flex min-h-9 items-center gap-2.5 border-b border-line bg-warning-soft px-4 py-1 text-[0.8125rem] text-warning-strong md:px-6"
        >
            <WifiOff className="size-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 flex-1 leading-5">
                <span className="font-semibold">{text.headline}</span>{' '}
                <span className="hidden sm:inline">{text.detail}</span>
                <span className="sm:hidden">{text.short}</span>
            </p>
            <button
                type="button"
                onClick={onRetry}
                disabled={refreshing}
                className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-warning-strong transition-colors hover:bg-warning/15 focus-visible:ring-2 focus-visible:ring-warning-strong focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70 lg:min-h-8"
            >
                {refreshing ? 'Retrying…' : 'Retry'}
            </button>
        </div>
    );
}
