import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui';
import type {
    AssetDispatchabilityBlockerViewModel,
    AssetViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export type FleetBlockerTab =
    'status' | 'inspections' | 'maintenance' | 'documents';

interface BlockerFix {
    label: string;
    onClick: () => void;
}

export interface FleetBlockerStripProps {
    asset: AssetViewModel;
    capabilities: WorkspaceCapabilities;
    onOpenTab: (tab: FleetBlockerTab) => void;
    onRecordInspection: () => void;
}

/** The server's blockers, or the permit block when it sent none. */
function blockersFor(
    asset: AssetViewModel,
): AssetDispatchabilityBlockerViewModel[] {
    const blockers = asset.dispatchability?.blockers ?? [];

    if (blockers.length > 0 || !asset.permit_compliance?.blocks_dispatch) {
        return blockers;
    }

    return [
        {
            code: 'permit',
            label: 'Required permit is not valid',
            detail: 'Renew or upload the permit in Permits before dispatch.',
        },
    ];
}

function fixFor(
    blocker: AssetDispatchabilityBlockerViewModel,
    capabilities: WorkspaceCapabilities,
    onOpenTab: FleetBlockerStripProps['onOpenTab'],
    onRecordInspection: () => void,
): BlockerFix {
    switch (blocker.code) {
        case 'inspection':
            return capabilities.inspect_asset
                ? { label: 'Record inspection', onClick: onRecordInspection }
                : {
                      label: 'View inspections',
                      onClick: () => onOpenTab('inspections'),
                  };
        case 'maintenance':
            return {
                label: 'View work orders',
                onClick: () => onOpenTab('maintenance'),
            };
        case 'permit':
            return {
                label: 'View permits',
                onClick: () => onOpenTab('documents'),
            };
        default:
            return {
                label: capabilities.update_asset_status
                    ? 'Change status'
                    : 'View status',
                onClick: () => onOpenTab('status'),
            };
    }
}

/**
 * What stops this asset from being dispatched, each with the action that
 * fixes it. The server decides dispatchability; this only presents it.
 */
export function FleetBlockerStrip({
    asset,
    capabilities,
    onOpenTab,
    onRecordInspection,
}: FleetBlockerStripProps) {
    const blockers = blockersFor(asset);

    if (asset.is_dispatchable || blockers.length === 0) {
        return null;
    }

    return (
        <section
            aria-label={`Why ${asset.code} cannot be dispatched`}
            className="rounded-lg border border-warning/40 bg-warning-soft/50"
        >
            <ul className="divide-y divide-warning/20">
                {blockers.map((blocker) => {
                    const fix = fixFor(
                        blocker,
                        capabilities,
                        onOpenTab,
                        onRecordInspection,
                    );

                    return (
                        <li
                            key={`${blocker.code}-${blocker.label}`}
                            className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5"
                        >
                            <AlertTriangle
                                className="h-4 w-4 shrink-0 text-warning-strong"
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 basis-48">
                                <p className="text-sm font-semibold text-ink">
                                    {blocker.label}
                                </p>
                                <p className="text-xs text-ink-soft">
                                    {blocker.detail}
                                </p>
                            </div>
                            <Button
                                size="sm"
                                variant="secondary"
                                className="min-h-11 lg:min-h-9"
                                onClick={fix.onClick}
                            >
                                {fix.label}
                            </Button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
