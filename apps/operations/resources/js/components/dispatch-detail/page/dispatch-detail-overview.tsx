import { router } from '@inertiajs/react';
import {
    CalendarClock,
    Check,
    ClipboardList,
    TriangleAlert,
    UserCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Suspense } from 'react';
import {
    ActivateConfirmDialog,
    ActivationBlockedBanner,
} from '@/components/dispatch-detail/activation-dialogs';
import { ActivityLog } from '@/components/dispatch-detail/activity-log';
import { DeclinedCrewNotice } from '@/components/dispatch-detail/declined-crew';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { MoreMenu } from '@/components/dispatch-detail/more-menu';
import type { MoreMenuItem } from '@/components/dispatch-detail/more-menu';
import type { OverviewAction } from '@/components/dispatch-detail/next-action';
import { ReadinessChecks } from '@/components/dispatch-detail/readiness-checks';
import { SiteCard } from '@/components/dispatch-detail/site-card';
import { Button } from '@/components/ui';
import { DispatchAdvisoryCard } from '@/components/workspace/dispatch-advisory-card';
import { RecommendationDetails } from '@/components/workspace/gpt-workspace-section';
import { hasProposedResources, suggestionPickerUrl } from '@/lib/gpt-advice';
import { cn } from '@/lib/utils';
import {
    LifecycleControlsPanel,
    ResourceRequirementEditor,
} from './dispatch-detail-lazy-panels';
import {
    DeferredPanelFallback,
    DispatchTimelineCard,
    RequirementFacts,
    SavedResources,
} from './dispatch-detail-page-parts';
import type { DispatchDetailPageState } from './use-dispatch-detail-page';

const PRIMARY_ICONS = {
    activate: Check,
    assign: UserCheck,
    schedule: CalendarClock,
    requirements: ClipboardList,
    none: null,
} satisfies Record<OverviewAction['kind'], LucideIcon | null>;

function PrimaryIcon({ kind }: { kind: OverviewAction['kind'] }) {
    const Icon = PRIMARY_ICONS[kind];

    return Icon && <Icon className="h-4 w-4" aria-hidden="true" />;
}

export function DispatchDetailOverview({
    state,
}: {
    state: DispatchDetailPageState;
}) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        job,
        capabilities,
        activation,
        latest_gpt_recommendation,
        timeline,
        assignment_activity,
        reopenRequestKey,
        setReopenRequestKey,
        cancelRequestKey,
        setCancelRequestKey,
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
        canSetSitePin,
        staleGptRecommendation,
        visibleGptRecommendation,
        readiness,
        canAssignHere,
        canEditRequirements,
        canReschedule,
        canCancelDispatch,
        overviewAction,
    } = state;

    const runPrimaryAction = () => {
        switch (overviewAction.kind) {
            case 'activate':
                return setActivateConfirmOpen(true);
            case 'schedule':
                return openReschedule();
            case 'requirements':
                return setRequirementsOpen(true);
            default:
                return openAssign();
        }
    };
    const showsDanger =
        overviewAction.danger === true &&
        !activationBlocked &&
        !activationRequest.error;
    const isPinned = job.site_latitude != null && job.site_longitude != null;
    const moreItems: MoreMenuItem[] = [
        canAssignHere &&
            overviewAction.kind !== 'assign' && {
                label: 'Assign crew & equipment',
                onSelect: openAssign,
            },
        canEditRequirements &&
            overviewAction.kind !== 'requirements' && {
                label: 'Edit requirements',
                onSelect: () => setRequirementsOpen(true),
            },
        canReschedule &&
            overviewAction.kind !== 'schedule' && {
                label: 'Change date and time',
                onSelect: openReschedule,
            },
        canSetSitePin &&
            isPinned && {
                label: 'Change site pin',
                onSelect: () => setPinOpen(true),
            },
        canCreateAnotherDispatch && {
            label: 'Create another dispatch…',
            onSelect: openCreateAnotherDispatch,
        },
        canCancelRental && {
            label: 'Cancel rental…',
            danger: true,
            onSelect: () => {
                setRentalCancelReason('');
                setRentalCancelError(null);
                setRentalCancelOpen(true);
            },
        },
        canCancelDispatch && {
            label: 'Cancel dispatch…',
            danger: true,
            onSelect: () => setCancelRequestKey((count) => count + 1),
        },
    ].filter((item) => item !== false);

    return (
        <>
            <DeclinedCrewNotice
                declined={job.declined_assignments ?? []}
                // The gold button right below already leads there.
                onReplace={
                    canAssignHere && overviewAction.kind !== 'assign'
                        ? openAssign
                        : undefined
                }
            />
            {/* v3 M14 / M14s action bar: one gold action, the rest in More. */}
            <div
                id="activate"
                className="flex min-h-14 scroll-mt-24 flex-wrap items-center gap-x-3 gap-y-2"
            >
                {overviewAction.label !== null && (
                    <Button
                        type="button"
                        variant="primary"
                        size="xl"
                        disabled={
                            overviewAction.kind === 'activate' &&
                            activationRequest.processing
                        }
                        aria-describedby="activate-lock-reason"
                        onClick={runPrimaryAction}
                    >
                        <PrimaryIcon kind={overviewAction.kind} />
                        {overviewAction.label}
                    </Button>
                )}
                <p
                    id="activate-lock-reason"
                    role={activationRequest.error ? 'alert' : undefined}
                    className={cn(
                        'min-w-0 flex-1 basis-48 text-sm',
                        activationRequest.error
                            ? 'font-semibold text-danger'
                            : showsDanger
                              ? 'font-semibold text-danger-strong'
                              : 'text-ink-soft',
                    )}
                >
                    {showsDanger && (
                        <TriangleAlert
                            className="mr-1.5 inline size-4 align-text-bottom"
                            aria-hidden="true"
                        />
                    )}
                    {activationBlocked
                        ? `Fix the ${activationRequest.blockers.length === 1 ? 'blocker' : `${activationRequest.blockers.length} blockers`} below, then activate again.`
                        : (activationRequest.error ?? overviewAction.reason)}
                </p>
                <MoreMenu items={moreItems} />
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
                    {!activationBlocked && (
                        <ReadinessChecks
                            checks={readiness}
                            interactive={false}
                        />
                    )}
                    <SavedResources
                        job={job}
                        checks={activationBlocked ? [] : readiness}
                    />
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
                    <SiteCard
                        latitude={job.site_latitude}
                        longitude={job.site_longitude}
                        notes={job.site_notes}
                        onSetPin={
                            canSetSitePin ? () => setPinOpen(true) : undefined
                        }
                    />
                    <DispatchTimelineCard events={timeline} />
                    <ActivityLog activity={assignment_activity} />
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
                                cancelRequestKey={cancelRequestKey}
                                onCancelRequestHandled={() =>
                                    setCancelRequestKey(0)
                                }
                                hideCancelCard
                            />
                        </Suspense>
                    </div>
                </div>
            </div>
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
            {canSetSitePin && (
                <DispatchContext
                    job={job}
                    modalOnly
                    pinOpen={pinOpen}
                    onPinOpenChange={setPinOpen}
                />
            )}
            {canEditRequirements && (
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
