import { AlertTriangle, CheckCircle2, Circle, CircleDot } from 'lucide-react';
import React from 'react';
import { MapLibreMap, useMapLibre } from '@/components/maplibre/maplibre-map';
import { Button, Panel } from '@/components/ui';
import { formatDateTime, formatWhen } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { usePreciseLocation } from '@/services/reverse-geocoder';
import type {
    DispatchDetailPageProps,
    DispatchExecutionDelayViewModel,
} from '@/types/workspace';
import { ageLabel, progressSteps } from './execution-next-step';
import type { ProgressStep } from './execution-next-step';

type Execution = NonNullable<DispatchDetailPageProps['execution']>;
type Delay = DispatchExecutionDelayViewModel;

export function RecordedProgress({
    job,
    execution,
}: {
    job: DispatchDetailPageProps['job'];
    execution: Execution;
}) {
    return (
        <Panel id="recorded-progress" className="scroll-mt-24 overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 font-semibold sm:px-5">
                Progress
            </h2>
            <ol className="px-4 py-3 sm:px-5" aria-label="Field progress">
                {progressSteps(job, execution).map((step) => (
                    <li
                        key={step.value}
                        aria-current={
                            step.state === 'current' ? 'step' : undefined
                        }
                        className="flex items-start gap-3 py-1.5"
                    >
                        <ProgressIcon state={step.state} />
                        <p className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 text-sm">
                            <span
                                className={cn(
                                    step.state === 'current'
                                        ? 'font-semibold text-ink'
                                        : step.state === 'reached'
                                          ? 'text-ink'
                                          : 'text-ink-soft',
                                )}
                            >
                                {step.label}
                            </span>
                            <span className="text-xs text-ink-soft tabular-nums">
                                {step.state === 'ahead'
                                    ? 'Not yet'
                                    : step.recordedAt
                                      ? formatWhen(step.recordedAt)
                                      : 'Time not recorded'}
                            </span>
                        </p>
                    </li>
                ))}
            </ol>
        </Panel>
    );
}

function ProgressIcon({ state }: { state: ProgressStep['state'] }) {
    const className = 'mt-0.5 size-4 shrink-0';

    switch (state) {
        case 'reached':
            return (
                <CheckCircle2
                    className={cn(className, 'text-success-strong')}
                    aria-hidden="true"
                />
            );
        case 'current':
            return (
                <CircleDot
                    className={cn(className, 'text-info')}
                    aria-hidden="true"
                />
            );
        default:
            return (
                <Circle
                    className={cn(className, 'text-ink-soft')}
                    aria-hidden="true"
                />
            );
    }
}

