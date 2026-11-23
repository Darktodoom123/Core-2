import { Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    AlertTriangle,
    Bot,
    CheckCircle,
    Clock,
    Layers,
    Power,
    RefreshCw,
    ShieldAlert,
    ShieldCheck,
    Cpu,
    Truck,
    User,
    X,
    XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { PauseAiDialog } from '@/components/dashboards/admin/pause-ai-dialog';
import {
    Button,
    DestructiveDialog,
    Modal,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    V3Illustration,
} from '@/components/ui';
import { ContextBand, SectionCard } from '@/components/ui/surface';
import { useEscapeClose } from '@/hooks/use-escape-close';
import {
    formatDateTime,
    formatResourceCount,
    humanize,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { Auth } from '@/types/auth';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
    PaginationMeta,
    WorkspaceCapabilities,
    WorkspaceSection,
} from '@/types/workspace';

interface GptGovernanceTelemetry {
    monthly_spend_usd: number;
    monthly_budget_ceiling_usd: number;
    total_tokens: number;
    avg_latency_ms: number;
    acceptance_rate: number | null;
    accepted_count: number;
    rejected_count: number;
    circuit_breaker_active: boolean;
    blocker_advice?: {
        generated: number;
        no_eligible_option: number;
        failed: number;
        stale: number;
        opened: number;
        adopted: number;
        edited: number;
        resolved: number;
        ready_after_save: number;
        average_seconds_to_resolution: number | null;
    };
}

const GOVERNANCE_STATUS_ERROR =
    'Governance status could not be loaded. Retry before changing the AI circuit breaker.';

async function readGptGovernanceTelemetry(): Promise<GptGovernanceTelemetry> {
    const response = await fetch('/operations/gpt-governance/telemetry');

    if (!response.ok) {
        throw new Error('Governance status request failed.');
    }

    return response.json();
}

export function GptRecommendationsSurface({
    recommendations = [],
    historyPagination,
    selectedRecommendation,
    capabilities,
    onSectionChange,
}: {
    recommendations?: GptRecommendationViewModel[];
    historyPagination?: PaginationMeta;
    selectedRecommendation?: GptRecommendationViewModel | null;
    capabilities: WorkspaceCapabilities;
    onSectionChange?: (section: WorkspaceSection) => void;
}) {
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
        const csrfToken =
            document
                .querySelector('meta[name="csrf-token"]')
                ?.getAttribute('content') ?? '';

        try {
            const res = await fetch('/operations/gpt-circuit-breaker', {
                method: 'PUT',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': csrfToken,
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

    const pending = useMemo(
        () =>
            recommendations.filter(
                (r) => r.status === 'pending_review' && !r.is_expired,
            ),
        [recommendations],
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
                    ) || r.is_expired,
            ),
        [recommendations],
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
            history.filter((r) => r.status === 'stale' || r.is_expired).length,
        [history],
    );

    const filteredHistory = useMemo(() => {
        if (historyFilter === 'accepted') {
            return history.filter((r) => r.status === 'accepted');
        }

        if (historyFilter === 'rejected') {
            return history.filter((r) => r.status === 'rejected');
        }

        if (historyFilter === 'expired') {
            return history.filter((r) => r.status === 'stale' || r.is_expired);
        }

        return history;
    }, [history, historyFilter]);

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
                                GPT AI Advisory &amp; Resource Recommendations
                            </h2>
                            {telemetry && (
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                                        telemetry.circuit_breaker_active
                                            ? 'bg-danger-soft text-danger-strong'
                                            : 'bg-success-soft text-success-strong',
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
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger-soft/60 p-4 text-xs font-medium text-danger-strong">
                        <div className="flex items-center gap-2">
                            <AlertCircle className="h-5 w-5 shrink-0 text-danger" />
                            <span>{circuitBreakerError}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setCircuitBreakerError(null)}
                            className="cursor-pointer text-xs font-semibold text-ink-soft hover:text-ink"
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
                                Monthly Spend / Cap
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink">
                                ${telemetry.monthly_spend_usd.toFixed(2)}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Limit: $
                                {telemetry.monthly_budget_ceiling_usd.toFixed(
                                    2,
                                )}{' '}
                                USD
                            </p>
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                            <span className="text-xs font-medium text-ink-soft">
                                Manager Acceptance
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink">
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
                                Monthly Token Vol
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink">
                                {telemetry.total_tokens.toLocaleString()}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Prompt & completion
                            </p>
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-sm">
                            <span className="text-xs font-medium text-ink-soft">
                                Avg Model Latency
                            </span>
                            <p className="mt-1 text-2xl font-bold text-ink">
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
                            Pending Human Review ({pending.length})
                        </h3>
                    </div>

                    {pending.length === 0 ? (
                        <SectionCard className="overflow-hidden">
                            <div className="p-6 text-center md:p-8">
                                <V3Illustration
                                    name="empty-incoming-tray"
                                    className="mx-auto"
                                />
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
                                            Open Dispatch Workspace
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
                            Refresh Recommendations
                        </Button>
                    </SectionCard>
                )}

                {/* Historical AI Decision Table */}
                <div className="space-y-4 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h3 className="text-base font-semibold text-ink">
                                Recommendation Decision History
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
                                        'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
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
                                            'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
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
                                            'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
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
                                            'min-h-7 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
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
                                                                    ? 'bg-success-soft text-success-strong'
                                                                    : rec.status ===
                                                                        'rejected'
                                                                      ? 'bg-danger-soft text-danger-strong'
                                                                      : rec.status ===
                                                                              'stale' ||
                                                                          rec.is_expired
                                                                        ? 'bg-warning-soft text-warning-strong'
                                                                        : 'bg-surface-subtle text-ink-soft',
                                                            )}
                                                        >
                                                            {rec.is_expired
                                                                ? 'Expired'
                                                                : humanize(
                                                                      rec.status,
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
                                                    className="font-medium text-ink capitalize"
                                                >
                                                    {rec.purpose.replace(
                                                        '_',
                                                        ' ',
                                                    )}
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
                <>
                    <div
                        aria-hidden="true"
                        onClick={closeDetailsDrawer}
                        className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-30 bg-ink/15"
                    />
                    <aside
                        role="dialog"
                        aria-labelledby="gpt-recommendation-drawer-title"
                        className="elevation-3 fixed top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] right-0 bottom-0 z-40 flex w-[min(32rem,100%)] flex-col border-l border-border-raised bg-surface text-ink"
                    >
                        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-ink">
                                        {recommendationDetails.is_expired
                                            ? 'Expired'
                                            : humanize(
                                                  recommendationDetails.status,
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
                                    Dispatch #{recommendationDetails.subject_id}{' '}
                                    ·{' '}
                                    {recommendationDetails.purpose.replace(
                                        '_',
                                        ' ',
                                    )}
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
                            {recommendationDetails.response_summary && (
                                <p className="text-sm leading-relaxed text-ink">
                                    {recommendationDetails.response_summary}
                                </p>
                            )}
                            <RecommendationDetails
                                rec={recommendationDetails}
                            />
                        </div>
                        <footer className="flex justify-end border-t border-line px-5 py-3">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={closeDetailsDrawer}
                            >
                                Close
                            </Button>
                        </footer>
                    </aside>
                </>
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

function PendingRecommendationCard({
    rec,
    capabilities,
    onAccept,
    onReject,
}: {
    rec: GptRecommendationViewModel;
    capabilities: WorkspaceCapabilities;
    onAccept: () => void;
    onReject: () => void;
}) {
    const { auth } = usePage<{ auth?: Auth }>().props;
    const isAdmin =
        auth?.role === 'system_administrator' ||
        auth?.role === 'admin' ||
        auth?.prototype_role === 'system_administrator';
    const hasProposedResources =
        (rec.proposed_personnel?.length ?? 0) > 0 ||
        (rec.proposed_assets?.length ?? 0) > 0;

    if (rec.purpose === 'dispatch_blocker_resolution') {
        return (
            <SectionCard
                data-testid={`gpt-recommendation-card-${rec.id}`}
                className="space-y-3 p-5"
            >
                <h4 className="text-sm font-semibold text-ink">
                    Resource blocker advice #{rec.id} · Dispatch #
                    {rec.subject_id}
                </h4>
                <RecommendationDetails rec={rec} />
                {capabilities.decide_gpt_recommendation && (
                    <Button size="sm" variant="secondary" onClick={onReject}>
                        Dismiss advice
                    </Button>
                )}
            </SectionCard>
        );
    }

    return (
        <SectionCard
            data-testid={`gpt-recommendation-card-${rec.id}`}
            className="space-y-4 border-line bg-surface p-5 shadow-sm"
        >
            {/* Header / Purpose & 15-Minute Expiry Countdown */}
            <div className="flex items-start justify-between border-b border-line pb-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-ink">
                            {rec.purpose.replace('_', ' ').toUpperCase()}
                        </span>
                        <span className="text-xs text-ink-soft">
                            Suggested · advisory only
                        </span>
                        {isAdmin && (
                            <span className="font-mono text-xs text-ink-soft">
                                {rec.model}
                            </span>
                        )}
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-ink">
                        Advisory Proposal #{rec.id} · Dispatch #{rec.subject_id}
                    </h4>
                </div>

                {/* Expiry countdown indicator */}
                <Gpt15MinCountdown
                    expiresAt={rec.expires_at}
                    expiresInSeconds={rec.expires_in_seconds}
                />
            </div>

            {/* Prompt context summary */}
            {rec.prompt_summary && (
                <div className="rounded-lg bg-surface-subtle p-2.5 text-xs text-ink-soft">
                    <span className="font-semibold text-ink">
                        Prompt Context:
                    </span>{' '}
                    {rec.prompt_summary}
                </div>
            )}

            {/* Explainability & Assumptions Details */}
            <RecommendationDetails rec={rec} />

            {/* Proposed Resource Plan */}
            <div className="space-y-2 text-xs">
                <h5 className="font-semibold text-ink">
                    Proposed Resource Plan:
                </h5>

                {!hasProposedResources && (
                    <p className="rounded-lg border border-dashed border-line bg-surface p-2.5 text-ink-soft">
                        No crew or equipment was proposed.
                    </p>
                )}

                {rec.proposed_personnel &&
                    rec.proposed_personnel.length > 0 && (
                        <div className="space-y-1 rounded-lg border border-line bg-surface p-2.5">
                            <div className="flex items-center gap-1.5 font-semibold text-ink">
                                <User
                                    className="h-3.5 w-3.5 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <span>
                                    Personnel ({rec.proposed_personnel.length}):
                                </span>
                            </div>
                            <ul className="grid gap-1 pl-4 sm:grid-cols-2">
                                {rec.proposed_personnel.map((p, idx) => (
                                    <li key={idx} className="text-ink">
                                        <strong className="font-medium">
                                            {p.name || `User #${p.user_id}`}
                                        </strong>{' '}
                                        <span className="text-ink-soft">
                                            ({humanize(p.assignment_type)}
                                            {p.role &&
                                            humanize(p.role) !==
                                                humanize(p.assignment_type)
                                                ? ` · ${humanize(p.role)}`
                                                : ''}
                                            )
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                {rec.proposed_assets && rec.proposed_assets.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-line bg-surface p-2.5">
                        <div className="flex items-center gap-1.5 font-semibold text-ink">
                            <Truck
                                className="h-3.5 w-3.5 text-ink-soft"
                                aria-hidden="true"
                            />
                            <span>Assets ({rec.proposed_assets.length}):</span>
                        </div>
                        <ul className="grid gap-1 pl-4 sm:grid-cols-2">
                            {rec.proposed_assets.map((a, idx) => {
                                const assetLabel = a.name
                                    ? a.asset_code && a.asset_code !== a.name
                                        ? `${a.asset_code} · ${a.name}`
                                        : a.name
                                    : a.asset_code ||
                                      `Asset #${a.operational_asset_id}`;

                                return (
                                    <li key={idx} className="text-ink">
                                        <strong className="font-medium">
                                            {assetLabel}
                                        </strong>{' '}
                                        <span className="text-ink-soft">
                                            ({humanize(a.assignment_type)}
                                            {a.capacity
                                                ? ` · ${a.capacity}`
                                                : ''}
                                            )
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                )}
            </div>

            {/* Conflict Check Results */}
            {rec.conflicts && rec.conflicts.length > 0 ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft/40 p-3 text-xs text-danger-strong">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                        <span className="font-semibold">
                            Conflict Check Warnings:
                        </span>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            {rec.conflicts.map((c, i) => (
                                <li key={i}>
                                    {typeof c === 'string'
                                        ? c
                                        : String(
                                              c.reason ||
                                                  c.message ||
                                                  JSON.stringify(c),
                                          )}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            ) : hasProposedResources ? (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-soft/30 px-3 py-2 text-xs text-success-strong">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    <span>
                        No schedule overlaps or credential conflicts were found
                        for the proposed crew and equipment.
                    </span>
                </div>
            ) : null}

            {/* Footer / Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-xs">
                {isAdmin && (
                    <span className="text-ink-soft">
                        Requested by{' '}
                        <strong className="font-medium text-ink">
                            {rec.requested_by.name}
                        </strong>
                    </span>
                )}

                {capabilities.decide_gpt_recommendation && (
                    <div className="flex items-center gap-2">
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={onReject}
                        >
                            <XCircle
                                className="mr-1.5 h-3.5 w-3.5 text-danger-strong"
                                aria-hidden="true"
                            />
                            Reject Proposal
                        </Button>
                        {!isAdmin && (
                            <Button
                                size="sm"
                                variant="primary"
                                onClick={onAccept}
                            >
                                <CheckCircle
                                    className="mr-1.5 h-3.5 w-3.5 text-success-strong"
                                    aria-hidden="true"
                                />
                                Accept & Apply Plan
                            </Button>
                        )}
                    </div>
                )}
            </div>
        </SectionCard>
    );
}

export function RecommendationDetails({
    rec,
}: {
    rec: GptRecommendationViewModel;
}) {
    const { auth } = usePage<{ auth?: Auth }>().props;
    const isAdmin =
        auth?.role === 'system_administrator' ||
        auth?.role === 'admin' ||
        auth?.prototype_role === 'system_administrator';

    if (rec.purpose === 'dispatch_blocker_resolution') {
        const blocker = rec.recommendation.blocker as
            { code?: string; reasons?: string[] } | undefined;

        return (
            <div className="space-y-2 text-xs text-ink-soft">
                <p className="font-medium text-ink">
                    {humanize(blocker?.code ?? 'resource blocker')}
                </p>
                {blocker?.reasons?.[0] && <p>{blocker.reasons[0]}</p>}
                <p>{String(rec.recommendation.summary ?? '')}</p>
                {(rec.blocker_options ?? []).map((option) => (
                    <div
                        key={option.id}
                        className="rounded-lg border border-line p-2"
                    >
                        <p className="font-medium text-ink">
                            {option.candidate_name ??
                                `Resource #${option.candidate_id}`}
                        </p>
                        <p>{option.explanation}</p>
                        {rec.status === 'pending_review' &&
                            !rec.is_expired &&
                            !rec.is_stale && (
                                <Link
                                    href={`/operations/dispatch-jobs/${rec.subject_id}?${new URLSearchParams({ advice_id: String(rec.id), option_id: String(option.id) })}`}
                                    className="rounded-sm font-medium text-ink underline focus-visible:outline-2 focus-visible:outline-focus-ring"
                                >
                                    Review in assignment workflow
                                </Link>
                            )}
                    </div>
                ))}
            </div>
        );
    }

    const recommendation = rec.recommendation ?? {};
    const reasons = Array.isArray(recommendation.reasons)
        ? recommendation.reasons
        : [];
    const assumptions = Array.isArray(recommendation.assumptions)
        ? recommendation.assumptions
        : [];

    return (
        <div className="space-y-2.5 rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
            {/* Explanation Reasons */}
            {reasons.length > 0 && (
                <div>
                    <span className="font-semibold text-ink">
                        Advisory Reasons &amp; Rationale:
                    </span>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink">
                        {reasons.map((r, i) => (
                            <li key={i}>{String(r)}</li>
                        ))}
                    </ul>
                </div>
            )}

            {/* Assumptions */}
            {assumptions.length > 0 && (
                <div
                    className={cn(
                        reasons.length > 0 && 'border-t border-line/60 pt-2',
                    )}
                >
                    <span className="font-semibold text-ink">
                        Operational Assumptions:
                    </span>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-soft">
                        {assumptions.map((a, i) => (
                            <li key={i}>{String(a)}</li>
                        ))}
                    </ul>
                </div>
            )}

            {rec.error_message && (
                <div
                    className="rounded border border-danger/30 bg-danger-soft p-2 text-danger-strong"
                    role="alert"
                >
                    {rec.error_message}
                </div>
            )}

            {rec.response_summary && !reasons.length && (
                <div className="border-t border-line/60 pt-2">
                    <span className="font-semibold text-ink">
                        Synthesis Summary:
                    </span>{' '}
                    <span className="text-ink">{rec.response_summary}</span>
                </div>
            )}

            {/* Collapsible Telemetry & Cost Section (Admin / Developer Audit Only) */}
            {isAdmin && (
                <details className="group border-t border-line/60 pt-2">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-medium text-ink-soft hover:text-ink">
                        <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink">
                                Admin Telemetry:
                            </span>
                            <span className="font-mono">{rec.model}</span>
                            {rec.latency_ms !== null && (
                                <span>· {rec.latency_ms} ms</span>
                            )}
                            {rec.cost_usd !== null && (
                                <span className="font-semibold text-ink">
                                    · ${rec.cost_usd.toFixed(4)}
                                </span>
                            )}
                        </span>
                        <span className="text-[10px] text-ink-soft transition-transform group-open:rotate-180">
                            ▼
                        </span>
                    </summary>
                    <div className="mt-2.5 grid gap-2 border-t border-line/40 pt-2 text-[11px] sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                            <span className="font-semibold text-ink">
                                Freshness:
                            </span>{' '}
                            {rec.generated_at
                                ? formatDateTime(rec.generated_at)
                                : 'Not generated yet'}
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Model:
                            </span>{' '}
                            <span className="font-mono">{rec.model}</span>
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Latency:
                            </span>{' '}
                            {rec.latency_ms !== null
                                ? `${rec.latency_ms} ms`
                                : '—'}
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Token Usage:
                            </span>{' '}
                            {rec.usage
                                ? `${rec.usage.total_tokens.toLocaleString()} tokens (${rec.usage.prompt_tokens} in / ${rec.usage.completion_tokens} out)`
                                : 'Not available'}
                        </div>
                        <div>
                            <span className="font-semibold text-ink">
                                Requested By:
                            </span>{' '}
                            <span>{rec.requested_by.name}</span>
                        </div>
                        <div className="sm:col-span-2 lg:col-span-2">
                            <span className="font-semibold text-ink">
                                Cost / Budget Ceiling:
                            </span>{' '}
                            <span className="font-semibold text-ink">
                                {rec.cost_usd !== null
                                    ? `$${rec.cost_usd.toFixed(4)}`
                                    : 'N/A'}
                            </span>{' '}
                            <span className="text-[10px] text-ink-soft">
                                ($0.05 ceiling per proposal)
                            </span>
                        </div>
                    </div>
                </details>
            )}
        </div>
    );
}

function Gpt15MinCountdown({
    expiresAt,
    expiresInSeconds,
}: {
    expiresAt: string | null;
    expiresInSeconds?: number;
}) {
    const [remainingSec, setRemainingSec] = useState<number | null>(() => {
        if (typeof expiresInSeconds === 'number') {
            return Math.max(0, expiresInSeconds);
        }

        if (expiresAt) {
            const diff = Math.floor(
                (new Date(expiresAt).getTime() - Date.now()) / 1000,
            );

            return Math.max(0, diff);
        }

        // No recorded expiry: show nothing rather than an invented timer.
        return null;
    });

    useEffect(() => {
        if (remainingSec === null || remainingSec <= 0) {
            return;
        }

        const interval = window.setInterval(() => {
            setRemainingSec((prev) =>
                prev === null ? null : Math.max(0, prev - 1),
            );
        }, 1000);

        return () => window.clearInterval(interval);
    }, [remainingSec]);

    if (remainingSec === null) {
        return null;
    }

    const isUrgent = remainingSec < 180; // under 3 mins
    const hours = Math.floor(remainingSec / 3600);
    const mins = Math.floor((remainingSec % 3600) / 60);
    const secs = remainingSec % 60;
    const remaining =
        hours > 0
            ? `${hours} h ${mins} m`
            : `${mins}:${secs < 10 ? `0${secs}` : secs}`;

    if (remainingSec === 0) {
        return (
            <span className="inline-flex items-center gap-1 rounded bg-danger-soft px-2 py-1 text-xs font-semibold text-danger-strong">
                <AlertCircle className="h-3.5 w-3.5" />
                Proposal Expired
            </span>
        );
    }

    return (
        <div
            className={cn(
                'flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold shadow-2xs',
                isUrgent
                    ? 'bg-danger-soft text-danger-strong'
                    : 'bg-warning-soft text-warning-strong',
            )}
            title="Proposals must be decided before they expire"
        >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">Expires in {remaining}</span>
        </div>
    );
}

function remainingRecordedRequirements(
    job: DispatchJobViewModel | undefined,
    rec: GptRecommendationViewModel,
    selectedPersonnelIds: number[],
    selectedAssetIds: number[],
): string[] {
    if (!job?.resource_requirements) {
        return [];
    }

    const counts = {
        personnel: new Map<string, number>(),
        assets: new Map<string, number>(),
    };
    const add = (kind: 'personnel' | 'assets', type: string) => {
        counts[kind].set(type, (counts[kind].get(type) ?? 0) + 1);
    };
    job.personnel_assignments.forEach((assignment) =>
        add('personnel', assignment.type),
    );
    job.asset_assignments.forEach((assignment) =>
        add('assets', assignment.type),
    );
    const assignedPeople = new Set(
        job.personnel_assignments.map((item) => item.user_id),
    );
    const assignedAssets = new Set(
        job.asset_assignments.map((item) => item.operational_asset_id),
    );
    rec.proposed_personnel?.forEach((person) => {
        if (
            selectedPersonnelIds.includes(person.user_id) &&
            !assignedPeople.has(person.user_id)
        ) {
            add('personnel', person.assignment_type);
        }
    });
    rec.proposed_assets?.forEach((asset) => {
        if (
            selectedAssetIds.includes(asset.operational_asset_id) &&
            !assignedAssets.has(asset.operational_asset_id)
        ) {
            add('assets', asset.assignment_type);
        }
    });

    const remaining: string[] = [];

    for (const kind of ['personnel', 'assets'] as const) {
        for (const [type, required] of Object.entries(
            job.resource_requirements[kind],
        )) {
            const missing = required - (counts[kind].get(type) ?? 0);

            if (missing > 0) {
                const resource = humanize(type);
                remaining.push(
                    `${missing} ${resource}${missing === 1 ? '' : 's'}`,
                );
            }
        }
    }

    return remaining;
}

export function AcceptGptModal({
    rec,
    job,
    manualAssignmentUrl,
    onClose,
    returnFocusTo,
    initialPersonnelIds,
    initialAssetIds,
    focusCancel = false,
}: {
    rec: GptRecommendationViewModel;
    job?: DispatchJobViewModel;
    manualAssignmentUrl?: string;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
    initialPersonnelIds?: number[];
    initialAssetIds?: number[];
    focusCancel?: boolean;
}) {
    const [selectedPersonnelIds, setSelectedPersonnelIds] = useState<number[]>(
        () =>
            initialPersonnelIds ??
            (rec.proposed_personnel ?? []).map((p) => p.user_id),
    );
    const [selectedAssetIds, setSelectedAssetIds] = useState<number[]>(
        () =>
            initialAssetIds ??
            (rec.proposed_assets ?? []).map((a) => a.operational_asset_id),
    );
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const togglePersonnel = (userId: number) => {
        setSelectedPersonnelIds((prev) =>
            prev.includes(userId)
                ? prev.filter((id) => id !== userId)
                : [...prev, userId],
        );
    };

    const toggleAsset = (assetId: number) => {
        setSelectedAssetIds((prev) =>
            prev.includes(assetId)
                ? prev.filter((id) => id !== assetId)
                : [...prev, assetId],
        );
    };

    const hasProposedResources =
        (rec.proposed_personnel?.length ?? 0) > 0 ||
        (rec.proposed_assets?.length ?? 0) > 0;
    const totalSelected = selectedPersonnelIds.length + selectedAssetIds.length;
    const remainingRequirements = remainingRecordedRequirements(
        job,
        rec,
        selectedPersonnelIds,
        selectedAssetIds,
    );
    const partialPlan = remainingRequirements.length > 0;

    function handleSubmit(e: FormEvent) {
        e.preventDefault();
        setError(null);
        setProcessing(true);

        router.post(
            `/operations/gpt-recommendations/${rec.id}/accept`,
            {
                selected_personnel_ids: selectedPersonnelIds,
                selected_asset_ids: selectedAssetIds,
            },
            {
                onSuccess: () => onClose(),
                onError: (errors) => setError(Object.values(errors).join(' ')),
                onFinish: () => {
                    setProcessing(false);
                },
            },
        );
    }

    return (
        <Modal
            open
            size="sm"
            onClose={() => {
                if (!processing) {
                    onClose();
                }
            }}
            closeOnEscape={!processing}
            closeOnBackdrop={!processing}
            returnFocusTo={returnFocusTo}
            title={
                <span className="flex items-center gap-3 text-success-strong">
                    <CheckCircle className="h-6 w-6" aria-hidden="true" />
                    {partialPlan
                        ? 'Review partial assignment'
                        : 'Review crew & equipment'}
                </span>
            }
            description={`Review selected resources for Dispatch #${rec.subject_id}. Availability and job requirements will be checked again before saving.`}
        >
            <div className="space-y-4">
                {partialPlan && (
                    <div className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-ink">
                        <p className="font-semibold">
                            Still required after this save
                        </p>
                        <ul className="mt-1 list-disc pl-5">
                            {remainingRequirements.map((requirement) => (
                                <li key={requirement}>{requirement}</li>
                            ))}
                        </ul>
                        <p className="mt-2 text-xs text-ink-soft">
                            Saving these resources does not make the dispatch
                            ready to activate.
                        </p>
                        {manualAssignmentUrl && (
                            <Link
                                href={manualAssignmentUrl}
                                className="mt-2 inline-flex min-h-11 items-center rounded-sm font-medium text-ink underline focus-visible:outline-2 focus-visible:outline-focus-ring"
                            >
                                Find remaining resources manually
                            </Link>
                        )}
                    </div>
                )}
                {Boolean(rec.conflicts?.length) && (
                    <div className="border-warning-subtle flex items-start gap-2 rounded-lg border bg-warning-soft p-3 text-xs text-warning-strong">
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold">
                                Review these constraints before confirming
                            </p>
                            <ul className="mt-1 list-disc space-y-1 pl-4 break-words">
                                {rec.conflicts.map((conflict, index) => (
                                    <li key={index}>
                                        {typeof conflict === 'string'
                                            ? conflict
                                            : String(
                                                  conflict.reason ??
                                                      conflict.message ??
                                                      'Review this constraint in the advisory.',
                                              )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                )}

                <div className="space-y-1.5 rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                    <p className="font-semibold text-ink">Resources to apply</p>
                    <ul className="space-y-2 pt-1 text-ink-soft">
                        {(rec.proposed_personnel ?? []).map((person) => {
                            const isSelected = selectedPersonnelIds.includes(
                                person.user_id,
                            );
                            const displayName =
                                person.name || `Crew member #${person.user_id}`;

                            return (
                                <li
                                    key={`${person.user_id}-${person.assignment_type}`}
                                >
                                    <label
                                        className={cn(
                                            'flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md p-2 transition-colors',
                                            isSelected
                                                ? 'bg-surface'
                                                : 'bg-transparent opacity-60',
                                        )}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() =>
                                                togglePersonnel(person.user_id)
                                            }
                                            aria-label={`Select ${displayName}`}
                                            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                            disabled={processing}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <span className="font-medium text-ink">
                                                {displayName}
                                            </span>{' '}
                                            · {humanize(person.assignment_type)}
                                            {person.role &&
                                                humanize(person.role) !==
                                                    humanize(
                                                        person.assignment_type,
                                                    ) && (
                                                    <span className="text-ink-soft">
                                                        {' '}
                                                        ({humanize(person.role)}
                                                        )
                                                    </span>
                                                )}
                                        </div>
                                    </label>
                                </li>
                            );
                        })}
                        {(rec.proposed_assets ?? []).map((asset) => {
                            const isSelected = selectedAssetIds.includes(
                                asset.operational_asset_id,
                            );
                            const assetLabel = asset.name
                                ? asset.asset_code &&
                                  asset.asset_code !== asset.name
                                    ? `${asset.asset_code} · ${asset.name}`
                                    : asset.name
                                : asset.asset_code ||
                                  `Equipment #${asset.operational_asset_id}`;

                            return (
                                <li
                                    key={`${asset.operational_asset_id}-${asset.assignment_type}`}
                                >
                                    <label
                                        className={cn(
                                            'flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md p-2 transition-colors',
                                            isSelected
                                                ? 'bg-surface'
                                                : 'bg-transparent opacity-60',
                                        )}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() =>
                                                toggleAsset(
                                                    asset.operational_asset_id,
                                                )
                                            }
                                            aria-label={`Select ${assetLabel}`}
                                            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer rounded accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                            disabled={processing}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <span className="font-medium text-ink">
                                                {assetLabel}
                                            </span>{' '}
                                            · {humanize(asset.assignment_type)}
                                            {asset.capacity && (
                                                <span className="text-ink-soft">
                                                    {' '}
                                                    ({asset.capacity})
                                                </span>
                                            )}
                                        </div>
                                    </label>
                                </li>
                            );
                        })}
                    </ul>
                    {!rec.proposed_personnel?.length &&
                        !rec.proposed_assets?.length && (
                            <p className="text-ink-soft">
                                No resource changes proposed. Confirming records
                                your acceptance of this advisory.
                            </p>
                        )}
                </div>

                {error && (
                    <p role="alert" className="text-sm text-danger">
                        {error}
                    </p>
                )}
                <form
                    onSubmit={handleSubmit}
                    className="flex justify-end gap-3 pt-2"
                >
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onClose}
                        disabled={processing}
                        autoFocus={focusCancel || undefined}
                        data-autofocus={focusCancel ? '' : undefined}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={
                            processing ||
                            (hasProposedResources && totalSelected === 0)
                        }
                    >
                        {processing
                            ? 'Applying Assignment…'
                            : hasProposedResources
                              ? totalSelected === 0
                                  ? 'Confirm & Apply Selected'
                                  : partialPlan
                                    ? remainingRequirements.length === 1
                                        ? `Save ${formatResourceCount(selectedPersonnelIds.length, selectedAssetIds.length)}; ${remainingRequirements[0]} still required`
                                        : `Save ${formatResourceCount(selectedPersonnelIds.length, selectedAssetIds.length)}; requirements remain`
                                    : `Confirm & Apply ${formatResourceCount(selectedPersonnelIds.length, selectedAssetIds.length)}`
                              : 'Confirm & Apply Resource Plan'}
                    </Button>
                </form>
            </div>
        </Modal>
    );
}

export function RejectGptModal({
    rec,
    onClose,
    returnFocusTo,
}: {
    rec: GptRecommendationViewModel;
    onClose: () => void;
    returnFocusTo?: HTMLElement | null;
}) {
    const form = useForm({
        reason: '',
    });

    function handleSubmit(e: FormEvent) {
        e.preventDefault();

        form.post(`/operations/gpt-recommendations/${rec.id}/reject`, {
            onSuccess: () => onClose(),
        });
    }

    void returnFocusTo;

    return (
        <DestructiveDialog
            open
            size="md"
            onClose={() => {
                if (!form.processing) {
                    onClose();
                }
            }}
            title="Reject proposal"
            consequence={`Marks Recommendation #${rec.id} as rejected and records an audit event. No dispatch data changes.`}
            confirmLabel={form.processing ? 'Rejecting…' : 'Reject proposal'}
            safeLabel="Keep proposal"
            formId="reject-gpt-proposal-form"
            busy={form.processing}
        >
            <form
                id="reject-gpt-proposal-form"
                onSubmit={handleSubmit}
                className="space-y-4"
            >
                <div>
                    <label
                        htmlFor="reject-gpt-reason"
                        className="mb-1 block text-xs font-semibold text-ink uppercase"
                    >
                        Rejection Reason (Optional)
                    </label>
                    <input
                        id="reject-gpt-reason"
                        type="text"
                        className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        placeholder="e.g. Driver requested off shift / Site requires 80T crane instead"
                        value={form.data.reason}
                        onChange={(e) => form.setData('reason', e.target.value)}
                    />
                    {form.errors.reason && (
                        <p className="mt-1 text-xs text-danger">
                            {form.errors.reason}
                        </p>
                    )}
                </div>
            </form>
        </DestructiveDialog>
    );
}
