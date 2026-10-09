import { AlertTriangle, CheckCircle2, ExternalLink, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { FuelLogViewModel } from '@/types/workspace';
import {
    formatFuelTime,
    formatLitres,
    formatPeso,
    meterReading,
} from './fuel-helpers';
import { FuelVarianceBadge } from './fuel-variance-badge';

function ReceiptViewer({
    url,
    reference,
    onClose,
}: {
    url: string;
    reference: string;
    onClose: () => void;
}) {
    useEffect(() => {
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        window.addEventListener('keydown', closeOnEscape);

        return () => window.removeEventListener('keydown', closeOnEscape);
    }, [onClose]);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`Receipt for ${reference}`}
                className="w-full max-w-2xl overflow-hidden rounded-lg border border-line bg-surface shadow-xl"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2">
                    <p className="text-sm font-semibold text-ink">
                        Receipt for {reference}
                    </p>
                    <div className="flex items-center gap-1">
                        <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-brand-strong hover:underline focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden lg:min-h-9"
                        >
                            Open full size
                            <ExternalLink
                                className="h-3 w-3"
                                aria-hidden="true"
                            />
                        </a>
                        <Button
                            size="iconSm"
                            variant="quiet"
                            aria-label="Close receipt"
                            autoFocus
                            onClick={onClose}
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                    </div>
                </div>
                <div className="flex max-h-[70vh] items-center justify-center overflow-auto bg-surface-subtle p-2">
                    <img
                        src={url}
                        alt={`Receipt for ${reference}`}
                        className="max-h-[66vh] w-auto rounded object-contain"
                    />
                </div>
            </div>
        </div>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return (
        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-1">
            <dt className="text-ink-soft">{label}</dt>
            <dd className="min-w-0 break-words text-ink tabular-nums">
                {value}
            </dd>
        </div>
    );
}

export interface FuelLogRecordProps {
    log: FuelLogViewModel;
    reference: string;
    canReviewReceipt: boolean;
    reviewPending: boolean;
    busy: boolean;
    onReviewReceipt?: (logId: number) => void;
}

/** What was actually dispensed, its cost and meter, and the receipt evidence. */
export function FuelLogRecord({
    log,
    reference,
    canReviewReceipt,
    reviewPending,
    busy,
    onReviewReceipt,
}: FuelLogRecordProps) {
    const [viewing, setViewing] = useState(false);
    const viewButton = useRef<HTMLButtonElement>(null);
    const closeViewer = () => {
        setViewing(false);
        viewButton.current?.focus();
    };
    const evaluated =
        (log.variance_percentage !== null &&
            log.variance_percentage !== undefined) ||
        log.is_anomaly;

    return (
        <div className="space-y-2 text-sm">
            <dl>
                <Row
                    label="Received"
                    value={formatLitres(log.quantity_litres)}
                />
                <Row
                    label="Cost"
                    value={
                        log.total_cost
                            ? `${formatPeso(log.total_cost)}${log.price_per_litre ? ` (₱${log.price_per_litre}/L)` : ''}`
                            : 'Not recorded'
                    }
                />
                <Row label="Meter" value={meterReading(log)} />
                <Row label="Station" value={log.fuel_station || 'On-site'} />
                <Row
                    label="Logged"
                    value={`${formatFuelTime(log.recorded_at)}${log.recorded_by ? ` by ${log.recorded_by.name}` : ''}`}
                />
            </dl>

            {evaluated ? (
                <div>
                    <FuelVarianceBadge
                        variancePercentage={log.variance_percentage ?? null}
                        varianceLitres={log.variance_litres ?? null}
                        isAnomaly={log.is_anomaly}
                    />
                    {log.is_anomaly && log.anomaly_reason && (
                        <p className="mt-1 text-xs font-medium text-danger">
                            {log.anomaly_reason}
                        </p>
                    )}
                </div>
            ) : (
                <p className="text-xs text-ink-soft">
                    Burn rate not evaluated: the unit needs a baseline and an
                    earlier meter reading.
                </p>
            )}

            {log.receipt_url && (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success-strong">
                        <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                        Receipt attached
                        {log.receipt_number && (
                            <span className="font-normal text-ink-soft">
                                No. {log.receipt_number}
                            </span>
                        )}
                    </span>
                    <Button
                        ref={viewButton}
                        size="sm"
                        variant="secondary"
                        onClick={() => setViewing(true)}
                    >
                        View receipt
                    </Button>
                </div>
            )}

            {log.no_receipt_reason && (
                <div
                    data-testid="receipt-exception"
                    className={cn(
                        'space-y-1.5 rounded-md border p-2.5 text-xs',
                        log.requires_receipt_review
                            ? 'border-warning/50 bg-warning-soft/40'
                            : 'border-line bg-surface-subtle',
                    )}
                >
                    <p className="flex items-center gap-1.5 font-semibold text-ink">
                        <AlertTriangle
                            className={cn(
                                'h-3.5 w-3.5 shrink-0',
                                log.requires_receipt_review
                                    ? 'text-warning-strong'
                                    : 'text-ink-soft',
                            )}
                            aria-hidden="true"
                        />
                        No receipt: {log.no_receipt_reason.label}
                    </p>
                    {log.no_receipt_note && (
                        <p className="text-ink-soft">“{log.no_receipt_note}”</p>
                    )}
                    {log.requires_receipt_review ? (
                        canReviewReceipt && onReviewReceipt ? (
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => onReviewReceipt(log.id)}
                            >
                                {reviewPending
                                    ? 'Saving…'
                                    : 'Mark exception reviewed'}
                            </Button>
                        ) : (
                            <p className="text-warning-strong">
                                Waiting for the office to review it.
                            </p>
                        )
                    ) : (
                        log.receipt_reviewed_at && (
                            <p className="text-ink-soft">
                                Reviewed{' '}
                                {formatFuelTime(log.receipt_reviewed_at)}
                                {log.receipt_review_note
                                    ? `: ${log.receipt_review_note}`
                                    : ''}
                            </p>
                        )
                    )}
                </div>
            )}

            {log.remarks && (
                <p className="text-xs text-ink-soft">Notes: {log.remarks}</p>
            )}

            {viewing && log.receipt_url && (
                <ReceiptViewer
                    url={log.receipt_url}
                    reference={reference}
                    onClose={closeViewer}
                />
            )}
        </div>
    );
}
