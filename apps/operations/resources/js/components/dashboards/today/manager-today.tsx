import { router } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import {
    formatClockTime,
    jobInterval,
    localDayBounds,
    partitionTodayJobs,
    summarizeFleet,
    summarizeSchedule,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { useNow } from '@/components/dashboards/manager/use-now';
import { useTodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { hasCause } from '@/components/workspace/dispatch-desk/dispatch-desk-helpers';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
import { formatDay } from '@/lib/formatters';
import type {
    ApprovalViewModel,
    AssetViewModel,
    EquipmentHosViewModel,
    FuelRequestViewModel,
    GptRecommendationViewModel,
    CrewStandingViewModel,
    HandledTodayItemViewModel,
    LocationUpdateViewModel,
    OperatorCurrentShiftResponseViewModel,
    ScopeRefreshState,
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';
import type { DoNowNavigate } from './do-now-list';
import { ReadinessPanel } from './readiness-panel';
import { TodayAgenda } from './today-agenda';
import { TodayChecking } from './today-checking';
import { AlsoWaiting, HandledToday, TodayHero } from './today-decisions';
import type { DoNowItem } from './today-model';
import {
    assetScope,
    buildManagerDoNow,
    nextFreeCranes,
    operatorIdForHosAsset,
} from './today-model';

const CLOCK_INTERVAL_MS = 15_000;
const DAY_MS = 86_400_000;
const MANAGER_FUEL_SNAPSHOT_LIMIT = 100;
const MANAGER_APPROVAL_SNAPSHOT_LIMIT = 100;
const EMPTY_INCIDENTS: SosIncidentViewModel[] = [];
const EMPTY_RECOMMENDATIONS: GptRecommendationViewModel[] = [];
const EMPTY_HANDLED_TODAY: HandledTodayItemViewModel[] = [];

export interface ManagerTodayProps {
    assets: AssetViewModel[];
    assetsTotal?: number;
    fuelRequests: FuelRequestViewModel[];
    flaggedRefuels?: number;
    locations: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    approvals: ApprovalViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    handledToday?: HandledTodayItemViewModel[];
    crewStanding?: CrewStandingViewModel | null;
    heldUnitTotal?: number;
    capabilities: WorkspaceCapabilities;
    availableSections: WorkspaceSection[];
    workspaceRefresh?: ScopeRefreshState;
    onNavigate: DoNowNavigate;
    onNeedCountChange?: (count: number) => void;
}

/** "Wed 11 Nov, 14:00" */
function heroWhen(job: DoNowItem['job']): string | null {
    const start = job ? jobInterval(job)?.start : null;

    return start ? `${formatDay(start)}, ${formatClockTime(start)}` : null;
}

/**
 * Today for the Operations Manager (Penpot M01): "Do now" on the left, today's
 * agenda and readiness on the right. At desktop size it fits one screen and
 * the two columns scroll on their own.
 */
export function ManagerToday({
    assets,
    assetsTotal,
    fuelRequests,
    flaggedRefuels,
    locations,
    activeSosIncidents = EMPTY_INCIDENTS,
    approvals,
    gptRecommendations = EMPTY_RECOMMENDATIONS,
    handledToday = EMPTY_HANDLED_TODAY,
    crewStanding = null,
    heldUnitTotal,
    capabilities,
    availableSections,
    workspaceRefresh,
    onNavigate,
    onNeedCountChange,
}: ManagerTodayProps) {
    const now = useNow(CLOCK_INTERVAL_MS);
    const [hosAssetId, setHosAssetId] = useState<number | null>(null);
    const hosAsset = useMemo(
        () =>
            hosAssetId === null
                ? null
                : (assets.find((asset) => asset.id === hosAssetId) ?? null),
        [assets, hosAssetId],
    );
    const hosOperatorId = useMemo(
        () => operatorIdForHosAsset(hosAsset),
        [hosAsset],
    );
    const dayStart = localDayBounds(now).start.getTime();
    const canSeeDispatch = availableSections.includes('dispatch');
    const today = useTodayDispatches({
        dayStart,
        enabled: canSeeDispatch,
        refreshKey: workspaceRefresh?.refreshed_at,
    });
    const tomorrow = useTodayDispatches({
        dayStart: dayStart + DAY_MS,
        enabled: canSeeDispatch,
        refreshKey: workspaceRefresh?.refreshed_at,
    });
    const todayJobs = today.status === 'ready' ? today.jobs : null;
    const tomorrowJobs = tomorrow.status === 'ready' ? tomorrow.jobs : null;
    const [skipped, setSkipped] = useState(0);

    const doNow = useMemo(
        () =>
            buildManagerDoNow(
                {
                    activeSosIncidents,
                    assets,
                    approvals,
                    fuelRequests,
                    flaggedRefuels,
                    capabilities,
                    todayJobs,
                    tomorrowJobs,
                    gptRecommendations,
                    canDecideAi: Boolean(
                        capabilities.decide_gpt_recommendation,
                    ),
                    availableSections,
                },
                now,
            ),
        [
            activeSosIncidents,
            approvals,
            assets,
            availableSections,
            capabilities,
            flaggedRefuels,
            fuelRequests,
            gptRecommendations,
            now,
            todayJobs,
            tomorrowJobs,
        ],
    );
    const fleet = useMemo(
        () => summarizeFleet(assets, assetsTotal, now),
        [assets, assetsTotal, now],
    );
    const schedule = useMemo(
        () =>
            todayJobs
                ? summarizeSchedule(partitionTodayJobs(todayJobs, now).dated)
                : null,
        [todayJobs, now],
    );

    const isChecking =
        today.status === 'loading' || tomorrow.status === 'loading';
    // Only the first check holds the list back: a later one never empties it.
    const [hasChecked, setHasChecked] = useState(!isChecking);

    if (!isChecking && !hasChecked) {
        setHasChecked(true);
    }

    const isFirstCheck = isChecking && !hasChecked;
    const hasFailedCheck =
        today.status === 'error' ||
        tomorrow.status === 'error' ||
        // The list is still shown, but the last check of it failed.
        Boolean(today.error || tomorrow.error);
    const scheduleNote = isChecking
        ? 'Checking dispatches for declined or missing crew, late jobs, delays and overlaps…'
        : hasFailedCheck
          ? 'Some dispatches could not be checked, so declined or missing crew, late jobs, delays and overlaps may be absent.'
          : today.status === 'ready'
            ? 'Dispatches are checked for today and tomorrow. Dispatch lists every date.'
            : null;

    const partialScopeNotes = useMemo(() => {
        const notes: string[] = [];

        if (fleet.partial) {
            notes.push(
                `the first ${fleet.loaded} of ${fleet.total} fleet assets`,
            );
        }

        if (today.truncated) {
            notes.push(
                `the first ${today.jobs.length} of ${today.total} dispatches today`,
            );
        }

        if (tomorrow.truncated) {
            notes.push(
                `the first ${tomorrow.jobs.length} of ${tomorrow.total} dispatches tomorrow`,
            );
        }

        if (fuelRequests.length >= MANAGER_FUEL_SNAPSHOT_LIMIT) {
            notes.push(`the latest ${fuelRequests.length} fuel requests`);
        }

        if (approvals.length >= MANAGER_APPROVAL_SNAPSHOT_LIMIT) {
            notes.push(`the latest ${approvals.length} pending approvals`);
        }

        return notes;
    }, [
        approvals.length,
        fleet.loaded,
        fleet.partial,
        fleet.total,
        fuelRequests.length,
        today.jobs.length,
        today.total,
        today.truncated,
        tomorrow.jobs.length,
        tomorrow.total,
        tomorrow.truncated,
    ]);

    const snapshotScopeNote =
        partialScopeNotes.length > 0
            ? `Today checks ${partialScopeNotes.join(', ')}. Open Fleet, Fuel, or Dispatch to review older records.`
            : null;

    // v3: the SOS strip carries emergencies, so Today lists decisions only.
    const decisions = useMemo(
        () => doNow.filter((item) => item.icon !== 'sos'),
        [doNow],
    );
    const heroIndex = decisions.length > 0 ? skipped % decisions.length : 0;
    const hero = decisions[heroIndex] ?? null;
    const alsoWaiting = decisions.filter((_, index) => index !== heroIndex);
    const sosJobIds = useMemo(
        () =>
            new Set(
                activeSosIncidents
                    .map((incident) => incident.dispatch?.id)
                    .filter((id): id is number => id !== undefined),
            ),
        [activeSosIncidents],
    );
    const overlapJobIds = useMemo(
        () =>
            new Set(
                (todayJobs ?? [])
                    .filter((job) => hasCause(job, 'schedule_overlap'))
                    .map((job) => job.id),
            ),
        [todayJobs],
    );
    const freeCranes = useMemo(
        () =>
            hero?.job
                ? nextFreeCranes(assets, todayJobs ?? [], hero.job)
                : null,
        [assets, hero, todayJobs],
    );

    useEffect(() => {
        // No number until today's jobs are checked: it would jump a moment later.
        onNeedCountChange?.(isChecking ? 0 : decisions.length);
    }, [decisions.length, isChecking, onNeedCountChange]);

    return (
        <>
            <div className="grid gap-5 px-4 pb-6 md:pt-1 md:pr-6 md:pl-8 xl:grid-cols-[minmax(0,1fr)_388px]">
                <div className="min-w-0 space-y-5">
                    {isFirstCheck ? (
                        <TodayChecking known={decisions} />
                    ) : (
                        <>
                            {hero ? (
                                <TodayHero
                                    item={hero}
                                    position={heroIndex + 1}
                                    total={isChecking ? null : decisions.length}
                                    whenLabel={heroWhen(hero.job)}
                                    nextFreeCrane={freeCranes}
                                    onSkip={
                                        decisions.length > 1
                                            ? () =>
                                                  setSkipped(
                                                      (value) => value + 1,
                                                  )
                                            : null
                                    }
                                    onNavigate={onNavigate}
                                    onOpenHos={setHosAssetId}
                                />
                            ) : (
                                <section className="rounded-xl border border-line bg-surface px-8 py-7 shadow-(--shadow-card)">
                                    <h2 className="text-xl font-bold text-ink">
                                        {isChecking
                                            ? 'Checking what needs you…'
                                            : hasFailedCheck
                                              ? 'Some dispatches could not be checked'
                                              : 'Nothing needs you right now'}
                                    </h2>
                                    <p className="mt-1.5 text-sm text-ink-soft">
                                        {hasFailedCheck && !isChecking
                                            ? 'Nothing else needs you. Open Dispatch to check today and tomorrow.'
                                            : 'New blockers, conflicts and requests will appear here as they arrive.'}
                                    </p>
                                    {snapshotScopeNote && (
                                        <p
                                            className="mt-3 text-xs text-ink-soft"
                                            role="note"
                                        >
                                            {snapshotScopeNote}
                                        </p>
                                    )}
                                </section>
                            )}
                            <AlsoWaiting
                                items={alsoWaiting}
                                isChecking={isChecking}
                                onNavigate={onNavigate}
                                onOpenHos={setHosAssetId}
                            />
                        </>
                    )}
                    {hero && !isFirstCheck && snapshotScopeNote && (
                        <p className="text-xs text-ink-soft" role="note">
                            {snapshotScopeNote}
                        </p>
                    )}
                    {scheduleNote && (
                        <p
                            className="text-xs text-muted"
                            role={
                                isChecking || hasFailedCheck ? 'status' : 'note'
                            }
                        >
                            {scheduleNote}
                        </p>
                    )}
                    {!isFirstCheck && (
                        <HandledToday
                            entries={handledToday}
                            availableSections={availableSections}
                            onNavigate={onNavigate}
                        />
                    )}
                </div>
                <div className="min-w-0 space-y-5">
                    <TodayAgenda
                        today={today}
                        tomorrow={tomorrow.status === 'ready' ? tomorrow : null}
                        now={now}
                        sosJobIds={sosJobIds}
                        overlapJobIds={overlapJobIds}
                        canOpenDispatch={canSeeDispatch}
                        onOpenSchedule={(dateKey) =>
                            onNavigate('dispatch', {
                                dispatch_view: 'schedule',
                                ...(dateKey && { dispatch_date: dateKey }),
                            })
                        }
                    />
                    <ReadinessPanel
                        fleet={fleet}
                        assets={assets}
                        schedule={schedule}
                        locations={locations}
                        canOpenAssets={availableSections.includes('assets')}
                        crew={crewStanding}
                        heldUnitTotal={heldUnitTotal}
                        onOpenFleet={() => onNavigate('assets')}
                        onOpenHeldUnits={() =>
                            onNavigate('assets', {
                                asset_attention: 'needs_attention',
                            })
                        }
                        onOpenCrew={
                            availableSections.includes('assign')
                                ? () => onNavigate('assign')
                                : undefined
                        }
                        onOpenMap={() =>
                            onNavigate('assets', { asset_view: 'map' })
                        }
                    />
                </div>
            </div>
            <HosSummaryModal
                asset={hosAsset}
                operatorId={hosOperatorId}
                canOpenAssets={availableSections.includes('assets')}
                onClose={() => setHosAssetId(null)}
                onOpenUnit={(asset) => {
                    setHosAssetId(null);
                    onNavigate('assets', {
                        asset_scope: assetScope(asset),
                        asset_search: asset.code,
                    });
                }}
            />
        </>
    );
}

function formatDurationMinutes(minutes: number | null | undefined): string {
    if (minutes === null || minutes === undefined || Number.isNaN(minutes)) {
        return 'Unavailable';
    }

    const total = Math.max(0, Math.round(minutes));
    const hrs = Math.floor(total / 60);
    const mins = total % 60;

    return hrs > 0 ? `${hrs}h ${mins}m (${total} min)` : `${mins} min`;
}

function formatHistoryTime(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }

    const parsed = new Date(value);

    if (Number.isNaN(parsed.getTime())) {
        return null;
    }

    return parsed.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
    });
}

