import { useCallback, useEffect, useRef } from 'react';

/** Open modal layers (drawers and dialogs), oldest first. */
const stack: symbol[] = [];

/**
 * Registers a modal layer while `active` and returns `isTop()`, which is true
 * only for the most recently opened layer. Escape and the Tab trap act on the
 * top layer alone, so a confirm dialog opened from a drawer closes first and
 * the drawer behind it keeps its state.
 */
export function useOverlayLayer(active: boolean): () => boolean {
    const idRef = useRef<symbol | null>(null);

    useEffect(() => {
        if (!active) {
            return;
        }

        const id = Symbol('overlay-layer');
        idRef.current = id;
        stack.push(id);

        return () => {
            const index = stack.indexOf(id);

            if (index !== -1) {
                stack.splice(index, 1);
            }

            idRef.current = null;
        };
    }, [active]);

    return useCallback(
        () => idRef.current !== null && stack.at(-1) === idRef.current,
        [],
    );
}
