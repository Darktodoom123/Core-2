import { ChevronDown } from 'lucide-react';
import { Suspense } from 'react';
import { AssetCandidates } from '@/components/dispatch-detail/asset-candidates';
import { MobileAssignmentActionBar } from '@/components/dispatch-detail/assignment-action-bars';
import { AssignmentSummary } from '@/components/dispatch-detail/assignment-summary';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { describeNeeds } from '@/components/dispatch-detail/next-action';
import { PersonnelCandidates } from '@/components/dispatch-detail/personnel-candidates';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import { Button, SectionCard, SectionCardHeader } from '@/components/ui';
import {
    LifecycleControlsPanel,
    ResourceRequirementEditor,
} from './dispatch-detail-lazy-panels';
import { ASSIGNMENT_FORM_ID } from './dispatch-detail-page-helpers';
import {
    CandidateDeferredState,
    DeferredPanelFallback,
} from './dispatch-detail-page-parts';
import type { DispatchDetailPageState } from './use-dispatch-detail-page';

export function DispatchAssignView({
    state,
}: {
    state: DispatchDetailPageState;
}) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        job,
        activation,
        capabilities,
        advice_prefill,
        suggestion_prefill,
        personnelCandidates,
        assetCandidates,
        personnelPage,
        assetPage,
        candidatesReady,
        evaluatedVersion,
        candidatesStale,
        candidateError,
        form,
        selectedPersonnelCandidates,
        selectedAssetCandidates,
        personnelCandidatesForConsumers,
        assetCandidatesForConsumers,
        rememberPersonnelCandidates,
        rememberAssetCandidates,
        togglePersonnel,
        toggleAsset,
        submit,
        activationRequest,
        coverageReturnTo,
        canViewFleetAssets,
        canViewEquipmentAssets,
        projectCoverageOnly,
        readiness,
        nextAction,
        savedNames,
        pickedNames,
        showActionBar,
        reloadCandidates,
        showRequirements,
    } = state;

    return (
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
                        Needs: {describeNeeds(job, 'personnel')},{' '}
                        {describeNeeds(job, 'assets')}
                    </p>
                </div>
            </div>
            <ReadinessChecks checks={readiness} />
            {suggestion_prefill && (
                <p
                    role="status"
                    className="rounded-lg border border-info/40 bg-info-soft px-4 py-2.5 text-sm text-info-strong"
                >
                    Prefilled from AI suggestion #{suggestion_prefill.advice_id}
                    . Review or adjust crew and equipment below before saving.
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
                            You can view this dispatch but not choose its crew
                            or equipment.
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
                                                Availability was checked for
                                                version {evaluatedVersion}; this
                                                dispatch is now version{' '}
                                                {job.version}.
                                            </span>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="secondary"
                                                onClick={reloadCandidates}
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
                                            candidates={personnelCandidates}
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
                                <Suspense fallback={<DeferredPanelFallback />}>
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
                        selectedPersonnel={selectedPersonnelCandidates}
                        selectedAssets={selectedAssetCandidates}
                        onRemovePersonnel={togglePersonnel}
                        onRemoveAsset={toggleAsset}
                        personnelCandidates={personnelCandidatesForConsumers}
                        assetCandidates={assetCandidatesForConsumers}
                        personnelPage={personnelPage}
                        assetPage={assetPage}
                        advicePrefill={advice_prefill}
                    />
                    <Suspense fallback={<DeferredPanelFallback />}>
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
    );
}
