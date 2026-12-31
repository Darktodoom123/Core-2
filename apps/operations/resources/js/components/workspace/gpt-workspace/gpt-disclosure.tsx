import { ChevronDown } from 'lucide-react';
import type { PropsWithChildren, ReactNode } from 'react';

/** Secondary content that stays closed until asked for. */
export function GptDisclosure({
    title,
    hint,
    defaultOpen = false,
    children,
}: PropsWithChildren<{
    title: string;
    hint?: ReactNode;
    defaultOpen?: boolean;
}>) {
    return (
        <details
            open={defaultOpen || undefined}
            className="group rounded-xl border border-line bg-surface"
        >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                <span className="flex flex-wrap items-center gap-x-2">
                    <span>{title}</span>
                    {hint && (
                        <span className="text-xs font-medium text-ink-soft">
                            {hint}
                        </span>
                    )}
                </span>
                <ChevronDown
                    className="size-4 shrink-0 text-ink-soft group-open:rotate-180"
                    aria-hidden="true"
                />
            </summary>
            <div className="space-y-4 border-t border-line p-4">{children}</div>
        </details>
    );
}
