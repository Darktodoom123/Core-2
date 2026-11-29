import { Badge } from '@/components/ui/badge';
import {
    formatUsageMinutes,
    formatUtilizationPercent,
    NO_SCHEDULED_TIME_LABEL,
} from '@/components/workspace/fleet/asset-utilization';
import { cn } from '@/lib/utils';

export interface UtilizationMeterProps {
    percent: number | null;
    utilizedMinutes: number;
    scheduledMinutes: number;
    capped?: boolean;
    periodLabel?: string;
    caption?: string;
    cappedExplanation?: string;
    emptyExplanation?: string;
    label?: string;
    compact?: boolean;
    className?: string;
}

/**
 * Shared accessible weekly asset utilization readout and non-gold meter (X10).
 */
export function UtilizationMeter({
    percent,
    utilizedMinutes,
    scheduledMinutes,
    capped = false,
    periodLabel,
    caption = 'in-use minutes of scheduled minutes, this week Mon–Sun Manila',
    cappedExplanation,
    emptyExplanation,
    label = 'Weekly asset utilization',
    compact = false,
    className,
}: UtilizationMeterProps) {
    const hasSchedule = percent !== null && Number.isFinite(percent);
    const clampedPercent = hasSchedule
        ? Math.min(Math.max(percent, 0), 100)
        : 0;
    const formattedPercent = hasSchedule
        ? formatUtilizationPercent(percent)
        : NO_SCHEDULED_TIME_LABEL;
    const valueText =
        hasSchedule && capped
            ? `${formattedPercent} (Capped at 100%)`
            : formattedPercent;

    return (
        <div className={cn('space-y-2', className)}>
            <div className="flex flex-wrap items-center gap-2">
                <p
                    className={cn(
                        'font-semibold text-ink tabular-nums',
                        compact ? 'text-lg' : 'text-2xl',
                    )}
                >
                    {formattedPercent}
                </p>
                {hasSchedule && capped && (
                    <Badge variant="info" size="sm">
                        Capped at 100%
                    </Badge>
                )}
            </div>

            {hasSchedule && (
                <div
                    role="meter"
                    aria-label={label}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={clampedPercent}
                    aria-valuetext={valueText}
                    className="h-2 overflow-hidden rounded-full border border-line bg-surface-subtle"
                >
                    <div
                        className="h-full rounded-full bg-info transition-[width] duration-200 motion-reduce:transition-none"
                        style={{ width: `${clampedPercent}%` }}
                    />
                </div>
            )}

            <p className="text-xs leading-5 text-ink-soft">
                {`${formatUsageMinutes(utilizedMinutes)} in use of ${formatUsageMinutes(scheduledMinutes)} assigned${periodLabel ? ` · ${periodLabel}` : ''}`}
            </p>

            {caption && (
                <p className="text-xs leading-5 text-ink-soft">{caption}</p>
            )}

            {capped && cappedExplanation && (
                <p className="text-xs leading-5 text-ink-soft">
                    {cappedExplanation}
                </p>
            )}

            {!hasSchedule && emptyExplanation && (
                <p className="text-xs leading-5 text-ink-soft">
                    {emptyExplanation}
                </p>
            )}
        </div>
    );
}
