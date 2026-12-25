import { WORKFLOW } from './direct-dispatch-constants';
import type { DirectDispatchIntakeProps } from './types';
import { DirectDispatchDiscardDialog } from './view/direct-dispatch-discard-dialog';
import { DirectDispatchFooter } from './view/direct-dispatch-footer';
import { DirectDispatchMoreDetails } from './view/direct-dispatch-more-details';
import { DirectDispatchRequestFields } from './view/direct-dispatch-request-fields';
import { DirectDispatchRequirements } from './view/direct-dispatch-requirements';
import { useDirectDispatchView } from './view/use-direct-dispatch-view';

export function DirectDispatchView(props: DirectDispatchIntakeProps) {
    const state = useDirectDispatchView(props);
    const { headingRef, handleSubmit } = state;

    return (
        <section
            id="direct-dispatch-subview"
            data-testid="direct-dispatch-subview"
            className="min-w-0 pb-24"
            aria-labelledby="direct-dispatch-title"
        >
            {/* The shell header shows "New dispatch"; this keeps focus entry. */}
            <h2
                id="direct-dispatch-title"
                ref={headingRef}
                tabIndex={-1}
                className="sr-only"
            >
                New dispatch
            </h2>

            <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[640px_minmax(0,488px)]">
                <form
                    id="direct-dispatch-form"
                    onSubmit={handleSubmit}
                    noValidate
                    className="elevation-1 min-w-0 rounded-xl border border-line bg-surface px-6 pt-6 pb-6"
                >
                    <DirectDispatchRequestFields state={state} />

                    <DirectDispatchRequirements state={state} />

                    <DirectDispatchMoreDetails state={state} />
                </form>

                <aside
                    aria-labelledby="direct-dispatch-workflow-heading"
                    className="rounded-xl border border-line bg-surface-subtle px-5 pt-5 pb-6"
                >
                    <h2
                        id="direct-dispatch-workflow-heading"
                        className="text-xs font-bold text-ink-soft"
                    >
                        How dispatches progress
                    </h2>
                    <ol className="mt-[13px] space-y-[15px]">
                        {WORKFLOW.map(([title, detail]) => (
                            <li key={title}>
                                <p className="text-sm font-bold text-ink">
                                    {title}
                                </p>
                                <p className="mt-[5px] text-[13px] leading-[19px] text-ink-soft">
                                    {detail}
                                </p>
                            </li>
                        ))}
                    </ol>
                </aside>
            </div>

            <DirectDispatchFooter state={state} />

            <DirectDispatchDiscardDialog state={state} />
        </section>
    );
}
