import { usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    Ban,
    ChevronRight,
    Clock,
    Printer,
    Smartphone,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
    DestructiveDialog,
    DetailPanel,
    FuelUrgencyBadge,
} from '@/components/ui';
import type {
    DetailPanelMoreAction,
    DetailPanelPrimaryAction,
    DetailPanelSecondaryAction,
} from '@/components/ui/detail-panel';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatWhen, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    FuelConfigViewModel,
    FuelRequestViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    ApproveReleaseFuelDialog,
    CancelFuelRequestDialog,
    ExtendFuelPoDialog,
    FuelPoCopyButton,
    RecordProxyFuelLogDialog,
    ReissueFuelPoDialog,
} from './fuel-authorization-dialogs';
import type {
    FuelApprovePayload,
    FuelExtendPoPayload,
    FuelProxyLogPayload,
    FuelReissuePayload,
} from './fuel-authorization-dialogs';
import { assetTitle, formatLitres, isOpenRequest } from './fuel-helpers';
import { FuelLogRecord } from './fuel-log-record';
import { FuelRequestProgress } from './fuel-request-progress';

export type FuelReviewDecision = 'approved' | 'rejected';

type ActiveFuelDialog =
    'approve' | 'reject' | 'extend' | 'reissue' | 'proxy-log' | 'cancel';

