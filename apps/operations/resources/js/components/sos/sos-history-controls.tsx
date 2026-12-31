import { CircleAlert } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui';
import { reportSelectClass } from '@/components/workspace/reports/report-parts';
import { REVERSED_DAYS_MESSAGE } from '@/lib/export-copy';
import type { SosHistory, SosHistoryFailure } from './use-sos-history';

/** The first and last Manila day on which SOS was received. */
export function SosHistoryDates({ history }: { history: SosHistory }) {
    const id = useId();
    const { filters, reversed, change } = history;
    const field = (key: 'from' | 'to', label: string) => (
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-ink-soft sm:flex-none">
            {label}
            <input
                type="date"
                value={filters[key]}
                max="9999-12-31"
                min={key === 'to' ? filters.from || undefined : undefined}
                aria-invalid={key === 'to' && reversed ? true : undefined}
                aria-describedby={reversed ? `${id}-problem` : undefined}
                onChange={(event) => change({ [key]: event.target.value })}
                className={reportSelectClass}
            />
        </label>
    );

    return (
        <fieldset className="flex w-full min-w-0 flex-wrap items-end gap-2 sm:w-auto">
            <legend className="sr-only">Days SOS was received</legend>
            {field('from', 'Received from')}
            {field('to', 'Received to')}
            {reversed && (
                <p
                    id={`${id}-problem`}
                    role="alert"
                    className="w-full text-xs font-medium text-danger-strong"
                >
                    {REVERSED_DAYS_MESSAGE}
                </p>
            )}
        </fieldset>
    );
}

export function SosHistoryFailureNotice({
    failure,
    onRetry,
}: {
    failure: SosHistoryFailure;
    onRetry: () => void;
}) {
    return (
        <div
            role="alert"
            className="flex flex-col items-center p-8 text-center"
        >
            <CircleAlert
                className="mb-3 h-6 w-6 text-danger"
                aria-hidden="true"
            />
            <p className="text-sm font-semibold text-ink">
                {failure === 'forbidden'
                    ? 'You do not have access to SOS history'
                    : 'SOS history could not be loaded'}
            </p>
            {failure === 'error' && (
                <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={onRetry}
                >
                    Try again
                </Button>
            )}
        </div>
    );
}

export function SosHistoryLoading() {
    return (
        <div
            className="space-y-3 p-6"
            aria-busy="true"
            aria-label="Loading SOS history"
            role="group"
        >
            <div className="h-5 w-48 animate-pulse rounded bg-surface-subtle" />
            <div className="h-16 w-full animate-pulse rounded-lg bg-surface-subtle" />
            <div className="h-16 w-full animate-pulse rounded-lg bg-surface-subtle" />
        </div>
    );
}
