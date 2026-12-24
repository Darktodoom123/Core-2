import { AlertTriangle, FileWarning, Radio, ShieldAlert } from 'lucide-react';
import React from 'react';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DvirStatusBadge } from '@/components/workspace/fleet/dvir-status-badge';
import { FleetAssetCategoryIcon } from '@/components/workspace/fleet/fleet-asset-category-icon';
import {
    classifyFleetAsset,
    getFleetAssetCategoryLabel,
} from '@/components/workspace/fleet/fleet-asset-classification';
import { getFleetDispatchabilityState } from '@/components/workspace/fleet/fleet-dispatchability';
import {
    getFleetLocationFreshnessLabel,
    hasLocationCoordinates,
} from '@/components/workspace/fleet/fleet-location-labels';
import { getFleetPermitBadge } from '@/components/workspace/fleet/fleet-permit-status';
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
    const hasFreshLocation =
        location &&
        hasLocationCoordinates(location) &&
        location.freshness_status === 'fresh';
    const dispatchabilityState = getFleetDispatchabilityState(asset);
    const permitBadge = getFleetPermitBadge(asset);
    const assetCategory = classifyFleetAsset(asset);
    const categoryLabel = getFleetAssetCategoryLabel(asset);
    const modelSummary = [asset.manufacturer, asset.model]
        .filter(Boolean)
        .join(' ');
    const modelIsAlreadyInName = modelSummary
        ? asset.name.toLowerCase().includes(modelSummary.toLowerCase())
        : true;

    const cardClasses = cn(
        'min-h-[68px] w-full px-4 py-3 text-left transition-colors hover:bg-surface-subtle/70 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
        isSelected &&
            'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]',
        className,
    );

    const capacity = asset.rated_capacity
        ? `${asset.rated_capacity}${asset.capacity_unit ? ` ${asset.capacity_unit}` : ''}`
        : null;
    const locationLabel =
        location && hasLocationCoordinates(location)
            ? null
            : location
              ? getFleetLocationFreshnessLabel(location)
              : (asset.location ?? 'Location not recorded');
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
                <CanonicalStatusBadge
                    status={resolveAssetDisplayStatus(asset)}
                    variant="soft"
                    size="sm"
                    presentation="pill"
                />
                {hasFreshLocation ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-strong tabular-nums">
                        <Radio
                            className="h-2.5 w-2.5 text-success motion-safe:animate-pulse"
                            aria-hidden="true"
                        />
                        Fresh location
                        {location.speed !== null && location.speed > 0
                            ? ` (${location.speed} km/h)`
                            : ''}
                    </span>
                ) : location && hasLocationCoordinates(location) ? (
                    <span className="text-xs text-ink-soft">
                        {getFleetLocationFreshnessLabel(location)}
                    </span>
                ) : (
                    <span className="max-w-full truncate text-xs text-ink-soft">
                        {locationLabel}
                    </span>
                )}
            </div>

            {/* Column 3: Compliance & operator */}
            <div className="min-w-0 space-y-1">
                {dispatchabilityState === 'blocking_work_orders' ? (
                    <div className="flex items-center gap-1 text-xs font-semibold text-danger tabular-nums">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {asset.blocking_work_orders_count} blocking work order
                        {asset.blocking_work_orders_count > 1 ? 's' : ''}
                    </div>
                ) : dispatchabilityState ===
                  'preventive_maintenance_overdue' ? (
                    <div className="text-xs font-medium text-warning-strong">
                        Preventive maintenance overdue
                    </div>
                ) : dispatchabilityState === 'inspection_required' ? (
                    <div className="text-xs font-medium text-warning-strong">
                        Inspection required before dispatch
                    </div>
                ) : null}

                {permitBadge && (
                    <p
                        className={cn(
                            'flex max-w-full items-center gap-1 text-xs font-medium',
                            permitBadge.tone === 'danger' &&
                                'text-danger-strong',
                            permitBadge.tone === 'warning' &&
                                'text-warning-strong',
                            permitBadge.tone === 'neutral' && 'text-ink-soft',
                        )}
                    >
                        <FileWarning
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="truncate">{permitBadge.label}</span>
                    </p>
                )}

                {asset.lockout?.is_locked_out && (
                    <div className="flex items-center gap-1 rounded-md border border-danger/20 bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger-strong">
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

                {!asset.lockout?.is_locked_out &&
                    !permitBadge &&
                    dispatchabilityState === 'ready' &&
                    !asset.active_operator && (
                        <p className="text-xs text-ink-soft">
                            Ready · Unassigned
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
