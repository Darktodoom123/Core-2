import { router, usePage } from '@inertiajs/react';
import { ChevronDown } from 'lucide-react';
import { Suspense, useContext, useEffect, useRef, useState } from 'react';
import { ActivateConfirmDialog } from '@/components/dispatch-detail/activation-dialogs';
import { AssetCandidates } from '@/components/dispatch-detail/asset-candidates';
import { MobileAssignmentActionBar } from '@/components/dispatch-detail/assignment-action-bars';
import {
    AskedFor,
    AssignmentSummary,
} from '@/components/dispatch-detail/assignment-summary';
import { pickedDangers } from '@/components/dispatch-detail/crew-caution';
import {
    assetKindFocus,
    crewRoleFocus,
} from '@/components/dispatch-detail/crew-need';
import { DeclinedCrewNotice } from '@/components/dispatch-detail/declined-crew';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import {
    focusCardHeading,
    focusPrimaryAction,
} from '@/components/dispatch-detail/focus-targets';
import { KeptChoicesNotice } from '@/components/dispatch-detail/kept-choices-notice';
import { MoreMenu } from '@/components/dispatch-detail/more-menu';
import {
    assignedCount,
    deriveReadiness,
    firstOpenCheck,
    lacksResourcePlan,
} from '@/components/dispatch-detail/next-action';
import { PersonnelCandidates } from '@/components/dispatch-detail/personnel-candidates';
import { CraneTickList } from '@/components/personnel/crane-type-confirmation';
import { ActiveSosContext } from '@/components/sos/active-sos';
import { Button, SectionCard, SectionCardHeader } from '@/components/ui';
import { humanize } from '@/lib/formatters';
import { ResourceRequirementEditor } from './dispatch-detail-lazy-panels';
import {
    ASSIGNMENT_FORM_ID,
    extractHash,
} from './dispatch-detail-page-helpers';
import {
    CandidateDeferredState,
    DeferredPanelFallback,
} from './dispatch-detail-page-parts';
import { useAssignCraneTicks } from './use-assign-crane-ticks';
import type { DispatchDetailPageState } from './use-dispatch-detail-page';

/** Where the keyboard goes while the main action is still locked. */
const SKIP_TO_MISSING = {
    crew: { label: 'Skip to crew', card: 'crew-candidates' },
    equipment: { label: 'Skip to equipment', card: 'equipment-candidates' },
    before: {
        label: 'Skip to what is still open',
        card: 'assignment-summary',
    },
} as const;

function focusMissing(check: keyof typeof SKIP_TO_MISSING): void {
    const { card } = SKIP_TO_MISSING[check];
    // A coverage shift has no candidate lists; its summary still says why.
    focusCardHeading(
        document.getElementById(card) ? card : 'assignment-summary',
    );
}

