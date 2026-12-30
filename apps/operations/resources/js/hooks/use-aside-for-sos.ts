import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
    currentLayers,
    onSosVisitStart,
    subscribeToLayers,
} from '@/lib/sos-visit';

/**
 * True while an open dialog or drawer must stay out of the way because the
 * user opened an SOS after it. It keeps its content, so it can come back.
 */
export function useAsideForSos(open: boolean): boolean {
    const layers = useSyncExternalStore(
        subscribeToLayers,
        currentLayers,
        currentLayers,
    );
    const [openedAt, setOpenedAt] = useState<number | null>(
        open ? layers.visits : null,
    );

    if (open && openedAt === null) {
        setOpenedAt(layers.visits);
    } else if (!open && openedAt !== null) {
        setOpenedAt(null);
    }

    return open && openedAt !== null && openedAt < layers.asideBefore;
}

/**
 * Closes a popup that keeps nothing typed when the user opens an SOS. A popup
 * of the shell also closes when the SOS page is already the one behind it.
 */
export function useCloseForSos(
    close: () => void,
    { isShellPopup = false }: { isShellPopup?: boolean } = {},
): void {
    const closeRef = useRef(close);

    useEffect(() => {
        closeRef.current = close;
    });

    useEffect(
        () =>
            onSosVisitStart((isAlreadyThere) => {
                if (!isAlreadyThere || isShellPopup) {
                    closeRef.current();
                }
            }),
        [isShellPopup],
    );
}
