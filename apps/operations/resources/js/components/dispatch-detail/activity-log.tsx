import { ChevronDown } from 'lucide-react';
import { formatDateTime } from '@/lib/formatters';
import type { DispatchActivityEntry } from '@/types/workspace';

/** What was recorded on this job, newest first; nothing at all while it is empty. */
export function ActivityLog({
    activity,
}: {
    activity: DispatchActivityEntry[];
}) {
    if (activity.length === 0) {
        return null;
    }

    return (
        <details
            id="execution-activity"
            className="group scroll-mt-24 rounded-xl border border-line bg-surface"
        >
            <summary className="flex min-h-row cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 sm:px-5 [&::-webkit-details-marker]:hidden">
                Activity log ({activity.length})
                <ChevronDown
                    className="size-4 text-ink-soft transition-transform group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                />
            </summary>
            <ol
                className="divide-y divide-line border-t border-line"
                aria-label="Activity log"
            >
                {activity.map((item) => (
                    <li key={item.id} className="px-4 py-3 sm:px-5">
                        <p className="text-sm font-medium break-words text-ink">
                            {item.title}
                        </p>
                        {item.detail && (
                            <p className="mt-0.5 text-sm leading-6 break-words text-ink-soft">
                                {item.detail}
                            </p>
                        )}
                        <p className="mt-1 text-xs text-ink-soft">
                            {formatDateTime(item.recorded_at, 'Not recorded')}
                        </p>
                    </li>
                ))}
            </ol>
        </details>
    );
}
