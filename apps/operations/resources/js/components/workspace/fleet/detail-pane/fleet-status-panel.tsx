import { AlertTriangle, Clock3, ShieldCheck } from 'lucide-react';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { FleetStatusForm } from '@/components/workspace/fleet/fleet-status-form';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetStatusPanel({ state }: { state: FleetDetailPaneState }) {
    const {
        asset,
        capabilities,
        activeTab,
        setShowStatusModal,
        statusSuccessMessage,
    } = state;

    return (
        <div
            hidden={activeTab !== 'status'}
            role="tabpanel"
            id={`asset-tabpanel-status-${asset.id}`}
            aria-labelledby={`asset-tab-status-${asset.id}`}
            className="grid gap-8 @lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)] @lg:gap-10"
        >
            <section
                aria-labelledby={`asset-readiness-heading-${asset.id}`}
                className="space-y-5"
            >
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h3
                            id={`asset-readiness-heading-${asset.id}`}
                            className="text-base font-semibold text-ink"
                        >
                            Dispatch readiness
                        </h3>
                        <p className="mt-1 text-sm text-ink-soft">
                            Can this asset be assigned right now?
                        </p>
                    </div>
                    <div
                        className={cn(
                            'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5',
                            asset.is_dispatchable
                                ? 'border-line bg-surface-subtle text-ink'
                                : 'border-warning/30 bg-warning-soft text-warning-strong',
                        )}
                        role="status"
                    >
                        {asset.is_dispatchable ? (
                            <ShieldCheck
                                className="h-4 w-4 shrink-0 text-success-strong"
                                aria-hidden="true"
                            />
                        ) : (
                            <AlertTriangle
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                        )}
                        <div>
                            <span className="block text-sm font-semibold">
                                {asset.is_dispatchable
                                    ? 'Dispatchable'
                                    : 'Dispatch blocked'}
                            </span>
                            <span className="block text-xs text-current/75">
                                {asset.is_dispatchable
                                    ? 'Ready for assignment'
                                    : 'Resolve blockers first'}
                            </span>
                        </div>
                    </div>
                </div>

                <dl className="grid overflow-hidden rounded-xl border border-line text-sm @lg:grid-cols-2 @lg:divide-x @lg:divide-line">
                    <div className="p-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Operational status
                        </dt>
                        <dd className="mt-2">
                            <CanonicalStatusBadge
                                status={asset.status}
                                variant="soft"
                                size="md"
                                presentation="pill"
                            />
                        </dd>
                        <p className="mt-1 text-xs text-ink-soft">
                            Recorded asset state
                        </p>
                    </div>
                    <div className="border-t border-line p-4 @lg:border-t-0">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Dispatchability
                        </dt>
                        <dd
                            className={cn(
                                'mt-2 text-base font-semibold',
                                asset.is_dispatchable
                                    ? 'text-success-strong'
                                    : 'text-warning-strong',
                            )}
                        >
                            {asset.is_dispatchable
                                ? 'Dispatchable'
                                : 'Not dispatchable'}
                        </dd>
                        <p className="mt-1 text-xs text-ink-soft">
                            Based on current status and blockers
                        </p>
                    </div>
                </dl>

                {!asset.is_dispatchable && (
                    <div
                        role="status"
                        className="rounded-xl border border-warning/30 bg-warning-soft/60 p-4 text-sm text-warning-strong"
                    >
                        <div className="flex items-start gap-2">
                            <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <div className="min-w-0">
                                <p className="font-semibold text-ink">
                                    Resolve before assignment
                                </p>
                                <p className="mt-0.5 text-xs leading-5">
                                    The following conditions currently prevent
                                    dispatch.
                                </p>
                                {asset.dispatchability?.blockers?.length ? (
                                    <ul className="mt-3 space-y-2 border-t border-warning/20 pt-3 text-xs leading-5">
                                        {asset.dispatchability.blockers.map(
                                            (blocker) => (
                                                <li
                                                    key={blocker.code}
                                                    className="flex items-start gap-2"
                                                >
                                                    <span
                                                        className="mt-2 h-1 w-1 shrink-0 rounded-full bg-current"
                                                        aria-hidden="true"
                                                    />
                                                    <span>
                                                        <span className="font-semibold text-ink">
                                                            {blocker.label}:
                                                        </span>{' '}
                                                        {blocker.detail}
                                                    </span>
                                                </li>
                                            ),
                                        )}
                                    </ul>
                                ) : (
                                    <p className="mt-3 text-xs leading-5">
                                        The current data does not include a
                                        specific dispatchability reason.
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className="rounded-xl border border-line p-4">
                    <div className="flex items-center gap-2">
                        <Clock3
                            className="h-4 w-4 text-ink-soft"
                            aria-hidden="true"
                        />
                        <h4 className="text-sm font-semibold text-ink">
                            Last recorded status change
                        </h4>
                    </div>
                    {asset.latest_status_change ? (
                        <div className="mt-2 space-y-1 text-sm">
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink">
                                <span className="font-semibold">
                                    {asset.latest_status_change.from_status
                                        ? humanize(
                                              asset.latest_status_change
                                                  .from_status,
                                          )
                                        : 'Status'}
                                </span>
                                <span
                                    className="text-ink-soft"
                                    aria-hidden="true"
                                >
                                    →
                                </span>
                                <span className="font-semibold">
                                    {asset.latest_status_change.to_status
                                        ? humanize(
                                              asset.latest_status_change
                                                  .to_status,
                                          )
                                        : 'Status not recorded'}
                                </span>
                                <span className="text-xs text-ink-soft">
                                    {formatDateTime(
                                        asset.latest_status_change.occurred_at,
                                        'Time not recorded',
                                    )}
                                </span>
                            </p>
                            {(asset.latest_status_change.actor ||
                                asset.latest_status_change.reason) && (
                                <p className="text-xs leading-5 text-ink-soft">
                                    {asset.latest_status_change.actor
                                        ? `Recorded by ${asset.latest_status_change.actor.name}`
                                        : 'Recorded actor not available'}
                                    {asset.latest_status_change.reason
                                        ? ` · ${asset.latest_status_change.reason}`
                                        : ''}
                                </p>
                            )}
                        </div>
                    ) : (
                        <p className="mt-2 text-xs leading-5 text-ink-soft">
                            No recorded status-change metadata is available for
                            this asset.
                        </p>
                    )}
                </div>
            </section>

            <FleetStatusForm
                key={asset.id}
                asset={asset}
                canUpdate={capabilities.update_asset_status}
                onOpenStatusModal={() => setShowStatusModal(true)}
                statusSuccessMessage={statusSuccessMessage}
                hideTrigger
            />
        </div>
    );
}
