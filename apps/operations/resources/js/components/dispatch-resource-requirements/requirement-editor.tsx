import { useForm } from '@inertiajs/react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Modal } from '@/components/ui';
import type {
    DispatchJobViewModel,
    DispatchResourceRequirements,
} from '@/types/workspace';
import {
    emptyResourceRequirements,
    ResourceRequirementFields,
    resourceRequirementTotals,
} from './requirement-fields';

export function ResourceRequirementEditor({
    job,
    canEdit,
}: {
    job: DispatchJobViewModel;
    canEdit: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const form = useForm<{
        version: number;
        resource_requirements: DispatchResourceRequirements;
    }>({
        version: job.version,
        resource_requirements:
            job.resource_requirements ?? emptyResourceRequirements(),
    });
    const recorded = job.resource_requirements;
    const totals = recorded ? resourceRequirementTotals(recorded) : null;
    const formId = `dispatch-requirements-form-${job.id}`;

    const closeModal = () => {
        form.reset();
        form.clearErrors();
        setEditing(false);
    };

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        form.patch(
            `/operations/dispatch-jobs/${job.id}/resource-requirements`,
            {
                preserveScroll: true,
                onSuccess: () => setEditing(false),
            },
        );
    };

    return (
        <section
            className="rounded-xl border border-line bg-surface p-4"
            aria-labelledby="dispatch-resource-requirements-heading"
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3
                        id="dispatch-resource-requirements-heading"
                        className="text-base font-semibold text-ink"
                    >
                        Required crew and equipment
                    </h3>
                    <p className="mt-1 text-sm text-ink-soft">
                        Activation compares these minimum quantities with active
                        assignments.
                    </p>
                </div>
                {canEdit && (
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditing(true)}
                    >
                        {recorded ? 'Edit requirements' : 'Record requirements'}
                    </Button>
                )}
            </div>
            {recorded ? (
                <p className="mt-3 text-sm text-ink">
                    Minimum plan: {totals?.personnel ?? 0} crew ·{' '}
                    {totals?.assets ?? 0} equipment
                </p>
            ) : (
                <p className="mt-3 text-sm text-warning-strong">
                    Typed requirements have not been recorded for this direct
                    dispatch.
                </p>
            )}
            {recorded && (
                <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">
                    {Object.entries(recorded.personnel)
                        .filter(([, count]) => count > 0)
                        .map(([type, count]) => (
                            <li key={`personnel-${type}`}>
                                {count} {type.replace('_', ' ')} crew
                            </li>
                        ))}
                    {Object.entries(recorded.assets)
                        .filter(([, count]) => count > 0)
                        .map(([type, count]) => (
                            <li key={`asset-${type}`}>
                                {count} {type.replace('_', ' ')} equipment
                            </li>
                        ))}
                </ul>
            )}

            {/* F18 · Edit resource requirements modal (520px) */}
            <Modal
                open={editing && canEdit}
                onClose={closeModal}
                title="Edit resource requirements"
                description={`${job.reference} · ${job.status.label} · minimum counts`}
                size="sm"
                closeOnBackdrop={false}
                footer={
                    <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <p className="max-w-xs text-xs leading-5 text-ink-soft">
                            Readiness is rechecked after saving. If someone
                            saved first, you are asked to reload.
                        </p>
                        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeModal}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form={formId}
                                variant="primary"
                                disabled={form.processing}
                            >
                                {form.processing
                                    ? 'Saving…'
                                    : 'Save requirements'}
                            </Button>
                        </div>
                    </div>
                }
            >
                <form id={formId} onSubmit={save} className="space-y-4">
                    <ResourceRequirementFields
                        idPrefix="dispatch-detail"
                        value={form.data.resource_requirements}
                        onChange={(value) =>
                            form.setData('resource_requirements', value)
                        }
                    />
                    {Object.keys(form.errors).length > 0 && (
                        <p role="alert" className="text-sm text-danger-strong">
                            {Object.values(form.errors).join(' ')}
                        </p>
                    )}
                </form>
            </Modal>
        </section>
    );
}
