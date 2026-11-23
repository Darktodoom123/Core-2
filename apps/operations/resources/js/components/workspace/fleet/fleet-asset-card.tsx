import { AlertTriangle, FileWarning, Radio, ShieldAlert } from 'lucide-react';
import React from 'react';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DvirStatusBadge } from '@/components/workspace/fleet/dvir-status-badge';
import { getFleetAssetCategoryLabel } from '@/components/workspace/fleet/fleet-asset-classification';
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
    const categoryLabel = getFleetAssetCategoryLabel(asset);
    const modelSummary = [asset.manufacturer, asset.model]
        .filter(Boolean)
        .join(' ');
    const modelIsAlreadyInName = modelSummary
        ? asset.name.toLowerCase().includes(modelSummary.toLowerCase())
        : true;

    const cardClasses = cn(
        'min-h-[72px] w-full px-3.5 py-2.5 text-left transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
        isSelected && 'border-l-[3px] border-l-ink bg-surface-subtle',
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
        <>
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p
                        className={cn(
                            'truncate font-semibold text-ink',
                            compact ? 'text-base' : 'text-sm',
                        )}
                    >
                        {asset.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-ink-soft">
                        <span className="font-semibold text-ink">
                            {asset.code}
                        </span>
                        {metaParts.map((part) => (
                            <span key={part}>
                                <span aria-hidden="true"> · </span>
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
                <div className="flex shrink-0 flex-col items-end gap-1">
                    <CanonicalStatusBadge
                        status={resolveAssetDisplayStatus(asset)}
                        variant="minimal"
                        size={compact ? 'md' : 'sm'}
                        presentation="inline"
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
                        <span className="max-w-[8rem] truncate text-xs text-ink-soft">
                            {locationLabel}
                        </span>
                    )}
                </div>
            </div>

            {/* Dispatchability or Blocker Alert */}
            {dispatchabilityState === 'blocking_work_orders' ? (
                <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-danger tabular-nums">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    {asset.blocking_work_orders_count} blocking work order
                    {asset.blocking_work_orders_count > 1 ? 's' : ''}
                </div>
            ) : dispatchabilityState === 'inspection_required' ? (
                <div className="mt-1 text-xs font-medium text-warning-strong">
                    Inspection required before dispatch
                </div>
            ) : null}

            {permitBadge && (
                <p
                    className={cn(
                        'mt-1 flex max-w-full items-center gap-1 text-xs font-medium',
                        permitBadge.tone === 'danger' && 'text-danger-strong',
                        permitBadge.tone === 'warning' && 'text-warning-strong',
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

            {/* Parity Status: Operator, HoS & DVIR */}
            {!compact &&
                (asset.active_operator || asset.latest_dvir || asset.hos) && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-line/40 pt-1.5">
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

            {/* Safety Lockout Alert */}
            {asset.lockout?.is_locked_out && (
                <div className="mt-1 flex items-center gap-1 rounded-md border border-danger/20 bg-danger-soft px-1.5 py-0.5 text-[10px] font-semibold text-danger-strong">
                    <ShieldAlert className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                        {asset.lockout.lockout_reason ||
                            'Safety lockout active'}
                    </span>
                </div>
            )}
        </>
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
