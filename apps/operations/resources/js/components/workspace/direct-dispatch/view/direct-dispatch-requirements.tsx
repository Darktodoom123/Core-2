import { ResourceRequirementSteppers } from '@/components/dispatch-resource-requirements/requirement-fields';
import { FieldError } from '../form-fields';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchRequirements({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const { form, resourceTotals } = state;

    return (
        <section
            id="direct-dispatch-resource-requirements"
            tabIndex={-1}
            className="mt-3 border-t border-divider pt-[15px]"
            aria-labelledby="direct-dispatch-resource-requirements-heading"
        >
            <h3
                id="direct-dispatch-resource-requirements-heading"
                className="text-xs font-bold text-muted"
            >
                Resource plan (required before activation)
            </h3>
            <div className="mt-[7px] rounded-xl bg-surface-subtle px-4 py-1">
                <ResourceRequirementSteppers
                    idPrefix="direct-dispatch"
                    pinned={['personnel.crane_operator', 'assets.mobile_crane']}
                    value={form.data.resource_requirements}
                    onChange={(value) =>
                        form.setData('resource_requirements', value)
                    }
                />
            </div>
            <p className="mt-2 text-xs text-ink-soft">
                Minimum plan: {resourceTotals.personnel} crew ·{' '}
                {resourceTotals.assets} equipment. A draft can be saved without
                it; activation needs both.
            </p>
            <FieldError
                id="direct-dispatch-resource-requirements-error"
                error={form.errors.resource_requirements}
            />
        </section>
    );
}
