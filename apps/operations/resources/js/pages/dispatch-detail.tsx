import { Head, Link, router, usePage } from '@inertiajs/react';
import { ChevronDown } from 'lucide-react';
import React, { Suspense, lazy, useEffect, useState } from 'react';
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
import { cn } from '@/lib/utils';
import { navigationUrl } from '@/lib/workspace-navigation';
import type {
    CandidatePageViewModel,
    AssetCandidateViewModel,
    DispatchDetailPageProps,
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
                title="Dispatch"
                subtitle={`${job.reference} · ${job.status.label}`}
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
                <DispatchDetailHeader
                    job={job}
                    capabilities={capabilities}
                    returnTo={backToOrigin}
                    onConfirmLeave={(event) => {
                        if (!hasPendingSelections) {
                            return;
                        }

                        event.preventDefault();
                        setLeaveConfirmOpen(true);
                    }}
                />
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
                        'mx-auto max-w-[1600px] space-y-4 px-4 py-4 outline-none sm:px-5 lg:px-7',
                        showActionBar &&
                            'pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-6',
                    )}
                    style={
                        showActionBar
                            ? { scrollPaddingBottom: '6rem' }
                            : undefined
                    }
                >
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
                                <p className="mt-0.5 text-[0.8125rem] text-ink-soft">
                                    This Core 2 record manages operational
                                    resource coverage. Change its crew there;
                                    the confirmed baseline must cover it before
                                    it can dispatch.
                                </p>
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
                    ) : (
                        <>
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
