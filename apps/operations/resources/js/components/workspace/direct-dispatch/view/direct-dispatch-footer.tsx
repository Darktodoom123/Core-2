import { Button } from '@/components/ui';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchFooter({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const { form, requestExit } = state;

    return (
        <div className="fixed right-0 bottom-0 left-0 z-20 flex h-[72px] items-center justify-between gap-3 border-t border-line bg-surface px-4 shadow-(--shadow-panel) min-[840px]:left-[232px] md:px-6">
            <p className="hidden text-xs text-ink-soft sm:block">
                Saved as a draft — nothing reaches the field until you activate.
            </p>
            <div className="ml-auto flex gap-3">
                <Button
                    variant="secondary"
                    size="xl"
                    onClick={() => requestExit('back')}
                >
                    Cancel
                </Button>
                <Button
                    type="submit"
                    form="direct-dispatch-form"
                    variant="primary"
                    size="xl"
                    disabled={form.processing}
                >
                    {form.processing ? 'Saving draft…' : 'Save draft'}
                </Button>
            </div>
        </div>
    );
}
