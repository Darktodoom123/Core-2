import {
    Ban,
    CalendarClock,
    FileWarning,
    ShieldAlert,
    ShieldCheck,
    Wrench,
} from 'lucide-react';
import React from 'react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DvirStatusBadge } from '@/components/workspace/fleet/dvir-status-badge';
import { FleetAssetCategoryIcon } from '@/components/workspace/fleet/fleet-asset-category-icon';
import {
    classifyFleetAsset,
    getFleetAssetCategoryLabel,
} from '@/components/workspace/fleet/fleet-asset-classification';
import { maintenanceDueLine } from '@/components/workspace/fleet/fleet-asset-facts';
import { describeAssetLocation } from '@/components/workspace/fleet/fleet-location-labels';
import { getFleetPermitReminder } from '@/components/workspace/fleet/fleet-permit-status';
import {
    contradictsReadiness,
    getFleetReadiness,
} from '@/components/workspace/fleet/fleet-readiness';
import { HosDutyBadge } from '@/components/workspace/fleet/hos-duty-badge';
import { OperatorBindingChip } from '@/components/workspace/fleet/operator-binding-chip';
import { resolveAssetDisplayStatus } from '@/components/workspace/resource-schedule-status';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
} from '@/types/workspace';

export interface FleetAssetCardProps {
    asset: AssetViewModel;
    isSelected?: boolean;
    location?: LocationUpdateViewModel | null;
    onSelect?: (assetId: number) => void;
    onViewDvir?: (dvirId: number) => void;
    className?: string;
    compact?: boolean;
}

