import { usePage } from '@inertiajs/react';
import { AlertTriangle, ChevronRight, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    FuelRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    assetTitle,
    formatFuelTime,
    formatLitres,
    isOpenRequest,
} from './fuel-helpers';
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

/** Approve or reject, with the note the requester sees. */
function DecisionForm({
    request,
    pendingActionId,
    onDecide,
}: {
    request: FuelRequestViewModel;
    pendingActionId: string | null;
    onDecide: (decision: FuelReviewDecision, reason?: string) => void;
}) {
    const [note, setNote] = useState('');
    const [error, setError] = useState<string | null>(null);
    const busy = Boolean(pendingActionId);
    const isPending = (decision: FuelReviewDecision) =>
        pendingActionId === `${request.id}:${decision}`;
    const noteId = `fuel-decision-note-${request.id}`;
    const errorId = `fuel-decision-error-${request.id}`;

    const decide = (decision: FuelReviewDecision) => {
        const reason = note.trim();

        if (decision === 'rejected' && reason === '') {
            setError(
                'Add a reason so the requester knows why it was declined.',
            );

            return;
        }

        setError(null);
        onDecide(decision, reason || undefined);
    };

    return (
        <div className="space-y-2">
            <label
                htmlFor={noteId}
                className="block text-xs font-medium text-ink"
            >
                Note for the requester{' '}
                <span className="font-normal text-ink-soft">
                    (needed to reject)
                </span>
            </label>
            <textarea
                id={noteId}
                rows={2}
                value={note}
                onChange={(event) => {
                    setNote(event.target.value);
                    setError(null);
                }}
                aria-invalid={error !== null}
                aria-describedby={error ? errorId : undefined}
                className={cn(
                    'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                    error
                        ? 'border-danger focus-visible:ring-danger/30'
                        : 'border-line-strong focus-visible:border-brand-strong focus-visible:ring-brand-strong/30',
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
            <div className="grid gap-2">
                <Button
                    variant="primary"
                    disabled={busy}
                    onClick={() => decide('approved')}
                >
                    {isPending('approved') ? 'Approving…' : 'Approve request'}
                </Button>
                <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => decide('rejected')}
                >
                    {isPending('rejected') ? 'Rejecting…' : 'Reject request'}
                </Button>
            </div>
            {request.status.value === 'submitted' && (
                <p className="text-xs text-ink-soft">
                    Approving records both the forward and approval steps in the
                    audit trail.
                </p>
            )}
        </div>
    );
}

/** The one step this request is waiting for, and who can take it. */
function NextStep({
    request,
    capabilities,
    currentUserId,
    pendingActionId,
    onTransition,
    onReview,
}: Omit<FuelRequestDetailProps, 'onReviewReceipt' | 'onClose'> & {
    currentUserId: number | null;
}) {
    const status = request.status.value;
    const busy = Boolean(pendingActionId);
    const isPending = (action: string) =>
        pendingActionId === `${request.id}:${action}`;
    // One review step: a manager holding forward and approve decides a
    // submitted request directly; the server still records both stages.
    const canDecide =
        (status === 'submitted' &&
            capabilities.forward_fuel &&
            capabilities.approve_fuel) ||
        (status === 'forwarded' && capabilities.approve_fuel);
    const isRequester =
        currentUserId !== null && currentUserId === request.requester.id;

    if (canDecide && isRequester) {
        return (
            <p
                data-testid="self-review-guard"
                className="rounded-md bg-surface-subtle px-3 py-2 text-xs text-ink-soft"
            >
                You requested this fuel, so another manager has to approve or
                reject it.
            </p>
        );
    }

    if (canDecide) {
        return (
            <DecisionForm
                request={request}
                pendingActionId={pendingActionId ?? null}
                onDecide={(decision, reason) =>
                    onReview
                        ? onReview(request.id, decision, reason)
                        : onTransition(request.id, decision, reason)
                }
            />
        );
    }

    if (status === 'submitted' && capabilities.forward_fuel) {
        return (
            <div className="space-y-1.5">
                <Button
                    variant="primary"
                    className="w-full"
                    disabled={busy}
                    onClick={() => onTransition(request.id, 'forwarded')}
                >
                    {isPending('forwarded')
                        ? 'Forwarding…'
                        : 'Forward for review'}
                </Button>
                <p className="text-xs text-ink-soft">
                    A manager with approval rights decides it next.
                </p>
            </div>
        );
    }

    if (status === 'approved' && capabilities.verify_fuel) {
        return (
            <div className="space-y-1.5">
                <Button
                    variant="primary"
                    className="w-full"
                    disabled={busy}
                    onClick={() => onTransition(request.id, 'verified')}
                >
                    {isPending('verified') ? 'Verifying…' : 'Verify allocation'}
                </Button>
                <p className="text-xs text-ink-soft">
                    The operator can then refuel and log it in the field app.
                </p>
            </div>
        );
    }

    if (status === 'verified') {
        return (
            <p className="text-xs text-ink-soft">
                Ready to refuel. The operator logs the fuel received in the
                field app.
            </p>
        );
    }

    return null;
}

/**
 * The selected fuel request beside the list: what was asked for, the one
 * action it is waiting for, its progress, and the refuelling record.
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
    const asset = request.asset;
    const logs = request.logs ?? [];
    const dispensed = logs.reduce(
        (sum, log) => sum + (Number(log.quantity_litres) || 0),
        0,
    );
    const urgency = request.urgency;
    const isRejected = request.status.value === 'rejected';
    const hasTank =
        request.current_fuel_level_percent !== null &&
        request.current_fuel_level_percent !== undefined;

    return (
        <section
            aria-label="Fuel request details"
            className="space-y-4 bg-surface p-4 text-sm"
        >
            <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                        <span className="font-mono font-medium">
                            {request.reference}
                        </span>
                        <CanonicalStatusBadge
                            status={request.status}
                            size="sm"
                        />
                        {urgency && urgency.value !== 'normal' && (
                            <span
                                data-testid="fuel-urgency-badge"
                                className={cn(
                                    'font-semibold',
                                    urgency.value === 'critical'
                                        ? 'text-danger'
                                        : 'text-warning-strong',
                                )}
                            >
                                {urgency.label}
                            </span>
                        )}
                        {request.submitted_via === 'field_app' && (
                            <span className="inline-flex items-center gap-1">
                                <Smartphone
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                />
                                Field app
                            </span>
                        )}
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-ink">
                        {assetTitle(request)}
                    </h2>
                </div>
                {onClose && (
                    <Button
                        size="iconSm"
                        variant="quiet"
                        aria-label="Close request details"
                        className="hidden shrink-0 lg:inline-flex"
                        onClick={onClose}
                    >
                        <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                )}
            </div>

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
                    {formatFuelTime(request.created_at ?? request.submitted_at)}
                </Fact>
                {request.job && (
                    <Fact label="Job">
                        {request.job.reference} · {request.job.title}
                    </Fact>
                )}
                {request.needed_by && isOpenRequest(request) && (
                    <Fact label="Needed by">
                        {formatFuelTime(request.needed_by)}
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

            {request.status.value === 'withdrawn' && (
                <div
                    data-testid="withdrawn-callout"
                    className="rounded-md border border-line-strong bg-surface-subtle p-3"
                >
                    <p className="font-semibold text-ink">
                        Withdrawn by {request.requester.name}
                        {request.withdrawn_at &&
                            `, ${formatFuelTime(request.withdrawn_at)}`}
                    </p>
                    <p className="mt-1 text-ink-soft">
                        {request.withdrawal_reason
                            ? `“${request.withdrawal_reason}”`
                            : 'No reason given.'}
                    </p>
                </div>
            )}

            <NextStep
                request={request}
                capabilities={capabilities}
                currentUserId={userId}
                pendingActionId={pendingActionId}
                onTransition={onTransition}
                onReview={onReview}
            />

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
                        Meter and burn-rate checks need a crane or vehicle.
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
                            busy={Boolean(pendingActionId)}
                            onReviewReceipt={onReviewReceipt}
                        />
                    ))}
                </div>
            )}

            {asset && (
                <details className="group border-t border-line pt-3">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm font-medium text-ink focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden lg:min-h-9">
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
                                {Number(asset.meter_value).toLocaleString()}{' '}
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
        </section>
    );
}