export interface FuelRequestDetailProps {
    request: FuelRequestViewModel;
    capabilities: WorkspaceCapabilities;
    fuelConfig?: FuelConfigViewModel;
    onTransition: (requestId: number, status: string, reason?: string) => void;
    onReview?: (
        requestId: number,
        decision: FuelReviewDecision,
        reason?: string,
        authorization?: FuelApprovePayload,
    ) => void;
    onCancel?: (requestId: number, reason: string) => void;
    onExtendPo?: (requestId: number, payload: FuelExtendPoPayload) => void;
    onReissue?: (requestId: number, payload: FuelReissuePayload) => void;
    onProxyLog?: (requestId: number, payload: FuelProxyLogPayload) => void;
    onReviewReceipt?: (logId: number) => void;
    onReviewAnomaly?: (logId: number, note?: string) => void;
    pendingActionId?: string | null;
    /** Incremented by the parent on Inertia mutation success to dismiss open dialogs. */
    actionRevision?: number;
    currentUserId?: number | null;
    serverErrors?: Record<string, string>;
    onClearServerErrors?: () => void;
    onSelectRequest?: (requestId: number, searchHint?: string) => void;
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
 * The selected fuel request beside the list: authorization inset, what was asked
 * for, the action it is waiting for (rendered in DetailPanel's DS4 action bar),
 * its progress, and the refuelling record.
 */
export function FuelRequestDetail({
    request,
    capabilities,
    fuelConfig,
    onTransition,
    onReview,
    onCancel,
    onExtendPo,
    onReissue,
    onProxyLog,
    onReviewReceipt,
    onReviewAnomaly,
    pendingActionId = null,
    actionRevision = 0,
    currentUserId,
    serverErrors,
    onClearServerErrors,
    onSelectRequest,
    onClose,
}: FuelRequestDetailProps) {
    const userId = useCurrentUserId(currentUserId);
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [dialogState, setDialogState] = useState<{
        kind: ActiveFuelDialog;
        revision: number;
    } | null>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [rejectInteracted, setRejectInteracted] = useState(false);
    const [rejectError, setRejectError] = useState<string | null>(null);
    const [dismissedRejectServer, setDismissedRejectServer] = useState<{
        source: Record<string, string> | undefined;
        reason: boolean;
    }>({ source: undefined, reason: false });
    const reasonRef = useRef<HTMLTextAreaElement>(null);
    const rejectSummaryRef = useRef<HTMLDivElement>(null);
    const baseId = useId();

    const activeDialog: ActiveFuelDialog | null =
        dialogState && dialogState.revision === actionRevision
            ? dialogState.kind
            : null;

    const rejectServerErrors =
        activeDialog === 'reject' ? serverErrors : undefined;
    const rejectReasonDismissed =
        dismissedRejectServer.source === rejectServerErrors &&
        dismissedRejectServer.reason;
    const serverRejectReasonError =
        rejectServerErrors && !rejectReasonDismissed
            ? rejectServerErrors.reason || null
            : null;
    const effectiveRejectReasonError = rejectError ?? serverRejectReasonError;
    const rejectUnmappedErrors = rejectServerErrors
        ? Object.entries(rejectServerErrors)
              .filter(
                  ([key, message]) =>
                      key !== 'reason' &&
                      typeof message === 'string' &&
                      message.trim() !== '',
              )
              .map(([, message]) => message)
        : [];

    useEffect(() => {
        if (activeDialog !== 'reject' || !rejectServerErrors) {
            return;
        }

        const hasAny = Object.values(rejectServerErrors).some((msg) =>
            Boolean(msg),
        );

        if (!hasAny) {
            return;
        }

        if (rejectSummaryRef.current) {
            rejectSummaryRef.current.focus();

            return;
        }

        if (rejectServerErrors.reason && reasonRef.current) {
            reasonRef.current.focus();
        }
    }, [activeDialog, rejectServerErrors]);

    const openDialog = (kind: ActiveFuelDialog) => {
        onClearServerErrors?.();

        if (kind === 'reject') {
            setRejectReason('');
            setRejectInteracted(false);
            setRejectError(null);
            setDismissedRejectServer({ source: undefined, reason: false });
        }

        setDialogState({ kind, revision: actionRevision });
    };

    const asset = request.asset;
    const logs = request.logs ?? [];
    const dispensed = logs.reduce(
        (sum, log) => sum + (Number(log.quantity_litres) || 0),
        0,
    );
    const urgency = request.urgency;
    const status = request.status.value;
    const isRejected = status === 'rejected';
    const isCancelled = status === 'cancelled';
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
    const isRequester =
        userId !== null &&
        (userId === request.requester.id ||
            (request.submitted_by_id !== null &&
                request.submitted_by_id !== undefined &&
                userId === request.submitted_by_id));
    const canCancel =
        (capabilities.approve_fuel || capabilities.verify_fuel) && !isRequester;
    const canExtendPo = capabilities.verify_fuel && !isRequester;
    const canReissue =
        capabilities.approve_fuel && capabilities.verify_fuel && !isRequester;
    const canProxyLog =
        Boolean(capabilities.record_proxy_fuel) &&
        !isRequester &&
        Boolean(onProxyLog);
    const isPetronPo =
        request.fuel_source?.value === 'petron_partner' &&
        Boolean(request.po_number);
    const isPoExpired =
        Boolean(request.is_po_expired) ||
        (status === 'verified' &&
            isPetronPo &&
            typeof request.po_expires_at === 'string' &&
            Date.parse(request.po_expires_at) <= nowMs);

    useEffect(() => {
        if (
            status !== 'verified' ||
            !isPetronPo ||
            typeof request.po_expires_at !== 'string'
        ) {
            return;
        }

        const expiresAt = Date.parse(request.po_expires_at);

        if (!Number.isFinite(expiresAt)) {
            return;
        }

        const remaining = expiresAt - Date.now();

        if (remaining <= 0 || remaining > 86_400_000 * 7) {
            return;
        }

        const timer = window.setTimeout(
            () => setNowMs(Date.now()),
            remaining + 1,
        );

        return () => window.clearTimeout(timer);
    }, [status, isPetronPo, request.po_expires_at]);
    const hasAuthorization = Boolean(
        request.fuel_source ||
        request.po_number ||
        request.superseded_by_request_id,
    );

    const rejectFormId = `${baseId}-reject-form`;
    const reasonId = `${baseId}-reason`;
    const hintId = `${baseId}-hint`;
    const errorId = `${baseId}-error`;
    const fuelTypeLabel = humanize(request.fuel_type || 'fuel').toLowerCase();

    const openPoSlip = () => {
        window.open(
            `/operations/fuel-requests/${request.id}/po-slip`,
            '_blank',
            'noopener,noreferrer',
        );
    };

    const decide = (
        decision: FuelReviewDecision,
        decisionReason?: string,
        authorization?: FuelApprovePayload,
    ) => {
        if (onReview) {
            if (authorization !== undefined) {
                onReview(request.id, decision, decisionReason, authorization);
            } else {
                onReview(request.id, decision, decisionReason);
            }
        } else {
            onTransition(request.id, decision, decisionReason);
        }
    };

    const closeDialog = () => {
        if (
            (activeDialog === 'approve' && isPending('approved')) ||
            (activeDialog === 'reject' && isPending('rejected')) ||
            (activeDialog === 'extend' && isPending('po-expiry')) ||
            (activeDialog === 'reissue' && isPending('reissue')) ||
            (activeDialog === 'proxy-log' && isPending('proxy-log')) ||
            (activeDialog === 'cancel' && isPending('cancelled'))
        ) {
            return;
        }

        onClearServerErrors?.();
        setDialogState(null);
        setRejectReason('');
        setRejectInteracted(false);
        setRejectError(null);
        setDismissedRejectServer({ source: undefined, reason: false });
    };

    const submitReject = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = rejectReason.trim();

        if (trimmed === '') {
            setRejectInteracted(true);
            setRejectError(
                'Add a reason so the requester knows why it was declined.',
            );
            reasonRef.current?.focus();

            return;
        }

        setRejectError(null);
        decide('rejected', trimmed);
    };

    let primaryAction: DetailPanelPrimaryAction | null = null;
    let secondaryActions: DetailPanelSecondaryAction[] = [];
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
            label: capabilities.verify_fuel
                ? isPending('approved')
                    ? 'Releasing…'
                    : 'Approve & release…'
                : isPending('approved')
                  ? 'Approving…'
                  : 'Approve request…',
            busy,
            onClick: () => openDialog('approve'),
        };
        moreActions = [
            {
                id: 'reject',
                label: 'Reject…',
                tone: 'danger',
                disabled: busy,
                onClick: () => openDialog('reject'),
            },
        ];

