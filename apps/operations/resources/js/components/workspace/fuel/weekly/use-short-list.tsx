import { useState } from 'react';
import { ActionLink } from '@/components/ui/button';

/** The first rows of a list, and a control that shows the rest. */
export function useShortList<T>(items: T[], limit: number, noun: string) {
    const [expanded, setExpanded] = useState(false);

    return {
        visible: expanded ? items : items.slice(0, limit),
        toggle:
            items.length > limit ? (
                <ActionLink
                    aria-expanded={expanded}
                    onClick={() => setExpanded((current) => !current)}
                >
                    {expanded
                        ? `Show the first ${limit}`
                        : `Show all ${items.length} ${noun}`}
                </ActionLink>
            ) : null,
    };
}
