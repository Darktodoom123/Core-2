import { usePage } from '@inertiajs/react';
import { AlertTriangle, ChevronRight, Smartphone } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { DestructiveDialog, DetailPanel } from '@/components/ui';
import type {
    DetailPanelMoreAction,
    DetailPanelPrimaryAction,
} from '@/components/ui/detail-panel';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatWhen, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    FuelRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import { assetTitle, formatLitres, isOpenRequest } from './fuel-helpers';
import { FuelLogRecord } from './fuel-log-record';
import { FuelRequestProgress } from './fuel-request-progress';

export type FuelReviewDecision = 'approved' | 'rejected';

export interface FuelRequestDetailProps {
    request: FuelRequestViewModel;
    capabilities: WorkspaceCapabilities;
    onTransition: (requestId: number, status: string, reason?: string) => void;
    onReview?: (
        requestId: number,
        decision: FuelReviewDecision,
        reason?: string,
    ) => void;
    onReviewReceipt?: (logId: number) => void;
    pendingActionId?: string | null;
    currentUserId?: number | null;
    /** Shown as a close button in the panel header when given. */
    onClose?: () => void;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-1">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="min-w-0 break-words text-ink">{children}</dd>
        </div>
    );
}

function useCurrentUserId(explicit: number | null | undefined) {
    const page = usePage<{ auth?: { user?: { id: number } } }>();

    return explicit ?? page?.props?.auth?.user?.id ?? null;
}

/**
 * The selected fuel request beside the list: what was asked for, the one
 * action it is waiting for (rendered in DetailPanel's DS4 action bar), its
 * progress, and the refuelling record.
 */
