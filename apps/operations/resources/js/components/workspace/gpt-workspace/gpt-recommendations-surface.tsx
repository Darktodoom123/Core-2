import { router, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    Bot,
    Clock,
    Layers,
    Power,
    RefreshCw,
    ShieldAlert,
    Cpu,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PauseAiDialog } from '@/components/dashboards/admin/pause-ai-dialog';
import {
    Button,
    Drawer,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui';
import { ContextBand, SectionCard } from '@/components/ui/surface';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { csrfHeaders } from '@/lib/csrf';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { GptRecommendationViewModel } from '@/types/workspace';
import { AcceptGptModal, RejectGptModal } from './gpt-decision-modals';
import {
    GOVERNANCE_STATUS_ERROR,
    isProposalContentHidden,
    isRecommendationExpired,
    readGptGovernanceTelemetry,
    recommendationStatusLabel,
    sentenceCase,
} from './gpt-recommendation-helpers';
import type { GptGovernanceTelemetry } from './gpt-recommendation-helpers';
import type { GptRecommendationsSurfaceProps } from './gpt-recommendations-surface-props';
import { PendingRecommendationCard } from './pending-recommendation-card';
import { RecommendationDetails } from './recommendation-details';

export function GptRecommendationsSurface({
    recommendations = [],
    historyPagination,
    selectedRecommendation,
    capabilities,
    onSectionChange,
}: GptRecommendationsSurfaceProps) {
    const [selectedForAccept, setSelectedForAccept] =
        useState<GptRecommendationViewModel | null>(null);
    const [selectedForReject, setSelectedForReject] =
        useState<GptRecommendationViewModel | null>(null);
    const [selectedForDetails, setSelectedForDetails] =
        useState<GptRecommendationViewModel | null>(null);
    const [dismissedDeepLinkId, setDismissedDeepLinkId] = useState<
        string | null
    >(null);
    const [modalTrigger, setModalTrigger] = useState<HTMLElement | null>(null);
    const [retryingId, setRetryingId] = useState<number | null>(null);
    const page = usePage<{ url: string }>();
    const selectedId = new URL(page.url, 'http://localhost').searchParams.get(
        'selected',
    );
    const deepLinkedRecommendation =
        selectedId && selectedId !== dismissedDeepLinkId
            ? ((selectedRecommendation?.id === Number(selectedId)
                  ? selectedRecommendation
                  : recommendations.find(
                        (recommendation) =>
                            recommendation.id === Number(selectedId),
                    )) ?? null)
            : null;
    const recommendationDetails =
        selectedForDetails ?? deepLinkedRecommendation;
    const closeDetailsDrawer = useCallback(() => {
        setSelectedForDetails(null);

        if (selectedId) {
            setDismissedDeepLinkId(selectedId);
        }

        const target = modalTrigger;

        if (target?.isConnected) {
            window.requestAnimationFrame(() =>
                target.focus({ preventScroll: true }),
            );
        }
    }, [modalTrigger, selectedId]);

    const [pollingStoppedFor, setPollingStoppedFor] = useState<string | null>(
        null,
    );

    // AI Governance & Telemetry state
    const [telemetry, setTelemetry] = useState<GptGovernanceTelemetry | null>(
        null,
    );
    const [telemetryLoading, setTelemetryLoading] = useState(true);
    const [telemetryError, setTelemetryError] = useState<string | null>(null);
    const [togglingCircuitBreaker, setTogglingCircuitBreaker] = useState(false);
    const [circuitBreakerError, setCircuitBreakerError] = useState<
        string | null
    >(null);
    const [confirmingPause, setConfirmingPause] = useState(false);

    useEscapeClose(
        Boolean(recommendationDetails) &&
            selectedForAccept === null &&
            selectedForReject === null &&
            !confirmingPause,
        closeDetailsDrawer,
        { ignoreInsideDialog: false },
    );

    const refreshTelemetry = useCallback(async () => {
        setTelemetryLoading(true);
        setTelemetryError(null);

        try {
            setTelemetry(await readGptGovernanceTelemetry());
        } catch {
            setTelemetry(null);
            setTelemetryError(GOVERNANCE_STATUS_ERROR);
        } finally {
            setTelemetryLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;

        readGptGovernanceTelemetry()
            .then((data) => {
                if (active) {
                    setTelemetry(data);
                }
            })
            .catch(() => {
                if (active) {
                    setTelemetryError(GOVERNANCE_STATUS_ERROR);
                }
            })
            .finally(() => {
                if (active) {
                    setTelemetryLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, []);

    /** Sets an explicit state so a double click or retry cannot flip it back. */
    const setCircuitBreaker = async (
        paused: boolean,
        reason?: string,
    ): Promise<boolean> => {
        setTogglingCircuitBreaker(true);
        setCircuitBreakerError(null);

        try {
            const res = await fetch('/operations/gpt-circuit-breaker', {
                method: 'PUT',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...csrfHeaders(),
                },
                body: JSON.stringify({ paused, reason: reason ?? null }),
            });
            const data = await res.json().catch(() => null);

            if (res.ok && data) {
                setTelemetry((prev) =>
                    prev
                        ? {
                              ...prev,
                              circuit_breaker_active: Boolean(
                                  data.circuit_breaker_active,
                              ),
                          }
                        : null,
                );
                setConfirmingPause(false);

                return true;
            }

            setCircuitBreakerError(
                data?.message ??
                    `AI advice could not be ${paused ? 'paused' : 'resumed'}. Please try again.`,
            );
        } catch {
            setCircuitBreakerError(
                'The server could not be reached. Check your connection and try again.',
            );
        } finally {
            setTogglingCircuitBreaker(false);
        }

        return false;
    };

    const [clockNow, setClockNow] = useState(() => Date.now());

    useEffect(() => {
        const tracked = recommendationDetails
            ? [...recommendations, recommendationDetails]
            : recommendations;
        const pendingExpiries = tracked
            .filter(
                (r) =>
                    r.status === 'pending_review' &&
                    !r.is_expired &&
                    !r.is_stale &&
                    Boolean(r.expires_at),
            )
            .map((r) => Date.parse(r.expires_at!))
            .filter((ts) => Number.isFinite(ts));

        if (pendingExpiries.length === 0) {
            return;
        }

        const hasAlreadyExpired = pendingExpiries.some(
            (ts) => ts <= Date.now() && ts > clockNow,
        );

        if (hasAlreadyExpired) {
            const immediate = window.setTimeout(
                () => setClockNow(Date.now()),
                0,
            );

            return () => window.clearTimeout(immediate);
        }

        const nextExpiry = pendingExpiries
            .filter((ts) => ts > clockNow)
            .sort((a, b) => a - b)[0];

        if (nextExpiry === undefined) {
            return;
        }

        const timer = window.setTimeout(
            () => setClockNow(Date.now()),
            Math.min(Math.max(1, nextExpiry - Date.now() + 1), 2_147_483_647),
        );

        return () => window.clearTimeout(timer);
    }, [clockNow, recommendationDetails, recommendations]);

    const pending = useMemo(
        () =>
            recommendations.filter(
                (r) =>
                    r.status === 'pending_review' &&
                    !r.is_stale &&
                    !isRecommendationExpired(r, clockNow),
            ),
        [clockNow, recommendations],
    );

    const processing = useMemo(
        () =>
            recommendations.filter((r) =>
                ['draft', 'processing'].includes(r.status),
            ),
        [recommendations],
    );

    const history = useMemo(
        () =>
            recommendations.filter(
                (r) =>
                    !['pending_review', 'draft', 'processing'].includes(
                        r.status,
                    ) ||
                    Boolean(r.is_stale) ||
                    isRecommendationExpired(r, clockNow),
            ),
        [clockNow, recommendations],
    );

    const [historyFilter, setHistoryFilter] = useState<
        'all' | 'accepted' | 'rejected' | 'expired'
    >('all');

    const acceptedHistoryCount = useMemo(
        () => history.filter((r) => r.status === 'accepted').length,
        [history],
    );
    const rejectedHistoryCount = useMemo(
        () => history.filter((r) => r.status === 'rejected').length,
        [history],
    );
    const expiredHistoryCount = useMemo(
        () =>
            history.filter(
                (r) =>
                    r.status === 'stale' ||
                    r.status === 'expired' ||
                    Boolean(r.is_stale) ||
                    isRecommendationExpired(r, clockNow),
            ).length,
        [clockNow, history],
    );

    const filteredHistory = useMemo(() => {
        if (historyFilter === 'accepted') {
            return history.filter((r) => r.status === 'accepted');
        }

        if (historyFilter === 'rejected') {
            return history.filter((r) => r.status === 'rejected');
        }

        if (historyFilter === 'expired') {
            return history.filter(
                (r) =>
                    r.status === 'stale' ||
                    r.status === 'expired' ||
                    Boolean(r.is_stale) ||
                    isRecommendationExpired(r, clockNow),
            );
        }

        return history;
    }, [clockNow, history, historyFilter]);

    const processingKey = processing
        .map((recommendation) => recommendation.id)
        .join(',');
    const pollingStopped =
        processingKey !== '' && pollingStoppedFor === processingKey;

    useEffect(() => {
        if (processing.length === 0) {
            return;
        }

        let attempts = 0;
        const maxAttempts = 15;

        const timer = window.setInterval(() => {
            if (attempts >= maxAttempts) {
                window.clearInterval(timer);
                setPollingStoppedFor(processingKey);

                return;
            }

            attempts += 1;
            router.reload({
                only: ['gptRecommendations'],
            });
        }, 4000);

        return () => window.clearInterval(timer);
    }, [processing.length, processingKey]);

    const refreshRecommendations = () => {
        setPollingStoppedFor(null);
        router.reload({
            only: ['gptRecommendations'],
        });
    };

    const navigateHistoryPage = (nextPage: number) => {
        const url = new URL(window.location.href);
        url.searchParams.set('gpt_history_page', String(nextPage));
        url.searchParams.delete('selected');
        router.get(
            url.toString(),
            {},
            {
                only: [
                    'gptRecommendations',
                    'gptRecommendationHistory_pagination',
                ],
                preserveState: true,
                preserveScroll: true,
            },
        );
    };

    return (
        <div className="workspace-width-contained">
            <ContextBand
                label="AI advisory governance"
                className="px-4 py-3 sm:px-5 lg:px-7"
            >
                <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h2 className="text-xl font-semibold text-ink">
                                AI advice &amp; governance
                            </h2>
                            {telemetry && (
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                                        telemetry.circuit_breaker_active
                                            ? 'bg-danger-soft text-danger-strong'
                                            : 'border border-line bg-surface-subtle text-success-strong',
                                    )}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'h-1.5 w-1.5 rounded-full',
                                            telemetry.circuit_breaker_active
                                                ? 'bg-danger-solid'
                                                : 'bg-success-strong',
                                        )}
                                    />
                                    {telemetry.circuit_breaker_active
                                        ? 'Paused'
                                        : 'Running'}
                                </span>
                            )}
                        </div>
                        <p className="mt-0.5 text-sm text-ink-soft">
                            Review explainable AI dispatch and resource
                            proposals. All recommendations are purely advisory
                            and require explicit human confirmation to apply.
                        </p>
                    </div>
                    {telemetry && (
                        <Button
                            variant={
                                telemetry.circuit_breaker_active
                                    ? 'primary'
                                    : 'secondary'
                            }
                            onClick={() =>
                                telemetry.circuit_breaker_active
                                    ? void setCircuitBreaker(false)
                                    : setConfirmingPause(true)
                            }
                            disabled={togglingCircuitBreaker}
                        >
                            <Power className="h-4 w-4" aria-hidden="true" />
                            {telemetry.circuit_breaker_active
                                ? togglingCircuitBreaker
                                    ? 'Resuming…'
                                    : 'Resume AI advice'
                                : 'Pause AI advice'}
                        </Button>
                    )}
                </div>
            </ContextBand>

            <div className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-7">
                {/* Circuit Breaker Error Notification */}
                {circuitBreakerError && (
                    <div
                        role="alert"
                        className="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger-soft/60 p-4 text-xs font-medium text-danger-strong"
                    >
                        <div className="flex items-center gap-2">
                            <AlertCircle
                                className="h-5 w-5 shrink-0 text-danger"
                                aria-hidden="true"
                            />
                            <span>{circuitBreakerError}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setCircuitBreakerError(null)}
                            className="inline-flex min-h-7 cursor-pointer items-center rounded px-2 text-xs font-semibold text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                        >
                            Dismiss
                        </button>
                    </div>
                )}

                {/* Circuit Breaker Warning if active */}
                {telemetry?.circuit_breaker_active && (
                    <div className="flex items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft/60 p-4 text-xs font-medium text-danger-strong">
                        <ShieldAlert className="h-5 w-5 shrink-0" />
                        <div>
                            <strong>AI advice is paused.</strong> No new AI
                            requests are sent until an administrator resumes it.
                            Existing proposals can still be reviewed.
                        </div>
                    </div>
                )}

                {/* AI Governance & Spend Telemetry Cards */}
                {telemetry?.blocker_advice && (
                    <SectionCard className="mb-3 p-3.5 text-xs text-ink-soft">
                        <span className="font-semibold text-ink">
                            Resource blocker advice this month
                        </span>
                        <p className="mt-1">
                            {telemetry.blocker_advice.generated} prepared ·{' '}
                            {telemetry.blocker_advice.opened} opened ·{' '}
                            {telemetry.blocker_advice.adopted} adopted ·{' '}
                            {telemetry.blocker_advice.edited} edited ·{' '}
                            {telemetry.blocker_advice.resolved} blockers
                            resolved ·{' '}
                            {telemetry.blocker_advice.ready_after_save} ready
                            after save
                        </p>
                        <p className="mt-1">
                            Average time from advice to resolved blocker:{' '}
                            {telemetry.blocker_advice
                                .average_seconds_to_resolution === null
                                ? 'No outcomes yet'
                                : `${telemetry.blocker_advice.average_seconds_to_resolution}s`}{' '}
                            · {telemetry.blocker_advice.no_eligible_option} with
                            no eligible option ·{' '}
                            {telemetry.blocker_advice.failed} failed ·{' '}
                            {telemetry.blocker_advice.stale} stale
                        </p>
                    </SectionCard>
                )}

                {telemetry && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                            <span className="text-xs font-medium text-ink-soft">
                                Monthly spend
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                                ${telemetry.monthly_spend_usd.toFixed(2)}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft tabular-nums">
                                Monthly budget: $
                                {telemetry.monthly_budget_ceiling_usd.toFixed(
                                    2,
                                )}{' '}
                                USD
                            </p>
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                            <span className="text-xs font-medium text-ink-soft">
                                Manager acceptance
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                                {telemetry.acceptance_rate === null
                                    ? 'No decisions'
                                    : `${telemetry.acceptance_rate}%`}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                {telemetry.accepted_count} accepted,{' '}
                                {telemetry.rejected_count} rejected
                            </p>
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                            <span className="text-xs font-medium text-ink-soft">
                                Monthly token volume
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                                {telemetry.total_tokens.toLocaleString()}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Prompt &amp; completion
                            </p>
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                            <span className="text-xs font-medium text-ink-soft">
                                Average model latency
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink tabular-nums">
                                {telemetry.avg_latency_ms} ms
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Structured inference
                            </p>
                        </div>
                    </div>
                )}

                {telemetryLoading && (
                    <SectionCard
                        role="status"
                        aria-live="polite"
                        className="p-4 text-sm text-ink-soft"
                    >
                        Loading AI governance status…
                    </SectionCard>
                )}
                {telemetryError && (
                    <SectionCard
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-3 border-danger/30 p-4"
                    >
                        <p className="text-sm text-danger-strong">
                            {telemetryError}
                        </p>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void refreshTelemetry()}
                        >
                            Retry governance status
                        </Button>
                    </SectionCard>
                )}

                {/* Informational Guidance Banner */}
                <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-subtle p-4">
                    <Bot
                        className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft"
                        aria-hidden="true"
                    />
                    <div className="text-xs text-ink">
                        <span className="font-semibold text-ink">
                            How AI advice works:
                        </span>{' '}
                        it suggests crews and equipment from credentials,
                        availability, and schedule conflicts. Nothing is
                        assigned until a manager accepts it. Proposals expire
                        after 15 minutes, and every request has a cost cap.
                    </div>
                </div>

                {/* Pending Recommendations Section */}
                <div className="space-y-4">
                    <div className="flex items-center justify-between">
                        <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                            <Cpu
                                className="h-5 w-5 text-ink-soft"
                                aria-hidden="true"
                            />
                            Pending human review ({pending.length})
                        </h3>
                    </div>

                    {pending.length === 0 ? (
                        <SectionCard className="overflow-hidden">
                            <div className="p-6 text-center md:p-8">
                                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-surface-subtle text-ink-soft">
                                    <Cpu
                                        className="h-6 w-6"
                                        aria-hidden="true"
                                    />
                                </div>
                                <h4 className="mt-3 text-base font-bold text-ink">
                                    No pending AI advisory proposals
                                </h4>
                                <p className="mx-auto mt-1 max-w-lg text-xs text-ink-soft">
                                    Operations Managers generate AI advisory
                                    proposals directly from the Dispatch
                                    Workspace to synthesize crane load
                                    requirements, operator certifications, and
                                    conflict-free schedules.
                                </p>

                                {onSectionChange && (
                                    <div className="mt-6">
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            onClick={() =>
                                                onSectionChange('dispatch')
                                            }
                                        >
                                            <Layers
                                                className="mr-1.5 h-4 w-4"
                                                aria-hidden="true"
                                            />
                                            Open dispatch workspace
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </SectionCard>
                    ) : (
                        <div className="grid gap-6 lg:grid-cols-2">
                            {pending.map((rec) => (
                                <PendingRecommendationCard
                                    key={rec.id}
                                    rec={rec}
                                    now={clockNow}
                                    capabilities={capabilities}
                                    onAccept={() => {
                                        setModalTrigger(
                                            document.activeElement instanceof
                                                HTMLElement
                                                ? document.activeElement
                                                : null,
                                        );
                                        setSelectedForAccept(rec);
                                    }}
                                    onReject={() => {
                                        setModalTrigger(
                                            document.activeElement instanceof
                                                HTMLElement
                                                ? document.activeElement
                                                : null,
                                        );
                                        setSelectedForReject(rec);
                                    }}
                                />
                            ))}
                        </div>
                    )}
                </div>

                {/* Processing In-Flight Proposals */}
                {processing.length > 0 && (
                    <div className="space-y-3" aria-live="polite">
                        <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                            <Clock
                                className="h-5 w-5 text-ink-soft"
                                aria-hidden="true"
                            />
                            Processing Proposals ({processing.length})
                        </h3>
                        <SectionCard className="space-y-2">
                            {processing.map((rec) => (
                                <div
                                    key={rec.id}
                                    className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-2.5 last:border-0 last:pb-0"
                                >
                                    <div>
                                        <p className="text-sm font-medium text-ink">
                                            Proposal #{rec.id} · Dispatch #
                                            {rec.subject_id}
                                        </p>
                                        <p className="text-xs text-ink-soft">
                                            {rec.status === 'draft'
                                                ? 'Queued for advisory synthesis.'
                                                : 'Evaluating personnel availability, credentials, and asset maintenance…'}
                                        </p>
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-3 py-1 text-xs font-semibold text-info-strong">
                                        <RefreshCw
                                            className="h-3.5 w-3.5 animate-spin"
                                            aria-hidden="true"
                                        />
                                        {rec.status === 'draft'
                                            ? 'Queued'
                                            : 'Processing AI'}
                                    </span>
                                </div>
                            ))}
                        </SectionCard>
                    </div>
                )}

                {pollingStopped && (
                    <SectionCard className="flex flex-wrap items-center justify-between gap-3 border-warning/30 bg-warning-soft/40">
                        <p className="text-sm text-ink" role="status">
                            Automatic polling stopped. Click below to refresh
                            latest AI proposal status.
                        </p>
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={refreshRecommendations}
                        >
                            <RefreshCw
                                className="mr-1.5 h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Refresh recommendations
                        </Button>
                    </SectionCard>
                )}

                {/* Historical AI Decision Table */}
                <div className="space-y-4 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="text-base font-semibold text-ink">
                                Recommendation decision history
                            </h3>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Retained decisions are available for 90 days.
                                Filters apply to the current page.
                            </p>
                        </div>
                        {history.length > 0 && (
                            <div
                                className="flex flex-wrap gap-1 rounded-lg bg-surface-subtle p-1 text-xs"
                                role="group"
                                aria-label="Filter this page of decision history"
                            >
                                <button
                                    type="button"
                                    aria-pressed={historyFilter === 'all'}
                                    onClick={() => setHistoryFilter('all')}
                                    className={cn(
                                        'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                        historyFilter === 'all'
                                            ? 'bg-surface font-semibold text-ink shadow-xs'
                                            : 'text-ink-soft hover:text-ink',
                                    )}
                                >
                                    All ({history.length})
                                </button>
                                {acceptedHistoryCount > 0 && (
                                    <button
                                        type="button"
                                        aria-pressed={
                                            historyFilter === 'accepted'
                                        }
                                        onClick={() =>
                                            setHistoryFilter('accepted')
                                        }
                                        className={cn(
                                            'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                            historyFilter === 'accepted'
                                                ? 'bg-surface font-semibold text-success-strong shadow-xs'
                                                : 'text-success-strong hover:text-ink',
                                        )}
                                    >
                                        Accepted ({acceptedHistoryCount})
                                    </button>
                                )}
                                {rejectedHistoryCount > 0 && (
                                    <button
                                        type="button"
                                        aria-pressed={
                                            historyFilter === 'rejected'
                                        }
                                        onClick={() =>
                                            setHistoryFilter('rejected')
                                        }
                                        className={cn(
                                            'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                            historyFilter === 'rejected'
                                                ? 'bg-surface font-semibold text-danger shadow-xs'
                                                : 'text-danger hover:text-danger-strong',
                                        )}
                                    >
                                        Rejected ({rejectedHistoryCount})
                                    </button>
                                )}
                                {expiredHistoryCount > 0 && (
                                    <button
                                        type="button"
                                        aria-pressed={
                                            historyFilter === 'expired'
                                        }
                                        onClick={() =>
                                            setHistoryFilter('expired')
                                        }
                                        className={cn(
                                            'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11',
                                            historyFilter === 'expired'
                                                ? 'bg-surface font-semibold text-warning-strong shadow-xs'
                                                : 'text-warning-strong hover:text-ink',
                                        )}
                                    >
                                        Expired ({expiredHistoryCount})
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {history.length === 0 ? (
                        <SectionCard className="p-6">
                            <div className="mx-auto max-w-xl text-center">
                                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-surface-subtle text-ink-soft">
                                    <Clock className="h-5 w-5" />
                                </div>
                                <h4 className="mt-2.5 text-sm font-semibold text-ink">
                                    No historical decisions logged yet
                                </h4>
                                <p className="mt-1 text-xs text-ink-soft">
                                    When proposals are accepted, rejected, or
                                    expire after their 15-minute validity
                                    window, complete forensic audit records
                                    (including reasoning, token volume, model
                                    latency, and cost) will appear here.
                                </p>
                            </div>
                        </SectionCard>
                    ) : (
                        <SectionCard className="overflow-hidden">
                            <div
                                className="workspace-scroll-region"
                                role="region"
                                aria-label="GPT recommendations table scroll region"
                                tabIndex={0}
                            >
                                <Table
                                    density="compact"
                                    stack
                                    stickyHeader
                                    containerClassName="border-0 rounded-none overflow-x-visible"
                                    aria-label="AI recommendation decision history"
                                >
                                    <TableHeader>
                                        <TableRow hoverable={false}>
                                            <TableHead scope="col">
                                                Status
                                            </TableHead>
                                            <TableHead scope="col">
                                                Proposal
                                            </TableHead>
                                            <TableHead scope="col">
                                                Purpose
                                            </TableHead>
                                            <TableHead scope="col">
                                                Model
                                            </TableHead>
                                            <TableHead scope="col">
                                                Cost / tokens
                                            </TableHead>
                                            <TableHead scope="col">
                                                Requested by
                                            </TableHead>
                                            <TableHead scope="col">
                                                Decided by
                                            </TableHead>
                                            <TableHead scope="col">
                                                Decided at
                                            </TableHead>
                                            <TableHead
                                                scope="col"
                                                className="text-right"
                                            >
                                                Action
                                            </TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredHistory.map((rec) => (
                                            <TableRow
                                                key={rec.id}
                                                selected={
                                                    recommendationDetails?.id ===
                                                    rec.id
                                                }
                                                className="text-xs"
                                            >
                                                <TableCell label="Status">
                                                    <div className="space-y-1">
                                                        <span
                                                            className={cn(
                                                                'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
                                                                rec.status ===
                                                                    'accepted'
                                                                    ? 'border border-line bg-surface-subtle text-success-strong'
                                                                    : rec.status ===
                                                                        'rejected'
                                                                      ? 'bg-danger-soft text-danger-strong'
                                                                      : rec.status ===
                                                                              'stale' ||
                                                                          Boolean(
                                                                              rec.is_stale,
                                                                          ) ||
                                                                          isRecommendationExpired(
                                                                              rec,
                                                                              clockNow,
                                                                          )
                                                                        ? 'bg-warning-soft text-warning-strong'
                                                                        : 'bg-surface-subtle text-ink-soft',
                                                            )}
                                                        >
                                                            {recommendationStatusLabel(
                                                                rec,
                                                                clockNow,
                                                            )}
                                                        </span>
                                                        {rec.error_message && (
                                                            <p
                                                                className="max-w-xs text-xs text-danger"
                                                                role="status"
                                                            >
                                                                {
                                                                    rec.error_message
                                                                }
                                                            </p>
                                                        )}
                                                    </div>
                                                </TableCell>

                                                <TableCell
                                                    label="Proposal"
                                                    className="font-mono font-semibold whitespace-nowrap text-ink"
                                                >
                                                    #{rec.id}
                                                    <span className="block text-[10px] font-normal text-ink-soft">
                                                        Dispatch #
                                                        {rec.subject_id}
                                                    </span>
                                                </TableCell>

                                                <TableCell
                                                    label="Purpose"
                                                    className="font-medium text-ink"
                                                >
                                                    {sentenceCase(rec.purpose)}
                                                </TableCell>

                                                <TableCell
                                                    label="Model"
                                                    className="font-mono text-xs text-ink-soft"
                                                >
                                                    {rec.model}
                                                </TableCell>

                                                <TableCell
                                                    label="Cost / tokens"
                                                    className="text-xs text-ink-soft tabular-nums"
                                                >
                                                    <span>
                                                        {rec.cost_usd !== null
                                                            ? `$${rec.cost_usd.toFixed(4)}`
                                                            : '—'}
                                                    </span>
                                                    {rec.usage && (
                                                        <span className="block text-[10px] text-ink-soft">
                                                            {rec.usage.total_tokens.toLocaleString()}{' '}
                                                            tok
                                                        </span>
                                                    )}
                                                </TableCell>

                                                <TableCell
                                                    label="Requested by"
                                                    className="text-xs text-ink"
                                                >
                                                    {rec.requested_by.name}
                                                </TableCell>

                                                <TableCell
                                                    label="Decided by"
                                                    className="text-xs text-ink"
                                                >
                                                    {rec.decided_by?.name ||
                                                        rec.decided_by_name ||
                                                        'N/A'}
                                                </TableCell>

                                                <TableCell
                                                    label="Decided at"
                                                    className="text-xs whitespace-nowrap text-ink-soft tabular-nums"
                                                >
                                                    {rec.decided_at
                                                        ? formatDateTime(
                                                              rec.decided_at,
                                                          )
                                                        : '—'}
                                                </TableCell>

                                                <TableCell
                                                    label="Action"
                                                    className="text-right"
                                                >
                                                    <div className="flex justify-end gap-2">
                                                        <Button
                                                            size="sm"
                                                            variant="quiet"
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                setModalTrigger(
                                                                    event.currentTarget,
                                                                );
                                                                setSelectedForDetails(
                                                                    rec,
                                                                );
                                                            }}
                                                        >
                                                            View details
                                                        </Button>
                                                        {capabilities.retry_gpt_recommendation &&
                                                            rec.is_retryable && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="secondary"
                                                                    disabled={
                                                                        retryingId ===
                                                                        rec.id
                                                                    }
                                                                    onClick={() => {
                                                                        setRetryingId(
                                                                            rec.id,
                                                                        );
                                                                        router.post(
                                                                            rec.retry_url,
                                                                            {},
                                                                            {
                                                                                onFinish:
                                                                                    () =>
                                                                                        setRetryingId(
                                                                                            null,
                                                                                        ),
                                                                            },
                                                                        );
                                                                    }}
                                                                >
                                                                    <RefreshCw
                                                                        className={cn(
                                                                            'mr-1 h-3.5 w-3.5',
                                                                            retryingId ===
                                                                                rec.id &&
                                                                                'animate-spin',
                                                                        )}
                                                                        aria-hidden="true"
                                                                    />
                                                                    {retryingId ===
                                                                    rec.id
                                                                        ? 'Retrying…'
                                                                        : 'Retry'}
                                                                </Button>
                                                            )}
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        </SectionCard>
                    )}
                    {historyPagination && historyPagination.last_page > 1 && (
                        <nav
                            aria-label="Recommendation history pages"
                            className="flex items-center justify-between gap-3"
                        >
                            <Button
                                variant="secondary"
                                disabled={historyPagination.current_page <= 1}
                                onClick={() =>
                                    navigateHistoryPage(
                                        historyPagination.current_page - 1,
                                    )
                                }
                            >
                                Previous page
                            </Button>
                            <span className="text-xs text-ink-soft tabular-nums">
                                Showing {historyPagination.from ?? 0}–
                                {historyPagination.to ?? 0} of{' '}
                                {historyPagination.total} retained decisions ·
                                page {historyPagination.current_page} of{' '}
                                {historyPagination.last_page}
                            </span>
                            <Button
                                variant="secondary"
                                disabled={
                                    historyPagination.current_page >=
                                    historyPagination.last_page
                                }
                                onClick={() =>
                                    navigateHistoryPage(
                                        historyPagination.current_page + 1,
                                    )
                                }
                            >
                                Next page
                            </Button>
                        </nav>
                    )}
                </div>
            </div>

            {recommendationDetails && (
                <Drawer
                    open
                    onClose={closeDetailsDrawer}
                    width="wide"
                    aria-labelledby="gpt-recommendation-drawer-title"
                >
                    <header className="flex items-start justify-between gap-3 border-b border-line bg-surface-subtle/50 px-5 py-4">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink">
                                    {recommendationStatusLabel(
                                        recommendationDetails,
                                        clockNow,
                                    )}
                                </span>
                                <span className="text-xs text-ink-soft">
                                    Suggested · advisory only
                                </span>
                            </div>
                            <h2
                                id="gpt-recommendation-drawer-title"
                                className="mt-1.5 text-base font-semibold text-ink"
                            >
                                Recommendation #{recommendationDetails.id}
                            </h2>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Dispatch #{recommendationDetails.subject_id} ·{' '}
                                {sentenceCase(recommendationDetails.purpose)}
                            </p>
                        </div>
                        <Button
                            type="button"
                            size="icon"
                            variant="quiet"
                            aria-label="Close details"
                            onClick={closeDetailsDrawer}
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </header>
                    <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
                        <div className="space-y-1 text-xs text-ink-soft">
                            <p>
                                Requested by{' '}
                                {recommendationDetails.requested_by.name}
                                {(recommendationDetails.decided_by?.name ||
                                    recommendationDetails.decided_by_name) &&
                                    ` · decided by ${recommendationDetails.decided_by?.name ?? recommendationDetails.decided_by_name}`}
                            </p>
                            <p>
                                Generated{' '}
                                {recommendationDetails.generated_at
                                    ? formatDateTime(
                                          recommendationDetails.generated_at,
                                      )
                                    : 'time unavailable'}
                                {recommendationDetails.expires_at &&
                                    ` · valid until ${formatDateTime(recommendationDetails.expires_at)}`}
                            </p>
                        </div>
                        {!isProposalContentHidden(
                            recommendationDetails,
                            clockNow,
                        ) &&
                            recommendationDetails.response_summary && (
                                <p className="text-sm leading-relaxed text-ink">
                                    {recommendationDetails.response_summary}
                                </p>
                            )}
                        <RecommendationDetails
                            rec={recommendationDetails}
                            now={clockNow}
                        />
                    </div>
                    <footer className="flex justify-end border-t border-line bg-surface px-5 py-3 shadow-(--shadow-up-2)">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={closeDetailsDrawer}
                        >
                            Close
                        </Button>
                    </footer>
                </Drawer>
            )}

            {/* Accept Modal */}
            {selectedForAccept && (
                <AcceptGptModal
                    rec={selectedForAccept}
                    onClose={() => setSelectedForAccept(null)}
                    returnFocusTo={modalTrigger}
                    focusCancel
                />
            )}

            {/* Reject Modal */}
            {selectedForReject && (
                <RejectGptModal
                    rec={selectedForReject}
                    onClose={() => setSelectedForReject(null)}
                    returnFocusTo={modalTrigger}
                />
            )}

            <PauseAiDialog
                open={confirmingPause}
                saving={togglingCircuitBreaker}
                error={confirmingPause ? circuitBreakerError : null}
                onCancel={() => setConfirmingPause(false)}
                onConfirm={(reason) => setCircuitBreaker(true, reason)}
            />
        </div>
    );
}
