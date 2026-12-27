import { router } from '@inertiajs/react';
import { Download, Plus } from 'lucide-react';
import { clearOtherSectionParams } from '@/lib/workspace-navigation';
import type { WorkspacePageProps } from '@/types/workspace';
import type { WorkspaceNavigationControls } from './use-workspace-navigation';
import type { WorkspacePageLocalState } from './use-workspace-page-state';
import type { WorkspaceRefreshControls } from './use-workspace-refresh';
import { hasSectionProps, urlSearchOf } from './workspace-coordinator';

export function useWorkspacePageView({
    props,
    page,
    flash,
    currentTime,
    todayNeedCount,
    pendingVisit,
    availableSection,
    showStaleNotice,
    pendingDispatchView,
    setPendingDispatchView,
    visitSection,
}: { props: WorkspacePageProps } & WorkspacePageLocalState &
    WorkspaceRefreshControls &
    WorkspaceNavigationControls) {
    // It calls no hooks, so the React Compiler would skip it by default; this keeps the
    // memoization these values had when they were part of the compiled component.
    'use memo';

    const unreadNotificationCount =
        props.badges?.unread_notifications ??
        (props.notifications ?? []).filter(
            (n) => n.status !== 'read' && !n.read_at,
        ).length;
    const pendingApprovalCount =
        props.badges?.pending_approvals ??
        (props.approvals ?? []).filter(
            (approval) => approval.status.value === 'pending',
        ).length;
    const pendingFuelCount =
        props.badges?.pending_fuel ??
        (props.fuelRequests ?? []).filter(
            (r) =>
                r.status.value === 'forwarded' ||
                r.status.value === 'submitted',
        ).length;
    const activeUrl =
        pendingVisit && pendingVisit.error === null
            ? pendingVisit.url
            : page.url;
    const pageParams = new URLSearchParams(urlSearchOf(activeUrl));
    const sectionViewKey = availableSection ?? 'none';
    const dispatchClassic = pageParams.get('dispatch_workspace') === 'classic';
    const dispatchIncoming =
        pendingDispatchView === 'incoming' ||
        (pendingDispatchView === null &&
            pageParams.get('dispatch_view') === 'incoming');
    // v3 F01: the direct dispatch form is its own page in the header.
    const dispatchDirect =
        availableSection === 'dispatch' &&
        dispatchIncoming &&
        pageParams.get('dispatch_intake_mode') === 'manual';
    const requestDirectExit = () =>
        window.dispatchEvent(new CustomEvent('core2:direct-dispatch-exit'));
    const sectionVisitInFlight =
        pendingVisit !== null && pendingVisit.error === null;
    const sectionVisitError = pendingVisit?.error ?? null;
    // Today adds up the whole fleet; a list Fleet had filtered must not pass for it.
    const hasForeignAssets =
        availableSection === 'overview' &&
        props.assets_pagination?.filtered === true;
    const sectionReady =
        availableSection !== null &&
        !hasForeignAssets &&
        sectionVisitError === null &&
        (availableSection === 'sos' && props.activeSosIncidents.length > 0
            ? true
            : !sectionVisitInFlight &&
              hasSectionProps(props, availableSection));
    const fleetView = pageParams.get('asset_view');
    const isFleetListView =
        availableSection === 'assets' &&
        (fleetView === null || fleetView === 'list');
    const isLiveTrackingView =
        availableSection === 'tracking' ||
        (availableSection === 'assets' && fleetView === 'map');
    const liveTrackingTitle = isLiveTrackingView ? 'Live tracking' : undefined;
    // Header action per v3 boards: Today's "+ New dispatch" is white because the
    // Next-decision hero owns the one gold action (M01).
    const primaryAction =
        availableSection === 'overview' &&
        props.capabilities.create_dispatch &&
        props.navigation.some((item) => item.id === 'dispatch')
            ? {
                  label: 'New dispatch',
                  icon: Plus,
                  variant: 'secondary' as const,
                  onClick: () => {
                      const url = new URL(window.location.href);
                      clearOtherSectionParams(
                          props.navigation,
                          'dispatch',
                          url,
                      );
                      url.searchParams.set('view', 'dispatch');
                      url.searchParams.set('dispatch_view', 'incoming');
                      url.searchParams.delete('tab');
                      visitSection('dispatch', url);
                  },
              }
            : dispatchDirect
              ? null
              : availableSection === 'dispatch' &&
                  sectionReady &&
                  !dispatchClassic &&
                  props.capabilities.create_dispatch
                ? {
                      // v3 M03: on Incoming the header offers a direct
                      // dispatch for work that did not come through Core 1.
                      id: 'new-dispatch-trigger',
                      label: dispatchIncoming
                          ? 'New direct dispatch'
                          : 'New dispatch',
                      icon: Plus,
                      variant: dispatchIncoming
                          ? ('secondary' as const)
                          : undefined,
                      onClick: () => {
                          if (dispatchIncoming) {
                              window.dispatchEvent(
                                  new CustomEvent(
                                      'core2:dispatch-create-direct',
                                  ),
                              );

                              return;
                          }

                          const event = new CustomEvent(
                              'core2:toggle-dispatch-intake',
                              { cancelable: true },
                          );

                          if (window.dispatchEvent(event)) {
                              setPendingDispatchView(
                                  dispatchIncoming ? 'schedule' : 'incoming',
                              );
                          }
                      },
                  }
                : isFleetListView &&
                    sectionReady &&
                    props.capabilities.inspect_asset
                  ? {
                        id: 'fleet-record-inspection-trigger',
                        label: 'Record inspection',
                        icon: Plus,
                        onClick: () => {
                            window.dispatchEvent(
                                new CustomEvent(
                                    'core2:fleet-record-inspection',
                                ),
                            );
                        },
                    }
                  : availableSection === 'assign' &&
                      sectionReady &&
                      props.projectPlanning?.can_edit
                    ? {
                          id: 'assign-new-coverage-trigger',
                          label: 'New coverage plan',
                          icon: Plus,
                          variant: 'secondary' as const,
                          onClick: () => {
                              window.dispatchEvent(
                                  new CustomEvent('core2:assign-new-coverage'),
                              );
                          },
                      }
                    : availableSection === 'fuel' &&
                        sectionReady &&
                        props.capabilities.export_reports
                      ? {
                            id: 'fuel-export-trigger',
                            label: 'Export fuel',
                            icon: Download,
                            variant: 'secondary' as const,
                            onClick: () => {
                                window.dispatchEvent(
                                    new CustomEvent('core2:fuel-export'),
                                );
                            },
                        }
                      : availableSection === 'notifications' &&
                          sectionReady &&
                          unreadNotificationCount > 0
                        ? {
                              id: 'notifications-mark-all-trigger',
                              label: 'Mark all as read',
                              variant: 'secondary' as const,
                              onClick: () => {
                                  const event = new CustomEvent(
                                      'core2:notifications-mark-all',
                                      { cancelable: true },
                                  );

                                  window.dispatchEvent(event);

                                  if (!event.defaultPrevented) {
                                      router.post(
                                          '/operations/notifications/read-all',
                                          {},
                                          {
                                              preserveScroll: true,
                                              preserveState: true,
                                          },
                                      );
                                  }
                              },
                          }
                        : availableSection === 'reports' &&
                            sectionReady &&
                            // The dialog behind this button exports job reports only.
                            (pageParams.get('report') ?? 'jobs') === 'jobs' &&
                            pageParams.get('view') !== 'exports' &&
                            pageParams.get('section') !== 'exports' &&
                            props.capabilities.export_reports
                          ? {
                                id: 'reports-export-trigger',
                                label: 'Export job reports',
                                icon: Download,
                                variant: 'secondary' as const,
                                onClick: () => {
                                    window.dispatchEvent(
                                        new CustomEvent('core2:reports-export'),
                                    );
                                },
                            }
                          : null;
    const inlineFlash = flash?.tone === 'success' ? null : flash;
    const suppressStaleUnderTrackingStrip =
        isLiveTrackingView &&
        props.workspace.tracking?.service_available === false;
    const effectiveShowStaleNotice =
        showStaleNotice && !suppressStaleUnderTrackingStrip;
    const hasInlineNotices = Boolean(inlineFlash || effectiveShowStaleNotice);
    // v3 Today has no connection pill; staleness shows under the title when it matters.
    const headerBadge = undefined;
    const workspaceSubtitle = (() => {
        if (isLiveTrackingView) {
            const totalUnits =
                props.assets_total ?? (props.assets ?? []).length;
            const trackingState =
                props.workspace.tracking?.service_available === false
                    ? 'tracking service offline'
                    : 'tracking service online';

            return `${totalUnits} units · ${trackingState}`;
        }

        switch (availableSection) {
            case 'overview': {
                const nowDate = new Date(currentTime);
                const datePart = new Intl.DateTimeFormat('en-GB', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                }).format(nowDate);
                const timePart = new Intl.DateTimeFormat('en-US', {
                    hour: 'numeric',
                    minute: '2-digit',
                }).format(nowDate);

                return todayNeedCount > 0
                    ? `${datePart} · ${timePart} · ${todayNeedCount} need you`
                    : `${datePart} · ${timePart}`;
            }
            case 'dispatch': {
                if (dispatchIncoming) {
                    return 'Core 1 handoff queue';
                }

                // v3 M02: "{N} running · {M} need attention" from unpaginated server counts.
                const jobs = props.jobs ?? [];
                const running =
                    props.dispatch_desk_counts?.in_progress ??
                    jobs.filter((job) =>
                        [
                            'dispatched',
                            'accepted',
                            'en_route',
                            'arrived',
                            'working',
                        ].includes(job.status.value),
                    ).length;
                const needAttention =
                    props.dispatch_desk_counts?.needs_attention ??
                    jobs.filter(
                        (job) =>
                            ['draft', 'scheduled', 'pending_approval'].includes(
                                job.status.value,
                            ) &&
                            (job.personnel_assignments.length === 0 ||
                                job.asset_assignments.length === 0),
                    ).length;

                return `${running} running · ${needAttention} need attention`;
            }
            case 'assign':
                return 'Operators & coverage plans';
            case 'assets': {
                const counts = props.assets_pagination?.counts;
                const scope = pageParams.get('asset_scope');
                const total =
                    counts?.register_total ??
                    props.assets_total ??
                    (props.assets ?? []).length;
                const blocked =
                    counts?.register_needs_attention ??
                    (scope === 'fleet' || scope === 'equipment'
                        ? props.badges?.blocking_assets_by_scope?.[scope]
                        : props.badges?.blocking_assets) ??
                    0;
                const noun =
                    scope === 'fleet'
                        ? 'trucks and vehicles'
                        : scope === 'equipment'
                          ? 'cranes and equipment'
                          : 'assets';

                return `${total} ${noun} · ${blocked} need attention · register from Core 3`;
            }
            case 'fuel':
                return 'Requests, logs & variance review';
            case 'reports':
                return 'All operational reports & exports';
            case 'notifications':
                return `${unreadNotificationCount} unread`;
            case 'sos':
                return 'Active triage & 30-day incident history';
            case 'users':
                return pageParams.get('tab') === 'credentials'
                    ? 'Operator licenses & safety cards'
                    : 'Workspace accounts & role assignments';
            default:
                return undefined;
        }
    })();

    return {
        unreadNotificationCount,
        pendingApprovalCount,
        pendingFuelCount,
        activeUrl,
        pageParams,
        sectionViewKey,
        dispatchClassic,
        dispatchIncoming,
        dispatchDirect,
        requestDirectExit,
        sectionVisitInFlight,
        sectionVisitError,
        sectionReady,
        fleetView,
        isFleetListView,
        isLiveTrackingView,
        liveTrackingTitle,
        primaryAction,
        inlineFlash,
        suppressStaleUnderTrackingStrip,
        effectiveShowStaleNotice,
        hasInlineNotices,
        headerBadge,
        workspaceSubtitle,
    };
}

export type WorkspacePageView = ReturnType<typeof useWorkspacePageView>;
