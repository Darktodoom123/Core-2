import {
    Activity,
    AlertTriangle,
    CheckCircle2,
    Clock3,
    MapPin,
    Route,
} from 'lucide-react';
import React from 'react';
import { MapLibreMap, useMapLibre } from '@/components/maplibre/maplibre-map';
import { DataPair, EmptyState, Panel } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import { usePreciseLocation } from '@/services/reverse-geocoder';
import type { DispatchDetailPageProps } from '@/types/workspace';

export function RecordedProgress({
    execution,
}: {
    execution: NonNullable<DispatchDetailPageProps['execution']>;
}) {
    return (
        <Panel className="overflow-hidden">
            <div className="border-b border-line px-4 py-3 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <h2 className="font-semibold">Recorded progress</h2>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Milestones appear when a field status update is
                            recorded.
                        </p>
                    </div>
                    <Route
                        className="size-5 text-ink-soft"
                        aria-hidden="true"
                    />
                </div>
            </div>
            {execution.milestones.length === 0 ? (
                <div className="flex items-start gap-3 px-4 py-4 sm:px-5">
                    <Clock3
                        className="mt-0.5 size-4 shrink-0 text-ink-soft"
                        aria-hidden="true"
                    />
                    <p className="text-sm leading-6 text-ink-soft">
                        Current status:{' '}
                        <span className="font-semibold text-ink">
                            {execution.status.label}
                        </span>
                        . No field milestone timestamps are available for this
                        dispatch yet.
                    </p>
                </div>
            ) : (
                <ol
                    className="divide-y divide-line"
                    aria-label="Recorded field milestones"
                >
                    {execution.milestones.map((milestone) => (
                        <li
                            key={milestone.id}
                            className="flex items-start gap-3 px-4 py-3 sm:px-5"
                        >
                            <CheckCircle2
                                className="mt-0.5 size-4 shrink-0 text-success-strong"
                                aria-hidden="true"
                            />
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-ink">
                                    {milestone.status.label}
                                </p>
                                <p className="mt-0.5 text-xs text-ink-soft">
                                    {milestone.recorded_at
                                        ? `Recorded ${formatDateTime(milestone.recorded_at)}`
                                        : 'Recorded time unavailable'}
                                </p>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </Panel>
    );
}

export function SiteEvidence({
    execution,
}: {
    execution: NonNullable<DispatchDetailPageProps['execution']>;
}) {
    const { site } = execution;
    const location = site.latest_location;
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
        <Panel className="overflow-hidden">
            <div className="border-b border-line px-4 py-3 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <h2 className="font-semibold">
                            Site and location evidence
                        </h2>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Planned site details and authorized shared location
                            records.
                        </p>
                    </div>
                    <MapPin
                        className="size-5 text-ink-soft"
                        aria-hidden="true"
                    />
                </div>
            </div>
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
                    <p className="mt-1 font-medium text-ink">{site.name}</p>
                    <p className="mt-1 text-sm leading-6 text-ink-soft">
                        {site.notes?.trim() ||
                            'No additional site instructions were recorded.'}
                    </p>
                    <p
                        data-testid="planned-location-name"
                        className="mt-2 text-sm text-ink-soft"
                    >
                        {plannedLocationName}
                    </p>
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
                                {formatDateTime(location.captured_at)}
                            </p>
                            <p className="text-xs text-ink-soft">
                                Received by operations:{' '}
                                {formatDateTime(location.received_at)}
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

export function ReportedDelays({
    delays,
}: {
    delays?: NonNullable<DispatchDetailPageProps['execution']>['delays'];
}) {
    if (!delays || delays.length === 0) {
        return null;
    }

    return (
        <Panel
            id="reported-delays"
            className="overflow-hidden border-warning/40 bg-warning-soft/20 dark:border-warning/30 dark:bg-warning/10"
        >
            <div className="border-b border-warning/30 px-4 py-3 sm:px-5 dark:border-warning/20">
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <AlertTriangle
                            className="size-5 text-warning-strong dark:text-warning-on-dark"
                            aria-hidden="true"
                        />
                        <div>
                            <h2 className="font-semibold text-ink">
                                Reported Delays ({delays.length})
                            </h2>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Operational delay reports submitted by field
                                personnel.
                            </p>
                        </div>
                    </div>
                </div>
            </div>
            <ul
                className="divide-y divide-warning/20 dark:divide-warning/15"
                aria-label="Reported delays"
            >
                {delays.map((delay) => (
                    <li key={delay.id} className="p-4 sm:px-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span className="inline-flex items-center rounded-md bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning-strong dark:bg-warning/15 dark:text-warning-on-dark">
                                    {delay.context.label}
                                </span>
                                <span className="text-sm font-semibold text-ink">
                                    {delay.reason_label}
                                </span>
                            </div>
                            {delay.estimated_minutes !== null && (
                                <span className="text-xs font-medium text-warning-strong dark:text-warning-on-dark">
                                    +{delay.estimated_minutes}m estimated impact
                                </span>
                            )}
                        </div>
                        {delay.notes && (
                            <p className="mt-2 text-sm leading-6 whitespace-pre-line text-ink-soft">
                                {delay.notes}
                            </p>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
                            {delay.reporter && (
                                <span>
                                    Reported by:{' '}
                                    <strong className="font-medium text-ink">
                                        {delay.reporter.name}
                                    </strong>
                                </span>
                            )}
                            {delay.asset && (
                                <span>
                                    Asset:{' '}
                                    <strong className="font-medium text-ink">
                                        {delay.asset.code}
                                    </strong>{' '}
                                    ({delay.asset.name})
                                </span>
                            )}
                            <span>
                                Reported: {formatDateTime(delay.reported_at)}
                            </span>
                            {delay.created_at &&
                                delay.created_at !== delay.reported_at && (
                                    <span>
                                        Synced:{' '}
                                        {formatDateTime(delay.created_at)}
                                    </span>
                                )}
                        </div>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

export function ExecutionActivity({
    activity,
}: {
    activity: NonNullable<DispatchDetailPageProps['execution']>['activity'];
}) {
    return (
        <Panel id="execution-activity" className="overflow-hidden">
            <div className="border-b border-line px-4 py-3 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <h2 className="font-semibold">
                            Recent recorded activity
                        </h2>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Status, report, delay, and location records
                            available to you.
                        </p>
                    </div>
                    <Activity
                        className="size-5 text-ink-soft"
                        aria-hidden="true"
                    />
                </div>
            </div>
            {activity.length === 0 ? (
                <EmptyState
                    compact
                    icon={Activity}
                    title="No field activity recorded"
                    message="Recorded updates will appear here as they arrive."
                />
            ) : (
                <ol
                    className="divide-y divide-line"
                    aria-label="Recent recorded activity"
                >
                    {activity.map((item) => (
                        <li
                            key={item.id}
                            className="flex items-start gap-3 px-4 py-3 sm:px-5"
                        >
                            {item.kind === 'delay' ? (
                                <AlertTriangle
                                    className="mt-0.5 size-4 shrink-0 text-warning-strong dark:text-warning-on-dark"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Activity
                                    className="mt-0.5 size-4 shrink-0 text-ink-soft"
                                    aria-hidden="true"
                                />
                            )}
                            <div className="min-w-0">
                                <p className="text-sm font-medium text-ink">
                                    {item.title}
                                </p>
                                <p className="mt-0.5 text-sm leading-6 text-ink-soft">
                                    {item.detail}
                                </p>
                                <p className="mt-1 text-xs text-ink-soft">
                                    {formatDateTime(item.recorded_at)}
                                </p>
                            </div>
                        </li>
                    ))}
                </ol>
            )}
        </Panel>
    );
}

export function ExecutionContext({
    job,
}: {
    job: DispatchDetailPageProps['job'];
}) {
    return (
        <Panel className="overflow-hidden">
            <div className="border-b border-line px-4 py-3">
                <h2 className="font-semibold">Execution context</h2>
                <p className="mt-0.5 text-xs text-ink-soft">
                    Resource scope for this dispatch.
                </p>
            </div>
            <dl className="divide-y divide-line px-4">
                <DataPair
                    label="Resources"
                    value={`${job.personnel_assignments.length + job.asset_assignments.length} assigned`}
                />
            </dl>
        </Panel>
    );
}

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
