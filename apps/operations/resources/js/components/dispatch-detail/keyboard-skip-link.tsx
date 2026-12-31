/**
 * Seen only when the keyboard reaches it, and drawn over what follows, so
 * neither the mouse nor the layout meets it.
 */
export function KeyboardSkipLink({
    text,
    after,
    targetId,
    onFollow,
}: {
    text: string;
    /** Who or what was just ticked, so that every link has its own name. */
    after: string;
    targetId: string;
    onFollow: () => void;
}) {
    return (
        <span className="absolute top-full left-0 z-10 whitespace-nowrap">
            <a
                href={`#${targetId}`}
                aria-label={`${text}, after ${after}`}
                className="sr-only rounded-lg bg-ink text-sm font-semibold text-surface focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center focus:px-4"
                onClick={(event) => {
                    event.preventDefault();
                    onFollow();
                }}
            >
                {text}
            </a>
        </span>
    );
}
