import { Route } from 'lucide-react';
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import type {
    AssetTripHistory,
    AssetTripStop,
} from '@/components/workspace/fleet/asset-trip-history';
import {
    businessToday,
    earliestTripDate,
    formatStopDuration,
    tripHistoryUrl,
    TRIP_TIMEZONE,
} from '@/components/workspace/fleet/asset-trip-history';
import {
    FleetEmptyState,
    FleetPill,
    FleetSectionHeader,
} from '@/components/workspace/fleet/fleet-detail-primitives';
import { MapErrorBoundary } from '@/components/workspace/fleet/map-error-boundary';
import type { AssetViewModel } from '@/types/workspace';

const AssetTripHistoryMap = lazy(
    () => import('@/components/workspace/fleet/asset-trip-history-map'),
);

// Matches config('hours_of_service.location_retention_days') on the server.
const TRIP_RETENTION_DAYS = 30;
const TRUNCATED_LIMIT = 1000;

export interface AssetTripHistorySectionProps {
    asset: AssetViewModel;
}

type TripStatus = 'loading' | 'ready' | 'unavailable' | 'error';

type TripResult =
    | { kind: 'ready'; trip: AssetTripHistory }
    | { kind: 'unavailable' }
    | { kind: 'error'; message: string };

interface ErrorBody {
    message?: string;
    errors?: Record<string, string[]>;
}

function isTripBody(body: unknown): body is { data: AssetTripHistory } {
    return (
        typeof body === 'object' &&
        body !== null &&
        'data' in body &&
        typeof (body as { data: unknown }).data === 'object'
    );
}

function errorBodyMessage(body: unknown, status: number): string {
    const errorBody = (body ?? {}) as ErrorBody;
    const dateError = errorBody.errors?.date?.[0];

    if (dateError) {
        return dateError;
    }

    return (
        errorBody.message ??
        `Trip history could not be loaded (HTTP ${status}).`
    );
}

/** Pure request: no state is touched here, so the caller decides what to show. */
async function fetchTripResult(
    assetId: number,
    day: string,
    signal: AbortSignal,
): Promise<TripResult> {
    try {
        const response = await fetch(tripHistoryUrl(assetId, day), {
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
            signal,
        });
        const body: unknown = await response.json().catch(() => null);

        if (response.status === 503) {
            return { kind: 'unavailable' };
        }

        if (!response.ok || !isTripBody(body)) {
            return {
                kind: 'error',
                message: errorBodyMessage(body, response.status),
            };
        }

        return { kind: 'ready', trip: body.data };
    } catch {
        return {
            kind: 'error',
            message: 'Check your connection and try again.',
        };
    }
}

function formatClock(iso: string): string {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: TRIP_TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).format(new Date(iso));
}

function formatDistanceKm(metres: number): string {
    return `${(metres / 1000).toFixed(1)} km`;
}

export function AssetTripHistorySection({
    asset,
}: AssetTripHistorySectionProps) {
    const [today] = useState(() => businessToday());
    const [date, setDate] = useState(today);
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState<TripStatus>('loading');
    const [trip, setTrip] = useState<AssetTripHistory | null>(null);
    const [errorMessage, setErrorMessage] = useState('');

    useEffect(() => {
        const controller = new AbortController();

        void fetchTripResult(asset.id, date, controller.signal).then(
            (result) => {
                if (controller.signal.aborted) {
                    return;
                }

                if (result.kind === 'ready') {
                    setTrip(result.trip);
                    setStatus('ready');

                    return;
                }

                if (result.kind === 'unavailable') {
                    setStatus('unavailable');

                    return;
                }

                setErrorMessage(result.message);
                setStatus('error');
            },
        );

        return () => controller.abort();
    }, [asset.id, date, attempt]);

    const earliest = earliestTripDate(today, TRIP_RETENTION_DAYS);

    return (
        <section
            aria-labelledby={`trip-history-heading-${asset.id}`}
            className="space-y-4"
        >
            <FleetSectionHeader
                id={`trip-history-heading-${asset.id}`}
                title="Trip history"
                description="The route, stops and distance for one day of this asset's shared positions."
                action={
                    <div className="flex flex-col gap-1">
                        <label
                            htmlFor={`trip-date-${asset.id}`}
                            className="text-xs font-semibold text-ink-soft"
                        >
                            Day
                        </label>
                        <input
                            id={`trip-date-${asset.id}`}
                            type="date"
                            min={earliest}
                            max={today}
                            value={date}
                            onChange={(event) => {
                                if (event.target.value) {
                                    setStatus('loading');
                                    setDate(event.target.value);
                                }
                            }}
                            className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-brand-strong lg:min-h-9"
                        />
                    </div>
                }
            />
            <p className="text-xs leading-5 text-ink-soft">
                {`Positions are kept for ${TRIP_RETENTION_DAYS} days. Times are Philippine time.`}
            </p>

            <TripBody
                asset={asset}
                date={date}
                status={status}
                trip={trip}
                errorMessage={errorMessage}
                onRetry={() => {
                    setStatus('loading');
                    setAttempt((count) => count + 1);
                }}
            />
        </section>
    );
}

