import { router } from '@inertiajs/react';
import type React from 'react';
import { useEffect, useRef } from 'react';
import {
    firstErrorMessage,
    getSafeReturnTo,
} from '@/components/dispatch-detail/dispatch-detail-helpers';
import {
    deriveNextAction,
    deriveOverviewAction,
    deriveReadiness,
} from '@/components/dispatch-detail/next-action';
import { newCommandId } from '@/lib/command-id';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';
import { isResourceCoverageReturn } from './dispatch-detail-page-helpers';
import type { DispatchDetailPageInputs } from './dispatch-detail-page-inputs';
import type { DispatchDetailPageLocalState } from './use-dispatch-detail-page-state';

export function useDispatchDetailPageActions({
    job,
    activation,
    execution,
    capabilities,
    project_context,
    latest_gpt_recommendation,
    navigation,
    errors,
    auth,
    pageUrl,
    reloadCandidateProps,
    form,
    selectedPersonnelCandidates,
    selectedAssetCandidates,
    assignMode,
    setAssignMode,
    setRentalCancelOpen,
    rentalCancelReason,
    setRentalCancelReason,
    setRentalCancelError,
    rentalCancelPending,
    setRentalCancelPending,
    rentalCancelTextareaRef,
    gptBusy,
    setGptBusy,
    setGptError,
    gptPollingCycle,
    setGptPollingCycle,
    gptPollingStoppedFor,
    setGptPollingStoppedFor,
    setRescheduleOpen,
    rescheduleStart,
    setRescheduleStart,
    rescheduleEnd,
    setRescheduleEnd,
    rescheduleReason,
    setRescheduleReason,
    rescheduleVersion,
    setRescheduleVersion,
    setRescheduleError,
    setRescheduleFieldErrors,
    reschedulePending,
    setReschedulePending,
    setAnotherDispatchOpen,
    anotherStart,
    setAnotherStart,
    anotherEnd,
    setAnotherEnd,
    setAnotherError,
    setAnotherFieldErrors,
    anotherPending,
    setAnotherPending,
}: DispatchDetailPageInputs & DispatchDetailPageLocalState) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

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
        // Empty unless an SOS took the open form away: then it is still here.
        if (rescheduleStart + rescheduleEnd + rescheduleReason === '') {
            setRescheduleStart(toLocalDateTimeInput(job.scheduled_start ?? ''));
            setRescheduleEnd(toLocalDateTimeInput(job.scheduled_end ?? ''));
        }

        setRescheduleVersion(job.version);
        setRescheduleError(null);
        setRescheduleFieldErrors({});
        setRescheduleOpen(true);
    };
    const loadLatestSchedule = () => {
        setRescheduleStart(toLocalDateTimeInput(job.scheduled_start ?? ''));
        setRescheduleEnd(toLocalDateTimeInput(job.scheduled_end ?? ''));
        setRescheduleVersion(job.version);
        setRescheduleError(null);
        setRescheduleFieldErrors({});
    };
    const closeReschedule = () => {
        setRescheduleOpen(false);
        setRescheduleStart('');
        setRescheduleEnd('');
        setRescheduleReason('');
        setRescheduleError(null);
        setRescheduleFieldErrors({});
    };
    const submitReschedule = (event: React.FormEvent) => {
        event.preventDefault();

        if (reschedulePending) {
            return;
        }

        if (rescheduleStart.trim() === '' || rescheduleEnd.trim() === '') {
            setRescheduleError('Pick both a start and end time.');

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
                version: rescheduleVersion,
            },
            {
                preserveScroll: true,
                onSuccess: closeReschedule,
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
    // One id per opened form: sending it twice still makes one dispatch.
    const anotherCommandId = useRef<string | null>(null);
    const openCreateAnotherDispatch = () => {
        anotherCommandId.current = newCommandId();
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
                command_id: anotherCommandId.current ?? newCommandId(),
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
    }, [
        gptPendingKey,
        gptPollingCycle,
        shouldPollGpt,
        setGptPollingStoppedFor,
    ]);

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
        // A refused assignment save says so beside its Save button instead.
        form.errors.version ? undefined : errors.version,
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
        people: selectedPersonnelCandidates.map((candidate) => ({
            name: candidate.name,
            type: candidate.assignment_type,
        })),
        assets: selectedAssetCandidates.map((candidate) => candidate.code),
        units: selectedAssetCandidates.map((candidate) => ({
            code: candidate.code,
            type: candidate.assignment_type,
        })),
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
    const canEditRequirements =
        showRequirements && Boolean(capabilities.update_requirements);
    const canReschedule = Boolean(capabilities.reschedule) && !isTerminal;
    const canCancelDispatch = capabilities.cancel && !isTerminal;
    const overviewAction = deriveOverviewAction({
        job,
        activation,
        capabilities,
        can: {
            assign: canAssignHere,
            requirements: canEditRequirements,
            schedule: canReschedule,
        },
    });

    return {
        canCancelRental,
        canCreateAnotherDispatch,
        openReschedule,
        loadLatestSchedule,
        closeReschedule,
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
        canEditRequirements,
        canReschedule,
        canCancelDispatch,
        overviewAction,
    };
}

export type DispatchDetailPageActions = ReturnType<
    typeof useDispatchDetailPageActions
>;