        if (status === 'submitted') {
            actionNote = capabilities.verify_fuel
                ? 'Releases fuel to the operator in one step. Recorded in the audit trail.'
                : 'Forwards and approves this request in one step. Recorded in the audit trail.';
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
    } else if (status === 'approved') {
        if (capabilities.verify_fuel && isRequester) {
            actionNote = (
                <p
                    data-testid="self-review-guard"
                    className="rounded-md bg-surface px-3 py-2 text-xs text-ink-soft"
                >
                    You requested this fuel, so another manager has to verify
                    it.
                </p>
            );
        } else if (capabilities.verify_fuel) {
            primaryAction = {
                label: isPending('verified')
                    ? 'Verifying…'
                    : 'Verify allocation',
                busy,
                onClick: () => onTransition(request.id, 'verified'),
            };
            actionNote =
                'The operator can then refuel and log it in the field app.';
        }

        if (canCancel) {
            moreActions = [
                {
                    id: 'cancel',
                    label: 'Cancel request…',
                    tone: 'danger',
                    disabled: busy,
                    onClick: () => openDialog('cancel'),
                },
            ];
        }
    } else if (status === 'verified') {
        if (isPetronPo) {
            secondaryActions = [
                {
                    id: 'print-po-slip',
                    label: 'Print PO slip',
                    icon: (
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    ),
                    onClick: openPoSlip,
                },
            ];
        }

        const verifiedMore: DetailPanelMoreAction[] = [];

        if (isPetronPo && canExtendPo) {
            verifiedMore.push({
                id: 'extend-po',
                label: 'Extend expiry…',
                disabled: busy,
                onClick: () => openDialog('extend'),
            });
        }

        if (canReissue) {
            verifiedMore.push({
                id: 'reissue',
                label: 'Reissue / change station…',
                disabled: busy,
                onClick: () => openDialog('reissue'),
            });
        }

        if (canProxyLog) {
            verifiedMore.push({
                id: 'proxy-log',
                label: 'Record refuel (office proxy)…',
                disabled: busy,
                onClick: () => openDialog('proxy-log'),
            });
        }

        if (canCancel) {
            verifiedMore.push({
                id: 'cancel',
                label: 'Cancel request…',
                tone: 'danger',
                disabled: busy,
                onClick: () => openDialog('cancel'),
            });
        }

        moreActions = verifiedMore;
        actionNote =
            isPetronPo && isPoExpired
                ? 'This PO has expired. Extend its expiry or reissue before the operator refuels.'
                : 'Ready to refuel. The operator logs the fuel received in the field app.';
    } else if (status === 'logged' && isPetronPo) {
        secondaryActions = [
            {
                id: 'print-po-slip',
                label: 'Print PO slip',
                icon: <Printer className="h-3.5 w-3.5" aria-hidden="true" />,
                onClick: openPoSlip,
            },
        ];
    }