export function SiteEvidence({
    execution,
    onSetPin,
}: {
    execution: Execution;
    onSetPin?: () => void;
}) {
    const { site } = execution;
    const location = site.latest_location;
    const siteNotes = site.notes?.trim();
    const plannedLocationName = usePreciseLocation(
        site.planned_coordinates
            ? {
                  ...site.planned_coordinates,
                  job: { site: site.name },
              }
            : { job: { site: site.name } },
    );
    const sharedLocationName = usePreciseLocation(
        location
            ? {
                  latitude: location.latitude,
                  longitude: location.longitude,
                  job: { site: site.name },
                  asset: location.asset,
              }
            : null,
    );
    const markerPositions = React.useMemo(
        () => [
            ...(site.planned_coordinates
                ? [
                      [
                          site.planned_coordinates.longitude,
                          site.planned_coordinates.latitude,
                      ] as [number, number],
                  ]
                : []),
            ...(location
                ? [[location.longitude, location.latitude] as [number, number]]
                : []),
        ],
        [location, site.planned_coordinates],
    );
    const mapCenter = location
        ? ([location.longitude, location.latitude] as [number, number])
        : site.planned_coordinates
          ? ([
                site.planned_coordinates.longitude,
                site.planned_coordinates.latitude,
            ] as [number, number])
          : null;

    return (
        <Panel id="site-evidence" className="scroll-mt-24 overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 font-semibold sm:px-5">
                Site and location
            </h2>
            <div className="space-y-4 px-4 py-4 sm:px-5">
                {mapCenter && (
                    <div className="overflow-hidden rounded-lg border border-line bg-surface-subtle">
                        <MapLibreMap
                            center={mapCenter}
                            zoom={14}
                            ariaLabel="Recorded dispatch site and authorized shared location map"
                            className="h-56"
                        >
                            <SiteEvidenceViewport positions={markerPositions} />
                            {site.planned_coordinates && (
                                <SiteEvidenceMarker
                                    position={[
                                        site.planned_coordinates.longitude,
                                        site.planned_coordinates.latitude,
                                    ]}
                                    color="#64748b"
                                    label="Planned site"
                                />
                            )}
                            {location && (
                                <SiteEvidenceMarker
                                    position={[
                                        location.longitude,
                                        location.latitude,
                                    ]}
                                    color="#806000"
                                    label="Latest shared location"
                                />
                            )}
                        </MapLibreMap>
                        <p className="border-t border-line px-3 py-2 text-xs text-ink-soft">
                            {location && site.planned_coordinates
                                ? 'Map shows the planned site and latest authorized shared location.'
                                : site.planned_coordinates
                                  ? 'Map shows the planned site coordinates.'
                                  : 'Map shows the latest authorized shared location.'}
                        </p>
                    </div>
                )}
                <div>
                    <h3 className="text-xs font-semibold text-ink-soft">
                        Planned site
                    </h3>
                    <p
                        data-testid="planned-location-name"
                        className="mt-1 text-sm font-medium text-ink"
                    >
                        {plannedLocationName}
                    </p>
                    {siteNotes && (
                        <p className="mt-1 text-sm leading-6 break-words whitespace-pre-line text-ink-soft">
                            {siteNotes}
                        </p>
                    )}
                    {!site.planned_coordinates && (
                        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-ink-soft">
                                Site pin not set
                            </p>
                            {onSetPin && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="md"
                                    onClick={onSetPin}
                                >
                                    Set site pin
                                </Button>
                            )}
                        </div>
                    )}
                </div>
                <div className="border-t border-line pt-4">
                    <h3 className="text-xs font-semibold text-ink-soft">
                        Shared location
                    </h3>
                    {location ? (
                        <div className="mt-2 space-y-1 text-sm">
                            <p className="font-medium text-ink">
                                {sharedLocationName}
                            </p>
                            <p className="text-xs text-ink-soft">
                                Source:{' '}
                                {location.asset?.code ??
                                    location.user?.name ??
                                    location.source}
                            </p>
                            {location.accuracy_metres !== null && (
                                <p className="text-xs text-ink-soft">
                                    Accuracy recorded: ±
                                    {location.accuracy_metres.toFixed(0)} m
                                </p>
                            )}
                            <p className="text-xs text-ink-soft">
                                Captured on device:{' '}
                                {formatDateTime(
                                    location.captured_at,
                                    'Not recorded',
                                )}
                            </p>
                            <p className="text-xs text-ink-soft">
                                Received by operations:{' '}
                                {formatDateTime(
                                    location.received_at,
                                    'Not recorded',
                                )}
                            </p>
                        </div>
                    ) : (
                        <p className="mt-1 text-sm leading-6 text-ink-soft">
                            No shared location is available to you for this
                            dispatch.
                        </p>
                    )}
                </div>
            </div>
        </Panel>
    );
}

function SiteEvidenceViewport({
    positions,
}: {
    positions: [number, number][];
}) {
    const { map, maplibregl, prefersReducedMotion } = useMapLibre();

    React.useEffect(() => {
        if (positions.length < 2) {
            return;
        }

        const bounds = new maplibregl.LngLatBounds(positions[0], positions[0]);

        positions.slice(1).forEach((position) => bounds.extend(position));
        map.fitBounds(bounds, {
            padding: 48,
            maxZoom: 14,
            duration: prefersReducedMotion ? 0 : 350,
        });
    }, [map, maplibregl, positions, prefersReducedMotion]);

    return null;
}

