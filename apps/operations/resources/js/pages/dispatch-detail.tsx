import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    Check,
    ChevronDown,
    Lock,
    MoreHorizontal,
    UserCheck,
} from 'lucide-react';
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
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
    DestructiveDialog,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { navigationUrl } from '@/lib/workspace-navigation';
import type {
    CandidatePageViewModel,
    AssetCandidateViewModel,
    DispatchDetailPageProps,
    DispatchTimelineEntry,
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

export default function DispatchDetail({
    job,
    personnel_candidates: personnelCandidatePage,
    asset_candidates: assetCandidatePage,
    activation,
    execution,
    capabilities,
    project_context,
    advice_prefill,
    advice_notice,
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
    );
    const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
    const activationRequest = useActivation(job);
    const [activateConfirmOpen, setActivateConfirmOpen] = useState(false);
    const activationBlocked =
        activationRequest.blockers.length > 0 && !activationRequest.stale;
    // v3: the job opens on the M14 overview; "Assign crew & equipment" opens
    // the picker (M04) on the same page, so the assignment form is unchanged.
    const [assignMode, setAssignMode] = useState(
        () =>
            typeof window !== 'undefined' &&
            [
                '#assignment-summary',
                '#crew-candidates',
                '#equipment-candidates',
                '#dispatch-context',
                '#dispatch-details',
            ].includes(window.location.hash),
    );
    const [pinOpen, setPinOpen] = useState(false);
    const [requirementsOpen, setRequirementsOpen] = useState(false);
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
    const requestSuggestion = () =>
        router.post('/operations/gpt-recommendations', {
            subject_type: 'dispatch_job',
            subject_id: job.id,
            purpose: 'dispatch_assignment',
        });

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
    const coverageReturnTo =
        project_context &&
        contextualReturn !== '/' &&
        isResourceCoverageReturn(contextualReturn)
            ? contextualReturn
            : (project_context?.return_url ?? backToOrigin);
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
        errors.reassignment,
        errors.approval,
        errors.version,
        errors.safety,
        errors.project_plan,
        form.errors.personnel,
        form.errors.assets,
    );
    const projectCoverageOnly = Boolean(
        project_context && !capabilities.assign_resources,
    );
    const officeExecution = execution ?? null;
    const isAssignView =
        officeExecution === null &&
        job.status.value !== 'cancelled' &&
        assignMode;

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
                                      setLeaveConfirmOpen(true);
                                  },
                              },
                              {
                                  label: job.reference,
                                  href: `/operations/dispatch-jobs/${job.id}`,
                                  onClick: (event) => {
                                      event.preventDefault();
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
                                  setLeaveConfirmOpen(true);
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
                    open={leaveConfirmOpen}
                    onClose={() => setLeaveConfirmOpen(false)}
                    title="Leave without assigning?"
                    consequence="You have unsaved resource selections. Leave without assigning them?"
                    safeLabel="Stay on dispatch"
                    confirmLabel="Leave dispatch"
                    onConfirm={() => {
                        setLeaveConfirmOpen(false);
                        confirmAndLeave(backToOrigin);
                    }}
                />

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
                    />
                    <DispatchAlertBanners
                        flash={flash}
                        conflictMessage={conflictMessage}
                    />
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
                            <Link
                                href={coverageReturnTo}
                                className="inline-flex min-h-9 items-center rounded-md border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                Return to resource coverage
                            </Link>
                        </div>
                    )}

                    {officeExecution !== null ? (
                        <Suspense fallback={<DeferredPanelFallback />}>
                            <FieldExecutionWorkspace
                                job={job}
                                execution={officeExecution}
                                capabilities={capabilities}
                                personnelCandidates={personnelCandidates}
                                assetCandidates={assetCandidates}
                                personnelPage={personnelPage}
                                assetPage={assetPage}
                            />
                            <LifecycleControlsPanel
                                key={`lifecycle-${job.version}`}
                                job={job}
                                capabilities={capabilities}
                            />
                        </Suspense>
                    ) : !isAssignView ? (
                        <>
                            {/* v3 M14 / M14s action bar: one gold action, the rest calm. */}
                            <div className="flex min-h-14 flex-wrap items-center gap-2.5">
                                {capabilities.activate && activation.ready && (
                                    <Button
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
                                <Button
                                    variant="secondary"
                                    size="lg"
                                    onClick={() => setPinOpen(true)}
                                >
                                    Set site pin
                                </Button>
                                {capabilities.activate && (
                                    <>
                                        {!activation.ready && (
                                            <Button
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
                                        <section
                                            aria-label="AI suggestion"
                                            className="mt-4 rounded-xl px-3.5 py-3"
                                        >
                                            <span className="inline-flex h-[22px] items-center rounded-full bg-info-soft px-2 text-xs font-semibold text-info">
                                                Suggested
                                            </span>
                                            <div className="mt-2.5 flex items-end justify-between gap-3">
                                                <p className="text-xs text-ink-soft">
                                                    Suggestion only — review and
                                                    save in the assignment
                                                    picker.
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={requestSuggestion}
                                                    className="shrink-0 text-xs font-bold text-brand-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                >
                                                    Review &amp; apply →
                                                </button>
                                            </div>
                                        </section>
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
                            <DispatchContext
                                job={job}
                                modalOnly
                                pinOpen={pinOpen}
                                onPinOpenChange={setPinOpen}
                            />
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

                            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
                                <div className="min-w-0 space-y-4">
                                    {projectCoverageOnly ? (
                                        <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
                                            Crew for this shift is managed in
                                            its resource coverage record. Use
                                            Return to resource coverage above to
                                            change it.
                                        </p>
                                    ) : !capabilities.view_assignment_candidates ? (
                                        <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-ink-soft">
                                            You can view this dispatch but not
                                            choose its crew or equipment.
                                        </p>
                                    ) : !candidatesReady ? (
                                        <CandidateDeferredState
                                            error={candidateError}
                                            onRetry={reloadCandidates}
                                        />
                                    ) : (
                                        <form
                                            id={ASSIGNMENT_FORM_ID}
                                            onSubmit={submit}
                                            className="space-y-4"
                                            noValidate
                                            aria-busy={form.processing}
                                        >
                                            {candidatesStale && (
                                                <div
                                                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
                                                    role="alert"
                                                >
                                                    <span>
                                                        Availability was checked
                                                        for version{' '}
                                                        {evaluatedVersion}; this
                                                        dispatch is now version{' '}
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
                                                    onToggle={togglePersonnel}
                                                    page={personnelPage}
                                                />
                                            </SectionCard>
                                            <SectionCard id="equipment-candidates">
                                                <SectionCardHeader
                                                    title="Equipment"
                                                    description={`This job needs ${describeNeeds(job, 'assets')}`}
                                                />
                                                <AssetCandidates
                                                    candidates={assetCandidates}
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
                                                    onToggle={toggleAsset}
                                                    assetCatalogAccess={{
                                                        fleet: canViewFleetAssets,
                                                        equipment:
                                                            canViewEquipmentAssets,
                                                    }}
                                                    page={assetPage}
                                                />
                                            </SectionCard>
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
            url.searchParams.get('dispatch_tab') === 'project-plans'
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
