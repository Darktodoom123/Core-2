import { cn } from '@/lib/utils';
import { FieldErrorAlert } from '../fuel-dialog-fields';
import { validateOptionalDispensedAt } from './proxy-fuel-log-validation';
import type { ProxyFuelLogFormState } from './use-proxy-fuel-log-form';

export function ProxyLogStationTimeFields({
    state,
}: {
    state: ProxyFuelLogFormState;
}) {
    const {
        isPetronPartner,
        fuelStation,
        setFuelStation,
        dispensedAt,
        setDispensedAt,
        receiptNumber,
        setReceiptNumber,
        dirtyFields,
        setDirtyFields,
        submitted,
        setDispensedAtError,
        fuelStationRef,
        dispensedAtRef,
        receiptNumberRef,
        stationId,
        stationHintId,
        stationErrorId,
        dispensedAtId,
        dispensedAtHintId,
        dispensedAtErrorId,
        receiptNumberId,
        receiptNumberHintId,
        receiptNumberErrorId,
        dismissServerError,
        effectiveFuelStationError,
        effectiveDispensedAtError,
        effectiveReceiptNumberError,
    } = state;

    return (
        <>
            <div className="space-y-1.5">
                <label
                    htmlFor={stationId}
                    className="block text-xs font-medium text-ink"
                >
                    Fuel station
                </label>
                <p id={stationHintId} className="text-xs text-ink-soft">
                    Pre-filled from the authorized station; update if dispensed
                    elsewhere.
                </p>
                <input
                    ref={fuelStationRef}
                    id={stationId}
                    name="fuel_station"
                    type="text"
                    maxLength={255}
                    value={fuelStation}
                    onChange={(event) => {
                        setFuelStation(event.target.value);
                        dismissServerError('fuel_station');
                    }}
                    aria-invalid={effectiveFuelStationError ? 'true' : 'false'}
                    aria-describedby={
                        effectiveFuelStationError
                            ? `${stationHintId} ${stationErrorId}`
                            : stationHintId
                    }
                    className={cn(
                        'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                        effectiveFuelStationError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveFuelStationError && (
                    <FieldErrorAlert
                        id={stationErrorId}
                        message={effectiveFuelStationError}
                    />
                )}
            </div>
            <div className="space-y-1.5">
                <label
                    htmlFor={dispensedAtId}
                    className="block text-xs font-medium text-ink"
                >
                    Dispensed at
                </label>
                <p id={dispensedAtHintId} className="text-xs text-ink-soft">
                    {isPetronPartner
                        ? 'Optional pump time if different from now — used to check Petron PO expiry.'
                        : 'Optional actual pump time if recording later.'}
                </p>
                <input
                    ref={dispensedAtRef}
                    id={dispensedAtId}
                    name="dispensed_at"
                    type="datetime-local"
                    value={dispensedAt}
                    onChange={(event) => {
                        const next = event.target.value;
                        setDispensedAt(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            dispensedAt: true,
                        }));
                        dismissServerError('dispensed_at');

                        if (validateOptionalDispensedAt(next) === null) {
                            setDispensedAtError(null);
                        }
                    }}
                    onBlur={() => {
                        if (dirtyFields.dispensedAt || submitted) {
                            setDispensedAtError(
                                validateOptionalDispensedAt(dispensedAt),
                            );
                        }
                    }}
                    aria-invalid={effectiveDispensedAtError ? 'true' : 'false'}
                    aria-describedby={
                        effectiveDispensedAtError
                            ? `${dispensedAtHintId} ${dispensedAtErrorId}`
                            : dispensedAtHintId
                    }
                    className={cn(
                        'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                        effectiveDispensedAtError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveDispensedAtError && (
                    <FieldErrorAlert
                        id={dispensedAtErrorId}
                        message={effectiveDispensedAtError}
                    />
                )}
            </div>
            <div className="space-y-1.5">
                <label
                    htmlFor={receiptNumberId}
                    className="block text-xs font-medium text-ink"
                >
                    Charge slip / Receipt #
                </label>
                <p id={receiptNumberHintId} className="text-xs text-ink-soft">
                    Optional charge slip, official receipt, or bowser log
                    reference.
                </p>
                <input
                    ref={receiptNumberRef}
                    id={receiptNumberId}
                    name="receipt_number"
                    type="text"
                    maxLength={64}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={receiptNumber}
                    onChange={(event) => {
                        setReceiptNumber(event.target.value);
                        dismissServerError('receipt_number');
                    }}
                    aria-invalid={
                        effectiveReceiptNumberError ? 'true' : 'false'
                    }
                    aria-describedby={
                        effectiveReceiptNumberError
                            ? `${receiptNumberHintId} ${receiptNumberErrorId}`
                            : receiptNumberHintId
                    }
                    className={cn(
                        'min-h-11 w-full rounded-md border bg-surface px-3 py-2 font-mono text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                        effectiveReceiptNumberError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveReceiptNumberError && (
                    <FieldErrorAlert
                        id={receiptNumberErrorId}
                        message={effectiveReceiptNumberError}
                    />
                )}
            </div>
        </>
    );
}
