import { useEffect, useId, useState } from 'react';
import { toConfirmation } from '@/lib/crane-type';
import type { CraneAsk } from '@/lib/crane-type';
import type { CraneTypeConfirmation } from '@/types/workspace-planning';

export interface CraneTickRow {
    ask: CraneAsk;
    tickId: string;
    checked: boolean;
    invalid: boolean;
    toggle: (checked: boolean) => void;
}

export interface CraneTicks {
    rows: CraneTickRow[];
    /** What to send; only what is ticked now. */
    confirmations: CraneTypeConfirmation[];
    /** The line beside the button once it was pressed without every tick. */
    missing: string | null;
    /** False, with focus on the first missing tick, while one is missing. */
    confirm: () => boolean;
    clear: () => void;
}

/** The copy of a tick that is on screen: phones and desktops place their own. */
function focusTick(tickId: string): void {
    const boxes = [
        ...document.querySelectorAll<HTMLInputElement>(
            `[data-crane-tick="${tickId}"]`,
        ),
    ];
    const shown =
        boxes.find((box) => box.getClientRects().length > 0) ?? boxes[0];

    shown?.focus();
}

/**
 * The ticks of one save. A tick belongs to a person, a crane type and the units
 * it was given for, so changing any of them takes it away. Nothing is kept
 * outside this component: a restored draft starts unticked.
 */
export function useCraneTicks(
    asks: CraneAsk[],
    {
        unitIds = [],
        action,
        refusal = '',
    }: {
        unitIds?: number[];
        /** Ends "Tick the crane check for … before". */
        action: 'saving' | 'activating';
        /** Changes when the server refuses for a missing tick. */
        refusal?: string;
    },
): CraneTicks {
    const prefix = useId();
    const units = [...unitIds].sort((a, b) => a - b).join(',');
    const keyed = asks.map((ask) => ({
        ask,
        tickId: `${prefix}${ask.userId}.${ask.craneType}.${units}`,
    }));
    const [ticked, setTicked] = useState<string[]>([]);
    const [tried, setTried] = useState(false);
    const live = keyed.map(({ tickId }) => tickId);

    if (ticked.some((id) => !live.includes(id))) {
        setTicked(ticked.filter((id) => live.includes(id)));
    }

    const open = keyed.filter(
        ({ ask, tickId }) => !ask.checkedBy && !ticked.includes(tickId),
    );
    const flagged = tried || refusal !== '';
    const firstOpen = open[0]?.tickId;

    useEffect(() => {
        if (refusal !== '' && firstOpen) {
            focusTick(firstOpen);
        }
        // Only a new refusal moves focus, not each tick after it.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refusal]);

    return {
        rows: keyed.map(({ ask, tickId }) => ({
            ask,
            tickId,
            checked: ticked.includes(tickId),
            invalid: flagged && !ask.checkedBy && !ticked.includes(tickId),
            toggle: (checked) =>
                setTicked((current) =>
                    checked
                        ? [...current, tickId]
                        : current.filter((id) => id !== tickId),
                ),
        })),
        confirmations: keyed
            .filter(
                ({ ask, tickId }) => !ask.checkedBy && ticked.includes(tickId),
            )
            .map(({ ask }) => toConfirmation(ask)),
        missing:
            flagged && open.length > 0
                ? `Tick the crane check for ${open.map(({ ask }) => ask.name).join(' and ')} before ${action}.`
                : null,
        confirm: () => {
            if (open.length === 0) {
                return true;
            }

            setTried(true);
            focusTick(open[0].tickId);

            return false;
        },
        clear: () => {
            setTicked([]);
            setTried(false);
        },
    };
}
