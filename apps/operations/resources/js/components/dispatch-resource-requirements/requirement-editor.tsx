import { router, useForm } from '@inertiajs/react';
import { AlertTriangle, UserCheck } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Modal } from '@/components/ui';
import type {
    DispatchJobViewModel,
    DispatchResourceRequirements,
} from '@/types/workspace';
import {
    emptyResourceRequirements,
    mergeRequirements,
    ResourceRequirementFields,
    resourceRequirementTotals,
} from './requirement-fields';

export function ResourceRequirementEditor({
    job,
    canEdit,
    open,
    onOpenChange,
    modalOnly = false,
}: {
    job: DispatchJobViewModel;
    canEdit: boolean;
    /** Controls the F18 modal externally (v3 M14 action bar). */
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    /** Render only the F18 modal without the inline summary section. */
    modalOnly?: boolean;
}) {
    const [localEditing, setLocalEditing] = useState(false);
    const [reloading, setReloading] = useState(false);
    const editing = open ?? localEditing;
    const setEditing = (next: boolean) => {
        (onOpenChange ?? setLocalEditing)(next);
    };
    const form = useForm<{
        version: number;
        resource_requirements: DispatchResourceRequirements;
    }>({
        version: job.version,
        resource_requirements:
            job.resource_requirements ?? emptyResourceRequirements(),
    });
    // The plan the form was filled from. A newer dispatch may arrive while it is
    // open; saving with that version would drop the other change unseen.
    const [opened, setOpened] = useState({
        version: job.version,
        requirements: job.resource_requirements ?? emptyResourceRequirements(),
    });
    const [theirs, setTheirs] = useState<string[] | null>(null);
    const recorded = job.resource_requirements;
    const totals = recorded ? resourceRequirementTotals(recorded) : null;
    const formId = `dispatch-requirements-form-${job.id}`;
    const versionConflict = Boolean(form.errors.version);

    if (!editing && opened.version !== job.version) {
        const requirements =
            job.resource_requirements ?? emptyResourceRequirements();
        setOpened({ version: job.version, requirements });
        form.setData({
            version: job.version,
            resource_requirements: requirements,
        });
    }

    const closeModal = () => {
        setTheirs(null);
        form.setData({
            version: job.version,
            resource_requirements:
                job.resource_requirements ?? emptyResourceRequirements(),
        });
        form.clearErrors();
        setEditing(false);
    };

    const reloadAndReapply = () => {
        setReloading(true);
        router.reload({
            only: ['job', 'activation', 'capabilities'],
            onSuccess: (page) => {
                const latest = (page.props as { job?: DispatchJobViewModel })
                    .job;

                if (!latest) {
                    return;
                }

                const requirements =
                    latest.resource_requirements ?? emptyResourceRequirements();
                const result = mergeRequirements(
                    opened.requirements,
                    form.data.resource_requirements,
                    requirements,
                );
                form.setData('resource_requirements', result.merged);
                form.clearErrors();
                setTheirs(result.theirs);
                setOpened({ version: latest.version, requirements });
            },
            onFinish: () => setReloading(false),
        });
    };

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            version: opened.version,
        }));
        form.patch(
            `/operations/dispatch-jobs/${job.id}/resource-requirements`,
            {
                preserveScroll: true,
                onSuccess: () => {
                    setTheirs(null);
                    setEditing(false);
                },
            },
        );
    };

    const editorModal = (
        /* F18 / F18e · Edit resource requirements modal (540px) */
        <Modal
            open={editing && canEdit}
            onClose={
                form.processing || reloading ? () => undefined : closeModal
            }
            title="Edit resource requirements"
            description={
                versionConflict
                    ? `${job.reference} · ${job.status.label}`
                    : `${job.reference} · ${job.status.label} · Only Draft or Scheduled jobs can be edited.`
            }
            icon={
                versionConflict ? (
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                ) : (
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                )
            }
            iconTone={versionConflict ? 'warning' : 'neutral'}
            cardClassName="max-w-[540px]"
            closeOnBackdrop={false}
            closeOnEscape={!form.processing && !reloading}
            footer={
                versionConflict ? (
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            disabled={reloading}
                            onClick={closeModal}
                        >
                            Discard my edits
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            size="lg"
                            disabled={reloading}
                            onClick={reloadAndReapply}
                        >
                            {reloading ? 'Reloading…' : 'Reload and reapply'}
                        </Button>
                    </>
                ) : (
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            disabled={form.processing}
                            onClick={closeModal}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            form={formId}
                            variant="primary"
                            size="lg"
                            disabled={form.processing}
                        >
                            {form.processing ? 'Saving…' : 'Save requirements'}
                        </Button>
                    </>
                )
            }
        >
            <form
                id={formId}
                onSubmit={save}
                className="space-y-4"
                aria-busy={form.processing || reloading}
            >
                <ResourceRequirementFields
                    idPrefix="dispatch-detail"
                    value={form.data.resource_requirements}
                    onChange={(value) =>
                        form.setData('resource_requirements', value)
                    }
                />
                {theirs !== null && !versionConflict && (
                    <p
                        role="status"
                        className="rounded-xl border border-warning-edge bg-warning-soft px-3.5 py-3 text-[13px] text-ink"
                    >
                        {theirs.length > 0
                            ? `Someone else saved: ${theirs.join(', ')}. The counts above include it. Check them, then save.`
                            : 'The other change did not touch these counts. Check them, then save.'}
                    </p>
                )}
                {versionConflict ? (
                    <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-xl border border-warning-edge bg-warning-soft px-3.5 py-3 text-[13px] text-ink"
                    >
                        <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                            aria-hidden="true"
                        />
                        <p>
                            {form.errors.version ||
                                'Changed elsewhere. Your edits are kept — reload the latest dispatch and reapply your numbers, or discard your edits.'}
                        </p>
                    </div>
                ) : Object.keys(form.errors).length > 0 ? (
                    <p
                        role="alert"
                        className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
                    >
                        {Object.values(form.errors).join(' ')}
                    </p>
                ) : null}
                <p className="text-xs text-muted">
                    {versionConflict
                        ? 'Reload to see what the other person saved. The counts you typed are kept.'
                        : 'Changing requirements does not remove saved crew automatically; Readiness rechecks on save.'}
                </p>
            </form>
        </Modal>
    );

    if (modalOnly) {
        return editorModal;
    }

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

            {editorModal}
        </section>
    );
}
