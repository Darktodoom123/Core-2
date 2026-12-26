import { router } from '@inertiajs/react';
import { CalendarClock, Check, Lock, UserCheck } from 'lucide-react';
import { Suspense } from 'react';
import {
    ActivateConfirmDialog,
    ActivationBlockedBanner,
} from '@/components/dispatch-detail/activation-dialogs';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import { Button } from '@/components/ui';
import { DispatchAdvisoryCard } from '@/components/workspace/dispatch-advisory-card';
import { RecommendationDetails } from '@/components/workspace/gpt-workspace-section';
import { hasProposedResources, suggestionPickerUrl } from '@/lib/gpt-advice';
import { cn } from '@/lib/utils';
import {
    LifecycleControlsPanel,
    ResourceRequirementEditor,
} from './dispatch-detail-lazy-panels';
import { ACTIVATE_LOCK_REASON } from './dispatch-detail-page-helpers';
import {
    DeferredPanelFallback,
    DispatchTimelineCard,
    MoreMenu,
    RequirementFacts,
} from './dispatch-detail-page-parts';
import type { DispatchDetailPageState } from './use-dispatch-detail-page';

export function DispatchDetailOverview({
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
        latest_gpt_recommendation,
        timeline,
        reopenRequestKey,
        setReopenRequestKey,
        activationRequest,
        activateConfirmOpen,
        setActivateConfirmOpen,
        activationBlocked,
        pinOpen,
        setPinOpen,
        requirementsOpen,
        setRequirementsOpen,
        setRentalCancelOpen,
        setRentalCancelReason,
        setRentalCancelError,
        gptBusy,
        gptError,
        setGptAcceptOpen,
        setGptRejectOpen,
        setGptModalTrigger,
        canCancelRental,
        canCreateAnotherDispatch,
        openReschedule,
        openCreateAnotherDispatch,
        openAssign,
        gptPollingStopped,
        refreshGptStatus,
        requestSuggestion,
        backToOrigin,
        isTerminal,
        canSetSitePin,
        staleGptRecommendation,
        visibleGptRecommendation,
        readiness,
        showRequirements,
        canAssignHere,
    } = state;

    return (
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
                        onClick={() => setActivateConfirmOpen(true)}
                    >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Activate
                    </Button>
                )}
                {canAssignHere && (
                    <Button
                        type="button"
                        variant={activation.ready ? 'secondary' : 'primary'}
                        size={activation.ready ? 'lg' : 'xl'}
                        onClick={openAssign}
                    >
                        <UserCheck className="h-4 w-4" aria-hidden="true" />
                        Assign crew &amp; equipment
                    </Button>
                )}
                {showRequirements && capabilities.update_requirements && (
                    <Button
                        type="button"
                        variant="quiet"
                        size="lg"
                        className="px-4"
                        onClick={() => setRequirementsOpen(true)}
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
                        <CalendarClock className="h-4 w-4" aria-hidden="true" />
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
                                disabled={activationRequest.processing}
                                aria-describedby="activate-lock-reason"
                                onClick={() => setActivateConfirmOpen(true)}
                            >
                                <Lock className="h-4 w-4" aria-hidden="true" />
                                Activate
                            </Button>
                        )}
                        <p
                            id="activate-lock-reason"
                            role={activationRequest.error ? 'alert' : undefined}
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
                                      : (activation.blockers[0] ??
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
                                      onSelect: openCreateAnotherDispatch,
                                  },
                              ]
                            : []),
                        ...(canCancelRental
                            ? [
                                  {
                                      label: 'Cancel rental…',
                                      danger: true,
                                      onSelect: () => {
                                          setRentalCancelReason('');
                                          setRentalCancelError(null);
                                          setRentalCancelOpen(true);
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
                            blockers={activationRequest.blockers}
                            onAssign={openAssign}
                            onClose={activationRequest.dismiss}
                        />
                    )}
                    <ReadinessChecks checks={readiness} interactive={false} />
                    <RequirementFacts job={job} />
                    {capabilities.request_gpt_assistance && (
                        <div className="mt-4">
                            <DispatchAdvisoryCard
                                jobId={job.id}
                                recommendation={visibleGptRecommendation}
                                embedded
                                automatic={false}
                                busy={gptBusy}
                                pollingStopped={gptPollingStopped}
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
                                error={gptBusy ? null : gptError}
                                onRequest={() => requestSuggestion(false)}
                                onRetry={() => requestSuggestion(true)}
                                onRefreshStatus={refreshGptStatus}
                                onReview={(personnelIds, assetIds) => {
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
                                    setGptAcceptOpen(latest_gpt_recommendation);
                                }}
                                onReject={() => {
                                    if (!latest_gpt_recommendation) {
                                        return;
                                    }

                                    setGptModalTrigger(
                                        document.activeElement instanceof
                                            HTMLElement
                                            ? document.activeElement
                                            : null,
                                    );
                                    setGptRejectOpen(latest_gpt_recommendation);
                                }}
                                details={
                                    latest_gpt_recommendation ? (
                                        <RecommendationDetails
                                            rec={latest_gpt_recommendation}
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
                        <Suspense fallback={<DeferredPanelFallback />}>
                            <LifecycleControlsPanel
                                key={`lifecycle-${job.version}`}
                                job={job}
                                capabilities={capabilities}
                                reopenRequestKey={reopenRequestKey}
                                onReopenRequestHandled={() =>
                                    setReopenRequestKey(0)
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
                        onFinish: () => setActivateConfirmOpen(false),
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
            {showRequirements && capabilities.update_requirements && (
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
    );
}