    const hasActionButtons =
        Boolean(primaryAction) ||
        secondaryActions.length > 0 ||
        moreActions.length > 0;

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
                            <FuelUrgencyBadge
                                data-testid="fuel-urgency-badge"
                                urgency={urgency.value}
                                label={urgency.label}
                            />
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
                secondaryActions={secondaryActions}
                moreActions={moreActions}
                moreButtonLabel="More request actions"
                customActions={
                    !hasActionButtons && actionNote ? (
                        <div>{actionNote}</div>
                    ) : undefined
                }
                actionNote={hasActionButtons ? actionNote : undefined}
                className="lg:w-full"
            >
                <div className="space-y-4 text-sm">
                    {hasAuthorization && (
                        <section
                            data-testid="fuel-authorization-inset"
                            aria-label="Fuel authorization"
                            className="rounded-lg border border-line bg-surface-subtle/50 p-3"
                        >
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-ink-soft">
                                    Authorization
                                </span>
                                {isCancelled ? (
                                    <span
                                        data-testid="po-voided-cue"
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-danger-strong"
                                    >
                                        <Ban
                                            className="h-3 w-3 shrink-0"
                                            aria-hidden="true"
                                        />
                                        Voided
                                    </span>
                                ) : isPoExpired && status === 'verified' ? (
                                    <span
                                        data-testid="po-expired-cue"
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-warning-strong"
                                    >
                                        <Clock
                                            className="h-3 w-3 shrink-0"
                                            aria-hidden="true"
                                        />
                                        Expired
                                    </span>
                                ) : null}
                            </div>
                            <dl>
                                {request.fuel_source && (
                                    <Fact label="Source">
                                        {request.fuel_source.label}
                                    </Fact>
                                )}
                                {request.authorized_station_name && (
                                    <Fact label="Station">
                                        {request.authorized_station_name}
                                    </Fact>
                                )}
                                {request.po_number && (
                                    <Fact label="PO number">
                                        <span className="inline-flex items-center gap-1">
                                            <span className="font-mono font-semibold">
                                                {request.po_number}
                                            </span>
                                            <FuelPoCopyButton
                                                value={request.po_number}
                                            />
                                        </span>
                                    </Fact>
                                )}
                                {request.external_po_number && (
                                    <Fact label="External PO">
                                        <span className="font-mono">
                                            {request.external_po_number}
                                        </span>
                                    </Fact>
                                )}
                                {request.po_expires_at && (
                                    <Fact label="Validity">
                                        <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                            <span>
                                                {isCancelled
                                                    ? `Voided (was valid until ${formatWhen(request.po_expires_at)})`
                                                    : isPoExpired
                                                      ? `Expired ${formatWhen(request.po_expires_at)}`
                                                      : `Valid until ${formatWhen(request.po_expires_at)}`}
                                            </span>
                                        </span>
                                    </Fact>
                                )}
                                {request.superseded_from_po_number && (
                                    <Fact label="Supersedes">
                                        <span>
                                            Replaces{' '}
                                            <span className="font-mono font-medium">
                                                {
                                                    request.superseded_from_po_number
                                                }
                                            </span>
                                        </span>
                                    </Fact>
                                )}
                                {request.superseded_by_request_id && (
                                    <Fact label="Replaced by">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                onSelectRequest?.(
                                                    request.superseded_by_request_id as number,
                                                    request.superseded_by_po_number ??
                                                        request.superseded_by_reference ??
                                                        undefined,
                                                )
                                            }
                                            className="inline-flex items-center gap-1 rounded-sm font-mono font-medium text-ink underline underline-offset-2 hover:text-brand-strong focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                        >
                                            {request.superseded_by_po_number ??
                                                request.superseded_by_reference ??
                                                `Request #${request.superseded_by_request_id}`}
                                        </button>
                                    </Fact>
                                )}
                            </dl>
                        </section>
                    )}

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

                    {isCancelled && (
                        <div
                            data-testid="cancelled-callout"
                            className="rounded-md border border-line-strong bg-surface-subtle p-3"
                        >
                            <p className="font-semibold text-ink">
                                Authorization cancelled
                                {request.cancelled_at &&
                                    `, ${formatWhen(request.cancelled_at)}`}
                            </p>
                            <p className="mt-1 text-ink-soft">
                                {request.cancellation_reason
                                    ? `“${request.cancellation_reason}”`
                                    : 'No reason was recorded.'}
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
                            {logs.map((log) => {
                                const blockedBySelfReview = Boolean(
                                    capabilities.verify_fuel &&
                                    (isRequester ||
                                        (userId !== null &&
                                            log.recorded_by?.id === userId)),
                                );
                                const canReviewLog =
                                    capabilities.verify_fuel &&
                                    !blockedBySelfReview;

                                return (
                                    <FuelLogRecord
                                        key={log.id}
                                        log={log}
                                        reference={request.reference}
                                        fuelSource={request.fuel_source}
                                        poNumber={request.po_number}
                                        externalPoNumber={
                                            request.external_po_number
                                        }
                                        authorizedStationName={
                                            request.authorized_station_name
                                        }
                                        authorizedLitres={
                                            request.quantity_litres
                                        }
                                        canReviewReceipt={canReviewLog}
                                        canReviewAnomaly={canReviewLog}
                                        blockedBySelfReview={
                                            blockedBySelfReview
                                        }
                                        reviewPending={
                                            pendingActionId ===
                                            `log:${log.id}:receipt-review`
                                        }
                                        anomalyReviewPending={
                                            pendingActionId ===
                                            `log:${log.id}:anomaly-review`
                                        }
                                        busy={busy}
                                        onReviewReceipt={onReviewReceipt}
                                        onReviewAnomaly={onReviewAnomaly}
                                    />
                                );
                            })}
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

            <ApproveReleaseFuelDialog
                open={activeDialog === 'approve'}
                request={request}
                fuelConfig={fuelConfig}
                canVerify={capabilities.verify_fuel}
                busy={isPending('approved')}
                serverErrors={
                    activeDialog === 'approve' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    decide('approved', payload.reason, payload);
                }}
            />

            <ExtendFuelPoDialog
                open={activeDialog === 'extend'}
                request={request}
                fuelConfig={fuelConfig}
                busy={isPending('po-expiry')}
                serverErrors={
                    activeDialog === 'extend' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    onExtendPo?.(request.id, payload);
                }}
            />

            <ReissueFuelPoDialog
                open={activeDialog === 'reissue'}
                request={request}
                fuelConfig={fuelConfig}
                busy={isPending('reissue')}
                serverErrors={
                    activeDialog === 'reissue' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    onReissue?.(request.id, payload);
                }}
            />

            <RecordProxyFuelLogDialog
                open={activeDialog === 'proxy-log'}
                request={request}
                busy={isPending('proxy-log')}
                serverErrors={
                    activeDialog === 'proxy-log' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(payload) => {
                    onProxyLog?.(request.id, payload);
                }}
            />

            <CancelFuelRequestDialog
                open={activeDialog === 'cancel'}
                request={request}
                busy={isPending('cancelled')}
                serverErrors={
                    activeDialog === 'cancel' ? serverErrors : undefined
                }
                onClose={closeDialog}
                onSubmit={(cancelReason) => {
                    onCancel?.(request.id, cancelReason);
                }}
            />

            <DestructiveDialog
                open={activeDialog === 'reject'}
                onClose={closeDialog}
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
                    {rejectUnmappedErrors.length > 0 && (
                        <div
                            ref={rejectSummaryRef}
                            tabIndex={-1}
                            role="alert"
                            className="rounded-lg border border-danger/40 bg-danger-soft/30 px-3 py-2.5 text-xs text-danger-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            <div className="flex items-start gap-2">
                                <AlertTriangle
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <ul className="space-y-0.5">
                                    {rejectUnmappedErrors.map(
                                        (message, index) => (
                                            <li key={`${index}:${message}`}>
                                                {message}
                                            </li>
                                        ),
                                    )}
                                </ul>
                            </div>
                        </div>
                    )}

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
                            value={rejectReason}
                            onChange={(event) => {
                                const next = event.target.value;
                                setRejectReason(next);
                                setDismissedRejectServer({
                                    source: rejectServerErrors,
                                    reason: true,
                                });

                                if (next.trim() !== '') {
                                    setRejectError(null);
                                }
                            }}
                            onBlur={() => {
                                if (
                                    rejectInteracted &&
                                    rejectReason.trim() === ''
                                ) {
                                    setRejectError(
                                        'Add a reason so the requester knows why it was declined.',
                                    );
                                }
                            }}
                            aria-invalid={
                                effectiveRejectReasonError !== null
                                    ? 'true'
                                    : 'false'
                            }
                            aria-describedby={
                                effectiveRejectReasonError
                                    ? `${hintId} ${errorId}`
                                    : hintId
                            }
                            className={cn(
                                'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                                effectiveRejectReasonError
                                    ? 'border-danger focus-visible:ring-danger/30'
                                    : 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring/20',
                            )}
                        />
                        {effectiveRejectReasonError && (
                            <p
                                id={errorId}
                                role="alert"
                                className="flex items-center gap-1 text-xs font-medium text-danger"
                            >
                                <AlertTriangle
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                />
                                {effectiveRejectReasonError}
                            </p>
                        )}
                    </div>
                </form>
            </DestructiveDialog>
        </>
    );
}