function TripBody({
    asset,
    date,
    status,
    trip,
    errorMessage,
    onRetry,
}: {
    asset: AssetViewModel;
    date: string;
    status: TripStatus;
    trip: AssetTripHistory | null;
    errorMessage: string;
    onRetry: () => void;
}) {
    if (status === 'loading') {
        return (
            <p
                role="status"
                aria-live="polite"
                className="text-sm text-ink-soft"
            >
                Loading trip history…
            </p>
        );
    }

    if (status === 'unavailable') {
        return (
            <InlineNotice
                tone="warning"
                title="Trip history is unavailable right now"
                action={<RetryButton onRetry={onRetry} />}
            >
                The tracking service is not responding. Try again in a few
                minutes.
            </InlineNotice>
        );
    }

    if (status === 'error' || trip === null) {
        return (
            <InlineNotice
                tone="warning"
                title="Trip history could not be loaded"
                action={<RetryButton onRetry={onRetry} />}
            >
                {errorMessage || 'Try again in a moment.'}
            </InlineNotice>
        );
    }

    if (trip.point_count === 0) {
        return (
            <FleetEmptyState
                icon={Route}
                title="No trip recorded for this day"
                description={`This asset sent no shared positions on ${date}. Positions are only recorded while an operator's phone is linked to the unit and sharing location.`}
            />
        );
    }

    return <TripDetails asset={asset} trip={trip} />;
}

function RetryButton({ onRetry }: { onRetry: () => void }) {
    return (
        <Button variant="secondary" size="sm" onClick={onRetry}>
            Try again
        </Button>
    );
}

function TripDetails({
    asset,
    trip,
}: {
    asset: AssetViewModel;
    trip: AssetTripHistory;
}) {
    const stopCount = trip.stops.length;

    return (
        <div className="space-y-4">
            {trip.truncated && (
                <InlineNotice
                    tone="info"
                    title={`Showing the first ${TRUNCATED_LIMIT.toLocaleString('en-US')} positions recorded on this day.`}
                >
                    The route may not show every position for a busy day.
                </InlineNotice>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
                <FleetPill tone="brand" icon={Route}>
                    {stopCount} {stopCount === 1 ? 'stop' : 'stops'}
                </FleetPill>
                <FleetPill tone="neutral">
                    {formatDistanceKm(trip.distance_metres)}
                </FleetPill>
                {trip.start && (
                    <FleetPill tone="neutral">
                        Start {formatClock(trip.start.captured_at)}
                    </FleetPill>
                )}
                {trip.end && (
                    <FleetPill tone="neutral">
                        Last {formatClock(trip.end.captured_at)}
                    </FleetPill>
                )}
            </div>

            <Suspense fallback={<TripMapFallback />}>
                <MapErrorBoundary
                    compact
                    fallbackTitle="Route map unavailable"
                    fallbackMessage="The route map could not be shown. The stop list below is still accurate."
                >
                    <div className="h-72 overflow-hidden rounded-xl border border-line md:h-96">
                        <AssetTripHistoryMap
                            trip={trip}
                            assetLabel={asset.code}
                        />
                    </div>
                </MapErrorBoundary>
            </Suspense>

            <TripStopList trip={trip} />
        </div>
    );
}

function TripMapFallback() {
    return (
        <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="flex h-72 items-center justify-center rounded-xl border border-line bg-surface-subtle p-6 text-center md:h-96"
        >
            <p className="text-sm text-ink-soft">Loading route map…</p>
        </div>
    );
}

function StopRow({ stop }: { stop: AssetTripStop }) {
    return (
        <>
            <span className="font-semibold text-ink tabular-nums">
                {formatClock(stop.arrived_at)}–{formatClock(stop.departed_at)}
            </span>
            <span className="text-ink-soft">
                {formatStopDuration(stop.duration_seconds)} stopped
            </span>
        </>
    );
}

function TripStopList({ trip }: { trip: AssetTripHistory }) {
    const first = trip.start;
    const last = trip.end;

    return (
        <ol
            aria-label="Stops"
            className="divide-y divide-line overflow-hidden rounded-xl border border-line text-sm"
        >
            {first && (
                <li className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="font-semibold text-ink">Start</span>
                    <span className="text-ink-soft tabular-nums">
                        {formatClock(first.captured_at)}
                    </span>
                </li>
            )}
            {trip.stops.map((stop) => (
                <li
                    key={stop.arrived_at}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3"
                >
                    <span className="text-ink">Stop</span>
                    <span className="flex flex-col items-end text-right text-xs sm:flex-row sm:items-center sm:gap-3 sm:text-sm">
                        <StopRow stop={stop} />
                    </span>
                </li>
            ))}
            {last && trip.point_count > 1 && (
                <li className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="font-semibold text-ink">End</span>
                    <span className="text-ink-soft tabular-nums">
                        {formatClock(last.captured_at)}
                    </span>
                </li>
            )}
        </ol>
    );
}
