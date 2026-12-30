import { useEffect } from 'react';

let holds = 0;
let overflowBefore = '';

/**
 * Keeps the page behind an overlay from scrolling while `active`. The holds are
 * counted, so overlays may close together or in any order: the page scrolls
 * again when the last one is gone.
 */
export function useScrollLock(active: boolean): void {
    useEffect(() => {
        if (!active) {
            return;
        }

        if (holds === 0) {
            overflowBefore = document.body.style.overflow;
            document.body.style.overflow = 'hidden';
        }

        holds += 1;

        return () => {
            holds -= 1;

            if (holds === 0) {
                document.body.style.overflow = overflowBefore;
            }
        };
    }, [active]);
}