export function FuelRequestDetail({
    request,
    capabilities,
    onTransition,
    onReview,
    onReviewReceipt,
    pendingActionId = null,
    currentUserId,
    onClose,
}: FuelRequestDetailProps) {
    const userId = useCurrentUserId(currentUserId);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [interacted, setInteracted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const baseId = useId();

    const asset = request.asset;
    const logs = request.logs ?? [];
    const dispensed = logs.reduce(
        (sum, log) => sum + (Number(log.quantity_litres) || 0),
        0,
    );
    const urgency = request.urgency;
    const status = request.status.value;
    const isRejected = status === 'rejected';
    const hasTank =
        request.current_fuel_level_percent !== null &&
        request.current_fuel_level_percent !== undefined;
    const busy = Boolean(pendingActionId);
    const isPending = (action: string) =>
        pendingActionId === `${request.id}:${action}`;
    const canDecide =
        (status === 'submitted' &&
            capabilities.forward_fuel &&
            capabilities.approve_fuel) ||
        (status === 'forwarded' && capabilities.approve_fuel);
    const isRequester = userId !== null && userId === request.requester.id;

    const rejectFormId = `${baseId}-reject-form`;
    const reasonId = `${baseId}-reason`;
    const hintId = `${baseId}-hint`;
    const errorId = `${baseId}-error`;
    const fuelTypeLabel = humanize(request.fuel_type || 'fuel').toLowerCase();

    const decide = (decision: FuelReviewDecision, decisionReason?: string) => {
        if (onReview) {
            onReview(request.id, decision, decisionReason);
        } else {
            onTransition(request.id, decision, decisionReason);
        }
    };

    const closeRejectModal = () => {
        if (isPending('rejected')) {
            return;
        }

        setRejectOpen(false);
        setReason('');
        setInteracted(false);
        setError(null);
    };

    const submitReject = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = reason.trim();

        if (trimmed === '') {
            setInteracted(true);
            setError(
                'Add a reason so the requester knows why it was declined.',
            );
            reasonRef.current?.focus();

            return;
        }

        setError(null);
        decide('rejected', trimmed);
    };

    let primaryAction: DetailPanelPrimaryAction | null = null;
    let moreActions: DetailPanelMoreAction[] = [];
    let actionNote: ReactNode = null;

    if (canDecide && isRequester) {
        actionNote = (
            <p
                data-testid="self-review-guard"
                className="rounded-md bg-surface px-3 py-2 text-xs text-ink-soft"
            >
                You requested this fuel, so another manager has to approve or
                reject it.
            </p>
        );
    } else if (canDecide) {
        primaryAction = {
            label: isPending('approved') ? 'Approving…' : 'Approve request',
            busy,
            onClick: () => decide('approved'),
        };
        moreActions = [
            {
                id: 'reject',
                label: 'Reject…',
                tone: 'danger',
                disabled: busy,
                onClick: () => {
                    setError(null);
                    setInteracted(false);
                    setRejectOpen(true);
                },
            },
        ];

        if (status === 'submitted') {
            actionNote =
                'Approving records both the forward and approval steps in the audit trail.';
        }
    } else if (status === 'submitted' && capabilities.forward_fuel) {
        primaryAction = {
            label: isPending('forwarded')
                ? 'Forwarding…'
                : 'Forward for review',
            busy,
            onClick: () => onTransition(request.id, 'forwarded'),
        };
        actionNote = 'A manager with approval rights decides it next.';
    } else if (status === 'approved' && capabilities.verify_fuel) {
        primaryAction = {
            label: isPending('verified') ? 'Verifying…' : 'Verify allocation',
            busy,
            onClick: () => onTransition(request.id, 'verified'),
        };
        actionNote =
            'The operator can then refuel and log it in the field app.';
    } else if (status === 'verified') {
        actionNote =
            'Ready to refuel. The operator logs the fuel received in the field app.';
    }

    return (
        <>
            <DetailPanel
                mode="docked"
                aria-label="Fuel request details"
                referenceId={request.reference}
                status={
                    <CanonicalStatusBadge status={request.status} size="sm" />
                }
                flags={
                    <>
                        {urgency && urgency.value !== 'normal' && (
                            <span
                                data-testid="fuel-urgency-badge"
                                className={cn(
                                    'text-xs font-semibold',
                                    urgency.value === 'critical'
                                        ? 'text-danger'
                                        : 'text-warning-strong',
                                )}
                            >
                                {urgency.label}
                            </span>
                        )}
                        {request.submitted_via === 'field_app' && (
                            <span className="inline-flex items-center gap-1 text-xs text-ink-soft">
                                <Smartphone
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                />
                                Field app
                            </span>
                        )}
                    </>
                }
                title={assetTitle(request)}
                closeLabel="Close request details"
                onClose={onClose}
                primaryAction={primaryAction}
                moreActions={moreActions}
                moreButtonLabel="More request actions"
                customActions={
                    !primaryAction && moreActions.length === 0 && actionNote ? (
                        <div>{actionNote}</div>
                    ) : undefined
                }
                actionNote={
                    primaryAction || moreActions.length > 0
                        ? actionNote
                        : undefined
                }
                className="lg:w-full"
            >
                <div className="space-y-4 text-sm">
                    <dl>
                        <Fact label="Requested">
                            {formatLitres(request.quantity_litres)}{' '}
                            {humanize(request.fuel_type)}
                        </Fact>
                        <Fact label="Dispensed">
                            {logs.length > 0
                                ? formatLitres(dispensed)
                                : 'Not logged yet'}
                        </Fact>
                        <Fact label="Requested by">
                            {request.requester.name},{' '}
                            {formatWhen(
                                request.created_at ?? request.submitted_at,
                            )}
                        </Fact>
                        {request.job && (
                            <Fact label="Job">
                                {request.job.reference} · {request.job.title}
                            </Fact>
                        )}
                        {request.needed_by && isOpenRequest(request) && (
                            <Fact label="Needed by">
                                {formatWhen(request.needed_by)}
                            </Fact>
                        )}
                        {hasTank && (
                            <Fact label="Tank">
                                {`${request.current_fuel_level_percent}%`}
                            </Fact>
                        )}
                        {request.purpose && (
                            <Fact label="Purpose">{request.purpose}</Fact>
                        )}
                        {request.decision_reason && !isRejected && (
                            <Fact label="Reviewer note">
                                “{request.decision_reason}”
                            </Fact>
                        )}
                    </dl>

                    {isRejected && (
                        <div
                            data-testid="rejection-callout"
                            className="rounded-md border border-danger/40 bg-danger-soft/30 p-3"
                        >
                            <p className="font-semibold text-danger-strong">
                                Declined by the office
                            </p>
                            <p className="mt-1 text-ink">
                                {request.decision_reason
                                    ? `“${request.decision_reason}”`
                                    : 'No reason was recorded.'}
                            </p>
                        </div>
                    )}

                    {status === 'withdrawn' && (
                        <div
                            data-testid="withdrawn-callout"
                            className="rounded-md border border-line-strong bg-surface-subtle p-3"
                        >
                            <p className="font-semibold text-ink">
                                Withdrawn by {request.requester.name}
                                {request.withdrawn_at &&
                                    `, ${formatWhen(request.withdrawn_at)}`}
                            </p>
                            <p className="mt-1 text-ink-soft">
                                {request.withdrawal_reason
                                    ? `“${request.withdrawal_reason}”`
                                    : 'No reason given.'}
                            </p>
                        </div>
                    )}

                    <FuelRequestProgress request={request} />

                    {!asset && (
                        <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft/30 p-3 text-xs">
                            <AlertTriangle
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-strong"
                                aria-hidden="true"
                            />
                            <span>
                                <span className="block font-semibold text-warning-strong">
                                    No equipment linked
                                </span>
                                Meter and burn-rate checks need a crane or
                                vehicle.
                            </span>
                        </p>
                    )}

                    {logs.length > 0 && (
                        <div className="space-y-3 border-t border-line pt-3">
                            <h3 className="text-sm font-semibold text-ink">
                                {logs.length === 1
                                    ? 'Fuel log'
                                    : `Fuel logs (${logs.length})`}
                            </h3>
                            {logs.map((log) => (
                                <FuelLogRecord
                                    key={log.id}
                                    log={log}
                                    reference={request.reference}
                                    canReviewReceipt={capabilities.verify_fuel}
                                    reviewPending={
                                        pendingActionId ===
                                        `log:${log.id}:receipt-review`
                                    }
                                    busy={busy}
                                    onReviewReceipt={onReviewReceipt}
                                />
                            ))}
                        </div>
                    )}

                    {asset && (
                        <details className="group border-t border-line pt-3">
                            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-medium text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9">
                                <ChevronRight
                                    className="h-4 w-4 text-ink-soft transition-transform group-open:rotate-90"
                                    aria-hidden="true"
                                />
                                Unit details
                            </summary>
                            <dl className="mt-1">
                                <Fact label="Type">
                                    {humanize(asset.kind ?? 'equipment')}
                                    {asset.subtype ? ` (${asset.subtype})` : ''}
                                </Fact>
                                {asset.registration_number && (
                                    <Fact label="Plate">
                                        {asset.registration_number}
                                    </Fact>
                                )}
                                {asset.meter_value && (
                                    <Fact label="Meter">
                                        {Number(
                                            asset.meter_value,
                                        ).toLocaleString()}{' '}
                                        {asset.meter_type === 'hour_meter' ||
                                        asset.meter_type === 'engine_hours'
                                            ? 'hrs'
                                            : 'km'}
                                    </Fact>
                                )}
                                {asset.baseline_burn_rate && (
                                    <Fact label="Baseline burn">
                                        {asset.baseline_burn_rate}{' '}
                                        {asset.burn_rate_unit ?? 'L/hr'}
                                    </Fact>
                                )}
                                {request.shift && (
                                    <Fact label="Shift">
                                        #{request.shift.id}
                                        {request.shift.operator_name &&
                                            ` · ${request.shift.operator_name}`}
                                    </Fact>
                                )}
                            </dl>
                        </details>
                    )}
                </div>
            </DetailPanel>

            <DestructiveDialog
                open={rejectOpen}
                onClose={closeRejectModal}
                size="sm"
                title={`Reject ${formatLitres(request.quantity_litres)} ${fuelTypeLabel}?`}
                consequence={`${request.asset?.code ?? 'General request'} · ${request.requester.name}`}
                safeLabel="Cancel"
                confirmLabel={
                    isPending('rejected') ? 'Rejecting…' : 'Reject request'
                }
                formId={rejectFormId}
                busy={isPending('rejected')}
            >
                <form
                    id={rejectFormId}
                    onSubmit={submitReject}
                    className="space-y-4"
                    noValidate
                >
                    <div className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft/20 px-3 py-2.5 text-xs text-ink">
                        <p className="font-semibold text-danger-strong">
                            This will
                        </p>
                        <ul className="list-disc space-y-0.5 pl-4 text-ink">
                            <li>
                                Notify {request.requester.name} with this reason
                            </li>
                            <li>
                                Move {request.reference} to Rejected so it
                                cannot be logged
                            </li>
                        </ul>
                    </div>

                    <div className="space-y-1.5">
                        <label
                            htmlFor={reasonId}
                            className="block text-xs font-medium text-ink"
                        >
                            Reason{' '}
                            <span aria-hidden="true" className="text-danger">
                                *
                            </span>
                        </label>
                        <p id={hintId} className="text-xs text-ink-soft">
                            Explain why this fuel request is being declined.
                        </p>
                        <textarea
                            ref={reasonRef}
                            id={reasonId}
                            name="reason"
                            required
                            rows={3}
                            value={reason}
                            onChange={(event) => {
                                const next = event.target.value;
                                setReason(next);

                                if (next.trim() !== '') {
                                    setError(null);
                                }
                            }}
                            onBlur={() => {
                                if (interacted && reason.trim() === '') {
                                    setError(
                                        'Add a reason so the requester knows why it was declined.',
                                    );
                                }
                            }}
                            aria-invalid={error !== null ? 'true' : 'false'}
                            aria-describedby={
                                error ? `${hintId} ${errorId}` : hintId
                            }
                            className={cn(
                                'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                                error
                                    ? 'border-danger focus-visible:ring-danger/30'
                                    : 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring/20',
                            )}
                        />
                        {error && (
                            <p
                                id={errorId}
                                role="alert"
                                className="flex items-center gap-1 text-xs font-medium text-danger"
                            >
                                <AlertTriangle
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                />
                                {error}
                            </p>
                        )}
                    </div>
                </form>
            </DestructiveDialog>
        </>
    );
}