export function FleetAssetCard({
    asset,
    isSelected = false,
    location = null,
    onSelect,
    onViewDvir,
    className,
    compact = false,
}: FleetAssetCardProps) {
    const where = describeAssetLocation(asset, location);
    const isMoving =
        where.kind === 'position' &&
        location?.freshness_status === 'fresh' &&
        (location.speed ?? 0) > 0;
    const readiness = getFleetReadiness(asset);
    const ReadinessIcon =
        readiness.state === 'blocked'
            ? Ban
            : readiness.state === 'ready'
              ? ShieldCheck
              : CalendarClock;
    const permitReminder = getFleetPermitReminder(asset);
    const maintenanceDue = maintenanceDueLine(asset);
    const displayStatus = resolveAssetDisplayStatus(asset);
    const assetCategory = classifyFleetAsset(asset);
    const categoryLabel = getFleetAssetCategoryLabel(asset);
    const modelSummary = [asset.manufacturer, asset.model]
        .filter(Boolean)
        .join(' ');
    const modelIsAlreadyInName = modelSummary
        ? asset.name.toLowerCase().includes(modelSummary.toLowerCase())
        : true;

    const cardClasses = cn(
        'min-h-[68px] w-full px-4 py-3 text-left transition-colors hover:bg-surface-subtle/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring',
        isSelected &&
            'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]',
        className,
    );

    const capacity = asset.rated_capacity
        ? `${asset.rated_capacity}${asset.capacity_unit ? ` ${asset.capacity_unit}` : ''}`
        : null;
    const metaParts = [
        categoryLabel,
        capacity,
        !compact && asset.registration_number
            ? `Reg ${asset.registration_number}`
            : null,
    ].filter((part): part is string => Boolean(part));

    const cardContent = (
        <div className="grid gap-2 md:grid-cols-[minmax(0,1.45fr)_minmax(7.5rem,0.65fr)_minmax(0,1fr)] md:items-center md:gap-3">
            {/* Column 1: Asset identity */}
            <div className="flex min-w-0 items-start gap-2.5">
                <span
                    aria-hidden="true"
                    className={cn(
                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        asset.lockout?.is_locked_out ||
                            asset.blocking_work_orders_count > 0
                            ? 'bg-danger-soft text-danger-strong'
                            : isSelected
                              ? 'bg-brand-soft text-brand-strong'
                              : 'bg-surface-subtle text-ink-soft',
                    )}
                >
                    <FleetAssetCategoryIcon
                        category={assetCategory}
                        className="h-4.5 w-4.5"
                    />
                </span>
                <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                            {asset.code}
                        </span>
                        <p className="truncate text-sm font-semibold text-ink">
                            {asset.name}
                        </p>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-soft">
                        {metaParts.map((part, index) => (
                            <span key={part}>
                                {index > 0 && (
                                    <span aria-hidden="true"> · </span>
                                )}
                                <span className="tabular-nums">{part}</span>
                            </span>
                        ))}
                    </p>
                    {!modelIsAlreadyInName && modelSummary && (
                        <p className="mt-0.5 truncate text-xs text-ink-soft">
                            {modelSummary}
                        </p>
                    )}
                </div>
            </div>

            {/* Column 2: Status */}
            <div className="flex flex-wrap items-center gap-1.5 md:flex-col md:items-start md:gap-1">
                <ActiveSosMark
                    assetId={asset.id}
                    jobId={asset.dispatch_occupancy?.job.id}
                />
                {!contradictsReadiness(readiness, displayStatus.value) && (
                    <CanonicalStatusBadge
                        status={displayStatus}
                        variant="soft"
                        size="sm"
                        presentation="pill"
                    />
                )}
                <p className="max-w-full min-w-0 text-xs text-ink-soft tabular-nums">
                    {where.kind === 'none' ? (
                        'Location not recorded'
                    ) : (
                        <>
                            {where.place && (
                                <span className="block truncate font-medium text-ink">
                                    {where.place}
                                </span>
                            )}
                            <span className="block">
                                {where.source}
                                {isMoving && ` · ${location?.speed} km/h`}
                            </span>
                        </>
                    )}
                </p>
            </div>

            {/* Column 3: Compliance & operator */}
            <div className="min-w-0 space-y-1">
                <p
                    className={cn(
                        'flex items-start gap-1 text-xs font-semibold tabular-nums',
                        readiness.state === 'blocked'
                            ? 'text-danger-strong'
                            : readiness.state === 'ready'
                              ? 'text-success-strong'
                              : 'text-ink',
                    )}
                >
                    <ReadinessIcon
                        className="mt-0.5 h-3 w-3 shrink-0"
                        aria-hidden="true"
                    />
                    <span className="min-w-0">{readiness.label}</span>
                </p>

                {maintenanceDue && (
                    <p className="flex items-start gap-1 text-xs font-medium text-warning-strong tabular-nums">
                        <Wrench
                            className="mt-0.5 h-3 w-3 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="min-w-0">{maintenanceDue}</span>
                    </p>
                )}

                {permitReminder && (
                    <p
                        className={cn(
                            'flex max-w-full items-start gap-1 text-xs font-medium',
                            permitReminder.tone === 'warning'
                                ? 'text-warning-strong'
                                : 'text-ink-soft',
                        )}
                    >
                        <FileWarning
                            className="mt-0.5 h-3 w-3 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="min-w-0">{permitReminder.label}</span>
                    </p>
                )}

                {asset.lockout?.is_locked_out && (
                    <div className="flex items-center gap-1 rounded-md border border-danger/20 bg-danger-soft px-1.5 py-0.5 text-xs font-semibold text-danger-strong">
                        <ShieldAlert className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                            {asset.lockout.lockout_reason ||
                                'Safety lockout active'}
                        </span>
                    </div>
                )}

                {!compact &&
                    (asset.active_operator ||
                        asset.latest_dvir ||
                        asset.hos) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {asset.active_operator ? (
                                <OperatorBindingChip
                                    activeOperator={asset.active_operator}
                                    compact
                                    location={location}
                                />
                            ) : asset.hos ? (
                                <HosDutyBadge hos={asset.hos} compact />
                            ) : null}

                            {asset.latest_dvir && (
                                <DvirStatusBadge
                                    dvir={asset.latest_dvir}
                                    onViewInspection={onViewDvir}
                                    compact
                                />
                            )}
                        </div>
                    )}

                {compact && asset.active_operator && (
                    <p className="truncate text-xs text-ink-soft">
                        Operator:{' '}
                        <span className="font-medium text-ink">
                            {asset.active_operator.name}
                        </span>
                    </p>
                )}
            </div>
        </div>
    );

    if (onViewDvir) {
        return (
            <div
                role="button"
                tabIndex={0}
                onClick={() => onSelect?.(asset.id)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect?.(asset.id);
                    }
                }}
                className={cn('cursor-pointer', cardClasses)}
                aria-pressed={isSelected}
            >
                {cardContent}
            </div>
        );
    }

    return (
        <button
            type="button"
            onClick={() => onSelect?.(asset.id)}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect?.(asset.id);
                }
            }}
            className={cardClasses}
            aria-pressed={isSelected}
        >
            {cardContent}
        </button>
    );
}
