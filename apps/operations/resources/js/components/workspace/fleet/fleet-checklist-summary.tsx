import {
    checklistEntries,
    notOkItems,
} from '@/components/workspace/fleet/fleet-checklist';
import { cn } from '@/lib/utils';
import type { InspectionViewModel } from '@/types/workspace';

/** What a recorded inspection says was checked, whichever app recorded it. */
export function FleetChecklistSummary({
    inspection,
}: {
    inspection: Pick<InspectionViewModel, 'checklist' | 'result'>;
}) {
    const entries = checklistEntries(inspection.checklist);

    if (entries.length === 0) {
        return (
            <p className="mt-1.5 text-xs text-ink-soft">
                Checklist: Not recorded
            </p>
        );
    }

    const ticked = entries.filter(({ value }) => value === true);
    const notTicked = entries.filter(({ value }) => value === false);
    const statuses = entries.filter(({ value }) => typeof value === 'string');
    const isPassedWithGaps =
        inspection.result === 'passed' &&
        notOkItems(inspection.checklist).length > 0;

    return (
        <div className="mt-1.5 space-y-0.5 text-xs leading-5 break-words text-ink-soft">
            {isPassedWithGaps && (
                <p className="font-semibold text-warning-strong">
                    Saved as Passed with items not ticked.
                </p>
            )}
            {notTicked.length > 0 && (
                <p
                    className={cn(
                        isPassedWithGaps && 'font-medium text-warning-strong',
                    )}
                >
                    Not ticked: {notTicked.map(({ label }) => label).join(', ')}
                </p>
            )}
            {statuses.length > 0 && (
                <p>
                    Checklist:{' '}
                    {statuses
                        .map(({ label, value }) => `${label}: ${value}`)
                        .join(', ')}
                </p>
            )}
            {ticked.length > 0 && (
                <p>Ticked: {ticked.map(({ label }) => label).join(', ')}</p>
            )}
        </div>
    );
}
