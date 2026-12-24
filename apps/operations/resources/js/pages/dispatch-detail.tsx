import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    Check,
    ChevronDown,
    Lock,
    MoreHorizontal,
    UserCheck,
} from 'lucide-react';
import React, {
    Suspense,
    lazy,
    useEffect,
    useId,
    useRef,
    useState,
} from 'react';
import {
    ActivateConfirmDialog,
    ActivationBlockedBanner,
} from '@/components/dispatch-detail/activation-dialogs';
import { AssetCandidates } from '@/components/dispatch-detail/asset-candidates';
import { MobileAssignmentActionBar } from '@/components/dispatch-detail/assignment-action-bars';
import { AssignmentSummary } from '@/components/dispatch-detail/assignment-summary';
import { DispatchAlertBanners } from '@/components/dispatch-detail/dispatch-alert-banners';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import {
    firstErrorMessage,
    getSafeReturnTo,
} from '@/components/dispatch-detail/dispatch-detail-helpers';
import {
    deriveNextAction,
    deriveReadiness,
    describeNeeds,
} from '@/components/dispatch-detail/next-action';
import { PersonnelCandidates } from '@/components/dispatch-detail/personnel-candidates';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import { useActivation } from '@/components/dispatch-detail/use-activation';
import { useDispatchAssignment } from '@/components/dispatch-detail/use-dispatch-assignment';
import {
    Button,
    DateTimePicker,
    DestructiveDialog,
    Modal,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui';
import { DispatchAdvisoryCard } from '@/components/workspace/dispatch-advisory-card';
import {
    AcceptGptModal,
    RecommendationDetails,
    RejectGptModal,
} from '@/components/workspace/gpt-workspace-section';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { localDateTimeToIso, toLocalDateTimeInput } from '@/lib/date-utils';
import { formatWorkWindow } from '@/lib/formatters';
import { hasProposedResources, suggestionPickerUrl } from '@/lib/gpt-advice';
import { cn } from '@/lib/utils';
import { navigationUrl } from '@/lib/workspace-navigation';
import type {
    CandidatePageViewModel,
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    DispatchTimelineEntry,
    GptRecommendationViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';

const FieldExecutionWorkspace = lazy(() =>
    import('@/components/dispatch-detail/field-execution-workspace').then(
        (m) => ({ default: m.FieldExecutionWorkspace }),
    ),
);
const LifecycleControlsPanel = lazy(() =>
    import('@/components/dispatch-detail/lifecycle-controls-panel').then(
        (m) => ({ default: m.LifecycleControlsPanel }),
    ),
);
const ResourceRequirementEditor = lazy(() =>
    import('@/components/dispatch-resource-requirements/requirement-editor').then(
        (m) => ({ default: m.ResourceRequirementEditor }),
    ),
);

const ASSIGNMENT_FORM_ID = 'assignment-selection-form';

const ASSIGN_HASHES = [
    '#assignment-summary',
    '#crew-candidates',
    '#equipment-candidates',
    '#dispatch-context',
    '#dispatch-details',
];

function extractHash(url: string): string {
    const hashIndex = url.indexOf('#');

    if (hashIndex >= 0) {
        return url.slice(hashIndex);
    }

    return typeof window !== 'undefined' ? window.location.hash : '';
}

export default function DispatchDetail({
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

    return (
        <>
            <Head
                title={`${job.reference} ${officeExecution !== null ? 'field execution' : 'assignment workspace'}`}
            />
            <LiveWorkspaceShell
                navigation={navigation}
                section="dispatch"
                stale={false}
                refreshing={false}
                title={isAssignView ? 'Assign crew & equipment' : job.reference}
                breadcrumb={
                    isAssignView
                        ? [
                              {
                                  label: 'Dispatch',
                                  href: backToOrigin,
                                  onClick: (event) => {
                                      if (!hasPendingSelections) {
                                          return;
                                      }

                                      event.preventDefault();
                                      setLeaveTarget('origin');
                                  },
                              },
                              {
                                  label: job.reference,
                                  href: `/operations/dispatch-jobs/${job.id}`,
                                  onClick: (event) => {
                                      event.preventDefault();

                                      if (hasPendingSelections) {
                                          setLeaveTarget('overview');

                                          return;
                                      }

                                      closeAssign();
                                  },
                              },
                              { label: 'Assign' },
                          ]
                        : [{ label: 'Dispatch', href: backToOrigin }]
                }
                back={
                    isAssignView
                        ? {
                              href: `/operations/dispatch-jobs/${job.id}`,
                              label: 'Back to dispatch',
                              onClick: (event) => {
                                  event.preventDefault();

                                  if (hasPendingSelections) {
                                      setLeaveTarget('overview');

                                      return;
                                  }

                                  closeAssign();
                              },
                          }
                        : {
                              href: backToOrigin,
                              label: 'Back to dispatch',
                              onClick: (event) => {
                                  if (!hasPendingSelections) {
                                      return;
                                  }

                                  event.preventDefault();
                                  setLeaveTarget('origin');
                              },
                          }
                }
                pendingApprovalCount={badges?.pending_approvals ?? 0}
                pendingFuelCount={badges?.pending_fuel ?? 0}
                blockingAssetCount={badges?.blocking_assets ?? 0}
                blockingAssetsByScope={badges?.blocking_assets_by_scope}
                showNotifications={false}
                onNavigate={(item) =>
                    router.visit(
                        navigationUrl(
                            navigation,
                            item,
                            `${window.location.origin}/`,
                        ).toString(),
                    )
                }
                onSectionChange={(nextSection) =>
                    router.visit(`/?view=${encodeURIComponent(nextSection)}`)
                }
                onRefresh={() => router.reload()}
                onRefreshNotifications={() => undefined}
            >
                <DestructiveDialog
                    open={leaveTarget !== null}
                    onClose={() => setLeaveTarget(null)}
                    title="Leave without assigning?"
                    consequence="You have unsaved resource selections. Leave without assigning them?"
                    safeLabel="Stay on dispatch"
                    confirmLabel="Leave dispatch"
                    onConfirm={() => {
                        const target = leaveTarget;
                        setLeaveTarget(null);

                        if (target === 'overview') {
                            clearSelections();
                            closeAssign();
                        } else {
                            confirmAndLeave(backToOrigin);
                        }
                    }}
                />

                {canCancelRental && job.source?.id && (
                    <Modal
                        open={rentalCancelOpen}
                        onClose={() => {
                            if (!rentalCancelPending) {
                                setRentalCancelOpen(false);
                            }
                        }}
                        title={`Cancel rental ${job.source.reference ?? `#${job.source.id}`}?`}
                        description="Cancels the underlying rental reservation and records your reason in the audit trail."
                        size="sm"
                        closeOnBackdrop={!rentalCancelPending}
                        closeOnEscape={!rentalCancelPending}
                        footer={
                            <div className="flex w-full justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={rentalCancelPending}
                                    onClick={() => setRentalCancelOpen(false)}
                                >
                                    Keep rental
                                </Button>
                                <Button
                                    type="submit"
                                    form={`dispatch-cancel-rental-${job.source.id}`}
                                    variant="danger"
                                    disabled={rentalCancelPending}
                                >
                                    {rentalCancelPending
                                        ? 'Cancelling…'
                                        : 'Cancel rental'}
                                </Button>
                            </div>
                        }
                    >
                        <form
                            id={`dispatch-cancel-rental-${job.source.id}`}
                            onSubmit={submitRentalCancel}
                            noValidate
                            className="space-y-2"
                        >
                            <label
                                htmlFor={rentalCancelReasonId}
                                className="block text-xs font-semibold text-ink"
                            >
                                Cancellation reason (required)
                            </label>
                            <textarea
                                ref={rentalCancelTextareaRef}
                                id={rentalCancelReasonId}
                                name="reason"
                                rows={3}
                                required
                                maxLength={2000}
                                value={rentalCancelReason}
                                aria-invalid={
                                    rentalCancelError ? 'true' : undefined
                                }
                                aria-describedby={
                                    rentalCancelError
                                        ? rentalCancelErrorId
                                        : undefined
                                }
                                onChange={(e) => {
                                    setRentalCancelReason(e.target.value);

                                    if (rentalCancelError) {
                                        setRentalCancelError(null);
                                    }
                                }}
                                placeholder="State why this rental reservation is being cancelled…"
                                className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            />
                            {rentalCancelError && (
                                <p
                                    id={rentalCancelErrorId}
                                    role="alert"
                                    className="text-xs font-medium text-danger"
                                >
                                    {rentalCancelError}
                                </p>
                            )}
                        </form>
                    </Modal>
                )}

                {capabilities.reschedule && !isTerminal && (
                    <Modal
                        open={rescheduleOpen}
                        onClose={() => {
                            if (!reschedulePending) {
                                setRescheduleOpen(false);
                            }
                        }}
                        title={`Reschedule ${job.reference}`}
                        description="Updates the scheduled window for this dispatch and re-checks version conflicts."
                        size="sm"
                        closeOnBackdrop={!reschedulePending}
                        closeOnEscape={!reschedulePending}
                        footer={
                            <div className="flex w-full justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={reschedulePending}
                                    onClick={() => setRescheduleOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    form={`dispatch-reschedule-${job.id}`}
                                    variant="primary"
                                    disabled={reschedulePending}
                                >
                                    {reschedulePending
                                        ? 'Saving…'
                                        : 'Save schedule'}
                                </Button>
                            </div>
                        }
                    >
                        <form
                            id={`dispatch-reschedule-${job.id}`}
                            onSubmit={submitReschedule}
                            noValidate
                            className="space-y-3"
                        >
                            {rescheduleError && (
                                <p
                                    role="alert"
                                    className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                                >
                                    {rescheduleError}
                                </p>
                            )}
                            <DateTimePicker
                                id={rescheduleStartId}
                                label="Schedule start"
                                value={rescheduleStart}
                                error={rescheduleFieldErrors.scheduled_start}
                                onChange={(value) => {
                                    setRescheduleStart(value);
                                    setRescheduleError(null);
                                }}
                                required
                            />
                            <DateTimePicker
                                id={rescheduleEndId}
                                label="Schedule end"
                                value={rescheduleEnd}
                                error={rescheduleFieldErrors.scheduled_end}
                                onChange={(value) => {
                                    setRescheduleEnd(value);
                                    setRescheduleError(null);
                                }}
                                required
                            />
                            <div>
                                <label
                                    htmlFor={rescheduleReasonId}
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Reason (optional)
                                </label>
                                <textarea
                                    id={rescheduleReasonId}
                                    name="reason"
                                    rows={2}
                                    maxLength={1000}
                                    value={rescheduleReason}
                                    onChange={(e) =>
                                        setRescheduleReason(e.target.value)
                                    }
                                    placeholder="Explain why the schedule window changed…"
                                    className="mt-1 w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                />
                                {rescheduleFieldErrors.reason && (
                                    <p
                                        role="alert"
                                        className="mt-1 text-xs font-medium text-danger"
                                    >
                                        {rescheduleFieldErrors.reason}
                                    </p>
                                )}
                            </div>
                        </form>
                    </Modal>
                )}

                {canCreateAnotherDispatch && job.source?.id && (
                    <Modal
                        open={anotherDispatchOpen}
                        onClose={() => {
                            if (!anotherPending) {
                                setAnotherDispatchOpen(false);
                            }
                        }}
                        title={`Create another dispatch for ${job.source.reference ?? `Order #${job.source.id}`}`}
                        description="Creates an additional draft dispatch linked to the same Core 1 job order."
                        size="sm"
                        closeOnBackdrop={!anotherPending}
                        closeOnEscape={!anotherPending}
                        footer={
                            <div className="flex w-full justify-end gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={anotherPending}
                                    onClick={() =>
                                        setAnotherDispatchOpen(false)
                                    }
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    form={`dispatch-create-another-${job.id}`}
                                    variant="primary"
                                    disabled={anotherPending}
                                >
                                    {anotherPending
                                        ? 'Creating…'
                                        : 'Create draft dispatch'}
                                </Button>
                            </div>
                        }
                    >
                        <form
                            id={`dispatch-create-another-${job.id}`}
                            onSubmit={submitCreateAnotherDispatch}
                            noValidate
                            className="space-y-3"
                        >
                            {anotherError && (
                                <p
                                    role="alert"
                                    className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                                >
                                    {anotherError}
                                </p>
                            )}
                            <DateTimePicker
                                id={anotherStartId}
                                label="Schedule start"
                                value={anotherStart}
                                error={anotherFieldErrors.scheduled_start}
                                onChange={(value) => {
                                    setAnotherStart(value);
                                    setAnotherError(null);
                                }}
                                required
                            />
                            <DateTimePicker
                                id={anotherEndId}
                                label="Schedule end"
                                value={anotherEnd}
                                error={anotherFieldErrors.scheduled_end}
                                onChange={(value) => {
                                    setAnotherEnd(value);
                                    setAnotherError(null);
                                }}
                                required
                            />
                        </form>
                    </Modal>
                )}

                {gptAcceptOpen && (
                    <AcceptGptModal
                        rec={gptAcceptOpen}
                        job={job}
                        onClose={() => setGptAcceptOpen(null)}
                        returnFocusTo={gptModalTrigger}
                    />
                )}
                {gptRejectOpen && (
                    <RejectGptModal
                        rec={gptRejectOpen}
                        onClose={() => setGptRejectOpen(null)}
                        returnFocusTo={gptModalTrigger}
                    />
                )}

                <div
                    id="dispatch-detail-main"
                    tabIndex={-1}
                    className={cn(
                        'space-y-3 px-4 pb-6 outline-none md:-mt-1 md:pr-6 md:pl-8',
                        showActionBar &&
                            isAssignView &&
                            'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-6',
                    )}
                    style={
                        showActionBar
                            ? { scrollPaddingBottom: '6rem' }
                            : undefined
                    }
                >
                    <DispatchDetailHeader
                        job={job}
                        activationBlocked={activationBlocked}
                        onReopen={
                            isCancelled && capabilities.reopen
                                ? () =>
                                      setReopenRequestKey((count) => count + 1)
                                : undefined
                        }
                    />
                    <DispatchAlertBanners
                        flash={flash}
                        conflictMessage={conflictMessage}
                    />
                    {(pending_approval ||
                        job.status.value === 'pending_approval') && (
                        <div
                            role="status"
                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink"
                        >
                            <p className="min-w-0">
                                <span className="font-semibold">
                                    Approval pending:
                                </span>{' '}
                                {pending_approval?.can_decide
                                    ? 'This dispatch has a pending approval waiting for your decision.'
                                    : 'This dispatch has a pending approval waiting for an authorized manager.'}
                            </p>
                            <Link
                                href={
                                    pending_approval?.review_url ??
                                    '/?view=approvals'
                                }
                                className="inline-flex min-h-9 shrink-0 items-center rounded-md border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                Open Approvals →
                            </Link>
                        </div>
                    )}
                    {advice_notice && (
                        <p
                            role="alert"
                            className="rounded-lg border border-info/40 bg-info-soft p-3 text-sm text-info-strong"
                        >
                            {advice_notice}
                        </p>
                    )}

                    {project_context && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-ink">
                                    {project_context.name} ·{' '}
                                    {project_context.phase}
                                </p>
                                <details className="mt-1 text-xs text-ink-soft">
                                    <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">
                                        About coverage records
                                    </summary>
                                    <p className="mt-1 leading-5">
                                        This Core 2 record manages operational
                                        resource coverage. Change its crew
                                        there; the confirmed baseline must cover
                                        it before it can dispatch.
                                    </p>
                                </details>
                            </div>
                            {coverageReturnTo !== null && (
                                <Link
                                    href={coverageReturnTo}
                                    className="inline-flex min-h-9 items-center rounded-md border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                >
                                    Return to resource coverage
                                </Link>
                            )}
                        </div>
                    )}

                    {officeExecution !== null ? (
                        <Suspense fallback={<DeferredPanelFallback />}>
                            <FieldExecutionWorkspace
                                job={job}
                                execution={officeExecution}
                                capabilities={{
                                    ...capabilities,
                                    view_reports: canViewReports,
                                }}
                                personnelCandidates={personnelCandidates}
                                assetCandidates={assetCandidates}
                                personnelPage={personnelPage}
                                assetPage={assetPage}
                                advicePrefill={advice_prefill}
                            />
                            <LifecycleControlsPanel
                                key={`lifecycle-${job.version}`}
                                job={job}
                                capabilities={capabilities}
                            />
                        </Suspense>
                    ) : isCancelled ? (
                        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start">
                            <section
                                aria-labelledby="cancelled-record-heading"
                                className="min-w-0 rounded-xl border border-line bg-surface px-5 pt-5 pb-6 shadow-(--shadow-panel)"
                            >
                                <h2
                                    id="cancelled-record-heading"
                                    className="text-[15px] leading-[19px] font-bold text-ink"
                                >
                                    Cancelled dispatch record
                                </h2>
                                <p className="mt-1 text-sm text-ink-soft">
                                    Active assignments were ended when this
                                    dispatch was cancelled. Reopen it as a draft
                                    to reschedule or re-assign resources.
                                </p>
                                <RequirementFacts job={job} />
                            </section>
                            <div className="min-w-0 space-y-4">
                                <DispatchTimelineCard events={timeline} />
                                <div id="lifecycle-controls">
                                    <Suspense
                                        fallback={<DeferredPanelFallback />}
                                    >
                                        <LifecycleControlsPanel
                                            key={`lifecycle-${job.version}`}
                                            job={job}
                                            capabilities={capabilities}
                                            reopenRequestKey={reopenRequestKey}
                                        />
                                    </Suspense>
                                </div>
                            </div>
                        </div>
                    ) : !isAssignView ? (
                        <>
                            {/* v3 M14 / M14s action bar: one gold action, the rest calm. */}
                            <div
                                id="activate"
                                className="flex min-h-14 scroll-mt-24 flex-wrap items-center gap-2.5"
                            >
                                {capabilities.activate && activation.ready && (
                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="xl"
                                        disabled={activationRequest.processing}
                                        aria-describedby="activate-lock-reason"
                                        onClick={() =>
                                            setActivateConfirmOpen(true)
                                        }
                                    >
                                        <Check
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                        Activate
                                    </Button>
                                )}
                                {canAssignHere && (
                                    <Button
                                        type="button"
                                        variant={
                                            activation.ready
                                                ? 'secondary'
                                                : 'primary'
                                        }
                                        size={activation.ready ? 'lg' : 'xl'}
                                        onClick={openAssign}
                                    >
                                        <UserCheck
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                        Assign crew &amp; equipment
                                    </Button>
                                )}
                                {showRequirements &&
                                    capabilities.update_requirements && (
                                        <Button
                                            type="button"
                                            variant="quiet"
                                            size="lg"
                                            className="px-4"
                                            onClick={() =>
                                                setRequirementsOpen(true)
                                            }
                                        >
                                            Edit requirements
                                        </Button>
                                    )}
                                {canSetSitePin && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="lg"
                                        onClick={() => setPinOpen(true)}
                                    >
                                        Set site pin
                                    </Button>
                                )}
                                {capabilities.reschedule && !isTerminal && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="lg"
                                        onClick={openReschedule}
                                    >
                                        <CalendarClock
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                        Reschedule
                                    </Button>
                                )}
                                {capabilities.activate && (
                                    <>
                                        {!activation.ready && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="lg"
                                                locked
                                                disabled={
                                                    activationRequest.processing
                                                }
                                                aria-describedby="activate-lock-reason"
                                                onClick={() =>
                                                    setActivateConfirmOpen(true)
                                                }
                                            >
                                                <Lock
                                                    className="h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                                Activate
                                            </Button>
                                        )}
                                        <p
                                            id="activate-lock-reason"
                                            role={
                                                activationRequest.error
                                                    ? 'alert'
                                                    : undefined
                                            }
                                            className={cn(
                                                'ml-1.5 text-xs',
                                                activationRequest.error
                                                    ? 'font-semibold text-danger'
                                                    : 'text-ink-soft',
                                            )}
                                        >
                                            {activationBlocked
                                                ? `Fix the ${activationRequest.blockers.length === 1 ? 'blocker' : `${activationRequest.blockers.length} blockers`} below, then press Activate again.`
                                                : (activationRequest.error ??
                                                  (activation.ready
                                                      ? 'Ready to activate'
                                                      : (activation
                                                            .blockers[0] ??
                                                        ACTIVATE_LOCK_REASON)))}
                                        </p>
                                    </>
                                )}
                                <MoreMenu
                                    items={[
                                        ...(canCreateAnotherDispatch
                                            ? [
                                                  {
                                                      label: 'Create another dispatch…',
                                                      onSelect:
                                                          openCreateAnotherDispatch,
                                                  },
                                              ]
                                            : []),
                                        ...(canCancelRental
                                            ? [
                                                  {
                                                      label: 'Cancel rental…',
                                                      danger: true,
                                                      onSelect: () => {
                                                          setRentalCancelReason(
                                                              '',
                                                          );
                                                          setRentalCancelError(
                                                              null,
                                                          );
                                                          setRentalCancelOpen(
                                                              true,
                                                          );
                                                      },
                                                  },
                                              ]
                                            : []),
                                        ...(capabilities.cancel && !isTerminal
                                            ? [
                                                  {
                                                      label: 'Cancel dispatch…',
                                                      danger: true,
                                                      onSelect: () =>
                                                          document
                                                              .getElementById(
                                                                  'lifecycle-controls',
                                                              )
                                                              ?.scrollIntoView({
                                                                  block: 'start',
                                                              }),
                                                  },
                                              ]
                                            : []),
                                    ]}
                                />
                            </div>

                            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start">
                                <section
                                    aria-labelledby="readiness-heading"
                                    className="min-w-0 rounded-xl border border-line bg-surface px-5 pt-5 pb-6 shadow-(--shadow-panel)"
                                >
                                    <h2
                                        id="readiness-heading"
                                        className="mb-4 text-[15px] leading-[19px] font-bold text-ink"
                                    >
                                        Readiness
                                    </h2>
                                    {activationBlocked && (
                                        <ActivationBlockedBanner
                                            reference={job.reference}
                                            blockers={
                                                activationRequest.blockers
                                            }
                                            onAssign={openAssign}
                                            onClose={activationRequest.dismiss}
                                        />
                                    )}
                                    <ReadinessChecks
                                        checks={readiness}
                                        interactive={false}
                                    />
                                    <RequirementFacts job={job} />
                                    {capabilities.request_gpt_assistance && (
                                        <div className="mt-4">
                                            <DispatchAdvisoryCard
                                                jobId={job.id}
                                                recommendation={
                                                    visibleGptRecommendation
                                                }
                                                embedded
                                                automatic={false}
                                                busy={gptBusy}
                                                pollingStopped={
                                                    gptPollingStopped
                                                }
                                                canRequest={Boolean(
                                                    capabilities.request_gpt_assistance,
                                                )}
                                                canReview={Boolean(
                                                    capabilities.decide_gpt_recommendation,
                                                )}
                                                canRetry={Boolean(
                                                    capabilities.retry_gpt_recommendation,
                                                )}
                                                canViewHistory={Boolean(
                                                    capabilities.view_gpt_governance,
                                                )}
                                                error={
                                                    gptBusy ? null : gptError
                                                }
                                                onRequest={() =>
                                                    requestSuggestion(false)
                                                }
                                                onRetry={() =>
                                                    requestSuggestion(true)
                                                }
                                                onRefreshStatus={
                                                    refreshGptStatus
                                                }
                                                onReview={(
                                                    personnelIds,
                                                    assetIds,
                                                ) => {
                                                    if (
                                                        !latest_gpt_recommendation ||
                                                        staleGptRecommendation
                                                    ) {
                                                        return;
                                                    }

                                                    if (
                                                        hasProposedResources(
                                                            latest_gpt_recommendation,
                                                        )
                                                    ) {
                                                        router.visit(
                                                            suggestionPickerUrl(
                                                                job.id,
                                                                latest_gpt_recommendation,
                                                                personnelIds,
                                                                assetIds,
                                                                backToOrigin,
                                                            ),
                                                        );

                                                        return;
                                                    }

                                                    setGptModalTrigger(
                                                        document.activeElement instanceof
                                                            HTMLElement
                                                            ? document.activeElement
                                                            : null,
                                                    );
                                                    setGptAcceptOpen(
                                                        latest_gpt_recommendation,
                                                    );
                                                }}
                                                onReject={() => {
                                                    if (
                                                        !latest_gpt_recommendation
                                                    ) {
                                                        return;
                                                    }

                                                    setGptModalTrigger(
                                                        document.activeElement instanceof
                                                            HTMLElement
                                                            ? document.activeElement
                                                            : null,
                                                    );
                                                    setGptRejectOpen(
                                                        latest_gpt_recommendation,
                                                    );
                                                }}
                                                details={
                                                    latest_gpt_recommendation ? (
                                                        <RecommendationDetails
                                                            rec={
                                                                latest_gpt_recommendation
                                                            }
                                                        />
                                                    ) : undefined
                                                }
                                            />
                                        </div>
                                    )}
                                </section>
                                <div className="min-w-0 space-y-4">
                                    <DispatchTimelineCard events={timeline} />
                                    <div id="lifecycle-controls">
                                        <Suspense
                                            fallback={<DeferredPanelFallback />}
                                        >
                                            <LifecycleControlsPanel
                                                key={`lifecycle-${job.version}`}
                                                job={job}
                                                capabilities={capabilities}
                                                reopenRequestKey={
                                                    reopenRequestKey
                                                }
                                            />
                                        </Suspense>
                                    </div>
                                </div>
                            </div>

                            <ActivateConfirmDialog
                                open={activateConfirmOpen}
                                job={job}
                                processing={activationRequest.processing}
                                onClose={() => setActivateConfirmOpen(false)}
                                onConfirm={() =>
                                    activationRequest.activate({
                                        onFinish: () =>
                                            setActivateConfirmOpen(false),
                                    })
                                }
                            />
                            {canSetSitePin && (
                                <DispatchContext
                                    job={job}
                                    modalOnly
                                    pinOpen={pinOpen}
                                    onPinOpenChange={setPinOpen}
                                />
                            )}
                            {showRequirements &&
                                capabilities.update_requirements && (
                                    <Suspense fallback={null}>
                                        <ResourceRequirementEditor
                                            key={job.id}
                                            job={job}
                                            canEdit
                                            modalOnly
                                            open={requirementsOpen}
                                            onOpenChange={setRequirementsOpen}
                                        />
                                    </Suspense>
                                )}
                        </>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-subtle px-4 py-3">
                                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-pill-neutral px-2.5 py-0.5 text-xs font-semibold text-ink-soft">
                                        {job.status.label}
                                    </span>
                                    <p className="truncate text-sm font-bold text-ink">
                                        {job.reference} · {job.title}
                                    </p>
                                    <p className="text-xs text-ink-soft">
                                        Needs: {describeNeeds(job, 'personnel')}
                                        , {describeNeeds(job, 'assets')}
                                    </p>
                                </div>
                            </div>
                            <ReadinessChecks checks={readiness} />

                            {suggestion_prefill && (
                                <p
                                    role="status"
                                    className="rounded-lg border border-info/40 bg-info-soft px-4 py-2.5 text-sm text-info-strong"
                                >
                                    Prefilled from AI suggestion #
                                    {suggestion_prefill.advice_id}. Review or
                                    adjust crew and equipment below before
                                    saving.
                                </p>
                            )}

                            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
                                <div className="min-w-0 space-y-4">
                                    {projectCoverageOnly ? (
                                        <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
                                            {coverageReturnTo
                                                ? 'Crew for this shift is managed in its resource coverage record. Use Return to resource coverage above to change it.'
                                                : 'Crew for this shift is managed in its resource coverage record.'}
                                        </p>
                                    ) : !capabilities.view_assignment_candidates ? (
                                        <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
                                            You can view this dispatch but not
                                            choose its crew or equipment.
                                        </p>
                                    ) : (
                                        <form
                                            id={ASSIGNMENT_FORM_ID}
                                            onSubmit={submit}
                                            className="space-y-4"
                                            noValidate
                                            aria-busy={form.processing}
                                        >
                                            {!candidatesReady ? (
                                                <CandidateDeferredState
                                                    error={candidateError}
                                                    onRetry={reloadCandidates}
                                                />
                                            ) : (
                                                <>
                                                    {candidatesStale && (
                                                        <div
                                                            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
                                                            role="alert"
                                                        >
                                                            <span>
                                                                Availability was
                                                                checked for
                                                                version{' '}
                                                                {
                                                                    evaluatedVersion
                                                                }
                                                                ; this dispatch
                                                                is now version{' '}
                                                                {job.version}.
                                                            </span>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="secondary"
                                                                onClick={
                                                                    reloadCandidates
                                                                }
                                                            >
                                                                Refresh
                                                            </Button>
                                                        </div>
                                                    )}
                                                    <SectionCard id="crew-candidates">
                                                        <SectionCardHeader
                                                            title="People"
                                                            description={`This job needs ${describeNeeds(job, 'personnel')}`}
                                                        />
                                                        <PersonnelCandidates
                                                            candidates={
                                                                personnelCandidates
                                                            }
                                                            onCandidatesSeen={
                                                                rememberPersonnelCandidates
                                                            }
                                                            selectedIds={form.data.personnel.map(
                                                                (assignment) =>
                                                                    assignment.user_id,
                                                            )}
                                                            canAssign={
                                                                capabilities.assign_resources
                                                            }
                                                            onToggle={
                                                                togglePersonnel
                                                            }
                                                            page={personnelPage}
                                                        />
                                                    </SectionCard>
                                                    <SectionCard id="equipment-candidates">
                                                        <SectionCardHeader
                                                            title="Equipment"
                                                            description={`This job needs ${describeNeeds(job, 'assets')}`}
                                                        />
                                                        <AssetCandidates
                                                            candidates={
                                                                assetCandidates
                                                            }
                                                            onCandidatesSeen={
                                                                rememberAssetCandidates
                                                            }
                                                            selectedIds={form.data.assets.map(
                                                                (assignment) =>
                                                                    assignment.operational_asset_id,
                                                            )}
                                                            canAssign={
                                                                capabilities.assign_resources
                                                            }
                                                            onToggle={
                                                                toggleAsset
                                                            }
                                                            assetCatalogAccess={{
                                                                fleet: canViewFleetAssets,
                                                                equipment:
                                                                    canViewEquipmentAssets,
                                                            }}
                                                            page={assetPage}
                                                        />
                                                    </SectionCard>
                                                </>
                                            )}
                                        </form>
                                    )}

                                    <details
                                        id="dispatch-details"
                                        data-surface-card="true"
                                        className="elevation-1 group rounded-xl border border-border-raised bg-surface"
                                    >
                                        <summary className="flex min-h-row cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                                            Schedule and requirements
                                            <ChevronDown
                                                className="size-4 text-ink-soft transition-transform group-open:rotate-180"
                                                aria-hidden="true"
                                            />
                                        </summary>
                                        <div className="space-y-4 border-t border-line p-4">
                                            <DispatchContext job={job} />
                                            {showRequirements && (
                                                <Suspense
                                                    fallback={
                                                        <DeferredPanelFallback />
                                                    }
                                                >
                                                    <ResourceRequirementEditor
                                                        key={`${job.id}:${job.version}`}
                                                        job={job}
                                                        canEdit={Boolean(
                                                            capabilities.update_requirements,
                                                        )}
                                                    />
                                                </Suspense>
                                            )}
                                        </div>
                                    </details>
                                </div>

                                <aside
                                    aria-label="Assignment sidebar"
                                    className="min-w-0 space-y-4 lg:sticky lg:top-4"
                                >
                                    <AssignmentSummary
                                        job={job}
                                        capabilities={capabilities}
                                        blockers={activation.blockers}
                                        action={nextAction}
                                        activation={activationRequest}
                                        formId={ASSIGNMENT_FORM_ID}
                                        saving={form.processing}
                                        selectedPersonnel={
                                            selectedPersonnelCandidates
                                        }
                                        selectedAssets={selectedAssetCandidates}
                                        onRemovePersonnel={togglePersonnel}
                                        onRemoveAsset={toggleAsset}
                                        personnelCandidates={
                                            personnelCandidatesForConsumers
                                        }
                                        assetCandidates={
                                            assetCandidatesForConsumers
                                        }
                                        personnelPage={personnelPage}
                                        assetPage={assetPage}
                                        advicePrefill={advice_prefill}
                                    />
                                    <Suspense
                                        fallback={<DeferredPanelFallback />}
                                    >
                                        <LifecycleControlsPanel
                                            key={`lifecycle-${job.version}`}
                                            job={job}
                                            capabilities={capabilities}
                                        />
                                    </Suspense>
                                </aside>
                            </div>
                            {showActionBar && (
                                <MobileAssignmentActionBar
                                    action={nextAction}
                                    formId={ASSIGNMENT_FORM_ID}
                                    saving={form.processing}
                                    activation={activationRequest}
                                    selection={(pickedNames.length > 0
                                        ? pickedNames
                                        : savedNames
                                    ).join(', ')}
                                    saved={pickedNames.length === 0}
                                />
                            )}
                        </>
                    )}
                </div>
            </LiveWorkspaceShell>
        </>
    );
}

/** Shown on the v3 M14 overview when nothing better is known about the lock. */
const ACTIVATE_LOCK_REASON =
    'Activate is locked until crew and crane are saved';

const TIMELINE_DAY = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
});
const TIMELINE_TIME = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

