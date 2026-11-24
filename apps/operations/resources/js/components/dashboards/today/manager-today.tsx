import { Link } from '@inertiajs/react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    localDayBounds,
    partitionTodayJobs,
    summarizeFleet,
    summarizeSchedule,
} from '@/components/dashboards/manager/manager-dashboard-model';
import { useNow } from '@/components/dashboards/manager/use-now';
import { useTodayDispatches } from '@/components/dashboards/manager/use-today-dispatches';
import { Button, buttonVariants } from '@/components/ui/button';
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
    handledTodayTarget,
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

    const craneNote = useMemo(() => availableCraneFocusNote(assets), [assets]);
    // SosTopStrip exclusively owns active SOS urgency at the top of the shell;
    // keep Do now focused on the next operational decision when SOS is already pinned above.
    const visibleDoNow = useMemo(
        () =>
            activeSosIncidents.length > 0
                ? doNow.filter((item) => item.icon !== 'sos')
                : doNow,
        [activeSosIncidents.length, doNow],
    );

    return (
        <>
            <div className="grid gap-4 p-4 md:p-6 xl:h-[calc(100dvh-4rem)] xl:grid-cols-[minmax(0,1fr)_25rem] xl:overflow-hidden">
                <div className="flex min-h-0 flex-col gap-4 xl:overflow-hidden">
                    <DoNowList
                        items={visibleDoNow}
                        loadingNote={loadingNote}
                        promoteTopAction={visibleDoNow.length > 0}
                        focusNote={craneNote}
                        onOpenSchedule={
                            availableSections.includes('dispatch')
                                ? () =>
                                      onNavigate('dispatch', {
                                          dispatch_view: 'schedule',
                                      })
                                : undefined
                        }
                        onNavigate={onNavigate}
                        onOpenHos={setHosAssetId}
                        className="min-h-0 shrink"
                    />
                    <HandledTodaySection
                        items={handledToday}
                        availableSections={availableSections}
                        onNavigate={onNavigate}
                    />
                </div>
                <div className="min-h-0 space-y-4 xl:overflow-y-auto">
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
                        schedule={schedule}
                        locations={locations}
                        canOpenAssets={availableSections.includes('assets')}
                        focusNote={visibleDoNow.length === 0 ? craneNote : null}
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

function availableCraneFocusNote(assets: AssetViewModel[]): string | null {
    const crane = assets.find(
        (asset) =>
            asset.kind === 'crane' &&
            asset.status.value === 'available' &&
            (asset.blocking_work_orders_count ?? 0) === 0,
    );

    return crane
        ? `Available crane ready: ${crane.code} (${crane.name})`
        : null;
}

function HandledTodaySection({
    items,
    availableSections,
    onNavigate,
}: {
    items: HandledTodayItemViewModel[];
    availableSections: WorkspaceSection[];
    onNavigate: DoNowNavigate;
}) {
    const [expanded, setExpanded] = useState(false);

    return (
        <section
            aria-labelledby="handled-today-heading"
            data-surface-card=""
            data-elevation="1"
            className="elevation-1 shrink-0 overflow-clip rounded-xl border border-border-raised bg-surface"
        >
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
                <div className="flex min-w-0 items-baseline gap-2">
                    <h2
                        id="handled-today-heading"
                        className="text-sm font-semibold text-ink"
                    >
                        Handled today
                    </h2>
                    <span className="text-xs text-ink-soft tabular-nums">
                        {items.length > 0
                            ? `${items.length} ${items.length === 1 ? 'action' : 'actions'}`
                            : '0 actions'}
                    </span>
                </div>
                {items.length > 0 && (
                    <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls="handled-today-list"
                        onClick={() => setExpanded((open) => !open)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-soft hover:bg-surface-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-6"
                    >
                        <span>{expanded ? 'Hide' : 'Show'}</span>
                        {expanded ? (
                            <ChevronUp
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                        ) : (
                            <ChevronDown
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                        )}
                    </button>
                )}
            </div>

            {items.length === 0 ? (
                <p className="px-4 py-2.5 text-xs text-ink-soft">
                    Nothing handled yet today.
                </p>
            ) : expanded ? (
                <div
                    role="region"
                    aria-label="Handled today entries"
                    tabIndex={0}
                    className="max-h-52 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring"
                >
                    <ul
                        id="handled-today-list"
                        aria-label="Handled today"
                        className="divide-y divide-line"
                    >
                        {items.map((item) => {
                            const timeLabel = formatHistoryTime(
                                item.occurred_at,
                            );
                            const target = handledTodayTarget(
                                item,
                                availableSections,
                            );
                            const actionName = `Open ${item.label}: ${item.summary}`;

                            return (
                                <li
                                    key={item.id}
                                    className="flex items-center justify-between gap-3 px-4 py-2"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-xs font-semibold text-ink">
                                            {item.label}
                                        </p>
                                        <p className="truncate text-xs text-ink-soft">
                                            {item.summary}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-2">
                                        {item.occurred_at && timeLabel && (
                                            <time
                                                dateTime={item.occurred_at}
                                                className="text-xs whitespace-nowrap text-ink-soft tabular-nums"
                                            >
                                                {timeLabel}
                                            </time>
                                        )}
                                        {target?.kind === 'link' ? (
                                            <Link
                                                href={target.href}
                                                aria-label={actionName}
                                                className={buttonVariants({
                                                    variant: 'quiet',
                                                    size: 'sm',
                                                })}
                                            >
                                                Open
                                            </Link>
                                        ) : target?.kind === 'section' ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="quiet"
                                                onClick={() =>
                                                    onNavigate(
                                                        target.section,
                                                        target.params,
                                                    )
                                                }
                                                aria-label={actionName}
                                            >
                                                Open
                                            </Button>
                                        ) : null}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : null}
        </section>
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
