import { AlertTriangle, CheckCircle2, ExternalLink, Info } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Modal } from '@/components/ui';
import { formatWhen } from '@/lib/formatters';
import {
    resolveSafeAttachmentUrl,
    resolveSafePreviewMediaUrl,
} from '@/lib/safe-url';
import { cn } from '@/lib/utils';
import type { FuelLogViewModel, FuelSourceViewModel } from '@/types/workspace';
import { FuelPoCopyButton } from './fuel-authorization-dialogs';
import {
    flagHeadlines,
    formatDisplayBurnRate,
    formatLitres,
    formatPeso,
    isStationMismatch,
    isUnreviewedAnomaly,
    meterReading,
    overExpectedText,
    pumpTimeSource,
} from './fuel-helpers';
import { FuelVarianceBadge } from './fuel-variance-badge';

const ATTACHMENT_DOWNLOAD_PATH_PATTERN =
    /^\/(?:operations|api\/v1)\/attachments\/\d+\/download$/;

function resolveInlinePdfUrl(url: string): string | null {
    const safeUrl = resolveSafeAttachmentUrl(url);

    if (safeUrl === null) {
        return null;
    }

    try {
        const parsed = new URL(safeUrl, 'https://attachment.invalid');

        if (!ATTACHMENT_DOWNLOAD_PATH_PATTERN.test(parsed.pathname)) {
            return safeUrl;
        }

        parsed.searchParams.set('inline', '1');

        return resolveSafeAttachmentUrl(
            `${parsed.pathname}${parsed.search}${parsed.hash}`,
        );
    } catch {
        return null;
    }
}

