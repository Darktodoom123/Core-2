/** Says that ticked crew and units came back, and which ones could not. */
export function KeptChoicesNotice({
    isRestored,
    kept = [],
    dropped,
    onClear,
}: {
    /** Restored choices are still selected and not saved. */
    isRestored: boolean;
    /** Names and codes that came back, so nobody is saved by surprise. */
    kept?: string[];
    dropped: string[];
    onClear: () => void;
}) {
    if (!isRestored && dropped.length === 0) {
        return null;
    }

    return (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-line bg-surface-subtle px-4 py-2">
            <div role="status" className="min-w-0 text-sm text-ink">
                {isRestored && (
                    <p className="font-medium break-words">
                        Your unsaved choices are still here
                        {kept.length > 0 ? `: ${kept.join(', ')}.` : '.'}
                    </p>
                )}
                {dropped.length > 0 && (
                    <p className="break-words">
                        Taken out, no longer available: {dropped.join(', ')}.
                    </p>
                )}
            </div>
            {isRestored && (
                <button
                    type="button"
                    onClick={onClear}
                    className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-ink underline underline-offset-2 hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    Clear choices
                </button>
            )}
        </div>
    );
}
