import { AlertTriangle, Ban } from 'lucide-react';
import { Button } from '@/components/ui';
import { isOnlyInUse } from '@/components/workspace/fleet/fleet-readiness';
import { cn } from '@/lib/utils';
import type {
    AssetDispatchabilityBlockerViewModel,
    AssetViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';

export type FleetBlockerTab =
    'status' | 'inspections' | 'dvir' | 'maintenance' | 'documents';

interface BlockerFix {
    label: string;
    onClick: () => void;
}

export interface FleetBlockerStripProps {
    asset: AssetViewModel;
    capabilities: WorkspaceCapabilities;
    onOpenTab: (tab: FleetBlockerTab) => void;
    onRecordInspection: () => void;
    /** The header's gold action already fixes the first blocker, so its row drops the duplicate button. */
    firstFixInHeader?: boolean;
}

/** The server's blockers, or the permit block when it sent none. */
function blockersFor(
    asset: AssetViewModel,
): AssetDispatchabilityBlockerViewModel[] {
    if (isOnlyInUse(asset)) {
        return [];
    }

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
        case 'preventive_maintenance':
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

export interface FleetIssue {
    key: string;
    tone: 'blocks' | 'warns';
    label: string;
    detail: string;
    fix: BlockerFix;
}

/**
 * Recorded issues surfaced alongside dispatch blockers: a permit that expires
 * soon, or a defect flagged on the latest DVIR (BR-DVR-002 requires lockout
 * and workshop clearance review for any reported DVIR defect).
 */
export function warningsFor(
    asset: AssetViewModel,
    onOpenTab: FleetBlockerStripProps['onOpenTab'],
): FleetIssue[] {
    const warnings: FleetIssue[] = [];

    if (
        asset.permit_compliance?.state === 'expiring' &&
        !asset.permit_compliance.blocks_dispatch
    ) {
        warnings.push({
            key: 'permit-expiring',
            tone: 'warns',
            label: 'A permit expires soon',
            detail: 'Renew it before it lapses, or this asset will be blocked.',
            fix: {
                label: 'View permits',
                onClick: () => onOpenTab('documents'),
            },
        });
    }

    const dvir = asset.latest_dvir;

    if (dvir && dvir.has_defects && dvir.critical_defects_count === 0) {
        warnings.push({
            key: 'dvir-defect',
            tone: 'warns',
            label: 'The last DVIR flagged a defect',
            detail: 'Any DVIR defect triggers safety lockout and requires workshop clearance before dispatch.',
            fix: {
                label: 'View DVIR',
                onClick: () => onOpenTab('dvir'),
            },
        });
    }

    return warnings;
}

/**
 * Each recorded issue with the action that fixes it (FR-FLT-001): red when
 * it blocks dispatch, amber when it only warns. The server decides
 * dispatchability; this only presents it.
 */
export function FleetBlockerStrip({
    asset,
    capabilities,
    onOpenTab,
    onRecordInspection,
    firstFixInHeader = false,
}: FleetBlockerStripProps) {
    const blocking: FleetIssue[] = asset.is_dispatchable
        ? []
        : blockersFor(asset).map((blocker) => ({
              key: `${blocker.code}-${blocker.label}`,
              tone: 'blocks',
              label: blocker.label,
              detail: blocker.detail,
              fix: fixFor(blocker, capabilities, onOpenTab, onRecordInspection),
          }));
    const issues = [...blocking, ...warningsFor(asset, onOpenTab)];

    if (issues.length === 0) {
        return null;
    }

    return (
        <section
            aria-label={
                blocking.length > 0
                    ? `Why ${asset.code} cannot be dispatched`
                    : `Warnings for ${asset.code}`
            }
            className="overflow-hidden rounded-lg border border-line"
        >
            <ul className="divide-y divide-line">
                {issues.map((issue, index) => {
                    const blocks = issue.tone === 'blocks';
                    const showFix = !(
                        firstFixInHeader &&
                        blocks &&
                        index === 0
                    );
                    const Icon = blocks ? Ban : AlertTriangle;

                    return (
                        <li
                            key={issue.key}
                            className={cn(
                                'flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5',
                                blocks
                                    ? 'bg-danger-soft/50'
                                    : 'bg-warning-soft/50',
                            )}
                        >
                            <Icon
                                className={cn(
                                    'h-4 w-4 shrink-0',
                                    blocks
                                        ? 'text-danger-strong'
                                        : 'text-warning-strong',
                                )}
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 basis-48">
                                <p className="text-sm font-semibold text-ink">
                                    <span className="sr-only">
                                        {blocks
                                            ? 'Blocks dispatch: '
                                            : 'Warning: '}
                                    </span>
                                    {issue.label}
                                </p>
                                <p className="text-xs text-ink-soft">
                                    {issue.detail}
                                </p>
                            </div>
                            {showFix && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    className="min-h-11 lg:min-h-9"
                                    onClick={issue.fix.onClick}
                                >
                                    {issue.fix.label}
                                </Button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
