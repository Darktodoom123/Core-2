import { Check, Plus, TriangleAlert, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
    FormEvent,
    InputHTMLAttributes,
    TextareaHTMLAttributes,
} from 'react';
import {
    ResourceRequirementSteppers,
    resourceRequirementTotals,
} from '@/components/dispatch-resource-requirements/requirement-fields';
import { Button, DateTimePicker, DestructiveDialog } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
    DIRECT_DISPATCH_SUBTYPES,
    DIRECT_DISPATCH_WORK_TYPES,
} from './intake-data';
import type {
    DirectDispatchFormData,
    DirectDispatchExitReason,
    DirectDispatchIntakeProps,
} from './types';
import {
    DIRECT_DISPATCH_DISCARD_MESSAGE,
    DIRECT_DISPATCH_FIELD_IDS,
    useDirectDispatchForm,
} from './use-direct-dispatch-form';

export function DirectDispatchView({
    clients,
    onBack,
    onClose,
    onDirtyChange,
    onEntryFocus,
    onExitFocus,
}: DirectDispatchIntakeProps) {
    const headingRef = useRef<HTMLHeadingElement>(null);
    const entryFocusedRef = useRef(false);
    const [pendingExitReason, setPendingExitReason] = useState<Exclude<
        DirectDispatchExitReason,
        'success'
    > | null>(null);
    const {
        form,
        intakeData,
        customRequirement,
        customRequirements,
        isDirty,
        setCustomRequirement,
        setEquipmentSubtype,
        setWorkStream,
        toggleRequirement,
        toggleAllRecommended,
        addCustomRequirement,
        removeCustomRequirement,
        resetDraft,
        submit,
    } = useDirectDispatchForm({
        onDirtyChange,
        onSubmitted: () => {
            onExitFocus?.('success');
            onClose?.();
        },
    });
    const [moreOpen, setMoreOpen] = useState(false);
    const errorList = Object.entries(form.errors).filter(
        (entry): entry is [string, string] => Boolean(entry[1]),
    );
    const moreHasError = ['work_stream', 'requirements', 'site_notes'].some(
        (field) =>
            Object.keys(form.errors).some(
                (key) => key === field || key.startsWith(`${field}.`),
            ),
    );

    // Errors in the optional details open the disclosure so they are seen.
    if (moreHasError && !moreOpen) {
        setMoreOpen(true);
    }

    const resourceTotals = resourceRequirementTotals(
        form.data.resource_requirements,
    );

    useEffect(() => {
        if (entryFocusedRef.current) {
            return;
        }

        const heading = headingRef.current;

        if (!heading) {
            return;
        }

        entryFocusedRef.current = true;
        heading.focus({ preventScroll: true });
        onEntryFocus?.(heading);
    }, [onEntryFocus]);

    const performExit = useCallback(
        (
            reason: Exclude<DirectDispatchExitReason, 'success'>,
            shouldReset: boolean,
        ) => {
            if (shouldReset) {
                resetDraft();
            }

            onExitFocus?.(reason);

            if (reason === 'back') {
                (onBack ?? onClose)?.();

                return;
            }

            onClose?.();
        },
        [onBack, onClose, onExitFocus, resetDraft],
    );

    const requestExit = useCallback(
        (reason: Exclude<DirectDispatchExitReason, 'success'>) => {
            if (isDirty) {
                setPendingExitReason(reason);

                return;
            }

            performExit(reason, false);
        },
        [isDirty, performExit],
    );

    useEffect(() => {
        const handleEscape = (event: KeyboardEvent) => {
            if (
                pendingExitReason !== null ||
                event.key !== 'Escape' ||
                event.defaultPrevented
            ) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            requestExit('close');
        };

        document.addEventListener('keydown', handleEscape);

        return () => document.removeEventListener('keydown', handleEscape);
    }, [pendingExitReason, requestExit]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        submit(event);
    };

    useEffect(() => {
        const handleExit = () => requestExit('back');

        window.addEventListener('core2:direct-dispatch-exit', handleExit);

        return () =>
            window.removeEventListener(
                'core2:direct-dispatch-exit',
                handleExit,
            );
    }, [requestExit]);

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
                    {errorList.length > 0 ? (
                        <ErrorSummary errors={errorList} />
                    ) : (
                        <p className="text-xs font-semibold text-muted">
                            Direct dispatch — a dispatch number is created when
                            you save.
                        </p>
                    )}

                    <div className="mt-[13px] space-y-3">
                        <div className="min-w-0">
                            <label
                                htmlFor="direct-dispatch-client"
                                className="text-[13px] font-semibold text-ink"
                            >
                                Client
                                <span className="ml-1">*</span>
                            </label>
                            <input
                                id="direct-dispatch-client"
                                value={form.data.client}
                                onChange={(event) =>
                                    form.setData('client', event.target.value)
                                }
                                list="direct-dispatch-client-options"
                                placeholder="Enter or pick a client"
                                required
                                aria-invalid={
                                    form.errors.client ? 'true' : undefined
                                }
                                aria-describedby={
                                    form.errors.client
                                        ? 'direct-dispatch-client-error'
                                        : undefined
                                }
                                className={cn(
                                    V3_FIELD,
                                    form.errors.client && 'border-danger',
                                )}
                            />
                            <datalist id="direct-dispatch-client-options">
                                {clients.map((client) => (
                                    <option
                                        key={client.id}
                                        value={client.company_name}
                                    >
                                        {client.code} · {client.company_name}
                                    </option>
                                ))}
                            </datalist>
                            <FieldError
                                id="direct-dispatch-client-error"
                                error={form.errors.client}
                            />
                        </div>

                        <InputField
                            id="direct-dispatch-scope"
                            label="Job title"
                            value={form.data.title}
                            error={form.errors.title}
                            onChange={(value) => form.setData('title', value)}
                            placeholder={intakeData.titlePlaceholder}
                            required
                        />

                        <fieldset id="direct-dispatch-priority">
                            <legend className="text-[13px] font-semibold text-ink">
                                Priority
                            </legend>
                            <div className="mt-1.5 flex flex-wrap gap-2">
                                {PRIORITIES.map(([value, label]) => {
                                    const active = form.data.priority === value;

                                    return (
                                        <button
                                            key={value}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() =>
                                                form.setData('priority', value)
                                            }
                                            className={cn(
                                                'inline-flex min-h-11 w-[104px] items-center gap-1 rounded-lg border px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                                active
                                                    ? 'border-ink bg-ink text-white'
                                                    : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                                            )}
                                        >
                                            {active && (
                                                <Check
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            )}
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>
                            <FieldError
                                id="direct-dispatch-priority-error"
                                error={form.errors.priority}
                            />
                        </fieldset>

                        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                            <DateTimePicker
                                id="direct-dispatch-scheduled-start"
                                label="Window start"
                                value={form.data.scheduled_start}
                                error={form.errors.scheduled_start}
                                onChange={(value) =>
                                    form.setData('scheduled_start', value)
                                }
                                required
                            />
                            <DateTimePicker
                                id="direct-dispatch-scheduled-end"
                                label="Window end"
                                value={form.data.scheduled_end}
                                error={form.errors.scheduled_end}
                                onChange={(value) =>
                                    form.setData('scheduled_end', value)
                                }
                                required
                            />
                        </div>

                        <InputField
                            id="direct-dispatch-site"
                            label="Site address"
                            value={form.data.site}
                            error={form.errors.site}
                            onChange={(value) => form.setData('site', value)}
                            placeholder="e.g. Batangas Port Terminal"
                            required
                        />
                    </div>

                    <section
                        id="direct-dispatch-resource-requirements"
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
                                pinned={[
                                    'personnel.crane_operator',
                                    'assets.mobile_crane',
                                ]}
                                value={form.data.resource_requirements}
                                onChange={(value) =>
                                    form.setData('resource_requirements', value)
                                }
                            />
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            Minimum plan: {resourceTotals.personnel} crew ·{' '}
                            {resourceTotals.assets} equipment. A draft can be
                            saved without it; activation needs both.
                        </p>
                        <FieldError
                            id="direct-dispatch-resource-requirements-error"
                            error={form.errors.resource_requirements}
                        />
                    </section>

                    <details
                        className="group mt-5 border-t border-divider pt-4"
                        open={moreOpen}
                        onToggle={(event) =>
                            setMoreOpen(event.currentTarget.open)
                        }
                    >
                        <summary className="cursor-pointer text-[13px] font-semibold text-ink marker:text-ink-soft">
                            More job details · work type, brief, site notes
                        </summary>
                        <div className="mt-4 space-y-5">
                            <section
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
                                            Select the operational stream used
                                            to tailor the future job brief.
                                        </p>
                                    </div>
                                    <span className="rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-ink-soft">
                                        Reference prefix{' '}
                                        {intakeData.referencePrefix}
                                    </span>
                                </div>

                                <div className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2">
                                    {DIRECT_DISPATCH_WORK_TYPES.map(
                                        (workType) => {
                                            const active =
                                                form.data.work_stream ===
                                                workType.id;

                                            return (
                                                <button
                                                    key={workType.id}
                                                    type="button"
                                                    aria-pressed={active}
                                                    onClick={() =>
                                                        setWorkStream(
                                                            workType.id,
                                                        )
                                                    }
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
                                        },
                                    )}
                                </div>

                                {form.data.work_stream === 'service' && (
                                    <fieldset className="mt-4 border-t border-line/70 pt-4">
                                        <legend className="text-xs font-semibold text-ink">
                                            Equipment subtype
                                        </legend>
                                        <div className="mt-2 flex min-w-0 flex-wrap gap-2">
                                            {DIRECT_DISPATCH_SUBTYPES.map(
                                                (subtype) => {
                                                    const active =
                                                        form.data
                                                            .equipment_subtype ===
                                                        subtype.id;

                                                    return (
                                                        <button
                                                            key={subtype.id}
                                                            type="button"
                                                            aria-pressed={
                                                                active
                                                            }
                                                            onClick={() =>
                                                                setEquipmentSubtype(
                                                                    subtype.id,
                                                                )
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
                                                },
                                            )}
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
                                        description={
                                            intakeData.requirementDescription
                                        }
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
                                    These are requirements to include in a
                                    future job brief. They are not completed
                                    inspections or proof that a check has
                                    already happened.
                                </p>

                                <div
                                    id="direct-dispatch-requirements"
                                    tabIndex={-1}
                                    className="mt-4 grid min-w-0 gap-2.5 sm:grid-cols-2"
                                    aria-invalid={
                                        form.errors.requirements
                                            ? 'true'
                                            : undefined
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
                                        Recommended requirements are selected by
                                        default. Use the checkboxes to adjust
                                        the future job brief.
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
                                                    toggleRequirement(
                                                        requirement,
                                                    )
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
                                                setCustomRequirement(
                                                    event.target.value,
                                                )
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
                                        <Plus
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                        Add requirement
                                    </Button>
                                </div>
                                <TextAreaField
                                    id="direct-dispatch-site-notes"
                                    label="Site notes"
                                    value={form.data.site_notes}
                                    error={form.errors.site_notes}
                                    onChange={(value) =>
                                        form.setData('site_notes', value)
                                    }
                                    hint="Optional context for dispatch planning"
                                    className="mt-4"
                                    placeholder="Access notes, gate instructions, or other planning context"
                                />
                            </section>
                        </div>
                    </details>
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

            <div className="fixed right-0 bottom-0 left-0 z-20 flex h-[72px] items-center justify-between gap-3 border-t border-line bg-surface px-4 shadow-(--shadow-panel) min-[840px]:left-[232px] md:px-6">
                <p className="hidden text-xs text-ink-soft sm:block">
                    Saved as a draft — nothing reaches the field until you
                    activate.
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

            <DestructiveDialog
                open={pendingExitReason !== null}
                onClose={() => setPendingExitReason(null)}
                title="Discard direct dispatch draft?"
                consequence={DIRECT_DISPATCH_DISCARD_MESSAGE}
                safeLabel="Keep editing"
                confirmLabel="Discard draft"
                onConfirm={() => {
                    if (!pendingExitReason) {
                        return;
                    }

                    const reason = pendingExitReason;
                    setPendingExitReason(null);
                    performExit(reason, true);
                }}
            />
        </section>
    );
}

const V3_FIELD =
    'mt-1.5 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

const PRIORITIES: Array<[DirectDispatchFormData['priority'], string]> = [
    ['routine', 'Routine'],
    ['priority', 'Priority'],
    ['emergency', 'Emergency'],
];

const WORKFLOW: Array<[string, string]> = [
    [
        '1. Save Draft',
        'A draft may be saved incomplete; activation needs a complete resource plan.',
    ],
    [
        '2. Assign crew & equipment',
        'Pick eligible operators and units with live credential and overlap checks.',
    ],
    [
        '3. Activate to field',
        'Server rechecks inspections, permits, and maintenance before notifying crew.',
    ],
];

function SectionHeading({
    id,
    step,
    title,
    description,
}: {
    id: string;
    step?: number;
    title: string;
    description: string;
}) {
    return (
        <div className="flex min-w-0 items-start gap-2.5">
            {step !== undefined && (
                <span
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-surface tabular-nums"
                    aria-hidden="true"
                >
                    {step}
                </span>
            )}
            <div className="min-w-0">
                <h2 id={id} className="text-sm font-semibold text-ink">
                    {title}
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-ink-soft">
                    {description}
                </p>
            </div>
        </div>
    );
}

function InputField({
    id,
    label,
    value,
    error,
    onChange,
    className,
    required,
    ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
    required?: boolean;
}) {
    const errorId = `${id}-error`;

    return (
        <label
            className={cn(
                'block min-w-0 text-[13px] font-semibold text-ink',
                className,
            )}
        >
            {label}
            {required && <span className="ml-1">*</span>}
            <input
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={error ? errorId : undefined}
                className={cn(
                    V3_FIELD,
                    'font-normal',
                    error && 'border-danger',
                )}
                required={required}
                {...props}
            />
            <FieldError id={errorId} error={error} />
        </label>
    );
}

function TextAreaField({
    id,
    label,
    value,
    error,
    onChange,
    hint,
    className,
    ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
    id: string;
    label: string;
    value: string;
    error?: string;
    onChange: (value: string) => void;
    hint?: string;
    className?: string;
}) {
    const errorId = `${id}-error`;
    const hintId = `${id}-hint`;

    return (
        <label
            className={cn('min-w-0 text-sm font-medium text-ink', className)}
        >
            {label}
            {hint && (
                <span
                    id={hintId}
                    className="ml-2 text-xs font-normal text-ink-soft"
                >
                    {hint}
                </span>
            )}
            <textarea
                id={id}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                rows={4}
                aria-invalid={error ? 'true' : undefined}
                aria-describedby={
                    [hint ? hintId : null, error ? errorId : null]
                        .filter(Boolean)
                        .join(' ') || undefined
                }
                className={cn(
                    'mt-1 w-full resize-y rounded-lg border bg-surface px-3 py-2 text-sm transition-colors focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden',
                    error
                        ? 'border-danger'
                        : 'border-line-strong hover:border-ink-soft',
                )}
                {...props}
            />
            <FieldError id={errorId} error={error} />
        </label>
    );
}

function RequirementCheckbox({
    id,
    label,
    checked,
    onChange,
    className,
}: {
    id: string;
    label: string;
    checked: boolean;
    onChange: () => void;
    className?: string;
}) {
    return (
        <label
            className={cn(
                'group flex min-h-[52px] min-w-0 cursor-pointer items-center gap-3 rounded-xl border p-3 text-left text-xs transition-colors focus-within:border-focus-ring focus-within:ring-2 focus-within:ring-focus-ring focus-within:ring-offset-2',
                checked
                    ? 'border-brand-strong bg-brand-soft/80 text-ink shadow-xs'
                    : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-surface-subtle',
                className,
            )}
        >
            <input
                id={id}
                type="checkbox"
                checked={checked}
                onChange={onChange}
                className="sr-only"
                aria-label={label}
                aria-checked={checked}
            />
            <span
                className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors',
                    checked
                        ? 'border-brand-strong bg-brand-strong text-white dark:text-brand-contrast'
                        : 'border-line-strong bg-surface group-hover:border-brand-strong/60',
                )}
                aria-hidden="true"
            >
                {checked && (
                    <Check
                        className="h-3.5 w-3.5 stroke-[2.75]"
                        aria-hidden="true"
                    />
                )}
            </span>
            <span className="min-w-0 flex-1 leading-snug break-words text-ink">
                {label}
            </span>
        </label>
    );
}

/** v3 F02: what to fix, each line jumping to its field. */
function ErrorSummary({ errors }: { errors: Array<[string, string]> }) {
    const focusField = (key: string) => {
        const field = key.split('.')[0];
        const id =
            DIRECT_DISPATCH_FIELD_IDS[field] ?? DIRECT_DISPATCH_FIELD_IDS[key];
        const element = id ? document.getElementById(id) : null;

        if (element instanceof HTMLElement) {
            element.focus();
        }
    };

    return (
        <div
            aria-labelledby="direct-dispatch-error-summary"
            className="flex gap-3 rounded-xl bg-danger-soft px-4 pt-3.5 pb-4 shadow-[inset_0_0_0_2px_var(--color-danger)]"
        >
            <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                aria-hidden="true"
            />
            <div className="min-w-0">
                <p
                    id="direct-dispatch-error-summary"
                    className="text-sm font-bold text-danger"
                >
                    There is a problem — fix {errors.length}{' '}
                    {errors.length === 1 ? 'field' : 'fields'} before saving
                </p>
                <ul className="mt-2.5 space-y-2">
                    {errors.map(([key, message]) => (
                        <li key={key}>
                            <button
                                type="button"
                                onClick={() => focusField(key)}
                                className="text-left text-[13px] font-semibold text-danger underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                • {message}
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}

function FieldError({ id, error }: { id: string; error?: string }) {
    if (!error) {
        return null;
    }

    return (
        <span
            id={id}
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
            className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-danger"
        >
            <TriangleAlert
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
            />
            {error}
        </span>
    );
}
