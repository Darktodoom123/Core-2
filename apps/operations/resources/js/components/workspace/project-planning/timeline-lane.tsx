import { cn } from '@/lib/utils';
import { shortDate } from './shared';

export function TimelineLane({
    start,
    end,
    ticks,
    from,
    to,
    label,
    maintenance = false,
    resource = false,
    today = null,
}: {
    today?: number | null;
    start: number;
    end: number;
    ticks: number[];
    from: string;
    to: string;
    label: string;
    maintenance?: boolean;
    resource?: boolean;
}) {
    const left = Math.max(
        0,
        ((new Date(from).getTime() - start) / (end - start)) * 100,
    );
    const right = Math.max(
        0,
        ((end - new Date(to).getTime()) / (end - start)) * 100,
    );

    return (
        <span className="relative block border-l border-line">
            {ticks.slice(1, -1).map((tick) => (
                <span
                    key={tick}
                    aria-hidden="true"
                    className="absolute inset-y-0 border-l border-line"
                    style={{
                        left: `${((tick - start) / (end - start)) * 100}%`,
                    }}
                />
            ))}
            <span className="sr-only">
                {`, ${shortDate(from)} to ${shortDate(to)}`}
            </span>
            {today !== null && (
                <span
                    aria-hidden="true"
                    className="absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-brand-strong"
                    style={{ left: `${today}%` }}
                />
            )}
            {left + right < 100 && (
                <span
                    aria-hidden="true"
                    title={`${label}: ${shortDate(from)} – ${shortDate(to)}`}
                    className={cn(
                        'absolute inset-y-2 block min-w-1 overflow-hidden rounded-sm px-2 text-xs leading-6',
                        maintenance
                            ? 'bg-warning-soft bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(0_0_0/0.08)_6px_12px)] text-warning-strong ring-1 ring-warning/50'
                            : resource
                              ? 'bg-info-soft text-info ring-1 ring-info/25'
                              : 'bg-brand text-brand-contrast',
                    )}
                    style={{ left: `${left}%`, right: `${right}%` }}
                >
                    {label}
                </span>
            )}
        </span>
    );
}
