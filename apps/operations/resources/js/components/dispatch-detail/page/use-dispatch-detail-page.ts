import { router, usePage } from '@inertiajs/react';
import type React from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import {
    firstErrorMessage,
    getSafeReturnTo,
} from '@/components/dispatch-detail/dispatch-detail-helpers';
import {
    deriveNextAction,
    deriveReadiness,
} from '@/components/dispatch-detail/next-action';
import { useActivation } from '@/components/dispatch-detail/use-activation';
import { useDispatchAssignment } from '@/components/dispatch-detail/use-dispatch-assignment';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';
import type {
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    GptRecommendationViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import {
    ASSIGN_HASHES,
    candidateData,
    candidatePageError,
    candidatePageVersion,
    extractHash,
    hasCandidateData,
    isCandidatePage,
    isResourceCoverageReturn,
} from './dispatch-detail-page-helpers';

export function useDispatchDetailPage({
    job,
    personnel_candidates: personnelCandidatePage,
    asset_candidates: assetCandidatePage,
    activation,
    execution,
    capabilities,
    project_context,
    advice_prefill,
    suggestion_prefill,
    advice_notice,
    pending_approval,
    latest_gpt_recommendation,
    navigation = [],
    badges,
    timeline = [],
}: DispatchDetailPageProps) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const { flash, errors, auth } = usePage().props;
    const pageUrl = usePage().url;
    const personnelCandidates = candidateData<PersonnelCandidateViewModel>(
        personnelCandidatePage,
    );
    const assetCandidates =
        candidateData<AssetCandidateViewModel>(assetCandidatePage);
    const personnelPage = isCandidatePage<PersonnelCandidateViewModel>(
        personnelCandidatePage,
    )
        ? personnelCandidatePage
        : undefined;
    const assetPage = isCandidatePage<AssetCandidateViewModel>(
        assetCandidatePage,
    )
        ? assetCandidatePage
        : undefined;
    const candidatesReady =
        !capabilities.view_assignment_candidates ||
        (hasCandidateData(personnelCandidatePage) &&
            hasCandidateData(assetCandidatePage));
    const failedCandidateProps = [
        candidatePageError(personnelCandidatePage)
            ? 'personnel_candidates'
            : null,
        candidatePageError(assetCandidatePage) ? 'asset_candidates' : null,
    ].filter((prop): prop is 'personnel_candidates' | 'asset_candidates' =>
        Boolean(prop),
    );
    const reloadCandidateProps =
        failedCandidateProps.length > 0
            ? failedCandidateProps
            : ['personnel_candidates', 'asset_candidates'];
    const evaluatedVersion = [personnelCandidatePage, assetCandidatePage]
        .map(candidatePageVersion)
        .find((version) => version !== null && version !== job.version);
    const candidatesStale = candidatesReady && evaluatedVersion !== undefined;
    const candidateError =
        candidatePageError(personnelCandidatePage) ??
        candidatePageError(assetCandidatePage);

    const {
        form,
        hasPendingSelections,
        selectedPersonnelCandidates,
        selectedAssetCandidates,
        personnelCandidatesForConsumers,
        assetCandidatesForConsumers,
        rememberPersonnelCandidates,
        rememberAssetCandidates,
        togglePersonnel,
        toggleAsset,
        submit,
        clearSelections,
        confirmAndLeave,
    } = useDispatchAssignment(
        job.id,
        {
            personnel: personnelCandidates,
            assets: assetCandidates,
        },
        2,
        job.version,
        advice_prefill,
        suggestion_prefill,
    );
    const [leaveTarget, setLeaveTarget] = useState<
        'origin' | 'overview' | null
    >(null);
    const [reopenRequestKey, setReopenRequestKey] = useState(0);
    const activationRequest = useActivation(job);
    const [activateConfirmOpen, setActivateConfirmOpen] = useState(false);
    const activationBlocked =
        activationRequest.blockers.length > 0 && !activationRequest.stale;
    // v3: the job opens on the M14 overview; "Assign crew & equipment" opens
    // the picker (M04) on the same page, so the assignment form is unchanged.
    const [assignMode, setAssignMode] = useState(
        () =>
            Boolean(advice_prefill) ||
            Boolean(suggestion_prefill) ||
            ASSIGN_HASHES.includes(extractHash(pageUrl)),
    );
    const [prevJobId, setPrevJobId] = useState(job.id);
    const [prevPageUrl, setPrevPageUrl] = useState(pageUrl);

    if (job.id !== prevJobId) {
        setPrevJobId(job.id);
        setPrevPageUrl(pageUrl);
        const hash = extractHash(pageUrl);
        setAssignMode(
            Boolean(advice_prefill) ||
                Boolean(suggestion_prefill) ||
                ASSIGN_HASHES.includes(hash),
        );
    } else if (pageUrl !== prevPageUrl) {
        setPrevPageUrl(pageUrl);
        const hash = extractHash(pageUrl);

        if (
            Boolean(advice_prefill) ||
            Boolean(suggestion_prefill) ||
            ASSIGN_HASHES.includes(hash)
        ) {
            if (!assignMode) {
                setAssignMode(true);
            }
        }
    }

    useEffect(() => {
        const syncFromHash = () => {
            const hash = window.location.hash;
            setAssignMode(
                Boolean(advice_prefill) ||
                    Boolean(suggestion_prefill) ||
                    ASSIGN_HASHES.includes(hash),
            );
        };

        window.addEventListener('hashchange', syncFromHash);

        return () => window.removeEventListener('hashchange', syncFromHash);
    }, [advice_prefill, suggestion_prefill]);
    const [pinOpen, setPinOpen] = useState(false);
    const [requirementsOpen, setRequirementsOpen] = useState(false);
    const [rentalCancelOpen, setRentalCancelOpen] = useState(false);
    const [rentalCancelReason, setRentalCancelReason] = useState('');
    const [rentalCancelError, setRentalCancelError] = useState<string | null>(
        null,
    );
    const [rentalCancelPending, setRentalCancelPending] = useState(false);
    const rentalCancelReasonId = useId();
    const rentalCancelErrorId = useId();
    const rentalCancelTextareaRef = useRef<HTMLTextAreaElement | null>(null);
    const [gptBusy, setGptBusy] = useState(false);
    const [gptError, setGptError] = useState<string | null>(null);
    const [gptPollingCycle, setGptPollingCycle] = useState(0);
    const [gptPollingStoppedFor, setGptPollingStoppedFor] = useState<
        string | null
    >(null);
    const [gptAcceptOpen, setGptAcceptOpen] =
        useState<GptRecommendationViewModel | null>(null);
    const [gptRejectOpen, setGptRejectOpen] =
        useState<GptRecommendationViewModel | null>(null);
    const [gptModalTrigger, setGptModalTrigger] = useState<HTMLElement | null>(
        null,
    );
    const [rescheduleOpen, setRescheduleOpen] = useState(false);
    const [rescheduleStart, setRescheduleStart] = useState('');
    const [rescheduleEnd, setRescheduleEnd] = useState('');
    const [rescheduleReason, setRescheduleReason] = useState('');
    const [rescheduleError, setRescheduleError] = useState<string | null>(null);
    const [rescheduleFieldErrors, setRescheduleFieldErrors] = useState<
        Record<string, string>
    >({});
    const [reschedulePending, setReschedulePending] = useState(false);
    const rescheduleReasonId = useId();
    const rescheduleStartId = useId();
    const rescheduleEndId = useId();
    const [anotherDispatchOpen, setAnotherDispatchOpen] = useState(false);
    const [anotherStart, setAnotherStart] = useState('');
    const [anotherEnd, setAnotherEnd] = useState('');
    const [anotherError, setAnotherError] = useState<string | null>(null);
    const [anotherFieldErrors, setAnotherFieldErrors] = useState<
        Record<string, string>
    >({});
    const [anotherPending, setAnotherPending] = useState(false);
    const anotherStartId = useId();
    const anotherEndId = useId();
    const canCancelRental = Boolean(
        job.source?.type === 'rental_reservation' &&
        job.source.can_cancel &&
        job.source.id,
    );
    const canCreateAnotherDispatch = Boolean(
        job.source?.type === 'service_request' &&
        job.source.can_create_another_dispatch &&
        job.source.id,
    );
    const openReschedule = () => {
        setRescheduleStart(toLocalDateTimeInput(job.scheduled_start ?? ''));
        setRescheduleEnd(toLocalDateTimeInput(job.scheduled_end ?? ''));
        setRescheduleReason('');
        setRescheduleError(null);
        setRescheduleFieldErrors({});
        setRescheduleOpen(true);
    };
    const submitReschedule = (event: React.FormEvent) => {
        event.preventDefault();

        if (reschedulePending) {
            return;
        }

        if (rescheduleStart.trim() === '' || rescheduleEnd.trim() === '') {
            setRescheduleError('Pick both a new start and end time.');

            return;
        }

        setReschedulePending(true);
        setRescheduleError(null);
        setRescheduleFieldErrors({});
        router.patch(
            `/operations/dispatch-jobs/${job.id}/reschedule`,
            {
                scheduled_start: localDateTimeToIso(rescheduleStart),
                scheduled_end: localDateTimeToIso(rescheduleEnd),
                reason: rescheduleReason.trim() || null,
                version: job.version,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setRescheduleOpen(false);
                    setRescheduleReason('');
                    setRescheduleError(null);
                    setRescheduleFieldErrors({});
                },
                onError: (postErrors) => {
                    const mapped = postErrors as Record<string, string>;
                    setRescheduleFieldErrors(mapped);
                    const first =
                        mapped.version ??
                        mapped.status ??
                        mapped.scheduled_start ??
                        mapped.scheduled_end ??
                        mapped.reason ??
                        Object.values(mapped).find(Boolean);
                    setRescheduleError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not reschedule this dispatch.',
                    );
                },
                onFinish: () => setReschedulePending(false),
            },
        );
    };
    const openCreateAnotherDispatch = () => {
        setAnotherStart(toLocalDateTimeInput(job.scheduled_start ?? ''));
        setAnotherEnd(toLocalDateTimeInput(job.scheduled_end ?? ''));
        setAnotherError(null);
        setAnotherFieldErrors({});
        setAnotherDispatchOpen(true);
    };
    const submitCreateAnotherDispatch = (event: React.FormEvent) => {
        event.preventDefault();

        if (!job.source?.id || anotherPending) {
            return;
        }

        if (anotherStart.trim() === '' || anotherEnd.trim() === '') {
            setAnotherError('Pick both a start and end time.');

            return;
        }

        setAnotherPending(true);
        setAnotherError(null);
        setAnotherFieldErrors({});
        router.post(
            '/operations/dispatch-jobs',
            {
                service_request_id: job.source.id,
                scheduled_start: localDateTimeToIso(anotherStart),
                scheduled_end: localDateTimeToIso(anotherEnd),
                open_schedule: true,
                schedule_date: anotherStart.slice(0, 10),
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setAnotherDispatchOpen(false);
                    setAnotherError(null);
                    setAnotherFieldErrors({});
                },
                onError: (postErrors) => {
                    const mapped = postErrors as Record<string, string>;
                    setAnotherFieldErrors(mapped);
                    const first =
                        mapped.service_request_id ??
                        mapped.scheduled_start ??
                        mapped.scheduled_end ??
                        Object.values(mapped).find(Boolean);
                    setAnotherError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not create another dispatch for this order.',
                    );
                },
                onFinish: () => setAnotherPending(false),
            },
        );
    };
    const submitRentalCancel = (event: React.FormEvent) => {
        event.preventDefault();

        if (!job.source?.id || rentalCancelPending) {
            return;
        }

        const trimmed = rentalCancelReason.trim();

        if (trimmed === '') {
            setRentalCancelError(
                'Enter a reason before cancelling this rental.',
            );
            rentalCancelTextareaRef.current?.focus();

            return;
        }

        setRentalCancelPending(true);
        setRentalCancelError(null);
        router.post(
            `/operations/rental-reservations/${job.source.id}/cancel`,
            { reason: trimmed },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setRentalCancelOpen(false);
                    setRentalCancelReason('');
                    setRentalCancelError(null);
                },
                onError: (postErrors) => {
                    const first =
                        postErrors.reason ??
                        postErrors.status ??
                        Object.values(postErrors).find(Boolean);
                    setRentalCancelError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not cancel this rental reservation.',
                    );
                    rentalCancelTextareaRef.current?.focus();
                },
                onFinish: () => setRentalCancelPending(false),
            },
        );
    };
    const openAssign = () => {
        setAssignMode(true);
        window.history.replaceState(
            window.history.state,
            '',
            '#assignment-summary',
        );
        window.scrollTo({ top: 0 });
    };
    const closeAssign = () => {
        setAssignMode(false);
        window.history.replaceState(
            window.history.state,
            '',
            window.location.pathname + window.location.search,
        );
    };
    const gptPendingKey = latest_gpt_recommendation
        ? `${job.id}:${latest_gpt_recommendation.id}`
        : null;
    const isGptPending =
        latest_gpt_recommendation?.status === 'draft' ||
        latest_gpt_recommendation?.status === 'processing';
    const gptPollingStopped =
        gptPendingKey !== null && gptPollingStoppedFor === gptPendingKey;
    const shouldPollGpt =
        !gptBusy &&
        isGptPending &&
        gptPendingKey !== null &&
        !gptPollingStopped;

    useEffect(() => {
        if (!shouldPollGpt || gptPendingKey === null) {
            return;
        }

        let attempts = 0;
        const maxAttempts = 15;
        const interval = window.setInterval(() => {
            if (attempts >= maxAttempts) {
                window.clearInterval(interval);
                setGptPollingStoppedFor(gptPendingKey);

                return;
            }

            attempts += 1;
            router.reload({
                only: [
                    'latest_gpt_recommendation',
                    'job',
                    'activation',
                    'errors',
                    'flash',
                ],
                preserveUrl: true,
            });
        }, 3500);

        return () => window.clearInterval(interval);
    }, [gptPendingKey, gptPollingCycle, shouldPollGpt]);

    const refreshGptStatus = () => {
        setGptPollingStoppedFor(null);
        setGptPollingCycle((count) => count + 1);
        router.reload({
            only: [
                'latest_gpt_recommendation',
                'job',
                'activation',
                'errors',
                'flash',
            ],
            preserveUrl: true,
        });
    };

    const requestSuggestion = (retry = false) => {
        if (
            retry &&
            (!latest_gpt_recommendation?.is_retryable ||
                !latest_gpt_recommendation.retry_url)
        ) {
            refreshGptStatus();

            return;
        }

        setGptBusy(true);
        setGptError(null);
        setGptPollingStoppedFor(null);
        router.post(
            retry && latest_gpt_recommendation
                ? latest_gpt_recommendation.retry_url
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
                only: [
                    'latest_gpt_recommendation',
                    'job',
                    'activation',
                    'errors',
                    'flash',
                ],
                onError: (postErrors) => {
                    const msg = Object.values(postErrors)
                        .filter(Boolean)
                        .join(' ');
                    setGptError(
                        msg || 'Could not request an AI suggestion right now.',
                    );
                },
                onFinish: () => setGptBusy(false),
            },
        );
    };

    const contextKey = `dispatch-project-return:${job.id}`;
    let storedContext: string | null = null;

    try {
        storedContext =
            typeof window !== 'undefined'
                ? window.sessionStorage.getItem(contextKey)
                : null;
    } catch {
        /* Storage can be disabled; the server context remains available. */
    }

    const contextualReturn = getSafeReturnTo(storedContext, pageUrl);
    const backToOrigin =
        contextualReturn === '/'
            ? (project_context?.return_url ?? '/')
            : contextualReturn;
    const coverageReturnTo: string | null = project_context
        ? contextualReturn !== '/' && isResourceCoverageReturn(contextualReturn)
            ? contextualReturn
            : project_context.return_url
        : null;
    useEffect(() => {
        if (contextualReturn !== '/') {
            try {
                window.sessionStorage.setItem(contextKey, contextualReturn);
            } catch {
                /* Keep navigation working when storage is disabled. */
            }
        }
    }, [contextKey, contextualReturn]);
    const canViewFleetAssets =
        auth?.permissions?.some((permission) =>
            ['fleet.view_all', 'fleet.view_assigned'].includes(permission),
        ) ?? true;
    const canViewEquipmentAssets =
        auth?.permissions?.some((permission) =>
            ['equipment.view_all', 'equipment.view_assigned'].includes(
                permission,
            ),
        ) ?? true;
    const conflictMessage = firstErrorMessage(
        errors.resources,
        errors.resource_requirements,
        errors.status,
        errors.condition,
        errors.reassignment,
        errors.approval,
        errors.version,
        errors.safety,
        errors.project_plan,
        errors.gpt,
        form.errors.personnel,
        form.errors.assets,
    );
    const isCancelled = job.status.value === 'cancelled';
    const isTerminal = isCancelled || job.status.value === 'completed';
    const canSetSitePin = Boolean(capabilities.update_dispatch) && !isTerminal;
    const projectCoverageOnly = Boolean(
        project_context && !capabilities.assign_resources,
    );
    const officeExecution = execution ?? null;
    const isAssignView = officeExecution === null && !isCancelled && assignMode;
    const canViewReports =
        capabilities.view_reports ??
        (navigation.length === 0 ||
            navigation.some((item) => item.id === 'reports'));
    const recVersion = latest_gpt_recommendation?.recommendation?.job_version;
    const assignedPersonnelIds = new Set(
        job.personnel_assignments.map((assignment) => assignment.user_id),
    );
    const assignedAssetIds = new Set(
        job.asset_assignments.map(
            (assignment) => assignment.operational_asset_id,
        ),
    );
    const staleGptRecommendation = Boolean(
        latest_gpt_recommendation &&
        latest_gpt_recommendation.status === 'pending_review' &&
        (typeof recVersion !== 'number' ||
            recVersion !== job.version ||
            (latest_gpt_recommendation.proposed_personnel ?? []).some(
                (person) => assignedPersonnelIds.has(person.user_id),
            ) ||
            (latest_gpt_recommendation.proposed_assets ?? []).some((asset) =>
                assignedAssetIds.has(asset.operational_asset_id),
            )),
    );
    const visibleGptRecommendation =
        latest_gpt_recommendation && staleGptRecommendation
            ? { ...latest_gpt_recommendation, is_stale: true }
            : (latest_gpt_recommendation ?? undefined);

    const picked = {
        personnel: selectedPersonnelCandidates.map(
            (candidate) => candidate.name,
        ),
        assets: selectedAssetCandidates.map((candidate) => candidate.code),
    };
    const readiness = deriveReadiness({ job, activation, picked });
    const nextAction = deriveNextAction({
        job,
        activation,
        capabilities,
        picked,
    });
    const savedNames = [
        ...job.personnel_assignments.map((assignment) => assignment.name),
        ...job.asset_assignments.map((assignment) => assignment.code),
    ];
    const pickedNames = [...picked.personnel, ...picked.assets];
    const showActionBar =
        officeExecution === null &&
        (capabilities.assign_resources || capabilities.activate);
    const reloadCandidates = () =>
        router.reload({
            only: reloadCandidateProps,
            preserveUrl: true,
            preserveErrors: true,
        });
    const showRequirements =
        !project_context &&
        (job.source === null || ['manual', 'direct'].includes(job.source.type));
    const canAssignHere = capabilities.assign_resources && !projectCoverageOnly;

    return {
        job,
        personnelCandidatePage,
        assetCandidatePage,
        activation,
        execution,
        capabilities,
        project_context,
        advice_prefill,
        suggestion_prefill,
        advice_notice,
        pending_approval,
        latest_gpt_recommendation,
        navigation,
        badges,
        timeline,
        flash,
        errors,
        auth,
        pageUrl,
        personnelCandidates,
        assetCandidates,
        personnelPage,
        assetPage,
        candidatesReady,
        failedCandidateProps,
        reloadCandidateProps,
        evaluatedVersion,
        candidatesStale,
        candidateError,
        form,
        hasPendingSelections,
        selectedPersonnelCandidates,
        selectedAssetCandidates,
        personnelCandidatesForConsumers,
        assetCandidatesForConsumers,
        rememberPersonnelCandidates,
        rememberAssetCandidates,
        togglePersonnel,
        toggleAsset,
        submit,
        clearSelections,
        confirmAndLeave,
        leaveTarget,
        setLeaveTarget,
        reopenRequestKey,
        setReopenRequestKey,
        activationRequest,
        activateConfirmOpen,
        setActivateConfirmOpen,
        activationBlocked,
        assignMode,
        setAssignMode,
        prevJobId,
        setPrevJobId,
        prevPageUrl,
        setPrevPageUrl,
        pinOpen,
        setPinOpen,
        requirementsOpen,
        setRequirementsOpen,
        rentalCancelOpen,
        setRentalCancelOpen,
        rentalCancelReason,
        setRentalCancelReason,
        rentalCancelError,
        setRentalCancelError,
        rentalCancelPending,
        setRentalCancelPending,
        rentalCancelReasonId,
        rentalCancelErrorId,
        rentalCancelTextareaRef,
        gptBusy,
        setGptBusy,
        gptError,
        setGptError,
        gptPollingCycle,
        setGptPollingCycle,
        gptPollingStoppedFor,
        setGptPollingStoppedFor,
        gptAcceptOpen,
        setGptAcceptOpen,
        gptRejectOpen,
        setGptRejectOpen,
        gptModalTrigger,
        setGptModalTrigger,
        rescheduleOpen,
        setRescheduleOpen,
        rescheduleStart,
        setRescheduleStart,
        rescheduleEnd,
        setRescheduleEnd,
        rescheduleReason,
        setRescheduleReason,
        rescheduleError,
        setRescheduleError,
        rescheduleFieldErrors,
        setRescheduleFieldErrors,
        reschedulePending,
        setReschedulePending,
        rescheduleReasonId,
        rescheduleStartId,
        rescheduleEndId,
        anotherDispatchOpen,
        setAnotherDispatchOpen,
        anotherStart,
        setAnotherStart,
        anotherEnd,
        setAnotherEnd,
        anotherError,
        setAnotherError,
        anotherFieldErrors,
        setAnotherFieldErrors,
        anotherPending,
        setAnotherPending,
        anotherStartId,
        anotherEndId,
        canCancelRental,
        canCreateAnotherDispatch,
        openReschedule,
        submitReschedule,
        openCreateAnotherDispatch,
        submitCreateAnotherDispatch,
        submitRentalCancel,
        openAssign,
        closeAssign,
        gptPendingKey,
        isGptPending,
        gptPollingStopped,
        shouldPollGpt,
        refreshGptStatus,
        requestSuggestion,
        contextKey,
        storedContext,
        contextualReturn,
        backToOrigin,
        coverageReturnTo,
        canViewFleetAssets,
        canViewEquipmentAssets,
        conflictMessage,
        isCancelled,
        isTerminal,
        canSetSitePin,
        projectCoverageOnly,
        officeExecution,
        isAssignView,
        canViewReports,
        recVersion,
        assignedPersonnelIds,
        assignedAssetIds,
        staleGptRecommendation,
        visibleGptRecommendation,
        picked,
        readiness,
        nextAction,
        savedNames,
        pickedNames,
        showActionBar,
        reloadCandidates,
        showRequirements,
        canAssignHere,
    };
}

export type DispatchDetailPageState = ReturnType<typeof useDispatchDetailPage>;