interface LiveHosLookupState {
    key: string;
    operatorName: string | null;
    shift: EquipmentHosViewModel | null;
    warningMinutes: number;
    capMinutes: number;
    failed: boolean;
}

function HosSummaryModal({
    asset,
    operatorId,
    canOpenAssets,
    onClose,
    onOpenUnit,
}: {
    asset: AssetViewModel | null;
    operatorId: number | null;
    canOpenAssets: boolean;
    onClose: () => void;
    onOpenUnit: (asset: AssetViewModel) => void;
}) {
    const lookupKey =
        asset !== null && operatorId !== null
            ? `${asset.id}:${operatorId}`
            : null;
    const [liveLookup, setLiveLookup] = useState<LiveHosLookupState | null>(
        null,
    );

    useEffect(() => {
        if (lookupKey === null || operatorId === null) {
            return;
        }

        if (typeof fetch !== 'function') {
            return;
        }

        const controller = new AbortController();

        Promise.resolve()
            .then(() =>
                fetch(`/operations/operators/${operatorId}/current-shift`, {
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    signal: controller.signal,
                }),
            )
            .then((response) => {
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }

                return response.json() as Promise<OperatorCurrentShiftResponseViewModel>;
            })
            .then((payload) => {
                if (controller.signal.aborted) {
                    return;
                }

                setLiveLookup({
                    key: lookupKey,
                    operatorName: payload.operator?.name ?? null,
                    shift: payload.shift ?? null,
                    warningMinutes:
                        payload.dole_thresholds?.warning_minutes ?? 540,
                    capMinutes: payload.dole_thresholds?.cap_minutes ?? 600,
                    failed: false,
                });
            })
            .catch(() => {
                if (controller.signal.aborted) {
                    return;
                }

                setLiveLookup({
                    key: lookupKey,
                    operatorName: null,
                    shift: null,
                    warningMinutes: 540,
                    capMinutes: 600,
                    failed: true,
                });
            });

        return () => controller.abort();
    }, [lookupKey, operatorId]);

    const currentLookup =
        lookupKey !== null && liveLookup?.key === lookupKey ? liveLookup : null;
    const isLoading =
        lookupKey !== null &&
        typeof fetch === 'function' &&
        currentLookup === null;
    const hos = currentLookup?.shift ?? asset?.hos ?? null;
    const operator =
        currentLookup?.operatorName ??
        asset?.active_operator?.name ??
        'Operator';
    const warningMinutes =
        hos?.limit_warning_minutes ?? currentLookup?.warningMinutes ?? 540;
    const capMinutes =
        hos?.limit_cap_minutes ?? currentLookup?.capMinutes ?? 600;
    // The last job the shift was recorded on; replacing its operator starts there.
    const shiftJobId =
        [...(hos?.duty_history ?? [])]
            .reverse()
            .find((entry) => entry.dispatch_job_id != null)?.dispatch_job_id ??
        null;
    const dutyHistory = (hos?.duty_history ?? []).slice(-6).reverse();
    const limitMinutes = hos?.limit_counter_minutes ?? hos?.operating_minutes;
    const breakdown: Array<[string, number | null | undefined]> = hos
        ? [
              ['Operating', hos.operating_minutes],
              ['Driving', hos.driving_minutes],
              ['Standby', hos.standby_minutes],
              ['Breaks', hos.break_minutes],
          ]
        : [];

    return (
        <Modal
            open={asset !== null && (hos !== null || isLoading)}
            onClose={onClose}
            size="md"
            title={asset ? `${operator} · Hours of Service` : undefined}
            description={asset ? `${asset.code} · ${asset.name}` : undefined}
            contentClassName="overscroll-contain space-y-4"
            footer={
                <>
                    {shiftJobId !== null && (
                        <Button
                            variant="secondary"
                            onClick={() =>
                                router.visit(
                                    `/operations/dispatch-jobs/${shiftJobId}?return_to=%2F`,
                                )
                            }
                        >
                            Open job
                        </Button>
                    )}
                    {asset && canOpenAssets && (
                        <Button
                            variant="secondary"
                            onClick={() => onOpenUnit(asset)}
                        >
                            Open unit
                        </Button>
                    )}
                    <Button variant="primary" autoFocus onClick={onClose}>
                        Close
                    </Button>
                </>
            }
        >
            {isLoading && (
                <div className="flex items-center gap-2 text-xs text-ink-soft">
                    <progress
                        className="h-1.5 w-16 overflow-hidden rounded-full"
                        aria-label="Refreshing live shift"
                    />
                    <span>Refreshing live shift…</span>
                </div>
            )}
            {hos && (
                <>
                    <HosDutyBadge hos={hos} />

                    <dl className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface-subtle/50 p-3 text-xs sm:grid-cols-2">
                        <div>
                            <dt className="text-ink-soft">
                                Operating / limit counter
                            </dt>
                            <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                                {limitMinutes !== null &&
                                limitMinutes !== undefined
                                    ? formatDurationMinutes(limitMinutes)
                                    : `${hos.hours_elapsed.toFixed(1)} h elapsed`}
                            </dd>
                        </div>
                        <div>
                            <dt className="text-ink-soft">
                                DOLE-OSHC thresholds
                            </dt>
                            <dd className="mt-0.5 font-semibold text-ink tabular-nums">
                                {warningMinutes} min (
                                {Math.round(warningMinutes / 60)}h) warning ·{' '}
                                {capMinutes} min ({Math.round(capMinutes / 60)}
                                h) cap
                            </dd>
                        </div>
                        <div className="sm:col-span-2">
                            <dt className="text-ink-soft">Fatigue status</dt>
                            <dd className="mt-0.5 font-semibold text-ink capitalize">
                                {hos.fatigue_status}
                                {hos.dole_limit_reached
                                    ? ' · 10h operating limit reached'
                                    : hos.dole_warning
                                      ? ' · DOLE 9h+ warning active'
                                      : ''}
                            </dd>
                        </div>
                    </dl>

                    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-xs sm:grid-cols-4">
                        {breakdown.map(([label, minutes]) => (
                            <div key={label} className="bg-surface px-3 py-2.5">
                                <p className="text-ink-soft">{label}</p>
                                <p className="mt-0.5 font-semibold text-ink tabular-nums">
                                    {minutes !== null && minutes !== undefined
                                        ? `${Math.round(minutes)} min`
                                        : '—'}
                                </p>
                            </div>
                        ))}
                    </div>

                    <section aria-labelledby="hos-modal-history-heading">
                        <h3
                            id="hos-modal-history-heading"
                            className="text-xs font-semibold text-ink-soft"
                        >
                            Duty history
                        </h3>
                        {dutyHistory.length > 0 ? (
                            <ol className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line">
                                {dutyHistory.map((log) => {
                                    const timeLabel = formatHistoryTime(
                                        log.occurred_at ?? log.accepted_at,
                                    );

                                    return (
                                        <li
                                            key={log.id}
                                            className="flex flex-wrap items-center justify-between gap-2 bg-surface-subtle/40 px-3 py-2 text-xs"
                                        >
                                            <span className="font-medium text-ink">
                                                {log.previous_duty_status_label
                                                    ? `${log.previous_duty_status_label} → `
                                                    : ''}
                                                {log.new_duty_status_label ??
                                                    log.new_duty_status}
                                            </span>
                                            <span className="text-ink-soft tabular-nums">
                                                {log.duration_minutes !==
                                                    null &&
                                                log.duration_minutes !==
                                                    undefined
                                                    ? `${Math.round(log.duration_minutes)} min`
                                                    : ''}
                                                {timeLabel
                                                    ? ` · ${timeLabel}`
                                                    : ''}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ol>
                        ) : (
                            <p className="mt-2 text-xs text-ink-soft">
                                No server-accepted duty transitions recorded
                                yet.
                            </p>
                        )}
                    </section>
                </>
            )}
        </Modal>
    );
}
