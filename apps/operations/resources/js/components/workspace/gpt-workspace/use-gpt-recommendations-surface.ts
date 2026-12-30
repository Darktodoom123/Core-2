import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { keepPageOnFailure } from '@/lib/background-check';
import { csrfHeaders } from '@/lib/csrf';
import type { GptRecommendationViewModel } from '@/types/workspace';
import {
    GOVERNANCE_STATUS_ERROR,
    isRecommendationExpired,
    readGptGovernanceTelemetry,
} from './gpt-recommendation-helpers';
import type { GptGovernanceTelemetry } from './gpt-recommendation-helpers';
import type { GptRecommendationsSurfaceProps } from './gpt-recommendations-surface-props';

export function useGptRecommendationsSurface({
    recommendations = [],
    historyPagination,
    selectedRecommendation,
    capabilities,
    onSectionChange,
}: GptRecommendationsSurfaceProps) {
    // React Compiler cannot compile the try/finally blocks in useGptRecommendationsSurface, so this
    // surface has never been memoised. Keep it opted out until memoisation is tested here.
    'use no memo';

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
                ...keepPageOnFailure,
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

    return {
        recommendations,
        historyPagination,
        selectedRecommendation,
        capabilities,
        onSectionChange,
        selectedForAccept,
        setSelectedForAccept,
        selectedForReject,
        setSelectedForReject,
        selectedForDetails,
        setSelectedForDetails,
        dismissedDeepLinkId,
        setDismissedDeepLinkId,
        modalTrigger,
        setModalTrigger,
        retryingId,
        setRetryingId,
        page,
        selectedId,
        deepLinkedRecommendation,
        recommendationDetails,
        closeDetailsDrawer,
        pollingStoppedFor,
        setPollingStoppedFor,
        telemetry,
        setTelemetry,
        telemetryLoading,
        setTelemetryLoading,
        telemetryError,
        setTelemetryError,
        togglingCircuitBreaker,
        setTogglingCircuitBreaker,
        circuitBreakerError,
        setCircuitBreakerError,
        confirmingPause,
        setConfirmingPause,
        refreshTelemetry,
        setCircuitBreaker,
        clockNow,
        setClockNow,
        pending,
        processing,
        history,
        historyFilter,
        setHistoryFilter,
        acceptedHistoryCount,
        rejectedHistoryCount,
        expiredHistoryCount,
        filteredHistory,
        processingKey,
        pollingStopped,
        refreshRecommendations,
        navigateHistoryPage,
    };
}

export type GptRecommendationsSurfaceState = ReturnType<
    typeof useGptRecommendationsSurface
>;