export function DispatchAssignView({
    state,
}: {
    state: DispatchDetailPageState;
}) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        job,
        arrival,
        capabilities,
        activation,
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
        activateConfirmOpen,
        setActivateConfirmOpen,
        coverageReturnTo,
        canViewFleetAssets,
        canViewEquipmentAssets,
        projectCoverageOnly,
        readiness,
        picked,
        nextAction,
        savedNames,
        pickedNames,
        showActionBar,
        reloadCandidates,
        showRequirements,
        isDraftRestored,
        droppedChoices,
        shouldReviewRestored,
        reviewRestoredPersonnel,
        reviewRestoredAssets,
        clearSelections,
        unchecked,
        savedCount,
        canReschedule,
        openReschedule,
    } = state;
    const dangers = pickedDangers(
        selectedPersonnelCandidates,
        useContext(ActiveSosContext),
    );
    const checks =
        dangers.length > 0
            ? deriveReadiness({
                  job,
                  activation,
                  picked: { ...picked, dangers },
              })
            : readiness;
    const craneTicks = useAssignCraneTicks({
        job,
        people: selectedPersonnelCandidates,
        units: selectedAssetCandidates,
        cautions: activation.warnings,
        errors: form.errors,
    });
    const craneChecks =
        craneTicks.rows.length > 0 ? (
            <CraneTickList ticks={craneTicks} />
        ) : null;
    const missing = nextAction.enabled ? undefined : firstOpenCheck(checks);
    const declined = job.declined_assignments ?? [];
    const roleFocus = crewRoleFocus(job);
    const kindFocus = assetKindFocus(job);
    // Holds the save count at the refresh, so the next save ends the notice.
    const [refreshedAtSave, setRefreshedAtSave] = useState<number | null>(null);
    const staleSave = form.errors.version
        ? () =>
              router.reload({
                  preserveUrl: true,
                  onSuccess: () => {
                      form.clearErrors();
                      setRefreshedAtSave(savedCount);
                  },
              })
        : undefined;
    const alreadySaved =
        refreshedAtSave === savedCount
            ? [
                  ...job.personnel_assignments.map(
                      ({ name, type }) => `${name} (${humanize(type)})`,
                  ),
                  ...job.asset_assignments.map(({ code }) => code),
              ]
            : [];
    const announcedSaves = useRef(savedCount);

    useEffect(() => {
        if (announcedSaves.current !== savedCount) {
            announcedSaves.current = savedCount;
            focusPrimaryAction('activate');
        }
    }, [savedCount]);

    const needsPlan =
        showRequirements &&
        Boolean(capabilities.update_requirements) &&
        lacksResourcePlan(activation.blockers);
    const { url } = usePage();
    // Today and the desk link straight to the plan.
    const [planOpen, setPlanOpen] = useState(
        () => needsPlan && extractHash(url) === '#resource-plan',
    );
    const addPlan = needsPlan ? () => setPlanOpen(true) : undefined;

    useEffect(() => {
        if (!planOpen) {
            return;
        }

        const section = document.getElementById(
            'dispatch-details',
        ) as HTMLDetailsElement | null;

        if (section) {
            section.open = true;
            section.scrollIntoView?.({ block: 'start' });
        }
    }, [planOpen]);

    return (
        <>
            {nextAction.label !== null && (nextAction.enabled || missing) && (
                <button
                    type="button"
                    onClick={() =>
                        missing
                            ? focusMissing(missing.id)
                            : focusPrimaryAction()
                    }
                    className="sr-only rounded-lg bg-ink text-sm font-semibold text-surface focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center focus:px-4"
                >
                    {missing
                        ? SKIP_TO_MISSING[missing.id].label
                        : 'Skip to the main action'}
                </button>
            )}
            {canReschedule && (
                <div className="flex justify-end">
                    <MoreMenu
                        items={[
                            {
                                label: 'Change date and time',
                                onSelect: openReschedule,
                            },
                        ]}
                    />
                </div>
            )}
            {suggestion_prefill && (
                <p
                    role="status"
                    className="rounded-lg border border-info/40 bg-info-soft px-4 py-2.5 text-sm text-info-strong"
                >
                    Prefilled from AI suggestion #{suggestion_prefill.advice_id}
                    . Review or adjust crew and equipment below before saving.
                </p>
            )}
            <KeptChoicesNotice
                isRestored={isDraftRestored}
                kept={[
                    ...selectedPersonnelCandidates
                        .filter(({ id }) => id !== arrival?.person?.id)
                        .map(({ name }) => name),
                    ...selectedAssetCandidates.map(({ code }) => code),
                ]}
                dropped={droppedChoices}
                onClear={() => {
                    focusCardHeading('crew-candidates');
                    clearSelections();
                }}
            />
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
                            onSubmit={(event) => {
                                if (!craneTicks.confirm()) {
                                    event.preventDefault();

                                    return;
                                }

                                submit(event, {
                                    confirmations: craneTicks.confirmations,
                                    onStale: craneTicks.clear,
                                });
                            }}
                            onKeyDown={(event) => {
                                // Enter in a search box or on a tick must not save.
                                if (
                                    event.key === 'Enter' &&
                                    event.target instanceof HTMLInputElement
                                ) {
                                    event.preventDefault();
                                }
                            }}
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
                                    <AskedFor
                                        requirements={job.requirements}
                                        className="lg:hidden"
                                    />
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
                                            description={assignedCount(
                                                job,
                                                'personnel',
                                                form.data.personnel.length,
                                            )}
                                        />
                                        {declined.length > 0 && (
                                            <div className="px-4 pt-3">
                                                <DeclinedCrewNotice
                                                    declined={declined}
                                                />
                                            </div>
                                        )}
                                        <PersonnelCandidates
                                            pinned={
                                                // Once saved they are crew, not a choice.
                                                job.personnel_assignments.some(
                                                    ({ user_id }) =>
                                                        user_id ===
                                                        arrival?.person?.id,
                                                )
                                                    ? null
                                                    : // An earlier unsaved choice may hold them in another role.
                                                      (selectedPersonnelCandidates.find(
                                                          ({ id }) =>
                                                              id ===
                                                              arrival?.person
                                                                  ?.id,
                                                      ) ?? arrival?.person)
                                            }
                                            draftKey={`dispatch-assign:${job.id}/filters-people`}
                                            roleOrder={roleFocus.order}
                                            initialRole={roleFocus.only}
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
                                            onFreshList={
                                                shouldReviewRestored
                                                    ? reviewRestoredPersonnel
                                                    : undefined
                                            }
                                        />
                                    </SectionCard>
                                    <SectionCard id="equipment-candidates">
                                        <SectionCardHeader
                                            title="Equipment"
                                            description={assignedCount(
                                                job,
                                                'assets',
                                                form.data.assets.length,
                                            )}
                                        />
                                        <AssetCandidates
                                            draftKey={`dispatch-assign:${job.id}/filters-units`}
                                            kindOrder={kindFocus.order}
                                            initialKind={kindFocus.only}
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
                                            onFreshList={
                                                shouldReviewRestored
                                                    ? reviewRestoredAssets
                                                    : undefined
                                            }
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
                                <div id="resource-plan">
                                    <Suspense
                                        fallback={<DeferredPanelFallback />}
                                    >
                                        <ResourceRequirementEditor
                                            key={`${job.id}:${job.version}`}
                                            job={job}
                                            canEdit={Boolean(
                                                capabilities.update_requirements,
                                            )}
                                            open={planOpen}
                                            onOpenChange={setPlanOpen}
                                        />
                                    </Suspense>
                                </div>
                            )}
                        </div>
                    </details>
                </div>

                <aside
                    aria-label="Assignment sidebar"
                    className="min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--sos-strip-offset,var(--sos-strip-h,0px))+1rem)] lg:max-h-[calc(100dvh-var(--sos-strip-offset,var(--sos-strip-h,0px))-2rem)] lg:overflow-y-auto"
                >
                    <AssignmentSummary
                        job={job}
                        capabilities={capabilities}
                        checks={checks}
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
                        cautions={activation.warnings}
                        unchecked={unchecked}
                        staleSave={staleSave}
                        alreadySaved={alreadySaved}
                        onAddPlan={addPlan}
                        craneChecks={craneChecks}
                    />
                </aside>
            </div>
            {/* The phone bar grows with the ticks; this keeps the end in reach. */}
            {craneChecks && (
                <div aria-hidden="true" className="h-48 lg:hidden" />
            )}
            {showActionBar && (
                <MobileAssignmentActionBar
                    action={nextAction}
                    checks={checks}
                    formId={ASSIGNMENT_FORM_ID}
                    saving={form.processing}
                    activation={activationRequest}
                    onActivateRequest={() => setActivateConfirmOpen(true)}
                    selection={(pickedNames.length > 0
                        ? pickedNames
                        : savedNames
                    ).join(', ')}
                    saved={pickedNames.length === 0}
                    staleSave={staleSave}
                    alreadySaved={alreadySaved}
                    hasSavedResources={savedNames.length > 0}
                    onAddPlan={addPlan}
                    craneChecks={craneChecks}
                />
            )}
            <ActivateConfirmDialog
                open={activateConfirmOpen}
                job={job}
                cautions={activation.warnings}
                refusal={activationRequest.craneRefusal}
                processing={activationRequest.processing}
                onClose={() => setActivateConfirmOpen(false)}
                onConfirm={(confirmations) =>
                    activationRequest.activate({
                        confirmations,
                        onClose: () => setActivateConfirmOpen(false),
                    })
                }
            />
        </>
    );
}
