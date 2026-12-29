const POPOVER_WIDTH = 330;
const EDGE = 12;
const GAP = 8;

export interface PopoverPlacement {
    top: number;
    left: number;
    width: number;
    maxHeight: number;
}

/**
 * Puts the popup below, above or beside its field, whole when there is room
 * there. Without room it takes the larger side and scrolls inside, so it never
 * covers the field it belongs to or the SOS strip.
 */
export function placePopover({
    trigger,
    viewport,
    naturalHeight,
    sosOffset,
}: {
    trigger: { top: number; bottom: number; left: number; right: number };
    viewport: { width: number; height: number };
    naturalHeight: number;
    sosOffset: number;
}): PopoverPlacement {
    const width = Math.min(
        POPOVER_WIDTH,
        Math.max(0, viewport.width - EDGE * 2),
    );
    const minTop = sosOffset + EDGE;
    const maxBottom = viewport.height - EDGE;
    const left = Math.max(
        EDGE,
        Math.min(trigger.left, viewport.width - width - EDGE),
    );

    const belowTop = Math.max(minTop, trigger.bottom + GAP);
    const aboveBottom = Math.min(maxBottom, trigger.top - GAP);
    const roomBelow = Math.max(0, maxBottom - belowTop);
    const roomAbove = Math.max(0, aboveBottom - minTop);

    if (naturalHeight <= roomBelow) {
        return { top: belowTop, left, width, maxHeight: naturalHeight };
    }

    if (naturalHeight <= roomAbove) {
        return {
            top: aboveBottom - naturalHeight,
            left,
            width,
            maxHeight: naturalHeight,
        };
    }

    const besideLeft = [
        trigger.right + GAP,
        trigger.left - GAP - width,
    ].find(
        (candidate) =>
            candidate >= EDGE && candidate + width <= viewport.width - EDGE,
    );

    if (besideLeft !== undefined) {
        const maxHeight = Math.min(
            naturalHeight,
            Math.max(0, maxBottom - minTop),
        );

        return {
            top: Math.max(minTop, Math.min(trigger.top, maxBottom - maxHeight)),
            left: besideLeft,
            width,
            maxHeight,
        };
    }

    return roomBelow >= roomAbove
        ? { top: belowTop, left, width, maxHeight: roomBelow }
        : { top: minTop, left, width, maxHeight: roomAbove };
}
