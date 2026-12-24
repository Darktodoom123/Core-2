import { router, usePage } from '@inertiajs/react';
import {
    Activity,
    AlertTriangle,
    CalendarDays,
    CheckCircle2,
    Clock3,
    MapPin,
    RefreshCw,
    Route,
} from 'lucide-react';
import React, { useId, useState } from 'react';
import { MapLibreMap, useMapLibre } from '@/components/maplibre/maplibre-map';
import { Button, DataPair, EmptyState, Modal, Panel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDateTime } from '@/lib/formatters';
import { usePreciseLocation } from '@/services/reverse-geocoder';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CompletionRecordPanel } from './completion-record-panel';
import { CurrentAssignments } from './current-assignments';

export function FieldExecutionWorkspace({
    job,
    execution,
    capabilities,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    advicePrefill,
}: {
    job: DispatchDetailPageProps['job'];
    execution: NonNullable<DispatchDetailPageProps['execution']>;
    capabilities: DispatchDetailPageProps['capabilities'];
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    advicePrefill?: DispatchDetailPageProps['advice_prefill'];
}) {
    const [refreshing, setRefreshing] = useState(false);
    const [refreshError, setRefreshError] = useState(false);
    const assignmentCount =
        job.personnel_assignments.length + job.asset_assignments.length;

    const refresh = () => {
        setRefreshing(true);
        setRefreshError(false);
        router.reload({
            only: [
                'job',
                'execution',
                'capabilities',
                'progression',
                'personnel_candidates',
                'asset_candidates',
            ],
            onError: () => setRefreshError(true),
            onFinish: () => setRefreshing(false),
        });
    };

    return (
        <div className="space-y-5">
            <nav
                aria-label="Execution view sections"
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-3 text-sm"
            >
                <a
                    href="#field-execution"
                    className="rounded px-1.5 py-0.5 font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    Execution
                </a>
                {(execution.handoff_evidence ||
                    execution.rental_control ||
                    job.source?.type === 'rental_reservation') && (
                    <a
                        href="#handoff-evidence"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Evidence
                    </a>
                )}
                {execution.completion_record && (
                    <a
                        href="#completion-record"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Completion record
                    </a>
                )}
                {execution.delays && execution.delays.length > 0 && (
                    <a
                        href="#reported-delays"
                        className="rounded px-1.5 py-0.5 font-medium text-warning-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Delays ({execution.delays.length})
                    </a>
                )}
                {execution.activity.length > 0 && (
                    <a
                        href="#execution-activity"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Activity
                    </a>
                )}
                {(assignmentCount > 0 || capabilities.reassign_resources) && (
                    <a
                        href="#assignment-summary"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Resources
                    </a>
                )}
                <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    className="ml-auto"
                    onClick={refresh}
                    disabled={refreshing}
                    aria-busy={refreshing}
                >
                    <RefreshCw
                        className={
                            refreshing ? 'size-3.5 animate-spin' : 'size-3.5'
                        }
                        aria-hidden="true"
                    />
                    {refreshing ? 'Refreshing…' : 'Refresh record'}
                </Button>
            </nav>

            {refreshError && (
                <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
                    role="status"
                >
                    <span>
                        Refresh failed. Showing the last recorded execution
                        snapshot.
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={refresh}
                    >
                        Try again
                    </Button>
                </div>
            )}

            <div
                id="field-execution"
                className="grid scroll-mt-24 gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(19rem,0.85fr)]"
            >
                <div className="min-w-0 space-y-5">
                    <Panel className="overflow-hidden">
                        <div className="border-b border-line px-4 py-4 sm:px-5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h2 className="text-xl font-semibold text-ink">
                                        Execution overview
                                    </h2>
                                    <p className="mt-1 text-sm text-ink-soft">
                                        Recorded dispatch state and field
                                        evidence for {job.client}.
                                    </p>
                                </div>
                                <CanonicalStatusBadge
                                    status={execution.status}
                                />
                            </div>
                        </div>
                        <dl className="grid gap-0 divide-y divide-line px-4 sm:grid-cols-2 sm:divide-x sm:divide-y-0 sm:px-5">
                            <DataPair
                                label="Schedule"
                                value={
                                    <span className="inline-flex items-start gap-2">
                                        <CalendarDays
                                            className="mt-0.5 size-4 shrink-0 text-ink-soft"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {formatDateTime(
                                                job.scheduled_start,
                                            )}{' '}
                                            –{' '}
                                            {formatDateTime(job.scheduled_end)}
                                        </span>
                                    </span>
                                }
                            />
                            <DataPair
                                label="Job record updated"
                                value={formatDateTime(execution.updated_at)}
                            />
                            {['completed', 'cancelled'].includes(
                                job.status.value,
                            ) && (
                                <DataPair
                                    label={
                                        job.status.value === 'completed'
                                            ? 'Completed at'
                                            : 'Cancelled at'
                                    }
                                    value={
                                        job.status.value === 'completed'
                                            ? formatDateTime(
                                                  job.completed_at ?? null,
                                                  'Finish time not recorded',
                                              )
                                            : formatDateTime(
                                                  job.cancelled_at ?? null,
                                                  'Cancellation time not recorded',
                                              )
                                    }
                                />
                            )}
                            {job.status.value === 'cancelled' && (
                                <DataPair
                                    label="Cancellation reason"
                                    value={
                                        job.cancellation_reason ||
                                        'Reason not recorded'
                                    }
                                />
                            )}
                        </dl>
                    </Panel>

                    {execution.handoff_evidence ? (
                        <HandoffEvidencePanel
                            evidence={execution.handoff_evidence}
                            rentalControl={execution.rental_control ?? null}
                        />
                    ) : execution.rental_control ||
                      job.source?.type === 'rental_reservation' ? (
                        <Panel
                            id="handoff-evidence"
                            className="scroll-mt-24 overflow-hidden border-line"
                        >
                            <div className="border-b border-line bg-surface-subtle/40 px-4 py-3 sm:px-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="font-semibold text-ink">
                                        Field Delivery &amp; Handover Evidence
                                    </h2>
                                    <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs text-ink-soft">
                                        Awaiting field submission
                                    </span>
                                </div>
                            </div>
                            <div className="space-y-4 p-4 text-xs text-ink-soft sm:p-5">
                                <div>
                                    <p>
                                        Physical handover and customer sign-off
                                        evidence has not yet been submitted by
                                        the assigned operator.
                                    </p>
                                    <p className="mt-1">
                                        Evidence stored on an offline field
                                        device will synchronize and appear here
                                        automatically once connectivity is
                                        restored.
                                    </p>
                                </div>
                                {execution.rental_control && (
                                    <RentalCommercialControlBox
                                        control={execution.rental_control}
                                        evidence={null}
                                    />
                                )}
                            </div>
                        </Panel>
                    ) : null}

                    {execution.issues.length > 0 && (
                        <Panel className="overflow-hidden">
                            <div className="border-b border-line px-4 py-3 sm:px-5">
                                <div className="flex items-center gap-2">
                                    <AlertTriangle
                                        className="size-4 text-warning-strong"
                                        aria-hidden="true"
                                    />
                                    <h2 className="font-semibold">
                                        Execution issues
                                    </h2>
                                </div>
                                <p className="mt-0.5 text-xs text-ink-soft">
                                    Recorded follow-up items associated with
                                    field evidence.
                                </p>
                            </div>
                            <ul className="divide-y divide-line">
                                {execution.issues.map((issue, index) => (
                                    <li
                                        key={`${issue.kind}-${index}`}
                                        className="px-4 py-3 sm:px-5"
                                    >
                                        <p className="text-sm font-semibold text-ink">
                                            {issue.title}
                                        </p>
                                        <p className="mt-1 text-sm leading-6 text-ink-soft">
                                            {issue.detail}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    )}

                    <RecordedProgress execution={execution} />
                </div>

                <aside className="min-w-0 space-y-5 lg:row-span-2">
                    <ExecutionContext job={job} />
                    <div id="assignment-summary">
                        <CurrentAssignments
                            job={job}
                            capabilities={capabilities}
                            personnelCandidates={personnelCandidates}
                            assetCandidates={assetCandidates}
                            personnelPage={personnelPage}
                            assetPage={assetPage}
                            advicePrefill={advicePrefill}
                        />
                    </div>
                </aside>

                <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2">
                    <CompletionRecordPanel
                        record={execution.completion_record}
                        finished={execution.status.value === 'completed'}
                        canViewReports={capabilities.view_reports ?? true}
                    />
                    <ReportedDelays delays={execution.delays} />
                    <SiteEvidence execution={execution} />
                    <ExecutionActivity activity={execution.activity} />
                </div>
            </div>
        </div>
    );
}

function RecordedProgress({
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

function SiteEvidence({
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

function ReportedDelays({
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

function ExecutionActivity({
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

function ExecutionContext({ job }: { job: DispatchDetailPageProps['job'] }) {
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

type RentalConditionValue = 'good' | 'fair' | 'poor' | 'damaged';

function RentalCommercialControlBox({
    control,
    evidence,
}: {
    control: NonNullable<
        NonNullable<DispatchDetailPageProps['execution']>['rental_control']
    >;
    evidence: NonNullable<
        NonNullable<DispatchDetailPageProps['execution']>['handoff_evidence']
    > | null;
}) {
    const pageErrors = (usePage().props.errors ?? {}) as Record<
        string,
        string | undefined
    >;
    const [actionPending, setActionPending] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [officeActionOpen, setOfficeActionOpen] = useState<
        'checkout' | 'return' | null
    >(null);
    const [condition, setCondition] = useState<RentalConditionValue>('good');
    const [damageNotes, setDamageNotes] = useState('');
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState<string | null>(null);
    const conditionId = useId();
    const conditionErrorId = useId();
    const notesId = useId();
    const cancelReasonId = useId();
    const cancelErrorId = useId();
    const cancelTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);

    const statusError = pageErrors.status ?? null;
    const conditionError =
        pageErrors.condition ?? pageErrors['condition.0'] ?? null;
    const notesError = pageErrors.damage_notes ?? pageErrors.notes ?? null;
    const reasonError = cancelError ?? pageErrors.reason ?? null;
    const bannerError =
        statusError ?? conditionError ?? notesError ?? actionError;

    const submitAuthoritativeAction = (
        action: 'checkout' | 'return',
        payload: {
            condition: string[];
            notes?: string;
            damage_notes?: string;
        },
    ) => {
        setActionPending(true);
        setActionError(null);
        const url =
            action === 'checkout'
                ? `/operations/rental-reservations/${control.reservation_id}/checkout`
                : `/operations/rental-reservations/${control.reservation_id}/return`;

        router.post(url, payload, {
            preserveScroll: true,
            onSuccess: () => {
                setOfficeActionOpen(null);
                setDamageNotes('');
                setCondition('good');
            },
            onError: (errors) => {
                const first =
                    errors.status ??
                    errors.condition ??
                    errors['condition.0'] ??
                    Object.values(errors)[0];
                setActionError(
                    typeof first === 'string' && first.trim() !== ''
                        ? first
                        : `Could not process rental ${action}. Review the rental state and try again.`,
                );
            },
            onFinish: () => setActionPending(false),
        });
    };

    const handleAuthoritativeCheckout = () => {
        submitAuthoritativeAction('checkout', {
            condition: [evidence?.condition_assessment || 'good'],
            notes: evidence?.condition_notes || undefined,
            damage_notes: evidence?.damage_notes || undefined,
        });
    };

    const handleAuthoritativeReturnFromEvidence = () => {
        submitAuthoritativeAction('return', {
            condition: [
                evidence?.damage_noted
                    ? 'damaged'
                    : evidence?.condition_assessment || 'good',
            ],
            notes: evidence?.condition_notes || undefined,
            damage_notes: evidence?.damage_notes || undefined,
        });
    };

    const handleOfficeActionSubmit = (event: React.FormEvent) => {
        event.preventDefault();

        if (!officeActionOpen) {
            return;
        }

        submitAuthoritativeAction(officeActionOpen, {
            condition: [condition],
            damage_notes: damageNotes.trim() || undefined,
        });
    };

    const handleCancelSubmit = (event: React.FormEvent) => {
        event.preventDefault();

        if (actionPending) {
            return;
        }

        const trimmed = cancelReason.trim();

        if (trimmed === '') {
            setCancelError('Enter a reason before cancelling this rental.');
            cancelTextareaRef.current?.focus();

            return;
        }

        setActionPending(true);
        setCancelError(null);
        router.post(
            `/operations/rental-reservations/${control.reservation_id}/cancel`,
            { reason: trimmed },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelOpen(false);
                    setCancelReason('');
                    setCancelError(null);
                },
                onError: (errors) => {
                    const first =
                        errors.reason ??
                        errors.status ??
                        Object.values(errors).find(Boolean);
                    setCancelError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not cancel this rental reservation.',
                    );
                    cancelTextareaRef.current?.focus();
                },
                onFinish: () => setActionPending(false),
            },
        );
    };

    return (
        <div className="space-y-3 rounded-lg border border-line bg-surface-subtle p-3 sm:p-4">
            {bannerError && (
                <div
                    role="alert"
                    aria-live="assertive"
                    className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                >
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span>{bannerError}</span>
                </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-xl text-xs">
                    <p className="font-semibold text-ink">
                        Commercial Order State &amp; Managerial Control
                    </p>
                    <p className="mt-0.5 text-ink-soft">
                        Operator mobile submission marks the dispatch attempt
                        completed. Official commercial status remains{' '}
                        <span className="font-medium text-ink">
                            {control.status_label}
                        </span>{' '}
                        until processed by an authorized operations desk
                        manager.
                    </p>
                </div>

                <div className="flex flex-wrap gap-2">
                    {control.can_checkout && control.has_checkout_evidence && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={actionPending}
                            onClick={handleAuthoritativeCheckout}
                        >
                            {actionPending
                                ? 'Processing…'
                                : 'Process authoritative checkout'}
                        </Button>
                    )}
                    {control.can_checkout && !control.has_checkout_evidence && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={actionPending}
                            aria-expanded={officeActionOpen === 'checkout'}
                            onClick={() => {
                                setActionError(null);
                                setCondition('good');
                                setDamageNotes('');
                                setOfficeActionOpen((current) =>
                                    current === 'checkout' ? null : 'checkout',
                                );
                            }}
                        >
                            {officeActionOpen === 'checkout'
                                ? 'Close office checkout'
                                : 'Record office checkout…'}
                        </Button>
                    )}
                    {control.can_return && control.has_return_evidence && (
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={actionPending}
                            onClick={handleAuthoritativeReturnFromEvidence}
                        >
                            {actionPending
                                ? 'Processing…'
                                : 'Process authoritative return'}
                        </Button>
                    )}
                    {control.can_return && !control.has_return_evidence && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={actionPending}
                            aria-expanded={officeActionOpen === 'return'}
                            onClick={() => {
                                setActionError(null);
                                setCondition('good');
                                setDamageNotes('');
                                setOfficeActionOpen((current) =>
                                    current === 'return' ? null : 'return',
                                );
                            }}
                        >
                            {officeActionOpen === 'return'
                                ? 'Close office return'
                                : 'Record office return…'}
                        </Button>
                    )}
                    {control.can_cancel && (
                        <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={actionPending}
                            onClick={() => {
                                setCancelReason('');
                                setCancelError(null);
                                setCancelOpen(true);
                            }}
                        >
                            Cancel rental…
                        </Button>
                    )}
                </div>
            </div>

            {officeActionOpen && (
                <form
                    onSubmit={handleOfficeActionSubmit}
                    noValidate
                    aria-busy={actionPending}
                    className="space-y-3 border-t border-line pt-3"
                >
                    <p className="text-xs text-ink-soft">
                        {officeActionOpen === 'checkout'
                            ? 'No field checkout inspection has been submitted yet. Record the equipment condition for office checkout.'
                            : "No field return inspection has been submitted yet. Record the equipment's return condition separately from the earlier checkout evidence."}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor={conditionId}
                                className="block text-xs font-semibold text-ink"
                            >
                                {officeActionOpen === 'checkout'
                                    ? 'Checkout condition'
                                    : 'Return condition'}
                            </label>
                            <select
                                id={conditionId}
                                value={condition}
                                onChange={(e) =>
                                    setCondition(
                                        e.target.value as RentalConditionValue,
                                    )
                                }
                                aria-invalid={
                                    conditionError ? 'true' : undefined
                                }
                                aria-describedby={
                                    conditionError
                                        ? conditionErrorId
                                        : undefined
                                }
                                className="mt-1 block h-9 w-full rounded-md border border-border-control bg-surface px-2.5 text-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <option value="good">Good</option>
                                <option value="fair">Fair</option>
                                <option value="poor">Poor</option>
                                <option value="damaged">Damaged</option>
                            </select>
                            {conditionError && (
                                <p
                                    id={conditionErrorId}
                                    role="alert"
                                    className="mt-1 text-xs font-medium text-danger"
                                >
                                    {conditionError}
                                </p>
                            )}
                        </div>
                        <div>
                            <label
                                htmlFor={notesId}
                                className="block text-xs font-semibold text-ink"
                            >
                                {officeActionOpen === 'checkout'
                                    ? 'Checkout / damage notes (optional)'
                                    : 'Return / damage notes (optional)'}
                            </label>
                            <textarea
                                id={notesId}
                                rows={2}
                                value={damageNotes}
                                onChange={(e) => setDamageNotes(e.target.value)}
                                placeholder={
                                    officeActionOpen === 'checkout'
                                        ? 'Record checkout inspection findings or notes…'
                                        : 'Record return inspection findings or new damage…'
                                }
                                className="mt-1 block w-full rounded-md border border-border-control bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={actionPending}
                        >
                            {actionPending
                                ? 'Processing…'
                                : officeActionOpen === 'checkout'
                                  ? 'Confirm office checkout'
                                  : 'Confirm office return'}
                        </Button>
                        <Button
                            type="button"
                            variant="quiet"
                            size="sm"
                            disabled={actionPending}
                            onClick={() => setOfficeActionOpen(null)}
                        >
                            Cancel
                        </Button>
                    </div>
                </form>
            )}

            <Modal
                open={cancelOpen}
                onClose={() => {
                    if (!actionPending) {
                        setCancelOpen(false);
                    }
                }}
                title={`Cancel rental ${control.reference}?`}
                description="Cancels this rental reservation and records your reason in the audit trail."
                size="sm"
                closeOnBackdrop={!actionPending}
                closeOnEscape={!actionPending}
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={actionPending}
                            onClick={() => setCancelOpen(false)}
                        >
                            Keep rental
                        </Button>
                        <Button
                            type="submit"
                            form={`cancel-rental-form-${control.reservation_id}`}
                            variant="danger"
                            disabled={actionPending}
                        >
                            {actionPending ? 'Cancelling…' : 'Cancel rental'}
                        </Button>
                    </div>
                }
            >
                <form
                    id={`cancel-rental-form-${control.reservation_id}`}
                    onSubmit={handleCancelSubmit}
                    noValidate
                    className="space-y-2"
                >
                    <label
                        htmlFor={cancelReasonId}
                        className="block text-xs font-semibold text-ink"
                    >
                        Cancellation reason (required)
                    </label>
                    <textarea
                        ref={cancelTextareaRef}
                        id={cancelReasonId}
                        name="reason"
                        rows={3}
                        required
                        maxLength={2000}
                        value={cancelReason}
                        aria-invalid={reasonError ? 'true' : undefined}
                        aria-describedby={
                            reasonError ? cancelErrorId : undefined
                        }
                        onChange={(e) => {
                            setCancelReason(e.target.value);

                            if (cancelError) {
                                setCancelError(null);
                            }
                        }}
                        placeholder="State why this rental reservation is being cancelled…"
                        className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    />
                    {reasonError && (
                        <p
                            id={cancelErrorId}
                            role="alert"
                            className="text-xs font-medium text-danger"
                        >
                            {reasonError}
                        </p>
                    )}
                </form>
            </Modal>
        </div>
    );
}

function HandoffEvidencePanel({
    evidence,
    rentalControl,
}: {
    evidence: NonNullable<
        NonNullable<DispatchDetailPageProps['execution']>['handoff_evidence']
    >;
    rentalControl:
        | NonNullable<DispatchDetailPageProps['execution']>['rental_control']
        | null;
}) {
    const resolvedControl = rentalControl ?? {
        reservation_id: evidence.source_id,
        reference: evidence.source_reference,
        fulfillment_mode: 'delivery',
        status: evidence.managerial_status,
        status_label: evidence.managerial_status_label,
        has_checkout_evidence: evidence.handover_type === 'checkout',
        has_return_evidence: evidence.handover_type === 'return',
        can_checkout: Boolean(evidence.can_checkout),
        can_return: Boolean(evidence.can_return),
        can_cancel: Boolean(evidence.can_cancel),
        asset: evidence.asset
            ? { id: 0, code: evidence.asset.code, name: evidence.asset.name }
            : null,
    };

    return (
        <Panel
            id="handoff-evidence"
            className="scroll-mt-24 overflow-hidden border-line"
        >
            <div className="border-b border-line bg-surface-subtle/50 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-success-strong">
                                <CheckCircle2
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                {`Rental Handover Evidence (${evidence.handover_type === 'return' ? 'Return' : 'Checkout'})`}
                            </span>
                            <span className="inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-xs font-medium text-ink-soft">
                                {evidence.source_reference}
                            </span>
                        </div>
                        <h2 className="mt-1 text-lg font-semibold text-ink">
                            Field evidence &amp; customer sign-off
                        </h2>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Submitted by{' '}
                            <span className="font-medium text-ink">
                                {evidence.submitted_by?.name ||
                                    'Assigned operator'}
                            </span>
                            {evidence.submitted_at
                                ? ` · Captured: ${formatDateTime(evidence.submitted_at)}`
                                : ''}
                            {evidence.received_at
                                ? ` · Received: ${formatDateTime(evidence.received_at)}`
                                : ''}
                        </p>
                        {evidence.asset && (
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Assigned Equipment:{' '}
                                <span className="font-medium text-ink">
                                    {evidence.asset.name} ({evidence.asset.code}
                                    )
                                </span>
                            </p>
                        )}
                    </div>
                    <div className="text-right">
                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-soft">
                            Commercial Status:{' '}
                            {evidence.managerial_status_label}
                        </span>
                    </div>
                </div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
                {/* Signee Information */}
                <div className="rounded-lg border border-line bg-surface p-3 sm:p-4">
                    <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                        Customer Acceptance &amp; Sign-off
                    </h3>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        <DataPair
                            label="Received & Signed By"
                            value={`${evidence.signee_name} (${evidence.signee_role})`}
                        />
                        <DataPair
                            label="Digital Signature"
                            value={
                                evidence.signature_url ? (
                                    <div className="mt-1">
                                        <img
                                            src={evidence.signature_url}
                                            alt={`Customer signature by ${evidence.signee_name}`}
                                            className="h-16 max-w-xs rounded border border-line bg-white object-contain p-1 dark:bg-zinc-900"
                                        />
                                    </div>
                                ) : evidence.signature_path ? (
                                    <span className="font-mono text-xs text-ink-soft">
                                        Stored at {evidence.signature_path}
                                    </span>
                                ) : (
                                    <span className="text-xs text-ink-soft">
                                        Captured electronically
                                    </span>
                                )
                            }
                        />
                    </div>
                </div>

                {/* Rental Metrics */}
                <div className="rounded-lg border border-line bg-surface p-3 sm:p-4">
                    <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                        Asset Condition &amp; Telemetry at Handover
                    </h3>
                    <dl className="mt-2 grid gap-3 sm:grid-cols-3">
                        <DataPair
                            label="Hour Meter"
                            value={
                                evidence.hour_meter !== undefined
                                    ? `${evidence.hour_meter} hrs`
                                    : 'Not recorded'
                            }
                        />
                        <DataPair
                            label="Fuel Level"
                            value={
                                evidence.fuel_percent !== undefined
                                    ? `${evidence.fuel_percent}%`
                                    : 'Not recorded'
                            }
                        />
                        <DataPair
                            label="Condition Assessment"
                            value={
                                evidence.condition_assessment ? (
                                    <span className="font-medium text-ink capitalize">
                                        {evidence.condition_assessment}
                                    </span>
                                ) : (
                                    'Standard'
                                )
                            }
                        />
                    </dl>
                    {evidence.condition_notes && (
                        <div className="mt-3 text-xs">
                            <span className="font-semibold text-ink-soft">
                                Condition Notes:{' '}
                            </span>
                            <span className="text-ink">
                                {evidence.condition_notes}
                            </span>
                        </div>
                    )}

                    {evidence.damage_noted && (
                        <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-xs text-warning-strong">
                            <AlertTriangle
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                            />
                            <div>
                                <p className="font-semibold">
                                    Damage Noted During Handover
                                </p>
                                <p className="mt-0.5">
                                    {evidence.damage_notes ||
                                        'No specific damage description provided.'}
                                </p>
                            </div>
                        </div>
                    )}
                </div>

                {/* Photos */}
                {evidence.photos && evidence.photos.length > 0 && (
                    <div className="rounded-lg border border-line bg-surface p-3 sm:p-4">
                        <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                            Inspection &amp; Handover Photos (
                            {evidence.photos.length})
                        </h3>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {evidence.photos.map((photo, index) => (
                                <div
                                    key={index}
                                    className="overflow-hidden rounded-md border border-line"
                                >
                                    {photo.url ? (
                                        <img
                                            src={photo.url}
                                            alt={
                                                photo.label ||
                                                `Photo ${index + 1}`
                                            }
                                            className="h-20 w-24 object-cover"
                                            onError={(e) => {
                                                const img = e.currentTarget;

                                                img.style.display = 'none';
                                                const fallback =
                                                    img.parentElement?.querySelector(
                                                        '.photo-fallback',
                                                    ) as HTMLElement | null;

                                                if (fallback) {
                                                    fallback.style.display =
                                                        'flex';
                                                }
                                            }}
                                        />
                                    ) : null}
                                    <div
                                        className="photo-fallback flex h-20 w-24 items-center justify-center bg-surface-subtle p-1 text-center text-[10px] text-ink-soft"
                                        style={{
                                            display: photo.url
                                                ? 'none'
                                                : 'flex',
                                        }}
                                    >
                                        {photo.label || `Photo ${index + 1}`}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Managerial Authoritative Action Box */}
                <RentalCommercialControlBox
                    control={resolvedControl}
                    evidence={evidence}
                />
            </div>
        </Panel>
    );
}
