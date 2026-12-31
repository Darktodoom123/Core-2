import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useId, useState } from 'react';
import { BreakGlassDialog, Button, Modal } from '@/components/ui';
import { FLEET_SAVE_PROPS } from '@/components/workspace/fleet/fleet-helpers';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import { formatDate, formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { rejectedCheckReason, repairLine } from './post-repair-check';
import type { ReleasableOrder } from './post-repair-check';

export type ReleasePath = 'verified' | 'override';

interface ReleaseToServiceDialogProps {
    assetCode: string;
    order: ReleasableOrder;
    /** A passing post-repair verification follows the repair completion. */
    verified: boolean;
    canOverride: boolean;
    hasOverduePmBlocker?: boolean;
    onClose: () => void;
    onReleased?: (path: ReleasePath) => void;
}

const SERVER_ERROR_KEYS = [
    'status',
    'completed_at',
    'inspection',
    'override_reason',
    'error',
] as const;

function splitList(text: string, separator: string): string[] {
    return text
        .split(separator)
        .map((part) => part.trim())
        .filter((part) => part !== '');
}

/** What BR-AST-005 still needs before the normal release can succeed. */
function missingSteps(order: ReleasableOrder, verified: boolean): string[] {
    if (order.dispatch_blocking && !order.completed_at) {
        return [
            'Repair completion: record it on this work order in the Work orders tab.',
            'Passing post-repair verification: after the repair, record it in the Inspections tab.',
        ];
    }

    if (verified) {
        return [];
    }

    const rejected = rejectedCheckReason(order.post_repair_check);

    if (rejected) {
        return [rejected];
    }

    const completed = order.completed_at
        ? ` completed on ${formatDateTime(order.completed_at)}`
        : '';

    return [
        `Passing post-repair verification: record it in the Inspections tab after the repair${completed}. Routine DVIRs do not count.`,
    ];
}

/**
 * The one release form (BR-AST-005): the normal verified release first, and the
 * managerial override as a separate step with its own typed reason.
 */
export function ReleaseToServiceDialog({
    assetCode,
    order,
    verified,
    canOverride,
    hasOverduePmBlocker = false,
    onClose,
    onReleased,
}: ReleaseToServiceDialogProps) {
    const [confirmingOverride, setConfirmingOverride] = useState(false);
    const formId = useId();
    const workId = useId();
    const workErrorId = useId();
    const form = useForm({
        work_performed: order.work_performed.join('\n'),
        parts: '',
        remarks: '',
        next_due_at: '',
    });
    const errors = form.errors as Record<string, string | undefined>;
    const serverErrors = SERVER_ERROR_KEYS.flatMap((key) => errors[key] ?? []);
    const missing = missingSteps(order, verified);
    const hasNoRepair = !order.completed_at;

    const hasWork = () => {
        if (splitList(form.data.work_performed, '\n').length > 0) {
            return true;
        }

        form.setError('work_performed', 'Enter the work performed.');
        document.getElementById(workId)?.focus();

        return false;
    };

    const post = (path: ReleasePath, reason?: string) => {
        form.transform((data) => ({
            work_performed: splitList(data.work_performed, '\n'),
            // Left out when empty: the server keeps the parts recorded with the repair.
            ...(data.parts.trim() ? { parts: splitList(data.parts, ',') } : {}),
            remarks: data.remarks || order.remarks,
            next_due_at:
                data.next_due_at || order.next_due_at?.slice(0, 10) || null,
            ...(path === 'override'
                ? { managerial_override: true, override_reason: reason }
                : {}),
        }));
        form.post(`/operations/maintenance/${order.id}/release`, {
            only: FLEET_SAVE_PROPS,
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                onReleased?.(path);
                onClose();
            },
            onError: () => setConfirmingOverride(false),
        });
    };

    const submitVerified = (event: FormEvent) => {
        event.preventDefault();

        if (hasWork()) {
            post('verified');
        }
    };

    return (
        <>
            <Modal
                open={!confirmingOverride}
                onClose={onClose}
                title={`Release ${assetCode} to service`}
                description={`Work order #${order.id} · ${order.defect}`}
                size="sm"
                closeOnBackdrop={false}
                closeOnEscape={!form.processing}
                contentClassName="p-5 sm:p-6"
                footer={
                    <div className="flex w-full flex-col-reverse justify-end gap-2 sm:flex-row">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={onClose}
                            disabled={form.processing}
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
                                ? 'Releasing…'
                                : 'Release to service'}
                        </Button>
                    </div>
                }
            >
                <form
                    id={formId}
                    onSubmit={submitVerified}
                    className="space-y-4"
                    noValidate
                >
                    <div
                        className={cn(
                            'rounded-lg border px-3.5 py-2.5 text-xs leading-5',
                            missing.length === 0
                                ? 'border-line bg-surface-subtle text-ink'
                                : 'border-warning/30 bg-warning-soft/60 text-warning-strong',
                        )}
                    >
                        {missing.length === 0 ? (
                            <p>
                                Passing post-repair verification inspection
                                recorded after repair completion.
                            </p>
                        ) : (
                            <>
                                <p className="font-semibold">
                                    Still needed before release
                                </p>
                                <ul className="mt-1 list-disc pl-4">
                                    {missing.map((step) => (
                                        <li key={step}>{step}</li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </div>

                    {(order.work_performed.length > 0 ||
                        order.parts.length > 0) && (
                        <dl className="space-y-1 text-xs text-ink-soft">
                            {order.work_performed.length > 0 && (
                                <div>
                                    <dt className="inline font-medium">
                                        Recorded work:{' '}
                                    </dt>
                                    <dd className="inline text-ink">
                                        {order.work_performed.join('; ')}
                                    </dd>
                                </div>
                            )}
                            {order.parts.length > 0 && (
                                <div>
                                    <dt className="inline font-medium">
                                        Recorded parts:{' '}
                                    </dt>
                                    <dd className="inline text-ink">
                                        {order.parts.join(', ')}
                                    </dd>
                                </div>
                            )}
                        </dl>
                    )}

                    <div>
                        <label
                            htmlFor={workId}
                            className="block text-sm font-medium text-ink"
                        >
                            Work performed * (one task per line)
                        </label>
                        <textarea
                            id={workId}
                            rows={3}
                            data-autofocus
                            required
                            value={form.data.work_performed}
                            aria-invalid={
                                errors.work_performed ? true : undefined
                            }
                            aria-describedby={
                                errors.work_performed ? workErrorId : undefined
                            }
                            onChange={(e) =>
                                form.setData('work_performed', e.target.value)
                            }
                            className="mt-1 w-full rounded-lg border border-line-strong bg-surface p-2.5 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                        />
                        {errors.work_performed && (
                            <p
                                id={workErrorId}
                                role="alert"
                                className="mt-1 text-xs font-semibold text-danger"
                            >
                                {errors.work_performed}
                            </p>
                        )}
                    </div>
                    <FleetInput
                        label="Parts used (comma separated; empty keeps the recorded parts)"
                        error={errors.parts}
                        value={form.data.parts}
                        onChange={(v) => form.setData('parts', v)}
                    />
                    <div>
                        <FleetInput
                            label="Next preventive maintenance due (optional)"
                            type="date"
                            error={errors.next_due_at}
                            value={form.data.next_due_at}
                            onChange={(v) => form.setData('next_due_at', v)}
                        />
                        <p
                            className={cn(
                                'mt-1 text-xs',
                                hasOverduePmBlocker
                                    ? 'text-warning-strong'
                                    : 'text-ink-soft',
                            )}
                        >
                            {hasOverduePmBlocker
                                ? 'Enter a future preventive maintenance due date to clear the overdue PM block.'
                                : order.next_due_at
                                  ? `Empty keeps ${formatDate(order.next_due_at)}.`
                                  : 'No next date is recorded.'}
                        </p>
                    </div>
                    <FleetInput
                        label="Remarks"
                        error={errors.remarks}
                        value={form.data.remarks}
                        onChange={(v) => form.setData('remarks', v)}
                    />

                    {serverErrors.length > 0 && (
                        <div
                            role="alert"
                            className="space-y-1 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-semibold text-danger-strong"
                        >
                            {serverErrors.map((message) => (
                                <p key={message}>{message}</p>
                            ))}
                        </div>
                    )}

                    {canOverride && !verified && (
                        <section className="border-t border-line pt-4">
                            <h4 className="text-sm font-semibold text-ink">
                                Managerial override
                            </h4>
                            <p className="mt-1 text-xs leading-5 text-ink-soft">
                                Returns the unit to service without post-repair
                                verification. You must give a reason, and it is
                                recorded with your name.
                                {hasNoRepair &&
                                    ' If no repair was done, write "No repair done" under Work performed.'}
                            </p>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="mt-2 min-h-11"
                                disabled={form.processing}
                                onClick={() => {
                                    if (hasWork()) {
                                        form.clearErrors();
                                        setConfirmingOverride(true);
                                    }
                                }}
                            >
                                Release by managerial override…
                            </Button>
                        </section>
                    )}
                </form>
            </Modal>

            <BreakGlassDialog
                open={confirmingOverride}
                onClose={() => setConfirmingOverride(false)}
                title={`Release ${assetCode} by managerial override`}
                consequence="You are releasing this unit without a post-repair verification."
                impactItems={[
                    `Open defect: ${order.defect}`,
                    repairLine(order),
                    order.needs_workshop_inspection
                        ? 'Dispatch stays blocked until a passing workshop inspection is recorded.'
                        : 'This work order will no longer stop the unit from being dispatched.',
                    'Your name, the time and your reason are recorded.',
                ]}
                confirmIdentifier={assetCode}
                identifierLabel="Type the unit code to confirm"
                reasonLabel="Override reason"
                confirmLabel={
                    hasNoRepair
                        ? 'Release with open defect'
                        : 'Release by override'
                }
                busy={form.processing}
                onConfirm={({ reason }) => post('override', reason)}
            />
        </>
    );
}