function timelineWhen(value: string | null): string {
    const date = value ? new Date(value) : null;

    return date && !Number.isNaN(date.getTime())
        ? `${TIMELINE_DAY.format(date)} · ${TIMELINE_TIME.format(date)}`
        : '—';
}

/** v3 M14 "Timeline & audit": what happened to this job, oldest first. */
function DispatchTimelineCard({ events }: { events: DispatchTimelineEntry[] }) {
    return (
        <section
            aria-labelledby="dispatch-timeline-heading"
            className="rounded-xl border border-line bg-surface px-5 pt-[18px] pb-5 shadow-(--shadow-card)"
        >
            <h2
                id="dispatch-timeline-heading"
                className="text-[15px] leading-[18px] font-bold text-ink"
            >
                Timeline &amp; audit
            </h2>
            {events.length === 0 ? (
                <p className="mt-4 text-[13px] text-ink-soft">
                    Nothing recorded yet.
                </p>
            ) : (
                <ol className="relative mt-5 space-y-3">
                    {events.map((event, index) => (
                        <li key={event.id} className="relative flex gap-3">
                            <span
                                aria-hidden="true"
                                className="relative mt-[5px] flex w-2.5 shrink-0 justify-center"
                            >
                                <span
                                    className={cn(
                                        'h-2.5 w-2.5 rounded-full',
                                        timelineDotTone(event.label),
                                    )}
                                />
                                {index < events.length - 1 && (
                                    <span className="absolute top-[13px] h-[30px] w-0.5 bg-divider" />
                                )}
                            </span>
                            <span className="min-w-0">
                                <span className="block text-[13px] leading-4 font-semibold text-ink">
                                    {event.label}
                                </span>
                                <span className="mt-0.5 block text-xs text-muted">
                                    {timelineWhen(event.occurred_at)} ·{' '}
                                    {event.actor}
                                </span>
                            </span>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}

/** v3 M14 "Requirements · From Core 1" facts under the readiness box. */
function RequirementFacts({ job }: { job: DispatchDetailPageProps['job'] }) {
    const personnel = job.resource_requirements?.personnel ?? {};
    const crewCount = (personnel.crane_operator ?? 0) + (personnel.driver ?? 0);
    const start = job.scheduled_start ? new Date(job.scheduled_start) : null;
    const end = job.scheduled_end ? new Date(job.scheduled_end) : null;
    const hours =
        start && end
            ? Math.round(((end.getTime() - start.getTime()) / 3_600_000) * 10) /
              10
            : null;
    const rows: Array<[string, string]> = [
        [
            'Source',
            job.source?.reference
                ? `${job.source.reference} · ${job.client}`
                : job.client,
        ],
        ...job.requirements.map((requirement, index): [string, string] => [
            index === 0 ? 'Needs' : '',
            requirement,
        ]),
        ...(crewCount > 0
            ? [
                  [
                      'Crew',
                      `${crewCount} ${crewCount === 1 ? 'Operator' : 'Operators'}`,
                  ] as [string, string],
              ]
            : []),
        [
            'Window',
            `${formatWorkWindow(job.scheduled_start, job.scheduled_end)}${hours ? ` (${hours} h)` : ''}`,
        ],
    ];

    const sourceHeading =
        job.source?.type === 'service_request'
            ? 'Job requirements · Job order'
            : job.source?.type === 'rental_reservation'
              ? 'Job requirements · Rental order'
              : 'Job requirements';

    return (
        <section aria-labelledby="requirements-heading" className="mt-3.5">
            <h3
                id="requirements-heading"
                className="text-xs font-bold text-muted"
            >
                {sourceHeading}
            </h3>
            <dl className="mt-[7px] space-y-2.5">
                {rows.map(([label, value], index) => (
                    <div
                        key={`${label}-${index}`}
                        className="grid grid-cols-[140px_minmax(0,1fr)] text-[13px] leading-4"
                    >
                        <dt className="text-muted">{label}</dt>
                        <dd className="font-medium text-ink">{value}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

function timelineDotTone(label: string): string {
    if (/refused|cancel|abort|block/i.test(label)) {
        return 'bg-danger';
    }

    if (/activat|saved|complete/i.test(label)) {
        return 'bg-success';
    }

    if (/assign|accept|en route|arrived|reopen/i.test(label)) {
        return 'bg-info';
    }

    if (/delay|warn/i.test(label)) {
        return 'bg-warning';
    }

    return 'bg-muted';
}

/** The More ⋯ menu on the M14 action bar. */
function MoreMenu({
    items,
}: {
    items: Array<{ label: string; onSelect: () => void; danger?: boolean }>;
}) {
    const [open, setOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(event.target as Node)
            ) {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);

        return () =>
            document.removeEventListener('pointerdown', handlePointerDown);
    }, [open]);

    if (items.length === 0) {
        return null;
    }

    return (
        <div ref={containerRef} className="relative ml-auto">
            <Button
                ref={triggerRef}
                variant="secondary"
                size="icon"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label="More dispatch actions"
                onClick={() => setOpen((value) => !value)}
            >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
            {open && (
                <div
                    role="menu"
                    aria-label="More dispatch actions"
                    className="absolute right-0 z-30 mt-1.5 min-w-56 rounded-lg border border-line bg-surface py-1 shadow-(--shadow-hero)"
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            setOpen(false);
                            triggerRef.current?.focus();
                        }
                    }}
                >
                    {items.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                setOpen(false);
                                item.onSelect();
                            }}
                            className={cn(
                                'flex w-full px-3 py-2 text-left text-sm hover:bg-surface-subtle focus-visible:bg-surface-subtle focus-visible:outline-none',
                                item.danger ? 'text-danger' : 'text-ink',
                            )}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

function isResourceCoverageReturn(returnTo: string): boolean {
    try {
        const url = new URL(returnTo, 'http://dispatch.local');

        return (
            url.searchParams.get('dispatch_mode') === 'resources' ||
            url.searchParams.get('dispatch_tab') === 'project-plans' ||
            (url.searchParams.get('view') === 'assign' &&
                url.searchParams.get('assign_tab') === 'coverage')
        );
    } catch {
        return false;
    }
}

function isCandidatePage<T>(
    value: unknown,
): value is CandidatePageViewModel<T> {
    return (
        typeof value === 'object' &&
        value !== null &&
        'data' in value &&
        Array.isArray(value.data)
    );
}

function hasCandidateData(value: unknown): boolean {
    return (
        (isCandidatePage(value) && value.error === null) || Array.isArray(value)
    );
}

function candidatePageVersion(value: unknown): number | null {
    return isCandidatePage(value) && typeof value.job_version === 'number'
        ? value.job_version
        : null;
}

function candidateData<T>(value: unknown): T[] {
    return isCandidatePage<T>(value)
        ? value.data
        : Array.isArray(value)
          ? value
          : [];
}

function candidatePageError(value: unknown): string | null {
    return isCandidatePage(value) && typeof value.error === 'string'
        ? value.error
        : null;
}

function CandidateDeferredState({
    error,
    onRetry,
}: {
    error: string | null;
    onRetry: () => void;
}) {
    if (error !== null) {
        return (
            <div
                role="alert"
                className="space-y-2 rounded-xl border border-danger/30 bg-surface p-4"
            >
                <p className="font-semibold text-danger">
                    Couldn't load candidates. Nothing you saved is lost.
                </p>
                <p className="text-sm text-ink-soft">{error}</p>
                <Button type="button" variant="secondary" onClick={onRetry}>
                    Retry
                </Button>
            </div>
        );
    }

    return (
        <div
            className="space-y-2 rounded-xl border border-line bg-surface p-4"
            aria-busy="true"
            aria-live="polite"
        >
            {[0, 1, 2, 3].map((row) => (
                <div
                    key={row}
                    className="h-row animate-pulse rounded-lg bg-surface-subtle motion-reduce:animate-none"
                />
            ))}
            <p className="sr-only">Loading candidates…</p>
        </div>
    );
}

function DeferredPanelFallback() {
    return (
        <div
            className="h-32 animate-pulse rounded-xl border border-line bg-surface motion-reduce:animate-none"
            aria-busy="true"
            aria-live="polite"
        />
    );
}
