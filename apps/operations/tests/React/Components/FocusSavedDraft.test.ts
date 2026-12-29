import { afterEach, describe, expect, it, vi } from 'vitest';
import { focusSavedDraft } from '@/components/workspace/direct-dispatch/focus-saved-draft';

const PANEL = `
    <div aria-label="Dispatch details">
        <div data-detail-action-bar="true"><button>Assign crew &amp; equipment</button></div>
    </div>`;

describe('focusSavedDraft', () => {
    afterEach(() => {
        vi.useRealTimers();
        document.body.innerHTML = '';
    });

    it('moves focus to the main action of the saved draft once it is shown', () => {
        vi.useFakeTimers();
        focusSavedDraft('12');
        vi.advanceTimersByTime(250);
        document.body.innerHTML = PANEL;
        vi.advanceTimersByTime(250);

        expect(document.activeElement).toHaveTextContent(
            'Assign crew & equipment',
        );
    });

    it('falls back to the saved row when the panel is not on screen', () => {
        vi.useFakeTimers();
        document.body.innerHTML =
            '<button id="dispatch-row-12">DSP-12</button>';
        focusSavedDraft('12');
        vi.advanceTimersByTime(5000);

        expect(document.activeElement?.id).toBe('dispatch-row-12');
    });

    it('leaves focus alone once the user has moved on', () => {
        vi.useFakeTimers();
        document.body.innerHTML = '<input id="search" />';
        focusSavedDraft('12');
        document.getElementById('search')!.focus();
        document.body.insertAdjacentHTML('beforeend', PANEL);
        vi.advanceTimersByTime(5000);

        expect(document.activeElement?.id).toBe('search');
    });
});
