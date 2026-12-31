import { AlertTriangle, CheckCircle2, Clock3 } from 'lucide-react';
import { FleetSectionHeader } from '@/components/workspace/fleet/fleet-detail-primitives';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
    formatDurationMinutes,
    formatRecordedAt,
    inspectionResultLabel,
} from './fleet-detail-pane-helpers';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetCurrentOperation({
    state,
}: {
    state: FleetDetailPaneState;
}) {
    const {
        asset,
        assetLocation,
        setActiveTab,
        locationReportedAt,
        locationFreshnessLabel,
        latestWorkshopCheck,
        durationBreakdown,
        dutyHistory,
        equipmentUsage,
        recentDutyHistory,
    } = state;

    return (
        <section
            aria-labelledby={`current-operation-${asset.id}`}
            className="space-y-4"
        >
            <FleetSectionHeader
                id={`current-operation-${asset.id}`}
                title="Current operation"
                description="Accepted field activity and inspection context for this asset."
                action={
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft">
                        <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                        {locationReportedAt
                            ? `Last reported ${formatRecordedAt(locationReportedAt)}`
                            : 'No accepted location update'}
                    </span>
                }
            />

            <div className="grid overflow-hidden rounded-xl border border-line @xl:grid-cols-2 @xl:divide-x @xl:divide-line">
                <div className="min-h-24 p-4">
                    <p className="text-xs font-semibold text-ink-soft">
                        Operator
                    </p>
                    {asset.active_operator ? (
                        <div className="mt-2 space-y-2">
                            <p className="text-sm font-semibold text-ink">
                                {asset.active_operator.name}
                            </p>
                            <p className="text-xs text-ink-soft">
                                Shift started{' '}
                                {formatRecordedAt(
                                    asset.active_operator.shift_started_at,
                                )}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
                                <span>
                                    {formatDurationMinutes(
                                        asset.active_operator
                                            .shift_duration_minutes,
                                    )}{' '}
                                    elapsed
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 font-medium',
                                        assetLocation?.sharing_enabled === false
                                            ? 'text-warning-strong'
                                            : assetLocation?.freshness_status ===
                                                'fresh'
                                              ? 'text-success-strong'
                                              : 'text-ink-soft',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'h-1.5 w-1.5 rounded-full',
                                            assetLocation?.sharing_enabled ===
                                                false
                                                ? 'bg-warning-strong'
                                                : assetLocation?.freshness_status ===
                                                    'fresh'
                                                  ? 'bg-success-strong'
                                                  : 'bg-ink-soft/50',
                                        )}
                                        aria-hidden="true"
                                    />
                                    {assetLocation?.sharing_enabled === false
                                        ? 'Location sharing paused'
                                        : locationReportedAt
                                          ? `${locationFreshnessLabel ?? 'Location reported'} · ${formatRecordedAt(locationReportedAt)}`
                                          : 'Location unavailable'}
                                </span>
                            </div>
                            {asset.open_unit_link && (
                                <p className="border-t border-line pt-2 text-xs text-ink-soft">
                                    Open unit link:{' '}
                                    <span className="font-medium text-ink">
                                        {asset.open_unit_link.operator_name ??
                                            `Operator #${asset.open_unit_link.user_id}`}
                                    </span>{' '}
                                    · Linked{' '}
                                    {formatRecordedAt(
                                        asset.open_unit_link.linked_at,
                                    )}
                                    {asset.open_unit_link.dispatch_job_id !==
                                    null
                                        ? ` · Dispatch #${asset.open_unit_link.dispatch_job_id}`
                                        : ''}
                                </p>
                            )}
                        </div>
                    ) : asset.open_unit_link ? (
                        <div className="mt-2 space-y-1.5">
                            <p className="text-sm font-semibold text-ink">
                                {asset.open_unit_link.operator_name ??
                                    `Operator #${asset.open_unit_link.user_id}`}
                            </p>
                            <p className="text-xs text-ink-soft">
                                Unit link open · Linked{' '}
                                {formatRecordedAt(
                                    asset.open_unit_link.linked_at,
                                )}
                                {asset.open_unit_link.dispatch_job_id !== null
                                    ? ` · Dispatch #${asset.open_unit_link.dispatch_job_id}`
                                    : ''}
                            </p>
                            <p className="text-xs text-warning-strong">
                                No active shift running on this unit link.
                                Release the link from the toolbar if the
                                operator has left the unit.
                            </p>
                        </div>
                    ) : (
                        <div className="mt-2 space-y-1">
                            <p className="text-sm font-medium text-ink">
                                No active operator
                            </p>
                            <p className="text-xs leading-5 text-ink-soft">
                                Assignment and field duty are separate records.
                            </p>
                        </div>
                    )}
                </div>

                <div className="min-h-24 border-t border-line p-4 @xl:border-t-0">
                    <p className="text-xs font-semibold text-ink-soft">Duty</p>
                    {asset.hos ? (
                        <div className="mt-2 space-y-2">
                            <HosDutyBadge hos={asset.hos} />
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-soft">
                                <span>
                                    Status since{' '}
                                    {formatRecordedAt(
                                        asset.hos.current_duty_started_at,
                                    )}
                                </span>
                                <span>
                                    Accepted{' '}
                                    {formatRecordedAt(
                                        asset.hos.last_accepted_duty_at,
                                    )}
                                </span>
                            </div>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-line pt-2 text-xs">
                                <span>
                                    Shift elapsed{' '}
                                    <strong className="font-semibold text-ink">
                                        {formatDurationMinutes(
                                            asset.hos.shift_elapsed_minutes,
                                        )}
                                    </strong>
                                </span>
                                <span>
                                    Limit counter · operating + driving{' '}
                                    <strong className="font-semibold text-ink">
                                        {asset.hos.limit_counter_minutes ===
                                            null ||
                                        asset.hos.limit_counter_minutes ===
                                            undefined
                                            ? 'Unavailable'
                                            : formatDurationMinutes(
                                                  asset.hos
                                                      .limit_counter_minutes,
                                              )}
                                    </strong>
                                </span>
                            </div>
                        </div>
                    ) : (
                        <div className="mt-2 space-y-1">
                            <p className="text-sm font-medium text-ink">
                                No active duty
                            </p>
                            <p className="text-xs leading-5 text-ink-soft">
                                Hours unavailable until a server-accepted shift
                                begins.
                            </p>
                        </div>
                    )}
                </div>
            </div>

            {asset.hos && (
                <figure className="space-y-1.5">
                    <figcaption className="text-xs text-ink-soft">
                        This operator&apos;s current shift, not the unit&apos;s
                        week
                    </figcaption>
                    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-xs @xl:grid-cols-4">
                        {durationBreakdown.map(([label, minutes]) => (
                            <div key={label} className="bg-surface px-4 py-3">
                                <p className="text-ink-soft">{label}</p>
                                <p className="mt-1 text-sm font-semibold text-ink tabular-nums">
                                    {formatDurationMinutes(minutes)}
                                </p>
                            </div>
                        ))}
                    </div>
                </figure>
            )}

            {asset.hos && (
                <div className="grid gap-4 border-b border-line pb-6 @2xl:grid-cols-[minmax(0,1.25fr)_minmax(16rem,0.75fr)]">
                    <section
                        aria-labelledby={`duty-history-heading-${asset.id}`}
                        className="min-w-0"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h4
                                    id={`duty-history-heading-${asset.id}`}
                                    className="text-xs font-semibold text-ink-soft"
                                >
                                    Duty history
                                </h4>
                                <p className="mt-1 text-xs leading-5 text-ink-soft">
                                    Server-accepted transitions only.
                                </p>
                            </div>
                            {dutyHistory.length > 6 && (
                                <span className="text-xs text-ink-soft">
                                    Showing latest 6
                                </span>
                            )}
                        </div>
                        {recentDutyHistory.length > 0 ? (
                            <ol className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line">
                                {recentDutyHistory.map((log) => (
                                    <li
                                        key={log.id}
                                        className="space-y-1.5 bg-surface-subtle/40 px-3 py-3 text-xs"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                            <span className="font-semibold text-ink">
                                                {log.previous_duty_status_label
                                                    ? `${log.previous_duty_status_label} → `
                                                    : ''}
                                                {log.new_duty_status_label ??
                                                    humanize(
                                                        log.new_duty_status,
                                                    )}
                                            </span>
                                            <span className="text-ink-soft tabular-nums">
                                                {formatDurationMinutes(
                                                    log.duration_minutes,
                                                )}
                                            </span>
                                        </div>
                                        <p className="text-ink-soft">
                                            Occurred{' '}
                                            {formatRecordedAt(log.occurred_at)}
                                            {' · Server accepted '}
                                            {formatRecordedAt(log.accepted_at)}
                                        </p>
                                        <p className="flex flex-wrap gap-x-3 gap-y-1 text-ink-soft">
                                            <span>
                                                Equipment:{' '}
                                                {log.equipment_code ??
                                                    'Not linked'}
                                            </span>
                                            <span>
                                                {log.location_label ??
                                                    (log.location_freshness ===
                                                    'last_known'
                                                        ? 'Last known location'
                                                        : log.location_freshness ===
                                                            'unavailable'
                                                          ? 'Location unavailable'
                                                          : 'GPS position')}
                                            </span>
                                        </p>
                                        {log.location_observed_at && (
                                            <p className="text-ink-soft">
                                                Location observed{' '}
                                                {formatRecordedAt(
                                                    log.location_observed_at,
                                                )}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        ) : (
                            <p className="mt-3 rounded-lg border border-line bg-surface-subtle/40 px-3 py-3 text-xs leading-5 text-ink-soft">
                                No accepted duty transitions are available for
                                this operation.
                            </p>
                        )}
                    </section>

                    <section
                        aria-labelledby={`equipment-usage-heading-${asset.id}`}
                        className="min-w-0 border-t border-line pt-4 @2xl:border-t-0 @2xl:border-l @2xl:pt-0 @2xl:pl-4"
                    >
                        <h4
                            id={`equipment-usage-heading-${asset.id}`}
                            className="text-xs font-semibold text-ink-soft"
                        >
                            Equipment time
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-ink-soft">
                            Kept separate from operator HOS and the official
                            meter.
                        </p>
                        <p className="mt-3 text-sm font-semibold text-ink tabular-nums">
                            Estimated usage:{' '}
                            {equipmentUsage?.policy_applied &&
                            equipmentUsage.estimated_minutes !== null &&
                            equipmentUsage.estimated_minutes !== undefined
                                ? formatDurationMinutes(
                                      equipmentUsage.estimated_minutes,
                                  )
                                : 'No usage policy configured'}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-ink-soft">
                            {equipmentUsage?.source ??
                                'Accepted linked intervals only'}
                        </p>
                        {equipmentUsage && (
                            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-ink-soft">
                                <span>
                                    Operating{' '}
                                    <strong className="font-semibold text-ink">
                                        {formatDurationMinutes(
                                            equipmentUsage.operating_minutes,
                                        )}
                                    </strong>
                                </span>
                                <span>
                                    Driving{' '}
                                    <strong className="font-semibold text-ink">
                                        {formatDurationMinutes(
                                            equipmentUsage.driving_minutes,
                                        )}
                                    </strong>
                                </span>
                                <span>
                                    Standby{' '}
                                    <strong className="font-semibold text-ink">
                                        {formatDurationMinutes(
                                            equipmentUsage.standby_minutes,
                                        )}
                                    </strong>
                                </span>
                                <span>
                                    Break{' '}
                                    <strong className="font-semibold text-ink">
                                        {formatDurationMinutes(
                                            equipmentUsage.break_minutes,
                                        )}
                                    </strong>
                                </span>
                            </div>
                        )}
                    </section>
                </div>
            )}

            <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink-soft">
                        Latest inspections
                    </p>
                    <button
                        type="button"
                        className="inline-flex min-h-7 items-center rounded-xs text-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                        onClick={() => setActiveTab('inspections')}
                        aria-controls={`asset-tabpanel-inspections-${asset.id}`}
                    >
                        View inspections →
                    </button>
                </div>
                <div className="grid gap-3 @lg:grid-cols-2">
                    <div className="rounded-xl border border-line bg-surface-subtle/40 p-4">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-ink-soft">
                                Field DVIR
                            </p>
                            <button
                                type="button"
                                className="inline-flex min-h-7 items-center rounded-xs text-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                onClick={() => setActiveTab('dvir')}
                            >
                                View DVIR →
                            </button>
                        </div>
                        {asset.latest_dvir ? (
                            <>
                                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
                                    {asset.latest_dvir.status === 'passed' ? (
                                        <CheckCircle2
                                            className="h-3.5 w-3.5 text-success-strong"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <AlertTriangle
                                            className="h-3.5 w-3.5 text-warning-strong"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {inspectionResultLabel(
                                        asset.latest_dvir.status,
                                    )}
                                </p>
                                <p className="mt-1 text-xs text-ink-soft">
                                    Completed{' '}
                                    {formatRecordedAt(
                                        asset.latest_dvir.completed_at,
                                    )}
                                </p>
                            </>
                        ) : (
                            <p className="mt-1 text-sm font-medium text-ink">
                                No submission received
                            </p>
                        )}
                    </div>
                    <div className="rounded-xl border border-line bg-surface-subtle/40 p-4">
                        <p className="text-xs font-semibold text-ink-soft">
                            Workshop check
                        </p>
                        {latestWorkshopCheck ? (
                            <>
                                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
                                    {latestWorkshopCheck.result === 'passed' ? (
                                        <CheckCircle2
                                            className="h-3.5 w-3.5 text-success-strong"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <AlertTriangle
                                            className="h-3.5 w-3.5 text-warning-strong"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {inspectionResultLabel(
                                        latestWorkshopCheck.result,
                                    )}
                                </p>
                                <p className="mt-1 text-xs text-ink-soft">
                                    Completed{' '}
                                    {formatRecordedAt(
                                        latestWorkshopCheck.completed_at,
                                    )}
                                </p>
                            </>
                        ) : (
                            <p className="mt-1 text-sm font-medium text-ink">
                                No check recorded
                            </p>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
