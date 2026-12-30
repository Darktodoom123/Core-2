import {
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatCurrency } from '@/lib/formatters';
import type { WeeklyFuelUnit } from '@/types/workspace-fuel-weekly';
import { formatLitres, overExpectedText } from '../fuel-helpers';
import { WeeklyFuelSection } from './weekly-fuel-section';
import { overText, rateText, unitName } from './weekly-fuel-text';

const HEADINGS = [
    'Unit',
    'Litres',
    'Cost',
    'Actual rate',
    'Expected rate',
    'Against expected',
] as const;

function UnitRow({ unit }: { unit: WeeklyFuelUnit }) {
    const linked = unit.asset_id !== null;
    const name = linked ? unitName(unit.asset_code, unit.asset_name) : null;

    return (
        <TableRow hoverable={false}>
            <TableCell label="Unit">
                <span className="min-w-0">
                    <span className="block font-semibold">
                        {linked ? unit.asset_code : 'No unit linked'}
                    </span>
                    {name && (
                        <span className="block text-xs break-words text-ink-soft">
                            {name}
                        </span>
                    )}
                </span>
            </TableCell>
            <TableCell
                label="Litres"
                className="whitespace-nowrap tabular-nums"
            >
                {formatLitres(unit.total_litres)}
            </TableCell>
            <TableCell label="Cost" className="whitespace-nowrap tabular-nums">
                {unit.total_cost > 0
                    ? formatCurrency(unit.total_cost)
                    : 'No price yet'}
            </TableCell>
            <TableCell
                label="Actual rate"
                className="whitespace-nowrap tabular-nums"
            >
                {rateText(unit.average_burn_rate, unit.burn_rate_unit)}
            </TableCell>
            <TableCell
                label="Expected rate"
                className="whitespace-nowrap tabular-nums"
            >
                {rateText(unit.baseline_burn_rate, unit.burn_rate_unit)}
            </TableCell>
            <TableCell label="Against expected" className="tabular-nums">
                <span className="min-w-0">
                    <span className="block">
                        {unit.over_percent === null
                            ? 'Not evaluated'
                            : overText(unit.over_percent)}
                        {unit.anomaly_count > 0 &&
                            ` · ${unit.anomaly_count} flagged`}
                    </span>
                    {unit.over_litres !== null && (
                        <span className="block text-xs text-ink-soft">
                            {overExpectedText({
                                litres: unit.over_litres,
                                cost: unit.over_cost,
                            })}
                        </span>
                    )}
                </span>
            </TableCell>
        </TableRow>
    );
}

/** Litres, cost and rate of every unit that refuelled in the week. */
export function FuelByUnitSection({ units }: { units: WeeklyFuelUnit[] }) {
    return (
        <WeeklyFuelSection title="Fuel by unit">
            <Table density="compact" stack>
                <TableCaption className="sr-only">
                    Litres, cost and fuel rate by unit
                </TableCaption>
                <TableHeader>
                    <TableRow hoverable={false}>
                        {HEADINGS.map((heading) => (
                            <TableHead key={heading} scope="col">
                                {heading}
                            </TableHead>
                        ))}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {units.map((unit) => (
                        <UnitRow key={unit.asset_id ?? 'none'} unit={unit} />
                    ))}
                </TableBody>
            </Table>
        </WeeklyFuelSection>
    );
}
