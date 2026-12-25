import { AlertTriangle, ChevronRight } from 'lucide-react';
import { humanize } from '@/lib/formatters';
import { FuelLogRecord } from '../fuel-log-record';
import { Fact } from './fuel-request-fact';
import type { FuelRequestDetailState } from './use-fuel-request-detail';

export function FuelRequestRelated({
    state,
}: {
    state: FuelRequestDetailState;
}) {
    const {
        request,
        capabilities,
        onReviewReceipt,
        onReviewAnomaly,
        pendingActionId,
        userId,
        asset,
        logs,
        busy,
        isRequester,
    } = state;

    return (
        <>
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
                    {logs.map((log) => {
                        const blockedBySelfReview = Boolean(
                            capabilities.verify_fuel &&
                            (isRequester ||
                                (userId !== null &&
                                    log.recorded_by?.id === userId)),
                        );
                        const canReviewLog =
                            capabilities.verify_fuel && !blockedBySelfReview;

                        return (
                            <FuelLogRecord
                                key={log.id}
                                log={log}
                                reference={request.reference}
                                fuelSource={request.fuel_source}
                                poNumber={request.po_number}
                                externalPoNumber={request.external_po_number}
                                authorizedStationName={
                                    request.authorized_station_name
                                }
                                authorizedLitres={request.quantity_litres}
                                canReviewReceipt={canReviewLog}
                                canReviewAnomaly={canReviewLog}
                                blockedBySelfReview={blockedBySelfReview}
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
        </>
    );
}
