const MAIN_ACTION =
    '[aria-label="Dispatch details"] [data-detail-action-bar="true"] button';
const RETRY_MS = 100;
const ATTEMPTS = 30;

/** A hidden element refuses focus, so the result says whether it took it. */
function focusElement(element: HTMLElement | null): boolean {
    element?.focus();

    return element !== null && document.activeElement === element;
}

/** Focus is still free: on nothing, or on a region the screen itself focused. */
function isUnclaimed(active: Element | null): boolean {
    return (
        active === null ||
        active === document.body ||
        // Never taken from the SOS strip, which the user can jump to.
        (active.getAttribute('tabindex') === '-1' &&
            active.id !== 'sos-alert-strip')
    );
}

/**
 * After a draft is saved the form is gone. Carries focus to the draft's main
 * action once it is drawn, or to its row where the panel is not on screen.
 */
export function focusSavedDraft(
    jobId: string | null,
    attempts: number = ATTEMPTS,
): void {
    window.setTimeout(() => {
        if (!isUnclaimed(document.activeElement)) {
            return;
        }

        const action = document.querySelector<HTMLElement>(MAIN_ACTION);

        if (focusElement(action)) {
            return;
        }

        const row = document.getElementById(`dispatch-row-${jobId}`);

        // Drawn but hidden, or never drawn: the row is what is on screen.
        if ((action !== null || attempts <= 1) && focusElement(row)) {
            return;
        }

        if (attempts > 1) {
            focusSavedDraft(jobId, attempts - 1);
        }
    }, RETRY_MS);
}
