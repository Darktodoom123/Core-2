import { cn } from '@/lib/utils';
import type { FuelNoReceiptReasonValue } from '@/types/workspace';
import { FieldErrorAlert } from '../fuel-dialog-fields';
import { NO_RECEIPT_REASON_OPTIONS } from '../fuel-dialog-shared';
import type { ProxyFuelLogFormState } from './use-proxy-fuel-log-form';

export function ProxyLogEvidenceFieldset({
    state,
}: {
    state: ProxyFuelLogFormState;
}) {
    const {
        isAuthorizedBowser,
        receiptFile,
        setReceiptFile,
        noReceiptReason,
        setNoReceiptReason,
        noReceiptNote,
        setNoReceiptNote,
        dirtyFields,
        setDirtyFields,
        submitted,
        setEvidenceError,
        setNoReceiptNoteError,
        receiptInputRef,
        noReceiptReasonRef,
        noReceiptNoteRef,
        receiptFileId,
        receiptFileHintId,
        receiptFileErrorId,
        noReceiptReasonId,
        noReceiptReasonHintId,
        noReceiptReasonErrorId,
        noReceiptNoteId,
        noReceiptNoteHintId,
        noReceiptNoteErrorId,
        dismissServerError,
        effectiveReceiptError,
        effectiveEvidenceError,
        effectiveNoReceiptNoteError,
    } = state;

    return (
        <fieldset className="space-y-3 rounded-lg border border-line bg-surface-subtle/30 p-3">
            <legend className="px-1 text-xs font-semibold text-ink">
                Receipt evidence
            </legend>

            {isAuthorizedBowser && !receiptFile && (
                <p
                    data-testid="proxy-bowser-receipt-cue"
                    className="rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-ink-soft"
                >
                    Authorized on-site bowser — retail receipt not required.
                </p>
            )}

            <div className="space-y-1.5">
                <label
                    htmlFor={receiptFileId}
                    className="block text-xs font-medium text-ink"
                >
                    Receipt / charge slip file
                </label>
                <p id={receiptFileHintId} className="text-xs text-ink-soft">
                    Attach a photo or PDF (JPEG, PNG, WebP, PDF · max 15 MB), or
                    choose a no-receipt reason below.
                </p>
                <input
                    ref={receiptInputRef}
                    id={receiptFileId}
                    name="receipt"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        setReceiptFile(file);
                        dismissServerError('receipt');

                        if (file) {
                            setEvidenceError(null);
                            setNoReceiptNoteError(null);
                            dismissServerError(
                                'no_receipt_reason',
                                'no_receipt_note',
                            );
                        } else if (
                            isAuthorizedBowser &&
                            noReceiptReason === ''
                        ) {
                            setNoReceiptReason('on_site_bowser');
                        }
                    }}
                    aria-invalid={effectiveReceiptError ? 'true' : 'false'}
                    aria-describedby={
                        effectiveReceiptError
                            ? `${receiptFileHintId} ${receiptFileErrorId}`
                            : receiptFileHintId
                    }
                    className={cn(
                        'block min-h-11 w-full rounded-md border bg-surface px-2.5 py-2 text-xs text-ink file:mr-3 file:rounded file:border-0 file:bg-surface-subtle file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                        effectiveReceiptError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveReceiptError && (
                    <FieldErrorAlert
                        id={receiptFileErrorId}
                        message={effectiveReceiptError}
                    />
                )}
                {receiptFile && (
                    <div className="flex items-center justify-between gap-2 text-xs text-ink-soft">
                        <span className="truncate font-medium text-ink">
                            {receiptFile.name}
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                setReceiptFile(null);
                                dismissServerError('receipt');

                                if (receiptInputRef.current) {
                                    receiptInputRef.current.value = '';
                                }

                                if (
                                    isAuthorizedBowser &&
                                    noReceiptReason === ''
                                ) {
                                    setNoReceiptReason('on_site_bowser');
                                }
                            }}
                            className="inline-flex min-h-8 items-center rounded px-2 text-xs font-medium text-ink-soft hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                            Remove file
                        </button>
                    </div>
                )}
            </div>

            {!receiptFile && (
                <div className="space-y-1.5">
                    <label
                        htmlFor={noReceiptReasonId}
                        className="block text-xs font-medium text-ink"
                    >
                        No receipt reason
                    </label>
                    <p
                        id={noReceiptReasonHintId}
                        className="text-xs text-ink-soft"
                    >
                        {isAuthorizedBowser
                            ? 'Pre-selected for on-site bowser; change if another reason applies.'
                            : 'Required when logging without a receipt file.'}
                    </p>
                    <select
                        ref={noReceiptReasonRef}
                        id={noReceiptReasonId}
                        name="no_receipt_reason"
                        value={noReceiptReason}
                        onChange={(event) => {
                            const next = event.target.value as
                                FuelNoReceiptReasonValue | '';
                            setNoReceiptReason(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                noReceiptReason: true,
                            }));
                            dismissServerError('no_receipt_reason');

                            if (next !== '') {
                                setEvidenceError(null);
                            }

                            if (next !== 'other') {
                                setNoReceiptNoteError(null);
                                dismissServerError('no_receipt_note');
                            }
                        }}
                        onBlur={() => {
                            if (
                                (dirtyFields.noReceiptReason || submitted) &&
                                noReceiptReason === ''
                            ) {
                                setEvidenceError(
                                    'Attach a receipt file, or choose why there is no receipt.',
                                );
                            }
                        }}
                        aria-invalid={effectiveEvidenceError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveEvidenceError
                                ? `${noReceiptReasonHintId} ${noReceiptReasonErrorId}`
                                : noReceiptReasonHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveEvidenceError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    >
                        <option value="">Select a reason…</option>
                        {NO_RECEIPT_REASON_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    {effectiveEvidenceError && (
                        <FieldErrorAlert
                            id={noReceiptReasonErrorId}
                            message={effectiveEvidenceError}
                        />
                    )}
                </div>
            )}

            {!receiptFile && noReceiptReason === 'other' && (
                <div className="space-y-1.5">
                    <label
                        htmlFor={noReceiptNoteId}
                        className="block text-xs font-medium text-ink"
                    >
                        Explain why there is no receipt{' '}
                        <span aria-hidden="true" className="text-danger">
                            *
                        </span>
                    </label>
                    <p
                        id={noReceiptNoteHintId}
                        className="text-xs text-ink-soft"
                    >
                        Required when selecting Other as the no-receipt reason.
                    </p>
                    <textarea
                        ref={noReceiptNoteRef}
                        id={noReceiptNoteId}
                        name="no_receipt_note"
                        required
                        rows={2}
                        maxLength={2000}
                        value={noReceiptNote}
                        onChange={(event) => {
                            const next = event.target.value;
                            setNoReceiptNote(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                noReceiptNote: true,
                            }));
                            dismissServerError('no_receipt_note');

                            if (next.trim() !== '') {
                                setNoReceiptNoteError(null);
                            }
                        }}
                        onBlur={() => {
                            if (
                                (dirtyFields.noReceiptNote || submitted) &&
                                noReceiptNote.trim() === ''
                            ) {
                                setNoReceiptNoteError(
                                    'Explain why there is no receipt.',
                                );
                            }
                        }}
                        aria-invalid={
                            effectiveNoReceiptNoteError ? 'true' : 'false'
                        }
                        aria-describedby={
                            effectiveNoReceiptNoteError
                                ? `${noReceiptNoteHintId} ${noReceiptNoteErrorId}`
                                : noReceiptNoteHintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveNoReceiptNoteError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveNoReceiptNoteError && (
                        <FieldErrorAlert
                            id={noReceiptNoteErrorId}
                            message={effectiveNoReceiptNoteError}
                        />
                    )}
                </div>
            )}
        </fieldset>
    );
}
