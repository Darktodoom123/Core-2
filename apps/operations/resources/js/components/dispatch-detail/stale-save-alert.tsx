import { Button } from '@/components/ui';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';

/** After Refresh: who and what somebody else has saved meanwhile. */
export function AlreadySavedNotice({
    names,
    className,
}: {
    names: string[];
    className?: string;
}) {
    return (
        <p
            role="status"
            className={cn('text-sm break-words text-ink', className)}
        >
            <span className="font-semibold">
                Already saved on this dispatch:
            </span>{' '}
            {names.join(', ')}.
        </p>
    );
}

/** The save was refused because the dispatch changed; nothing was saved. */
export function StaleSaveAlert({
    onRefresh,
    className,
}: {
    onRefresh: () => void;
    className?: string;
}) {
    return (
        <div
            role="alert"
            className={cn(
                'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger-strong',
                className,
            )}
        >
            <p className="min-w-0 flex-1 basis-48 font-medium">
                Someone else changed this dispatch. Refresh to see the latest,
                your ticks are kept.
            </p>
            <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onRefresh}
                className="min-h-11"
            >
                Refresh
            </Button>
        </div>
    );
}

/** A date change was refused because the dispatch changed since the form opened. */
export function StaleScheduleAlert({
    start,
    end,
    onLoad,
}: {
    start: string | null;
    end: string | null;
    onLoad: () => void;
}) {
    return (
        <div
            role="alert"
            className="space-y-2 rounded-lg border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger-strong"
        >
            <p className="font-medium">
                Not saved: someone else changed this dispatch while this was
                open.
                {start && ` It is now planned ${formatWorkWindow(start, end)}.`}
            </p>
            <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={onLoad}
                className="min-h-11"
            >
                Start again from the latest times
            </Button>
        </div>
    );
}