function DelayDetails({ delay }: { delay: Delay }) {
    const age = ageLabel(delay.reported_at);

    return (
        <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold text-ink">
                    {delay.reason_label}
                </span>
                <span className="inline-flex items-center rounded-md bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong dark:bg-warning/15 dark:text-warning-on-dark">
                    {delay.context.label}
                </span>
                {delay.estimated_minutes !== null && (
                    <span className="text-xs font-medium text-warning-strong dark:text-warning-on-dark">
                        About {delay.estimated_minutes} min
                    </span>
                )}
            </div>
            {delay.notes && (
                <p className="mt-1 text-sm leading-6 break-words whitespace-pre-line text-ink-soft">
                    {delay.notes}
                </p>
            )}
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-soft">
                <span>
                    Reported {formatWhen(delay.reported_at)}
                    {age ? ` (${age})` : ''}
                    {delay.reporter ? ` by ${delay.reporter.name}` : ''}
                </span>
                {delay.created_at && delay.created_at !== delay.reported_at && (
                    <span>Received {formatWhen(delay.created_at)}</span>
                )}
                {delay.asset && (
                    <span>
                        {delay.asset.code} · {delay.asset.name}
                    </span>
                )}
            </p>
        </div>
    );
}

/** Newest first. While the job runs, the newest report is the current delay. */
export function ReportedDelays({
    delays,
    running,
}: {
    delays: Delay[];
    running: boolean;
}) {
    if (delays.length === 0) {
        return null;
    }

    const shown = running ? delays.slice(0, 1) : delays;
    const earlier = running ? delays.slice(1) : [];

    return (
        <Panel
            id="reported-delays"
            className="scroll-mt-24 overflow-hidden border-warning/40 bg-warning-soft/20 dark:border-warning/30 dark:bg-warning/10"
        >
            <div className="px-4 py-3 sm:px-5">
                <h2 className="flex items-center gap-2 font-semibold text-ink">
                    <AlertTriangle
                        className="size-4 shrink-0 text-warning-strong dark:text-warning-on-dark"
                        aria-hidden="true"
                    />
                    {running
                        ? 'Current delay'
                        : `Reported delays (${delays.length})`}
                </h2>
                <ul className="mt-1.5 space-y-3" aria-label="Reported delays">
                    {shown.map((delay) => (
                        <li key={delay.id}>
                            <DelayDetails delay={delay} />
                        </li>
                    ))}
                </ul>
                {earlier.length > 0 && (
                    <details className="mt-2">
                        <summary className="flex min-h-9 w-fit cursor-pointer items-center text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11">
                            {earlier.length} earlier{' '}
                            {earlier.length === 1 ? 'delay' : 'delays'}
                        </summary>
                        <ul
                            className="mt-1 space-y-3"
                            aria-label="Earlier delays"
                        >
                            {earlier.map((delay) => (
                                <li key={delay.id}>
                                    <DelayDetails delay={delay} />
                                </li>
                            ))}
                        </ul>
                    </details>
                )}
            </div>
        </Panel>
    );
}

/** Every record in time order, closed by default: the cards above hold the facts. */
function SiteEvidenceMarker({
    position,
    color,
    label,
}: {
    position: [number, number];
    color: string;
    label: string;
}) {
    const { map, maplibregl } = useMapLibre();

    React.useEffect(() => {
        const element = document.createElement('div');
        element.setAttribute('aria-label', label);
        element.style.width = '16px';
        element.style.height = '16px';
        element.style.borderRadius = '999px';
        element.style.backgroundColor = color;
        element.style.border = '2px solid white';
        element.style.boxShadow = '0 1px 4px rgba(15, 23, 42, 0.35)';

        const marker = new maplibregl.Marker({ element })
            .setLngLat(position)
            .addTo(map);

        return () => {
            marker.remove();
        };
    }, [color, label, map, maplibregl, position]);

    return null;
}

export type RentalConditionValue = 'good' | 'fair' | 'poor' | 'damaged';
