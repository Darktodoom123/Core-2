import { cn } from '@/lib/utils';
import type { DispatchSourceViewModel } from '@/types/workspace';

export function DispatchSourceBadge({
    source,
    detailed = false,
    className,
}: {
    source: DispatchSourceViewModel | null | undefined;
    detailed?: boolean;
    className?: string;
}) {
    const isManual =
        source?.type === 'manual' ||
        source?.provenance_indicator === 'manual_intake' ||
        Boolean(source?.manual_intake);

    if (!source || source.type === 'direct' || isManual) {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-ink-soft',
                    className,
                )}
                title="Direct operational intake"
            >
                <span className="bg-ink-muted h-1.5 w-1.5 rounded-full" />
                <span>
                    {isManual
                        ? 'Manual source · manual_intake'
                        : 'Direct intake'}
                </span>
            </span>
        );
    }

    const isRental = source.type === 'rental_reservation';

    const tone = isRental
        ? 'border-warning/30 bg-warning-soft text-warning-strong'
        : 'border-brand-strong/30 bg-brand-soft text-brand-strong';

    const label = isRental ? 'Rental' : 'Service';

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                tone,
                className,
            )}
        >
            <span>{label}</span>
            {detailed && source.reference ? ` · ${source.reference}` : ''}
        </span>
    );
}
