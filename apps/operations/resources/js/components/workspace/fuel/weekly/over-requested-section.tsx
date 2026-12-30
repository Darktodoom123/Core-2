import type { WeeklyFuelFlaggedQuantity } from '@/types/workspace-fuel-weekly';
import { formatLitres } from '../fuel-helpers';
import { useShortList } from './use-short-list';
import {
    PumpedLine,
    RefuelLink,
    WeeklyFuelSection,
} from './weekly-fuel-section';
import type { OpenFuelRequest } from './weekly-fuel-section';
import { overText, signedLitres } from './weekly-fuel-text';

const REFUELS_SHOWN = 5;

/** Refuels that went 15% or more over the requested litres (BR-FUL-032). */
export function OverRequestedSection({
    refuels,
    onOpen,
}: {
    refuels: WeeklyFuelFlaggedQuantity[];
    onOpen: OpenFuelRequest;
}) {
    const list = useShortList(refuels, REFUELS_SHOWN, 'refuels');

    if (refuels.length === 0) {
        return null;
    }

    return (
        <WeeklyFuelSection
            title="More than requested"
            note="Refuels 15% or more over the litres on the request, largest first."
        >
            <ul className="divide-y divide-line">
                {list.visible.map((refuel) => (
                    <li
                        key={refuel.log_id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-0.5 py-1.5 text-sm text-ink tabular-nums"
                    >
                        <span className="font-semibold">
                            {refuel.asset_code ?? 'No unit linked'}
                        </span>
                        <span>
                            {`Requested ${formatLitres(refuel.requested_litres)}, received ${formatLitres(refuel.quantity_litres)}`}
                        </span>
                        <span className="font-semibold">
                            {refuel.variance_litres === null
                                ? overText(refuel.variance_percentage)
                                : `${signedLitres(refuel.variance_litres)} (${overText(refuel.variance_percentage)})`}
                        </span>
                        <RefuelLink
                            id={`fuel-quantity-${refuel.log_id}`}
                            requestId={refuel.fuel_request_id}
                            reference={refuel.reference}
                            recordedAt={refuel.recorded_at}
                            onOpen={onOpen}
                        />
                        {refuel.station && (
                            <span className="min-w-0 break-words text-ink-soft">
                                {refuel.station}
                            </span>
                        )}
                        <PumpedLine
                            pumpedAt={refuel.pumped_at}
                            isProxyRecorded={refuel.is_proxy_recorded}
                        />
                    </li>
                ))}
            </ul>
            {list.toggle}
        </WeeklyFuelSection>
    );
}
