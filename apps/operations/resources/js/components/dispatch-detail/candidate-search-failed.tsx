import { Button } from '@/components/ui';

/** The last search was not answered, so the list on screen does not match it. */
export function CandidateSearchFailed({
    onRetry,
    retrying,
    className,
}: {
    onRetry: () => void;
    retrying: boolean;
    className?: string;
}) {
    return (
        <div className={className}>
            <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger-strong"
            >
                <span className="min-w-0">
                    The search failed. This list does not match it.
                </span>
                <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={onRetry}
                    disabled={retrying}
                    className="max-md:min-h-11"
                >
                    {retrying ? 'Trying again…' : 'Try again'}
                </Button>
            </div>
        </div>
    );
}
