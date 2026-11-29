import { PrimaryAction } from './assignment-summary';
import type { NextAction } from './next-action';
import type { useActivation } from './use-activation';

/**
 * Below 1024px the page's one primary action sits in this fixed bar, with what
 * is selected and whether it is saved. The summary card hides its own button
 * at that width, so only one primary action is ever on screen.
 */
export function MobileAssignmentActionBar({
    action,
    formId,
    saving,
    activation,
    selection,
    saved,
}: {
    action: NextAction;
    formId: string;
    saving: boolean;
    activation: ReturnType<typeof useActivation>;
    /** Names and codes of what is selected or saved, e.g. "Alex Reyes, CRN-01". */
    selection: string;
    saved: boolean;
}) {
    return (
        <div
            id="mobile-assignment-action-bar"
            className="mobile-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-4 pt-3 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] lg:hidden"
        >
            <div className="mx-auto flex max-w-[96rem] items-center gap-3">
                <p className="min-w-0 flex-1 text-sm leading-5">
                    <span className="block truncate font-semibold text-ink">
                        {selection || 'Nothing selected'}
                    </span>
                    <span className="block truncate text-xs text-ink-soft">
                        {selection
                            ? saved
                                ? 'Saved'
                                : 'Not saved'
                            : action.reason}
                    </span>
                </p>
                <PrimaryAction
                    action={action}
                    formId={formId}
                    saving={saving}
                    activation={activation}
                    className="shrink-0"
                />
            </div>
        </div>
    );
}
