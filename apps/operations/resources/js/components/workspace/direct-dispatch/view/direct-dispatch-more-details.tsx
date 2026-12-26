import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
    FieldError,
    RequirementCheckbox,
    SectionHeading,
    TextAreaField,
} from '../form-fields';
import {
    DIRECT_DISPATCH_SUBTYPES,
    DIRECT_DISPATCH_WORK_TYPES,
} from '../intake-data';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchMoreDetails({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const {
        form,
        intakeData,
        customRequirement,
        customRequirements,
        setCustomRequirement,
        setEquipmentSubtype,
        setWorkStream,
        toggleRequirement,
        toggleAllRecommended,
        addCustomRequirement,
        removeCustomRequirement,
        moreOpen,
        setMoreOpen,
    } = state;

    return (
        <details
            className="group mt-5 border-t border-divider pt-4"
            open={moreOpen}
            onToggle={(event) => setMoreOpen(event.currentTarget.open)}
        >
            <summary className="cursor-pointer text-[13px] font-semibold text-ink marker:text-ink-soft">
                More job details · work type, brief, site notes
            </summary>
            <div className="mt-4 space-y-5">
                <section
                    id="direct-dispatch-work-stream"
                    tabIndex={-1}
                    className="min-w-0 rounded-xl border border-line bg-surface-subtle p-4"
                    aria-labelledby="direct-dispatch-work-type-heading"
                >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2
                                id="direct-dispatch-work-type-heading"
                                className="text-sm font-semibold text-ink"
                            >
                                Work type
                            </h2>
                            <p className="mt-1 text-xs leading-5 text-ink-soft">
                                Select the operational stream used to tailor the
                                future job brief.
                            </p>
                        </div>
                        <span className="rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-ink-soft">
                            Reference prefix {intakeData.referencePrefix}
                        </span>
                    </div>

                    <div className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2">
                        {DIRECT_DISPATCH_WORK_TYPES.map((workType) => {
                            const active =
                                form.data.work_stream === workType.id;

                            return (
                                <button
                                    key={workType.id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setWorkStream(workType.id)}
                                    className={cn(
                                        'flex min-h-11 min-w-0 flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden',
                                        active
                                            ? 'border-brand-strong bg-brand-soft text-ink ring-1 ring-brand-strong/30'
                                            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-subtle',
                                    )}
                                >
                                    <span className="text-sm font-semibold text-ink">
                                        {workType.title}
                                    </span>
                                    <span className="mt-0.5 text-xs leading-5">
                                        {workType.description}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {form.data.work_stream === 'service' && (
                        <fieldset className="mt-4 border-t border-line/70 pt-4">
                            <legend className="text-xs font-semibold text-ink">
                                Equipment subtype
                            </legend>
                            <div className="mt-2 flex min-w-0 flex-wrap gap-2">
                                {DIRECT_DISPATCH_SUBTYPES.map((subtype) => {
                                    const active =
                                        form.data.equipment_subtype ===
                                        subtype.id;

                                    return (
                                        <button
                                            key={subtype.id}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() =>
                                                setEquipmentSubtype(subtype.id)
                                            }
                                            className={cn(
                                                'inline-flex min-h-11 max-w-full items-center rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden',
                                                active
                                                    ? 'border-brand-strong bg-brand text-brand-contrast'
                                                    : 'border-line bg-surface text-ink-soft hover:bg-surface-subtle hover:text-ink',
                                            )}
                                        >
                                            {subtype.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </fieldset>
                    )}
                </section>

                <section
                    className="min-w-0 rounded-xl border border-line bg-surface p-4"
                    aria-labelledby="direct-dispatch-requirements-heading"
                >
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                        <SectionHeading
                            id="direct-dispatch-requirements-heading"
                            title="Requirements to include in the job brief"
                            description={intakeData.requirementDescription}
                        />
                        <button
                            type="button"
                            onClick={toggleAllRecommended}
                            className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs font-semibold text-brand-strong underline decoration-brand/40 underline-offset-2 transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden"
                        >
                            {intakeData.recommendedRequirements.every(
                                (requirement) =>
                                    form.data.requirements.includes(
                                        requirement,
                                    ),
                            )
                                ? 'Deselect recommended'
                                : 'Select recommended'}
                        </button>
                    </div>

                    <p className="mt-3 rounded-lg border border-info-strong/30 bg-info-soft px-3 py-2.5 text-xs leading-5 text-info-strong">
                        These are requirements to include in a future job brief.
                        They are not completed inspections or proof that a check
                        has already happened.
                    </p>

                    <div
                        id="direct-dispatch-requirements"
                        tabIndex={-1}
                        className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2"
                        aria-invalid={
                            form.errors.requirements ? 'true' : undefined
                        }
                        aria-describedby={[
                            'direct-dispatch-requirements-hint',
                            form.errors.requirements
                                ? 'direct-dispatch-requirements-error'
                                : null,
                        ]
                            .filter(Boolean)
                            .join(' ')}
                    >
                        <span
                            id="direct-dispatch-requirements-hint"
                            className="sr-only"
                        >
                            Recommended requirements are selected by default.
                            Use the checkboxes to adjust the future job brief.
                        </span>
                        {intakeData.recommendedRequirements.map(
                            (requirement, index) => (
                                <RequirementCheckbox
                                    key={requirement}
                                    id={`direct-dispatch-requirement-${index + 1}`}
                                    label={requirement}
                                    checked={form.data.requirements.includes(
                                        requirement,
                                    )}
                                    onChange={() =>
                                        toggleRequirement(requirement)
                                    }
                                />
                            ),
                        )}
                    </div>

                    {form.errors.requirements && (
                        <FieldError
                            id="direct-dispatch-requirements-error"
                            error={form.errors.requirements}
                        />
                    )}

                    {customRequirements.length > 0 && (
                        <div className="mt-4 border-t border-line/70 pt-4">
                            <p className="text-xs font-semibold text-ink-soft">
                                Custom requirements
                            </p>
                            <div className="mt-2 grid min-w-0 gap-2.5 sm:grid-cols-2">
                                {customRequirements.map(
                                    (requirement, index) => (
                                        <div
                                            key={requirement}
                                            className="flex min-w-0 items-stretch gap-2"
                                        >
                                            <RequirementCheckbox
                                                id={`direct-dispatch-custom-requirement-${index + 1}`}
                                                label={requirement}
                                                checked={form.data.requirements.includes(
                                                    requirement,
                                                )}
                                                onChange={() =>
                                                    toggleRequirement(
                                                        requirement,
                                                    )
                                                }
                                                className="min-w-0 flex-1"
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    removeCustomRequirement(
                                                        requirement,
                                                    )
                                                }
                                                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-danger-soft hover:text-danger-strong focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden"
                                                aria-label={`Remove custom requirement: ${requirement}`}
                                            >
                                                <X
                                                    className="h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                            </button>
                                        </div>
                                    ),
                                )}
                            </div>
                        </div>
                    )}
                </section>

                <section
                    className="min-w-0 rounded-xl border border-line bg-surface p-4"
                    aria-labelledby="direct-dispatch-notes-heading"
                >
                    <SectionHeading
                        id="direct-dispatch-notes-heading"
                        title="Optional custom requirements and site notes"
                        description="Add context for the future job brief without implying an inspection is complete."
                    />
                    <div className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
                        <label className="min-w-0 flex-1 text-sm font-medium text-ink">
                            Custom requirement
                            <input
                                id="direct-dispatch-custom-requirement-input"
                                value={customRequirement}
                                onChange={(event) =>
                                    setCustomRequirement(event.target.value)
                                }
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        addCustomRequirement();
                                    }
                                }}
                                placeholder="Add a requirement for the future job brief"
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm transition-colors placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                        </label>
                        <Button
                            type="button"
                            variant="secondary"
                            size="xl"
                            onClick={addCustomRequirement}
                            className="shrink-0"
                        >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            Add requirement
                        </Button>
                    </div>
                    <TextAreaField
                        id="direct-dispatch-site-notes"
                        label="Site notes"
                        value={form.data.site_notes}
                        error={form.errors.site_notes}
                        onChange={(value) => form.setData('site_notes', value)}
                        hint="Optional context for dispatch planning"
                        className="mt-4"
                        placeholder="Access notes, gate instructions, or other planning context"
                    />
                </section>
            </div>
        </details>
    );
}
