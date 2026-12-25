import { cn } from '@/lib/utils';
import { FieldErrorAlert } from '../fuel-dialog-fields';
import {
    validateOptionalCost,
    validateOptionalMeter,
} from './proxy-fuel-log-validation';
import type { ProxyFuelLogFormState } from './use-proxy-fuel-log-form';

export function ProxyLogMeterCostFields({
    state,
}: {
    state: ProxyFuelLogFormState;
}) {
    const {
        request,
        isPetronPartner,
        meterType,
        isHourMeter,
        meterValue,
        setMeterValue,
        totalCost,
        setTotalCost,
        dirtyFields,
        setDirtyFields,
        submitted,
        setMeterError,
        setTotalCostError,
        meterRef,
        totalCostRef,
        meterId,
        meterHintId,
        meterErrorId,
        totalCostId,
        totalCostHintId,
        totalCostErrorId,
        dismissServerError,
        effectiveMeterError,
        effectiveTotalCostError,
    } = state;

    return (
        <>
            {meterType && (
                <div className="space-y-1.5">
                    <label
                        htmlFor={meterId}
                        className="block text-xs font-medium text-ink"
                    >
                        {isHourMeter ? 'Engine hours' : 'Odometer (km)'}
                    </label>
                    <p id={meterHintId} className="text-xs text-ink-soft">
                        {request.asset?.meter_value
                            ? `Last recorded: ${Number(request.asset.meter_value).toLocaleString()} ${isHourMeter ? 'hrs' : 'km'}.`
                            : isHourMeter
                              ? 'Optional engine hour reading at refuel.'
                              : 'Optional odometer reading at refuel.'}
                    </p>
                    <input
                        ref={meterRef}
                        id={meterId}
                        name={isHourMeter ? 'hour_meter' : 'odometer_km'}
                        type="text"
                        inputMode={isHourMeter ? 'decimal' : 'numeric'}
                        value={meterValue}
                        onChange={(event) => {
                            const next = event.target.value;
                            setMeterValue(next);
                            setDirtyFields((prev) => ({
                                ...prev,
                                meter: true,
                            }));
                            dismissServerError('hour_meter', 'odometer_km');

                            if (
                                validateOptionalMeter(next, isHourMeter) ===
                                null
                            ) {
                                setMeterError(null);
                            }
                        }}
                        onBlur={() => {
                            if (dirtyFields.meter || submitted) {
                                setMeterError(
                                    validateOptionalMeter(
                                        meterValue,
                                        isHourMeter,
                                    ),
                                );
                            }
                        }}
                        aria-invalid={effectiveMeterError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveMeterError
                                ? `${meterHintId} ${meterErrorId}`
                                : meterHintId
                        }
                        className={cn(
                            'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                            effectiveMeterError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveMeterError && (
                        <FieldErrorAlert
                            id={meterErrorId}
                            message={effectiveMeterError}
                        />
                    )}
                </div>
            )}
            <div className="space-y-1.5">
                <label
                    htmlFor={totalCostId}
                    className="block text-xs font-medium text-ink"
                >
                    Total cost (PHP)
                </label>
                <p id={totalCostHintId} className="text-xs text-ink-soft">
                    {isPetronPartner
                        ? 'Optional — leave blank if the Petron charge slip shows litres only.'
                        : 'Optional total amount from the official receipt or invoice.'}
                </p>
                <input
                    ref={totalCostRef}
                    id={totalCostId}
                    name="total_cost"
                    type="text"
                    inputMode="decimal"
                    value={totalCost}
                    onChange={(event) => {
                        const next = event.target.value;
                        setTotalCost(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            totalCost: true,
                        }));
                        dismissServerError('total_cost');

                        if (validateOptionalCost(next) === null) {
                            setTotalCostError(null);
                        }
                    }}
                    onBlur={() => {
                        if (dirtyFields.totalCost || submitted) {
                            setTotalCostError(validateOptionalCost(totalCost));
                        }
                    }}
                    aria-invalid={effectiveTotalCostError ? 'true' : 'false'}
                    aria-describedby={
                        effectiveTotalCostError
                            ? `${totalCostHintId} ${totalCostErrorId}`
                            : totalCostHintId
                    }
                    className={cn(
                        'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                        effectiveTotalCostError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveTotalCostError && (
                    <FieldErrorAlert
                        id={totalCostErrorId}
                        message={effectiveTotalCostError}
                    />
                )}
            </div>
        </>
    );
}
