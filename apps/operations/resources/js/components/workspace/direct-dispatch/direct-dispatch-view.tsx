import {
    AvailabilityAnnouncer,
    AvailabilityHint,
    hasRequest,
} from './availability/availability-hint';
import { useDispatchAvailability } from './availability/use-dispatch-availability';
import type { DirectDispatchIntakeProps } from './types';
import { DirectDispatchDiscardDialog } from './view/direct-dispatch-discard-dialog';
import { DirectDispatchFooter } from './view/direct-dispatch-footer';
import { DirectDispatchMoreDetails } from './view/direct-dispatch-more-details';
import { DirectDispatchRequestFields } from './view/direct-dispatch-request-fields';
import { DirectDispatchRequirements } from './view/direct-dispatch-requirements';
import { useDirectDispatchView } from './view/use-direct-dispatch-view';

export function DirectDispatchView(props: DirectDispatchIntakeProps) {
    const state = useDirectDispatchView(props);
    const { form, headingRef, handleSubmit } = state;
    const requested = form.data.resource_requirements;
    const availability = useDispatchAvailability({
        start: form.data.scheduled_start,
        end: form.data.scheduled_end,
        enabled: hasRequest(requested),
    });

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
                    onKeyDown={(event) => {
                        // Enter in a count box must not save the booking.
                        if (
                            event.key === 'Enter' &&
                            event.target instanceof HTMLInputElement &&
                            event.target.type === 'number'
                        ) {
                            event.preventDefault();
                        }
                    }}
                    noValidate
                    className="elevation-1 min-w-0 rounded-xl border border-line bg-surface px-6 pt-6 pb-6"
                >
                    <DirectDispatchRequestFields state={state} />

                    <DirectDispatchRequirements state={state} />

                    <AvailabilityHint
                        state={availability}
                        requested={requested}
                        className="mt-3 xl:hidden"
                    />

                    <DirectDispatchMoreDetails state={state} />
                </form>

                <div className="hidden xl:sticky xl:top-6 xl:block">
                    <AvailabilityHint
                        state={availability}
                        requested={requested}
                    />
                </div>
                <AvailabilityAnnouncer
                    state={availability}
                    requested={requested}
                />
            </div>

            <DirectDispatchFooter state={state} />

            <DirectDispatchDiscardDialog state={state} />
        </section>
    );
}
