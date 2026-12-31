/** Says that typed work came back, and offers the empty form instead. */
export function KeptDraftNotice({ onStartOver }: { onStartOver: () => void }) {
    return (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-line bg-surface-subtle px-3 py-1.5">
            <p role="status" className="text-[13px] font-medium text-ink">
                Your unfinished booking is still here.
            </p>
            <button
                type="button"
                onClick={onStartOver}
                className="inline-flex min-h-11 items-center rounded-lg text-[13px] font-semibold text-ink underline underline-offset-2 hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
                Start over
            </button>
        </div>
    );
}
