import { Printer } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import type {
    DetailPanelMoreAction,
    DetailPanelPrimaryAction,
    DetailPanelSecondaryAction,
} from '@/components/ui/detail-panel';
import { humanize } from '@/lib/formatters';
import type { FuelApprovePayload } from '../fuel-authorization-dialogs';
import { useCurrentUserId } from './fuel-request-detail-types';
import type {
    ActiveFuelDialog,
    FuelRequestDetailProps,
    FuelReviewDecision,
} from './fuel-request-detail-types';

const MAX_TIMEOUT_MS = 2_147_483_647;

export function useFuelRequestDetail({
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

        if (remaining <= 0) {
            return;
        }

        // Browsers fire a longer timeout at once, so wait in steps; each step re-arms.
        const timer = window.setTimeout(
            () => setNowMs(Date.now()),
            Math.min(remaining + 1, MAX_TIMEOUT_MS),
        );

        return () => window.clearTimeout(timer);
    }, [status, isPetronPo, request.po_expires_at, nowMs]);
    const hasAuthorization = Boolean(
        request.fuel_source ||
        request.authorized_station_name ||
        request.po_number ||
        request.external_po_number ||
        request.superseded_from_po_number ||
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

    return {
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
        pendingActionId,
        actionRevision,
        currentUserId,
        serverErrors,
        onClearServerErrors,
        onSelectRequest,
        onClose,
        userId,
        nowMs,
        setNowMs,
        dialogState,
        setDialogState,
        rejectReason,
        setRejectReason,
        rejectInteracted,
        setRejectInteracted,
        rejectError,
        setRejectError,
        dismissedRejectServer,
        setDismissedRejectServer,
        reasonRef,
        rejectSummaryRef,
        baseId,
        activeDialog,
        rejectServerErrors,
        rejectReasonDismissed,
        serverRejectReasonError,
        effectiveRejectReasonError,
        rejectUnmappedErrors,
        openDialog,
        asset,
        logs,
        dispensed,
        urgency,
        status,
        isRejected,
        isCancelled,
        hasTank,
        busy,
        isPending,
        canDecide,
        isRequester,
        canCancel,
        canExtendPo,
        canReissue,
        canProxyLog,
        isPetronPo,
        isPoExpired,
        hasAuthorization,
        rejectFormId,
        reasonId,
        hintId,
        errorId,
        fuelTypeLabel,
        openPoSlip,
        decide,
        closeDialog,
        submitReject,
        primaryAction,
        secondaryActions,
        moreActions,
        actionNote,
        hasActionButtons,
    };
}

export type FuelRequestDetailState = ReturnType<typeof useFuelRequestDetail>;
