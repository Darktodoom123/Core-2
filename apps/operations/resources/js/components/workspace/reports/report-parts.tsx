import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import type { ReportFailure } from './use-report-data';

/** Loading, no-permission and error states of one report; children show the answer. */
export function ReportStatus({
    name,
    loading,
    failure,
    onRetry,
    children,
}: {
    /** For example "dispatch results". */
    name: string;
    loading: boolean;
    failure: ReportFailure | null;
    onRetry: () => void;
    children: ReactNode;
}) {
    if (loading) {
        return (
            <div className="space-y-3">
                <p role="status" className="text-sm text-ink-soft">
                    Loading {name}…
                </p>
                <div
                    aria-hidden="true"
                    className="h-24 animate-pulse rounded-lg bg-surface-inset motion-reduce:animate-none"
                />
            </div>
        );
    }

    if (failure === 'forbidden') {
        return (
            <InlineNotice tone="warning" title="No access to this report">
                Your role does not include {name}. Ask a system administrator if
                you need it.
            </InlineNotice>
        );
    }

    if (failure === 'error') {
        return (
            <InlineNotice
                tone="warning"
                role="alert"
                title={`Could not load ${name}`}
                action={
                    <Button variant="secondary" size="sm" onClick={onRetry}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Try again
                    </Button>
                }
            >
                Check the connection, then try again.
            </InlineNotice>
        );
    }

    return <>{children}</>;
}

export interface ReportFigure {
    label: string;
    value: ReactNode;
    note?: ReactNode;
}

/** The totals of one report, side by side. */
export function ReportFigures({ figures }: { figures: ReportFigure[] }) {
    return (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 xl:grid-cols-6">
            {figures.map((figure) => (
                <div key={figure.label} className="bg-surface p-3">
                    <dt className="text-xs text-ink-soft">{figure.label}</dt>
                    <dd className="text-xl font-semibold text-ink tabular-nums">
                        {figure.value}
                        {figure.note && (
                            <span className="block text-xs font-normal text-ink-soft">
                                {figure.note}
                            </span>
                        )}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

/** Nothing to list: says whether that is the days or the filter, with the way out. */
export function ReportEmpty({
    message,
    action,
}: {
    message: string;
    action?: ReactNode;
}) {
    return (
        <div className="space-y-3 rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
            <p>{message}</p>
            {action}
        </div>
    );
}

export const reportSelectClass =
    'min-h-11 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring/20 focus-visible:outline-hidden lg:min-h-9';
