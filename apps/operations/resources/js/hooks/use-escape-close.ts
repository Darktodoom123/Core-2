import { useEffect, useRef } from 'react';

export interface UseEscapeCloseOptions {
    /**
     * When true (default), Escape will not fire `onClose` while a modal dialog,
     * native open `<dialog>`, or dropdown menu is mounted so top-most overlays
     * dismiss first.
     */
    ignoreInsideDialog?: boolean;
}

/**
 * Registers a window Escape key listener while `active` is true to close an
 * open detail panel or non-modal slide-over drawer.
 */
export function useEscapeClose(
    active: boolean,
    onClose: () => void,
    options?: UseEscapeCloseOptions,
): void {
    const onCloseRef = useRef(onClose);
    const ignoreInsideDialog = options?.ignoreInsideDialog ?? true;

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!active || typeof window === 'undefined') {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') {
                return;
            }

            if (
                ignoreInsideDialog &&
                document.querySelector(
                    '[role="dialog"], dialog[open], [role="menu"]',
                )
            ) {
                return;
            }

            event.preventDefault();
            onCloseRef.current();
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [active, ignoreInsideDialog]);
}
