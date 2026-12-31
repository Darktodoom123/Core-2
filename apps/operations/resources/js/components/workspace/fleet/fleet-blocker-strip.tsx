import { AlertTriangle, Ban, CalendarClock, ShieldCheck } from 'lucide-react';
import type { Ref } from 'react';
import { Button } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { returnToServiceSteps } from '@/components/workspace/fleet/fleet-next-step';
import {
    hasExpiringPermit,
    shortPermitLabel,
} from '@/components/workspace/fleet/fleet-permit-status';
import {
    contradictsReadiness,
    getFleetReadiness,
    isOnlyInUse,
} from '@/components/workspace/fleet/fleet-readiness';
import type { FleetReadinessState } from '@/components/workspace/fleet/fleet-readiness';
import { FleetServiceSteps } from '@/components/workspace/fleet/fleet-service-steps';
import { resolveAssetDisplayStatus } from '@/components/workspace/resource-schedule-status';
import { formatDate } from '@/lib/formatters';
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
    /** The one gold action. It fixes the first reason, so that row drops its own button. */
    nextStep?: BlockerFix | null;
    /** Where the keyboard goes once a step is saved. */
    nextStepRef?: Ref<HTMLButtonElement>;
    /** Opens the release form, with its managerial override, while the unit is locked out. */
    onRelease?: () => void;
}

/** Statuses that only repeat the blocker that put the unit in them. */
const STATUS_CAUSES: Partial<Record<string, string>> = {
    maintenance: 'maintenance',
    under_maintenance: 'maintenance',
    awaiting_parts: 'maintenance',
    under_inspection: 'inspection',
};

