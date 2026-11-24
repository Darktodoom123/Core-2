import { useEffect, useMemo, useState } from 'react';
import {
    localDayBounds,
    partitionTodayJobs,
    summarizeFleet,
    summarizeSchedule,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { useNow } from '@/components/dashboards/manager/use-now';
import { useTodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
import type {
    ApprovalViewModel,
    AssetViewModel,
    EquipmentHosViewModel,
    FuelRequestViewModel,
    GptRecommendationViewModel,
    HandledTodayItemViewModel,
    LocationUpdateViewModel,
    OperatorCurrentShiftResponseViewModel,
    ScopeRefreshState,
    SosIncidentViewModel,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';
import { DoNowList } from './do-now-list';
import type { DoNowNavigate } from './do-now-list';
import { ReadinessPanel } from './readiness-panel';
import { TodayAgenda } from './today-agenda';
import {
    assetScope,
    buildManagerDoNow,
    operatorIdForHosAsset,
} from './today-model';

const CLOCK_INTERVAL_MS = 15_000;
const EMPTY_INCIDENTS: SosIncidentViewModel[] = [];
const EMPTY_RECOMMENDATIONS: GptRecommendationViewModel[] = [];
const EMPTY_HANDLED_TODAY: HandledTodayItemViewModel[] = [];

export interface ManagerTodayProps {
    assets: AssetViewModel[];
    assetsTotal?: number;
    fuelRequests: FuelRequestViewModel[];
    locations: LocationUpdateViewModel[];
    activeSosIncidents?: SosIncidentViewModel[];
    approvals: ApprovalViewModel[];
    gptRecommendations?: GptRecommendationViewModel[];
    handledToday?: HandledTodayItemViewModel[];
    capabilities: WorkspaceCapabilities;
    availableSections: WorkspaceSection[];
    workspaceRefresh?: ScopeRefreshState;
    onNavigate: DoNowNavigate;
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
    locations,
    activeSosIncidents = EMPTY_INCIDENTS,
    approvals,
    gptRecommendations = EMPTY_RECOMMENDATIONS,
    handledToday = EMPTY_HANDLED_TODAY,
    capabilities,
    availableSections,
    workspaceRefresh,
    onNavigate,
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
    const today = useTodayDispatches({
        dayStart: localDayBounds(now).start.getTime(),
        enabled: availableSections.includes('dispatch'),
        refreshKey: workspaceRefresh?.refreshed_at,
    });
    const todayJobs = today.status === 'ready' ? today.jobs : null;

    const doNow = useMemo(
        () =>
            buildManagerDoNow(
                {
                    activeSosIncidents,
                    assets,
                    approvals,
                    fuelRequests,
                    capabilities,
                    todayJobs,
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
            fuelRequests,
            gptRecommendations,
            now,
            todayJobs,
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

    const loadingNote =
        today.status === 'loading'
            ? "Checking today's dispatches for missing crew and overlaps…"
            : today.status === 'error'
              ? "Today's dispatches could not be checked, so missing crew and overlaps may be absent."
              : null;

    return (
        <>
            <div className="grid gap-5 px-4 pb-6 md:px-6 xl:h-[calc(100dvh-4.5rem)] xl:grid-cols-[minmax(0,1fr)_416px] xl:overflow-hidden">
                <DoNowList
                    items={doNow}
                    handledToday={handledToday}
                    availableSections={availableSections}
                    loadingNote={loadingNote}
                    onNavigate={onNavigate}
                    onOpenHos={setHosAssetId}
                    className="min-h-0"
                />
                <div className="min-h-0 space-y-5 xl:overflow-y-auto">
                    <TodayAgenda
                        today={today}
                        now={now}
                        canOpenDispatch={availableSections.includes('dispatch')}
                        onOpenSchedule={() =>
                            onNavigate('dispatch', {
                                dispatch_view: 'schedule',
                            })
                        }
                    />
                    <ReadinessPanel
                        fleet={fleet}
                        assets={assets}
                        schedule={schedule}
                        locations={locations}
                        canOpenAssets={availableSections.includes('assets')}
                        onOpenFleet={() => onNavigate('assets')}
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
                            className="text-xs font-semibold tracking-wide text-ink-soft uppercase"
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
