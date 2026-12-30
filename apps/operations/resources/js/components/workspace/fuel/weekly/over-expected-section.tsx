import type {
    WeeklyFuelNotEvaluated,
    WeeklyFuelOverExpected,
    WeeklyFuelOverExpectedLog,
    WeeklyFuelSummary,
} from '@/types/workspace-fuel-weekly';
import { formatLitres, overExpectedText } from '../fuel-helpers';
import { useShortList } from './use-short-list';
import {
    PumpedLine,
    RefuelLink,
    WeeklyFuelSection,
} from './weekly-fuel-section';
import type { OpenFuelRequest } from './weekly-fuel-section';
import {
    NOT_EVALUATED_REASONS,
    otherWarnings,
    overText,
    rateText,
    unitName,
} from './weekly-fuel-text';

const UNITS_SHOWN = 5;
const REFUELS_SHOWN = 5;

function OverRefuel({
    log,
    rateUnit,
    onOpen,
}: {
    log: WeeklyFuelOverExpectedLog;
    rateUnit: string | null;
    onOpen: OpenFuelRequest;
}) {
    return (
        <li className="py-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-ink tabular-nums">
                <RefuelLink
                    id={`fuel-over-${log.log_id}`}
                    requestId={log.fuel_request_id}
                    reference={log.reference}
                    recordedAt={log.recorded_at}
                    onOpen={onOpen}
                />
                <span className="font-semibold">
                    {log.over_litres === null
                        ? overText(log.over_percent)
                        : overExpectedText({
                              litres: log.over_litres,
                              cost: log.over_cost,
                              percent: log.over_percent,
                          })}
                </span>
                <span>{formatLitres(log.quantity_litres)}</span>
                <span>{rateText(log.burn_rate, rateUnit)}</span>
                {log.station && (
                    <span className="min-w-0 break-words text-ink-soft">
                        {log.station}
                    </span>
                )}
            </div>
            <PumpedLine
                pumpedAt={log.pumped_at}
                isProxyRecorded={log.is_proxy_recorded}
            />
            {otherWarnings(log.reason).map((warning) => (
                <p key={warning} className="text-xs break-words text-ink-soft">
                    {warning}
                </p>
            ))}
        </li>
    );
}

function OverUnit({
    unit,
    onOpen,
}: {
    unit: WeeklyFuelOverExpected;
    onOpen: OpenFuelRequest;
}) {
    const refuels = useShortList(unit.logs, REFUELS_SHOWN, 'refuels');
    const name = unitName(unit.asset_code, unit.asset_name);

    return (
        <li className="space-y-1.5 py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <h4 className="min-w-0 text-sm font-semibold break-words text-ink">
                    {unit.asset_code}
                    {name && (
                        <span className="font-normal text-ink-soft">
                            {' '}
                            {name}
                        </span>
                    )}
                </h4>
                <p className="text-sm font-semibold text-ink tabular-nums">
                    {unit.over_percent === 0
                        ? 'As expected on average'
                        : `${overText(unit.over_percent)} expected on average`}
                </p>
            </div>
            {unit.over_litres !== null && (
                <p className="text-sm font-semibold text-ink tabular-nums">
                    {overExpectedText({
                        litres: unit.over_litres,
                        cost: unit.over_cost,
                    })}
                </p>
            )}
            <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-ink tabular-nums">
                <span>{`Actual ${rateText(unit.average_burn_rate, unit.burn_rate_unit)}`}</span>
                <span>{`Expected ${rateText(unit.baseline_burn_rate, unit.burn_rate_unit)}`}</span>
                <span className="font-semibold">
                    {`Highest refuel: ${overText(unit.highest_over_percent)}`}
                </span>
                <span className="text-ink-soft">
                    {`${formatLitres(unit.litres)} in the week`}
                </span>
            </p>
            <ul
                aria-label={`Refuels of ${unit.asset_code} over the expected rate`}
                className="divide-y divide-line border-l-2 border-line pl-3"
            >
                {refuels.visible.map((log) => (
                    <OverRefuel
                        key={log.log_id}
                        log={log}
                        rateUnit={unit.burn_rate_unit}
                        onOpen={onOpen}
                    />
                ))}
            </ul>
            {refuels.toggle}
        </li>
    );
}

function NotEvaluated({ units }: { units: WeeklyFuelNotEvaluated[] }) {
    const list = useShortList(units, UNITS_SHOWN, 'units');

    return (
        <div data-testid="fuel-not-evaluated" className="space-y-1">
            <h4 className="text-xs font-semibold text-ink">
                {`Not evaluated (${units.length})`}
            </h4>
            <ul className="space-y-0.5 text-xs text-ink-soft">
                {list.visible.map((unit) => (
                    <li key={unit.asset_id} className="break-words">
                        <span className="font-semibold text-ink">
                            {unit.asset_code}
                        </span>
                        {`: ${NOT_EVALUATED_REASONS[unit.reason]}`}
                    </li>
                ))}
            </ul>
            {list.toggle}
        </div>
    );
}

/** Which units burned more than expected, how much, and on which refuel. */
export function OverExpectedSection({
    data,
    onOpen,
}: {
    data: WeeklyFuelSummary;
    onOpen: OpenFuelRequest;
}) {
    const units = useShortList(data.over_expected, UNITS_SHOWN, 'units');
    const hasDistanceRate = data.over_expected.some(
        (unit) => unit.burn_rate_unit?.toLowerCase() === 'km/l',
    );
    const anyEvaluated = data.by_asset.some(
        (unit) => unit.over_percent !== null,
    );

    return (
        <WeeklyFuelSection
            title="Over expected"
            note={
                data.over_expected.length > 0
                    ? `Units with a refuel 15% or more over their expected rate, worst first.${hasDistanceRate ? ' Fewer km per litre means more fuel used.' : ''}`
                    : undefined
            }
        >
            {data.over_expected.length > 0 ? (
                <>
                    <ol className="divide-y divide-line">
                        {units.visible.map((unit) => (
                            <OverUnit
                                key={unit.asset_id}
                                unit={unit}
                                onOpen={onOpen}
                            />
                        ))}
                    </ol>
                    {units.toggle}
                </>
            ) : (
                <p className="text-sm text-ink">
                    {anyEvaluated
                        ? 'No unit used 15% or more over its expected rate in this week.'
                        : 'No unit could be checked this week.'}
                </p>
            )}
            {data.not_evaluated.length > 0 && (
                <NotEvaluated units={data.not_evaluated} />
            )}
        </WeeklyFuelSection>
    );
}
