import { router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { DispatchAdvisoryCard } from '@/components/workspace/dispatch-advisory-card';
import { DispatchBlockerAdvisory } from '@/components/workspace/dispatch-blocker-advisory';
import {
    AcceptGptModal,
    RecommendationDetails,
    RejectGptModal,
} from '@/components/workspace/gpt-workspace-section';
import { keepPageOnFailure } from '@/lib/background-check';
import {
    acceptsNewAssignments,
    hasProposedResources,
    suggestionPickerUrl,
} from '@/lib/gpt-advice';
import type {
    DispatchJobViewModel,
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export interface DispatchGptAdvisoryProps {
    job: DispatchJobViewModel;
    recommendations?: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
}

function assignmentWorkspaceUrl(jobId: number, returnTo: string): string {
    const query = new URLSearchParams({ return_to: returnTo }).toString();

    return `/operations/dispatch-jobs/${jobId}?${query}`;
}

interface AdvisoryPollingState {
    requesting: boolean;
    requestError: string | null;
    pollingCycle: number;
    pollingStoppedFor: string | null;
}

type AdvisoryPollingAction =
    | { type: 'REQUEST_START' }
    | { type: 'REQUEST_ERROR'; message: string }
    | { type: 'REQUEST_FINISH' }
    | { type: 'POLLING_STOPPED'; key: string }
    | { type: 'REFRESH_STATUS' };

function advisoryPollingReducer(
    state: AdvisoryPollingState,
    action: AdvisoryPollingAction,
): AdvisoryPollingState {
    switch (action.type) {
        case 'REQUEST_START':
            return {
                ...state,
                requesting: true,
                requestError: null,
                pollingStoppedFor: null,
            };
        case 'REQUEST_ERROR':
            return { ...state, requestError: action.message };
        case 'REQUEST_FINISH':
            return { ...state, requesting: false };
        case 'POLLING_STOPPED':
            return { ...state, pollingStoppedFor: action.key };
        case 'REFRESH_STATUS':
            return {
                ...state,
                pollingStoppedFor: null,
                pollingCycle: state.pollingCycle + 1,
            };
    }
}

function LegacyDispatchGptAdvisory({
    job,
    recommendations = [],
    capabilities,
}: DispatchGptAdvisoryProps) {
    const page = usePage();
    const returnTo = page.url;
    const { errors } = page.props;
    const errorBag = `dispatchAdvisory${job.id}`;
    const persistedErrors = errors?.[errorBag];
    const persistedRequestError =
        typeof persistedErrors === 'string'
            ? persistedErrors
            : persistedErrors && typeof persistedErrors === 'object'
              ? Object.values(persistedErrors).join(' ')
              : null;
    const [selectedForAccept, setSelectedForAccept] =
        useState<GptRecommendationViewModel | null>(null);
    const [selectedForReject, setSelectedForReject] =
        useState<GptRecommendationViewModel | null>(null);
    const [modalTrigger, setModalTrigger] = useState<HTMLElement | null>(null);
    const [advisoryState, dispatchAdvisory] = useReducer(
        advisoryPollingReducer,
        {
            requesting: false,
            requestError: null,
            pollingCycle: 0,
            pollingStoppedFor: null,
        },
    );
    const { requesting, requestError, pollingCycle, pollingStoppedFor } =
        advisoryState;
    const recommendation = useMemo(
        () =>
            recommendations
                .filter(
                    (candidate) =>
                        candidate.subject_type === 'dispatch_job' &&
                        candidate.subject_id === job.id &&
                        candidate.purpose === 'dispatch_assignment',
                )
                .reduce<GptRecommendationViewModel | undefined>(
                    (latest, candidate) =>
                        !latest || candidate.id > latest.id
                            ? candidate
                            : latest,
                    undefined,
                ),
        [job.id, recommendations],
    );
    const recommendationVersion = recommendation?.recommendation.job_version;
    const assignedPersonnelIds = new Set(
        job.personnel_assignments.map((assignment) => assignment.user_id),
    );
    const assignedAssetIds = new Set(
        job.asset_assignments.map(
            (assignment) => assignment.operational_asset_id,
        ),
    );
    const staleRecommendation =
        recommendation !== undefined &&
        recommendation.status === 'pending_review' &&
        (typeof recommendationVersion !== 'number' ||
            recommendationVersion !== job.version ||
            (recommendation.proposed_personnel ?? []).some((person) =>
                assignedPersonnelIds.has(person.user_id),
            ) ||
            (recommendation.proposed_assets ?? []).some((asset) =>
                assignedAssetIds.has(asset.operational_asset_id),
            ));
    const visibleRecommendation =
        recommendation && staleRecommendation
            ? { ...recommendation, is_stale: true }
            : recommendation;

    const isPendingRecommendation =
        recommendation?.status === 'draft' ||
        recommendation?.status === 'processing';
    const pendingKey = recommendation ? `${job.id}:${recommendation.id}` : null;
    const pollingStopped =
        pendingKey !== null && pollingStoppedFor === pendingKey;
    const shouldPoll =
        !requesting &&
        isPendingRecommendation &&
        pendingKey !== null &&
        !pollingStopped;

    useEffect(() => {
        if (!shouldPoll || pendingKey === null) {
            return;
        }

        let attempts = 0;
        const maxAttempts = 15;
        const interval = window.setInterval(() => {
            if (attempts >= maxAttempts) {
                window.clearInterval(interval);
                dispatchAdvisory({ type: 'POLLING_STOPPED', key: pendingKey });

                return;
            }

            attempts += 1;
            router.reload({
                only: ['gptRecommendations'],
                ...keepPageOnFailure,
            });
        }, 3500);

        return () => window.clearInterval(interval);
    }, [pendingKey, pollingCycle, shouldPoll]);

    const requestRecommendation = (retry = false) => {
        if (
            retry &&
            (!recommendation?.is_retryable || !recommendation.retry_url)
        ) {
            refreshPendingStatus();

            return;
        }

        dispatchAdvisory({ type: 'REQUEST_START' });
        router.post(
            retry && recommendation
                ? recommendation.retry_url
                : '/operations/gpt-recommendations',
            retry
                ? {}
                : {
                      subject_type: 'dispatch_job',
                      subject_id: job.id,
                      purpose: 'dispatch_assignment',
                  },
            {
                preserveScroll: true,
                errorBag,
                only: ['gptRecommendations', 'errors', 'flash'],
                onError: (errors) =>
                    dispatchAdvisory({
                        type: 'REQUEST_ERROR',
                        message: Object.values(errors).join(' '),
                    }),
                onFinish: () => dispatchAdvisory({ type: 'REQUEST_FINISH' }),
            },
        );
    };

    const refreshPendingStatus = () => {
        dispatchAdvisory({ type: 'REFRESH_STATUS' });
        router.reload({ only: ['gptRecommendations'] });
    };

    return (
        <>
            <DispatchAdvisoryCard
                jobId={job.id}
                recommendation={visibleRecommendation}
                embedded
                automatic={Boolean(capabilities.proactive_gpt_assistance)}
                busy={requesting}
                pollingStopped={pollingStopped}
                canRequest={capabilities.request_gpt_assistance}
                canReview={capabilities.decide_gpt_recommendation}
                canRetry={capabilities.retry_gpt_recommendation}
                canViewHistory={capabilities.view_gpt_governance ?? false}
                error={
                    requesting ? null : (requestError ?? persistedRequestError)
                }
                manualAssignmentUrl={assignmentWorkspaceUrl(job.id, returnTo)}
                onRequest={() => requestRecommendation()}
                onRetry={() => requestRecommendation(true)}
                onRefreshStatus={refreshPendingStatus}
                onReview={(personnelIds, assetIds) => {
                    if (!recommendation || staleRecommendation) {
                        return;
                    }

                    if (hasProposedResources(recommendation)) {
                        router.visit(
                            suggestionPickerUrl(
                                job.id,
                                recommendation,
                                personnelIds,
                                assetIds,
                                returnTo,
                            ),
                        );

                        return;
                    }

                    setModalTrigger(
                        document.activeElement instanceof HTMLElement
                            ? document.activeElement
                            : null,
                    );
                    setSelectedForAccept(recommendation);
                }}
                onReject={() => {
                    if (!recommendation) {
                        return;
                    }

                    setModalTrigger(
                        document.activeElement instanceof HTMLElement
                            ? document.activeElement
                            : null,
                    );
                    setSelectedForReject(recommendation);
                }}
                details={
                    recommendation ? (
                        <RecommendationDetails rec={recommendation} />
                    ) : undefined
                }
            />
            {selectedForAccept && (
                <AcceptGptModal
                    rec={selectedForAccept}
                    job={job}
                    onClose={() => setSelectedForAccept(null)}
                    returnFocusTo={modalTrigger}
                />
            )}
            {selectedForReject && (
                <RejectGptModal
                    rec={selectedForReject}
                    onClose={() => setSelectedForReject(null)}
                    returnFocusTo={modalTrigger}
                />
            )}
        </>
    );
}

export function DispatchGptAdvisory(props: DispatchGptAdvisoryProps) {
    if (props.capabilities.blocker_resolution_enabled) {
        return (
            <DispatchBlockerAdvisory
                job={props.job}
                recommendations={props.recommendations ?? []}
                capabilities={props.capabilities}
            />
        );
    }

    // Default suggestions add resources, which stops at activation (FR-AI-001).
    if (!acceptsNewAssignments(props.job)) {
        return null;
    }

    return <LegacyDispatchGptAdvisory {...props} />;
}