/** The server's blockers, or the permit block when it sent none. */
function blockersFor(
    asset: AssetViewModel,
): AssetDispatchabilityBlockerViewModel[] {
    if (isOnlyInUse(asset)) {
        return [];
    }

    const sent = asset.dispatchability?.blockers ?? [];
    const cause = STATUS_CAUSES[asset.status.value];
    const isExplained = sent.some((blocker) => blocker.code === cause);
    const blockers = isExplained
        ? sent.filter((blocker) => blocker.code !== 'status')
        : sent;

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

/** Names the permit that blocks and when it lapsed, so no other line has to. */
function blockerLabel(
    asset: AssetViewModel,
    blocker: AssetDispatchabilityBlockerViewModel,
): string {
    const blocking =
        blocker.code === 'permit'
            ? (asset.permit_compliance?.items ?? []).filter(
                  (item) => item.blocks_dispatch,
              )
            : [];

    if (blocking.length === 0) {
        return blocker.label;
    }

    return blocking
        .map((item) => {
            const what = `${shortPermitLabel(item)} ${item.state === 'missing' ? 'not recorded' : item.state}`;

            return item.state === 'expired' && item.expires_at
                ? `${what} on ${formatDate(item.expires_at)}`
                : what;
        })
        .join(', ');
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

    if (hasExpiringPermit(asset) && !asset.permit_compliance?.blocks_dispatch) {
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
    // Open maintenance is already the announcement of that defect.
    const isInWorkshop =
        !asset.is_dispatchable &&
        Boolean(
            asset.dispatchability?.blockers.some(
                (blocker) => blocker.code === 'maintenance',
            ),
        );

    if (
        dvir &&
        !isInWorkshop &&
        dvir.has_defects &&
        dvir.critical_defects_count === 0
    ) {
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

const VERDICT_ICONS: Record<FleetReadinessState, typeof Ban> = {
    ready: ShieldCheck,
    blocked: Ban,
    in_use: CalendarClock,
};

const VERDICT_TONES: Record<FleetReadinessState, string> = {
    ready: 'text-success-strong',
    blocked: 'text-danger-strong',
    in_use: 'text-ink-soft',
};

function IssueRow({ issue, showFix }: { issue: FleetIssue; showFix: boolean }) {
    const blocks = issue.tone === 'blocks';
    const Icon = blocks ? Ban : AlertTriangle;

    return (
        <li
            className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5',
                blocks ? 'bg-danger-soft/50' : 'bg-warning-soft/50',
            )}
        >
            <Icon
                className={cn(
                    'h-4 w-4 shrink-0',
                    blocks ? 'text-danger-strong' : 'text-warning-strong',
                )}
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1 basis-48">
                <p className="text-sm font-semibold text-ink">
                    <span className="sr-only">
                        {blocks ? 'Blocks dispatch: ' : 'Warning: '}
                    </span>
                    {issue.label}
                </p>
                <p className="text-xs text-ink-soft">{issue.detail}</p>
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
}

/**
 * "Can it work?": the one answer for a unit, each reason with the action that
 * fixes it (FR-FLT-001), and the steps back to service. Red blocks dispatch,
 * amber only warns. The server decides dispatchability; this only presents it.
 */
export function FleetBlockerStrip({
    asset,
    capabilities,
    onOpenTab,
    onRecordInspection,
    nextStep = null,
    nextStepRef,
    onRelease,
}: FleetBlockerStripProps) {
    const readiness = getFleetReadiness(asset);
    const displayStatus = resolveAssetDisplayStatus(asset);
    const blocking: FleetIssue[] = asset.is_dispatchable
        ? []
        : blockersFor(asset).map((blocker) => ({
              key: `${blocker.code}-${blocker.label}`,
              tone: 'blocks',
              label: blockerLabel(asset, blocker),
              detail: blocker.detail,
              fix: fixFor(blocker, capabilities, onOpenTab, onRecordInspection),
          }));
    const issues = [...blocking, ...warningsFor(asset, onOpenTab)];
    const isLockedOut = asset.lockout?.is_locked_out === true;
    const state = isLockedOut ? 'blocked' : readiness.state;
    const steps =
        state === 'blocked' && !isOnlyInUse(asset)
            ? returnToServiceSteps(asset)
            : [];
    const Icon = VERDICT_ICONS[state];

    return (
        <section
            aria-label={
                state === 'blocked'
                    ? `Why ${asset.code} cannot be dispatched`
                    : issues.length > 0
                      ? `Warnings for ${asset.code}`
                      : `Can ${asset.code} be dispatched`
            }
            className="overflow-hidden rounded-lg border border-line"
        >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3">
                <Icon
                    className={cn('h-5 w-5 shrink-0', VERDICT_TONES[state])}
                    aria-hidden="true"
                />
                <div className="min-w-0 flex-1 basis-48">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p
                            role="status"
                            className="text-base font-semibold text-ink"
                        >
                            {state === 'blocked' &&
                            (blocking.length > 0 ||
                                readiness.state !== 'blocked')
                                ? "Can't be dispatched"
                                : readiness.label}
                        </p>
                        {!contradictsReadiness(
                            { ...readiness, state },
                            displayStatus.value,
                        ) && (
                            <CanonicalStatusBadge
                                status={displayStatus}
                                variant="soft"
                                size="sm"
                                presentation="pill"
                            />
                        )}
                    </div>
                    {isLockedOut && (
                        <p className="mt-0.5 text-sm text-ink">
                            <span className="font-semibold">
                                Safety lockout:
                            </span>{' '}
                            <span>
                                {asset.lockout?.lockout_reason ??
                                    'Reason not recorded'}
                            </span>
                        </p>
                    )}
                </div>
                {onRelease && (
                    <Button
                        size="sm"
                        variant="secondary"
                        className="min-h-11 lg:min-h-9"
                        onClick={onRelease}
                    >
                        Release to service…
                    </Button>
                )}
                {nextStep && (
                    <Button
                        ref={nextStepRef}
                        size="sm"
                        variant="primary"
                        className="min-h-11 lg:min-h-9"
                        onClick={nextStep.onClick}
                    >
                        {nextStep.label}
                    </Button>
                )}
            </div>
            {issues.length > 0 && (
                <ul className="divide-y divide-line border-t border-line">
                    {issues.map((issue, index) => (
                        <IssueRow
                            key={issue.key}
                            issue={issue}
                            showFix={
                                !(
                                    nextStep &&
                                    issue.tone === 'blocks' &&
                                    index === 0
                                )
                            }
                        />
                    ))}
                </ul>
            )}
            {steps.length > 0 && (
                <FleetServiceSteps assetCode={asset.code} steps={steps} />
            )}
        </section>
    );
}
