import { Head, Link, router } from '@inertiajs/react';
import { Suspense, useEffect, useRef } from 'react';
import { ActivityLog } from '@/components/dispatch-detail/activity-log';
import { DispatchAlertBanners } from '@/components/dispatch-detail/dispatch-alert-banners';
import { DispatchContext } from '@/components/dispatch-detail/dispatch-context';
import { DispatchDetailHeader } from '@/components/dispatch-detail/dispatch-detail-header';
import type { MoreMenuItem } from '@/components/dispatch-detail/more-menu';
import { LiveWorkspaceShell } from '@/components/workspace/live-workspace-shell';
import { cn } from '@/lib/utils';
import { navigationUrl } from '@/lib/workspace-navigation';
import type { DispatchDetailPageProps } from '@/types/workspace';
import type { PersonnelPrefillViewModel } from '@/types/workspace-planning';
import { DispatchAssignView } from '../components/dispatch-detail/page/dispatch-assign-view';
import { DispatchDetailDialogs } from '../components/dispatch-detail/page/dispatch-detail-dialogs';
import {
    FieldExecutionWorkspace,
    LifecycleControlsPanel,
} from '../components/dispatch-detail/page/dispatch-detail-lazy-panels';
import { DispatchDetailOverview } from '../components/dispatch-detail/page/dispatch-detail-overview';
import {
    extractHash,
    isReportReturn,
} from '../components/dispatch-detail/page/dispatch-detail-page-helpers';
import {
    DeferredPanelFallback,
    DispatchTimelineCard,
    RequirementFacts,
} from '../components/dispatch-detail/page/dispatch-detail-page-parts';
import { useDispatchDetailPage } from '../components/dispatch-detail/page/use-dispatch-detail-page';

export default function DispatchDetail(
    props: DispatchDetailPageProps & {
        personnel_prefill?: PersonnelPrefillViewModel | null;
    },
) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const state = useDispatchDetailPage(props);
    const {
        job,
        capabilities,
        project_context,
        advice_prefill,
        advice_notice,
        arrival,
        savedCount,
        pending_approval,
        navigation,
        badges,
        timeline,
        assignment_activity,
        flash,
        personnelCandidates,
        assetCandidates,
        personnelPage,
        assetPage,
        hasPendingSelections,
        setLeaveTarget,
        reopenRequestKey,
        setReopenRequestKey,
        activationBlocked,
        closeAssign,
        backToOrigin,
        coverageReturnTo,
        conflictMessage,
        isCancelled,
        officeExecution,
        isAssignView,
        canViewReports,
        showActionBar,
        cancelRequestKey,
        setCancelRequestKey,
        pinOpen,
        setPinOpen,
        canSetSitePin,
        canCreateAnotherDispatch,
        openCreateAnotherDispatch,
        canCancelDispatch,
        pageUrl,
    } = state;
    const shownAssignView = useRef(isAssignView);

    // The button that switched the view is gone, which drops focus to the page.
    useEffect(() => {
        if (shownAssignView.current === isAssignView) {
            return;
        }

        shownAssignView.current = isAssignView;

        if (document.activeElement === document.body) {
            const title = document.querySelector<HTMLElement>('header h1');
            title?.setAttribute('tabindex', '-1');
            title?.focus({ preventScroll: true });
        }
    }, [isAssignView]);

    const runningMoreItems: MoreMenuItem[] = [
        canSetSitePin &&
            job.site_latitude != null &&
            job.site_longitude != null && {
                label: 'Change site pin',
                onSelect: () => setPinOpen(true),
            },
        canCreateAnotherDispatch && {
            label: 'Create another dispatch…',
            onSelect: openCreateAnotherDispatch,
        },
        canCancelDispatch && {
            label: 'Cancel dispatch…',
            danger: true,
            onSelect: () => setCancelRequestKey((count) => count + 1),
        },
    ].filter((item) => item !== false);

    return (
        <>
            <Head
                title={`${job.reference} ${officeExecution !== null ? 'field execution' : 'assignment workspace'}`}
            />
            <LiveWorkspaceShell
                navigation={navigation}
                section="dispatch"
                helpPage="job"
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
                        : [
                              {
                                  label: isReportReturn(backToOrigin)
                                      ? 'Reports'
                                      : 'Dispatch',
                                  href: backToOrigin,
                              },
                          ]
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
                              label: isReportReturn(backToOrigin)
                                  ? 'Back to report'
                                  : 'Back to dispatch',
                              onClick: (event) => {
                                  if (!hasPendingSelections) {
                                      return;
                                  }

                                  event.preventDefault();
                                  setLeaveTarget('origin');
                              },
                          }
                }
                pendingApprovalCount={badges?.dispatch_needs_action?.total ?? 0}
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
                <DispatchDetailDialogs state={state} />

                <div
                    id="dispatch-detail-main"
                    tabIndex={-1}
                    className={cn(
                        'space-y-3 px-4 pb-6 outline-none md:-mt-1 md:pr-6 md:pl-8',
                        showActionBar &&
                            isAssignView &&
                            'pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-6',
                    )}
                    style={
                        showActionBar
                            ? { scrollPaddingBottom: '9rem' }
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

                    {arrival?.notice && savedCount === 0 && (
                        <p
                            role="status"
                            className="rounded-lg border border-info/40 bg-info-soft p-3 text-sm text-info-strong"
                        >
                            {arrival.notice}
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
                                key={job.id}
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
                                cautions={props.activation.warnings}
                                moreItems={runningMoreItems}
                                onSetPin={
                                    canSetSitePin
                                        ? () => setPinOpen(true)
                                        : undefined
                                }
                                initialHash={extractHash(pageUrl)}
                            />
                            <div id="lifecycle-controls">
                                <LifecycleControlsPanel
                                    key={`lifecycle-${job.version}`}
                                    job={job}
                                    capabilities={capabilities}
                                    cancelRequestKey={cancelRequestKey}
                                    onCancelRequestHandled={() =>
                                        setCancelRequestKey(0)
                                    }
                                    hideCancelCard
                                />
                            </div>
                            {canSetSitePin && (
                                <DispatchContext
                                    job={job}
                                    modalOnly
                                    pinOpen={pinOpen}
                                    onPinOpenChange={setPinOpen}
                                />
                            )}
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
                                <RequirementFacts job={job} withPlan />
                            </section>
                            <div className="min-w-0 space-y-4">
                                <DispatchTimelineCard events={timeline} />
                                <ActivityLog activity={assignment_activity} />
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
                            <DispatchDetailOverview state={state} />
                        </>
                    ) : (
                        <>
                            <DispatchAssignView state={state} />
                        </>
                    )}
                </div>
            </LiveWorkspaceShell>
        </>
    );
}
