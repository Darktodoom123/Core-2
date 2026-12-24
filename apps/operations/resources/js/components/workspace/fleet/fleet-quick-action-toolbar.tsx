import {
    Camera,
    Link2Off,
    MapPin,
    MoreHorizontal,
    ShieldAlert,
} from 'lucide-react';
import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    LocationUpdateViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export interface FleetPrimaryBlockerAction {
    label: string;
    onClick: () => void;
    /** True when the action is the status change itself, so the toolbar shows it once. */
    opensStatusChange?: boolean;
}

export interface FleetQuickActionToolbarProps {
    asset: AssetViewModel;
    assetLocation?: LocationUpdateViewModel | null;
    capabilities: WorkspaceCapabilities;
    primaryBlockerAction?: FleetPrimaryBlockerAction | null;
    canOverrideRelease?: boolean;
    onSelectTab?: (
        tab: 'overview' | 'status' | 'inspections' | 'maintenance',
    ) => void;
    onOpenStatusChange?: () => void;
    onOpenLockdown?: () => void;
    onOpenReleaseUnitLink?: () => void;
    onOpenOverrideRelease?: () => void;
    onViewFullTracking?: () => void;
    onViewDvir?: () => void;
    lockdownTriggerRef?: React.RefObject<HTMLButtonElement | null>;
    releaseUnitLinkTriggerRef?: React.RefObject<HTMLButtonElement | null>;
    className?: string;
}

export function FleetQuickActionToolbar({
    asset,
    assetLocation,
    capabilities,
    primaryBlockerAction = null,
    canOverrideRelease = false,
    onOpenStatusChange,
    onOpenLockdown,
    onOpenReleaseUnitLink,
    onOpenOverrideRelease,
    onViewFullTracking,
    onViewDvir,
    lockdownTriggerRef,
    releaseUnitLinkTriggerRef,
    className,
}: FleetQuickActionToolbarProps) {
    const [moreOpen, setMoreOpen] = useState(false);
    const moreContainerRef = useRef<HTMLDivElement>(null);
    const localMoreTriggerRef = useRef<HTMLButtonElement>(null);
    const moreTriggerRef = lockdownTriggerRef ?? localMoreTriggerRef;
    const moreMenuId = `fleet-more-menu-${useId().replace(/:/g, '')}`;

    const canLockdown = Boolean(
        capabilities.safety_lockdown_asset &&
        asset.status?.value !== 'unavailable' &&
        !asset.lockout?.is_locked_out &&
        onOpenLockdown,
    );
    const canChangeStatus = Boolean(
        capabilities.update_asset_status &&
        onOpenStatusChange &&
        !primaryBlockerAction?.opensStatusChange,
    );
    const canTrack = Boolean(
        (capabilities.view_tracking ?? true) &&
        onViewFullTracking &&
        assetLocation &&
        assetLocation.latitude !== null &&
        assetLocation.longitude !== null,
    );
    const canViewDvir = Boolean(asset.latest_dvir && onViewDvir);
    const canReleaseUnitLink = Boolean(
        capabilities.release_unit_link &&
        asset.open_unit_link &&
        onOpenReleaseUnitLink,
    );
    const hasBreakGlassMenu = Boolean(
        canLockdown || (canOverrideRelease && onOpenOverrideRelease),
    );

    const hasAnyAction =
        Boolean(primaryBlockerAction) ||
        canChangeStatus ||
        canReleaseUnitLink ||
        canTrack ||
        canViewDvir ||
        hasBreakGlassMenu;

    useEffect(() => {
        if (!moreOpen) {
            return;
        }

        const handlePointerDown = (event: PointerEvent) => {
            if (
                event.target instanceof Node &&
                !moreContainerRef.current?.contains(event.target)
            ) {
                setMoreOpen(false);
            }
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMoreOpen(false);
                moreTriggerRef.current?.focus();
            }
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [moreOpen, moreTriggerRef]);

    if (!hasAnyAction) {
        return null;
    }

    return (
        <div
            className={cn(
                'flex flex-wrap items-center justify-start gap-2',
                className,
            )}
            role="toolbar"
            aria-label="Asset quick actions"
        >
            {/* Single gold CTA: resolves the top dispatch blocker when present */}
            {primaryBlockerAction && (
                <Button
                    size="sm"
                    variant="primary"
                    onClick={primaryBlockerAction.onClick}
                    className="shrink-0"
                >
                    {primaryBlockerAction.label}
                </Button>
            )}

            {/* Status transition trigger reachable across every tab (F06) */}
            {canChangeStatus && (
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={onOpenStatusChange}
                    className="shrink-0"
                >
                    Change status…
                </Button>
            )}

            {/* Non-destructive unit-link release when an operator link is open */}
            {canReleaseUnitLink && (
                <Button
                    ref={releaseUnitLinkTriggerRef}
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={onOpenReleaseUnitLink}
                    className="shrink-0"
                >
                    <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                    Force-release unit link…
                </Button>
            )}

            {/* Live GIS Map View */}
            {canTrack && (
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={onViewFullTracking}
                    title="View asset location on live GIS fleet map"
                    className="shrink-0"
                >
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    Track on map
                </Button>
            )}

            {/* 4-Angle DVIR Walkaround Photos */}
            {canViewDvir && (
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={onViewDvir}
                    title="View DVIR walkaround photos and inspection checklist"
                    className="shrink-0"
                >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    {(asset.latest_dvir?.photos?.length ?? 0) > 0 ? (
                        <>
                            Walkaround photos (
                            <span className="tabular-nums">
                                {asset.latest_dvir?.photos?.length}
                            </span>
                            )
                        </>
                    ) : (
                        'Walkaround photos'
                    )}
                </Button>
            )}

            {/* More menu housing break-glass destructive overrides (X2) */}
            {hasBreakGlassMenu && (
                <div ref={moreContainerRef} className="relative shrink-0">
                    <Button
                        ref={moreTriggerRef}
                        size="sm"
                        variant="secondary"
                        aria-label="More asset actions"
                        aria-haspopup="menu"
                        aria-expanded={moreOpen}
                        aria-controls={moreMenuId}
                        onClick={() => setMoreOpen((open) => !open)}
                        className="shrink-0"
                    >
                        <MoreHorizontal
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                        <span>More</span>
                    </Button>

                    {moreOpen && (
                        <div
                            id={moreMenuId}
                            role="menu"
                            aria-label="More asset actions"
                            className="elevation-4 absolute top-full right-0 z-30 mt-2 w-72 rounded-lg border border-border-raised bg-surface p-1.5"
                        >
                            <div
                                role="separator"
                                className="my-1 border-t border-line first:hidden"
                            />
                            <p className="px-2.5 py-1 text-[11px] font-semibold text-ink-soft">
                                Break-glass
                            </p>
                            {canLockdown && (
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        onOpenLockdown?.();
                                    }}
                                    className="flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-semibold text-danger-strong transition-colors hover:bg-danger-soft/50 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                                >
                                    <ShieldAlert
                                        className="h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>Safety lockdown…</span>
                                </button>
                            )}
                            {canOverrideRelease && onOpenOverrideRelease && (
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        setMoreOpen(false);
                                        onOpenOverrideRelease();
                                    }}
                                    className="flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-semibold text-danger-strong transition-colors hover:bg-danger-soft/50 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                                >
                                    <ShieldAlert
                                        className="h-3.5 w-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Release without post-repair inspection…
                                    </span>
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
