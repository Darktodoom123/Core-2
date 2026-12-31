import { AlertTriangle, Info, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FuelVarianceBadgeProps {
    variancePercentage?: string | number | null;
    varianceLitres?: string | number | null;
    displayBurnRate?: string | number | null;
    displayBurnRateUnit?: string | null;
    isAnomaly?: boolean;
    /** Why a flagged refuel was flagged; these lead instead of the quantity difference. */
    headlines?: string[];
    compact?: boolean;
    className?: string;
}

function parseOptionalNumber(
    value: string | number | null | undefined,
): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }

    const numeric =
        typeof value === 'number' ? value : Number.parseFloat(String(value));

    return Number.isFinite(numeric) ? numeric : null;
}

function formatSignedPercent(value: number): string {
    return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

function formatSignedLitres(value: number): string {
    const absText = Number.isInteger(value)
        ? Math.abs(value).toFixed(0)
        : Math.abs(value).toFixed(1);
    const sign = value > 0 ? '+' : '-';

    return `${sign}${absText} L`;
}

export function FuelVarianceBadge({
    variancePercentage,
    varianceLitres,
    displayBurnRate,
    displayBurnRateUnit,
    isAnomaly = false,
    headlines = [],
    compact = false,
    className,
}: FuelVarianceBadgeProps) {
    const pct = parseOptionalNumber(variancePercentage);
    const litres = parseOptionalNumber(varianceLitres);
    const burnRateText =
        displayBurnRate !== null &&
        displayBurnRate !== undefined &&
        String(displayBurnRate).trim() !== ''
            ? `${String(displayBurnRate).trim()}${displayBurnRateUnit ? ` ${displayBurnRateUnit}` : ''}`
            : null;

    const overQuantityThreshold = pct !== null && pct >= 15.0;
    const hasAnomaly = isAnomaly || overQuantityThreshold;

    if (pct === null && !hasAnomaly && burnRateText === null) {
        return null;
    }

    const quantityLabel =
        pct !== null
            ? `${formatSignedPercent(pct)} vs requested${litres !== null && litres !== 0 ? ` (${formatSignedLitres(litres)})` : ''}`
            : null;

    if (compact) {
        if (hasAnomaly) {
            return (
                <span
                    className={cn(
                        'inline-flex items-center gap-1 rounded-md border border-danger/30 bg-danger-soft px-2 py-0.5 text-[10px] font-semibold text-danger-strong',
                        className,
                    )}
                >
                    <AlertTriangle
                        className="h-2.5 w-2.5 shrink-0"
                        aria-hidden="true"
                    />
                    <span className="tabular-nums">
                        {headlines.length > 0
                            ? headlines.join(' · ')
                            : quantityLabel
                              ? `${formatSignedPercent(pct!)} vs requested · Anomaly`
                              : 'Fuel anomaly'}
                    </span>
                </span>
            );
        }

        if (pct !== null) {
            const Icon = pct < 0 ? TrendingDown : pct > 0 ? TrendingUp : Info;

            return (
                <span
                    className={cn(
                        'inline-flex items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-ink-soft',
                        className,
                    )}
                >
                    <Icon className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">
                        {formatSignedPercent(pct)} vs requested
                    </span>
                </span>
            );
        }

        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-ink-soft',
                    className,
                )}
            >
                <Info className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">Burn rate: {burnRateText}</span>
            </span>
        );
    }

    const NeutralIcon =
        pct !== null && pct < 0
            ? TrendingDown
            : pct !== null && pct > 0
              ? TrendingUp
              : Info;

    return (
        <div
            className={cn(
                'inline-flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
                hasAnomaly
                    ? 'border-danger/40 bg-danger-soft font-semibold text-danger-strong'
                    : 'border-line bg-surface-subtle font-medium text-ink-soft',
                className,
            )}
        >
            {hasAnomaly ? (
                <AlertTriangle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-danger-strong"
                    aria-hidden="true"
                />
            ) : (
                <NeutralIcon
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-soft"
                    aria-hidden="true"
                />
            )}

            <div className="space-y-0.5">
                {hasAnomaly && (
                    <span className="block font-semibold">Fuel anomaly</span>
                )}
                {headlines.length > 0
                    ? headlines.map((headline) => (
                          <span key={headline} className="block tabular-nums">
                              {headline}
                          </span>
                      ))
                    : quantityLabel && (
                          <span className="block tabular-nums">
                              {quantityLabel}
                          </span>
                      )}
                {burnRateText && (
                    <span className="block tabular-nums">
                        Burn rate: {burnRateText}
                    </span>
                )}
            </div>
        </div>
    );
}