function ReceiptViewer({
    url,
    reference,
    documentLabel,
    isPdf,
    onClose,
}: {
    url: string;
    reference: string;
    documentLabel: string;
    isPdf: boolean;
    onClose: () => void;
}) {
    const safeFrameUrl = isPdf ? resolveInlinePdfUrl(url) : null;
    const safeMediaUrl = isPdf ? null : resolveSafePreviewMediaUrl(url);
    const safeOpenUrl = isPdf ? safeFrameUrl : safeMediaUrl;

    return (
        <Modal
            open
            onClose={onClose}
            title={`${documentLabel} for ${reference}`}
            size="lg"
            contentClassName="p-4"
            footer={
                <div className="flex w-full items-center justify-between gap-2">
                    {safeOpenUrl ? (
                        <a
                            href={safeOpenUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-semibold text-ink underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                        >
                            Open full size
                            <ExternalLink
                                className="h-3 w-3"
                                aria-hidden="true"
                            />
                        </a>
                    ) : (
                        <span />
                    )}
                    <Button variant="secondary" autoFocus onClick={onClose}>
                        Close
                    </Button>
                </div>
            }
        >
            <div className="flex max-h-[70vh] items-center justify-center overflow-auto rounded-lg bg-surface-subtle p-2">
                {isPdf ? (
                    safeFrameUrl ? (
                        <iframe
                            src={safeFrameUrl}
                            title={`${documentLabel} for ${reference}`}
                            referrerPolicy="no-referrer"
                            className="h-[66vh] w-full rounded border border-line bg-surface"
                        />
                    ) : (
                        <p
                            role="alert"
                            className="max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                        >
                            Preview blocked: PDF receipt URL is not from a
                            verified same-origin source.
                        </p>
                    )
                ) : safeMediaUrl ? (
                    <img
                        src={safeMediaUrl}
                        alt={`${documentLabel} for ${reference}`}
                        referrerPolicy="no-referrer"
                        className="max-h-[66vh] w-auto rounded object-contain"
                    />
                ) : (
                    <p
                        role="alert"
                        className="max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                    >
                        Preview blocked: receipt URL is not from a verified
                        source.
                    </p>
                )}
            </div>
        </Modal>
    );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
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
    fuelSource?: FuelSourceViewModel | null;
    poNumber?: string | null;
    externalPoNumber?: string | null;
    authorizedStationName?: string | null;
    authorizedLitres?: string | number | null;
    canReviewReceipt: boolean;
    reviewPending: boolean;
    canReviewAnomaly?: boolean;
    anomalyReviewPending?: boolean;
    blockedBySelfReview?: boolean;
    busy: boolean;
    onReviewReceipt?: (logId: number) => void;
    onReviewAnomaly?: (logId: number, note?: string) => void;
}

/** What was actually dispensed, its cost and meter, and the receipt evidence. */
export function FuelLogRecord({
    log,
    reference,
    fuelSource = null,
    poNumber = null,
    externalPoNumber = null,
    authorizedStationName = null,
    authorizedLitres = null,
    canReviewReceipt,
    reviewPending,
    canReviewAnomaly = false,
    anomalyReviewPending = false,
    blockedBySelfReview = false,
    busy,
    onReviewReceipt,
    onReviewAnomaly,
}: FuelLogRecordProps) {
    const [viewing, setViewing] = useState(false);
    const [anomalyFormOpen, setAnomalyFormOpen] = useState(false);
    const [anomalyNote, setAnomalyNote] = useState('');
    const anomalyNoteId = useId();
    const viewButton = useRef<HTMLButtonElement>(null);
    const closeViewer = () => {
        setViewing(false);
        viewButton.current?.focus();
    };
    const burnRateText = formatDisplayBurnRate(log);
    const headlines = flagHeadlines(log);
    // The stored words, less what the headlines already say verbatim.
    const flagDetail = (log.anomaly_reason ?? '')
        .split(' | ')
        .filter((part) => !headlines.includes(part.trim()))
        .join(' | ');
    const overText = log.over_expected
        ? overExpectedText(log.over_expected)
        : null;
    const unreviewedAnomaly = isUnreviewedAnomaly(log);
    const hasQuantityOrAnomaly =
        (log.variance_percentage !== null &&
            log.variance_percentage !== undefined) ||
        Boolean(log.is_anomaly);
    const isPetron = fuelSource?.value === 'petron_partner';
    const stationMismatch = isStationMismatch(
        fuelSource?.value,
        authorizedStationName,
        log.fuel_station,
    );
    const isBowserNotRequired =
        log.receipt_state?.value === 'not_required' ||
        (!log.receipt_url &&
            !log.requires_receipt_review &&
            fuelSource?.value === 'on_site_bowser' &&
            log.no_receipt_reason?.value === 'on_site_bowser');

    const receivedText =
        poNumber && authorizedLitres !== null && authorizedLitres !== undefined
            ? `${formatLitres(log.quantity_litres)} of ${formatLitres(authorizedLitres)} PO`
            : formatLitres(log.quantity_litres);
    const isPdf =
        log.receipt_mime_type === 'application/pdf' ||
        Boolean(log.receipt_path?.toLowerCase().endsWith('.pdf'));

    return (
        <div className="space-y-2 text-sm">
            <dl>
                {fuelSource && <Row label="Source" value={fuelSource.label} />}
                {poNumber && (
                    <Row
                        label="PO number"
                        value={
                            <span className="inline-flex items-center gap-1">
                                <span className="font-mono font-semibold">
                                    {poNumber}
                                </span>
                                <FuelPoCopyButton value={poNumber} />
                            </span>
                        }
                    />
                )}
                {externalPoNumber && (
                    <Row
                        label="External PO"
                        value={
                            <span className="font-mono">
                                {externalPoNumber}
                            </span>
                        }
                    />
                )}
                <Row label="Received" value={receivedText} />
                <Row
                    label="Cost"
                    value={
                        log.total_cost
                            ? `${formatPeso(log.total_cost)}${log.price_per_litre ? ` (₱${log.price_per_litre}/L)` : ''}`
                            : 'Not recorded'
                    }
                />
                <Row label="Meter" value={meterReading(log)} />
                <Row
                    label="Burn rate"
                    value={burnRateText ?? 'Not evaluated'}
                />
                {overText && !headlines.includes(overText) && (
                    <Row label="Against expected" value={overText} />
                )}
                <Row label="Station" value={log.fuel_station || 'On-site'} />
                <Row
                    label="Logged"
                    value={`${formatWhen(log.recorded_at)}${log.recorded_by ? ` by ${log.recorded_by.name}` : ''}`}
                />
                {log.pumped_at && (
                    <Row
                        label="Pumped"
                        value={`${formatWhen(log.pumped_at)} (${pumpTimeSource(log.is_proxy_recorded)})`}
                    />
                )}
            </dl>

            {log.is_proxy_recorded && (
                <div
                    data-testid="proxy-log-callout"
                    className="flex items-start gap-2 rounded-md border border-line-strong bg-surface-subtle p-2.5 text-xs text-ink"
                >
                    <Info
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-soft"
                        aria-hidden="true"
                    />
                    <div className="min-w-0">
                        <p className="font-semibold text-ink">
                            Recorded by office proxy
                            {log.recorded_by
                                ? ` · ${log.recorded_by.name}`
                                : ''}
                        </p>
                        {log.proxy_reason && (
                            <p className="mt-0.5 break-words text-ink-soft">
                                “{log.proxy_reason}”
                            </p>
                        )}
                    </div>
                </div>
            )}

            {stationMismatch && (
                <div
                    data-testid="station-mismatch-callout"
                    className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning-soft/40 p-2.5 text-xs text-ink"
                >
                    <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-strong"
                        aria-hidden="true"
                    />
                    <span>
                        <span className="block font-semibold text-warning-strong">
                            Station differs from authorized branch
                        </span>
                        Authorized: {authorizedStationName}. Logged:{' '}
                        {log.fuel_station}.
                    </span>
                </div>
            )}

            {hasQuantityOrAnomaly && (
                <div className="space-y-1.5">
                    <FuelVarianceBadge
                        variancePercentage={log.variance_percentage ?? null}
                        varianceLitres={log.variance_litres ?? null}
                        displayBurnRate={log.display_burn_rate ?? null}
                        displayBurnRateUnit={log.display_burn_rate_unit ?? null}
                        isAnomaly={Boolean(log.is_anomaly)}
                        headlines={headlines}
                    />
                    {log.is_anomaly && flagDetail && (
                        <p className="mt-1 text-xs font-medium text-danger">
                            {flagDetail}
                        </p>
                    )}
                    {unreviewedAnomaly ? (
                        <div
                            data-testid="anomaly-review-box"
                            className="space-y-1.5 rounded-md border border-danger/35 bg-danger-soft/25 p-2.5 text-xs"
                        >
                            {canReviewAnomaly && onReviewAnomaly ? (
                                anomalyFormOpen ? (
                                    <form
                                        onSubmit={(event) => {
                                            event.preventDefault();
                                            onReviewAnomaly(
                                                log.id,
                                                anomalyNote.trim() || undefined,
                                            );
                                            setAnomalyFormOpen(false);
                                            setAnomalyNote('');
                                        }}
                                        className="space-y-2"
                                    >
                                        <label
                                            htmlFor={anomalyNoteId}
                                            className="block font-semibold text-ink"
                                        >
                                            Anomaly review note (optional)
                                        </label>
                                        <textarea
                                            id={anomalyNoteId}
                                            rows={2}
                                            maxLength={2000}
                                            value={anomalyNote}
                                            onChange={(event) =>
                                                setAnomalyNote(
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Explain why this variance is accepted or resolved…"
                                            className="w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden"
                                        />
                                        <div className="flex flex-wrap gap-2">
                                            <Button
                                                type="submit"
                                                size="sm"
                                                variant="primary"
                                                disabled={busy}
                                            >
                                                {anomalyReviewPending
                                                    ? 'Saving…'
                                                    : 'Confirm review'}
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="secondary"
                                                disabled={busy}
                                                onClick={() => {
                                                    setAnomalyFormOpen(false);
                                                    setAnomalyNote('');
                                                }}
                                            >
                                                Cancel
                                            </Button>
                                        </div>
                                    </form>
                                ) : (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        disabled={busy}
                                        onClick={() => setAnomalyFormOpen(true)}
                                    >
                                        {anomalyReviewPending
                                            ? 'Saving…'
                                            : 'Mark anomaly reviewed'}
                                    </Button>
                                )
                            ) : blockedBySelfReview ? (
                                <p
                                    data-testid="self-anomaly-review-guard"
                                    className="text-warning-strong"
                                >
                                    You requested or logged this fuel, so
                                    another manager with verification rights
                                    must review it (segregation of duties).
                                </p>
                            ) : (
                                <p className="text-warning-strong">
                                    Waiting for the office to review it.
                                </p>
                            )}
                        </div>
                    ) : (
                        log.anomaly_reviewed_at && (
                            <p
                                data-testid="anomaly-reviewed-meta"
                                className="rounded-md border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink-soft"
                            >
                                Anomaly reviewed{' '}
                                {formatWhen(log.anomaly_reviewed_at)}
                                {log.anomaly_reviewed_by
                                    ? ` by ${log.anomaly_reviewed_by.name}`
                                    : ''}
                                {log.anomaly_review_note
                                    ? `: ${log.anomaly_review_note}`
                                    : ''}
                            </p>
                        )
                    )}
                </div>
            )}

            {burnRateText === null && (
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
                        {isPetron ? 'Charge slip attached' : 'Receipt attached'}
                        {log.receipt_number && (
                            <span className="font-mono font-normal text-ink-soft">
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
                        {isPetron ? 'View charge slip' : 'View receipt'}
                    </Button>
                </div>
            )}

            {!log.receipt_url && isBowserNotRequired && (
                <div
                    data-testid="bowser-receipt-not-required"
                    className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle p-2.5 text-xs text-ink-soft"
                >
                    <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-soft"
                        aria-hidden="true"
                    />
                    <div>
                        <p className="font-medium text-ink">
                            On-site bowser — no retail receipt required
                        </p>
                        {log.no_receipt_note && (
                            <p className="mt-0.5 text-ink-soft">
                                “{log.no_receipt_note}”
                            </p>
                        )}
                    </div>
                </div>
            )}

            {!log.receipt_url &&
                !isBowserNotRequired &&
                log.no_receipt_reason && (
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
                            <p className="text-ink-soft">
                                “{log.no_receipt_note}”
                            </p>
                        )}
                        {log.requires_receipt_review ? (
                            canReviewReceipt && onReviewReceipt ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() => onReviewReceipt(log.id)}
                                >
                                    {reviewPending
                                        ? 'Saving…'
                                        : 'Mark exception reviewed'}
                                </Button>
                            ) : blockedBySelfReview ? (
                                <p
                                    data-testid="self-receipt-review-guard"
                                    className="text-warning-strong"
                                >
                                    You requested or logged this fuel, so
                                    another manager with verification rights
                                    must review it (segregation of duties).
                                </p>
                            ) : (
                                <p className="text-warning-strong">
                                    Waiting for the office to review it.
                                </p>
                            )
                        ) : (
                            log.receipt_reviewed_at && (
                                <p className="text-ink-soft">
                                    Reviewed{' '}
                                    {formatWhen(log.receipt_reviewed_at)}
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
                    documentLabel={isPetron ? 'Charge slip' : 'Receipt'}
                    isPdf={isPdf}
                    onClose={closeViewer}
                />
            )}
        </div>
    );
}
