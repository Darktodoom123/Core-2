import { useEffect, useRef, useState } from 'react';

/**
 * After a step is saved its button is often gone, so the keyboard moves to the
 * next step's button, or to the unit's heading when nothing is left to do.
 */
export function useNextStepFocus() {
    const nextStepRef = useRef<HTMLButtonElement | null>(null);
    const headingRef = useRef<HTMLHeadingElement | null>(null);
    const [request, setRequest] = useState(0);

    useEffect(() => {
        if (request === 0) {
            return;
        }

        // A closing dialog hands focus back in the next frame; go after it.
        let frame = window.requestAnimationFrame(() => {
            frame = window.requestAnimationFrame(() => {
                const target = nextStepRef.current ?? headingRef.current;

                target?.scrollIntoView?.({ block: 'center' });
                target?.focus({ preventScroll: true });
            });
        });

        return () => window.cancelAnimationFrame(frame);
    }, [request]);

    return {
        nextStepRef,
        headingRef,
        focusNextStep: () => setRequest((count) => count + 1),
    };
}
