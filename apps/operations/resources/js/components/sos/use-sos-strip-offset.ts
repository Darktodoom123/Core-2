import { useEffect } from 'react';

/**
 * The strip grows when its text wraps on a phone, so the space kept below it
 * is its measured height; otherwise it would cover the top of the page.
 */
export function useSosStripOffset(strip: HTMLElement | null): void {
    useEffect(() => {
        if (strip === null || typeof ResizeObserver === 'undefined') {
            return;
        }

        const root = document.documentElement;
        const observer = new ResizeObserver(() => {
            if (strip.offsetHeight > 0) {
                root.style.setProperty(
                    '--sos-strip-offset',
                    `${strip.offsetHeight}px`,
                );
            }
        });
        observer.observe(strip, { box: 'border-box' });

        return () => {
            observer.disconnect();
            root.style.removeProperty('--sos-strip-offset');
        };
    }, [strip]);
}
