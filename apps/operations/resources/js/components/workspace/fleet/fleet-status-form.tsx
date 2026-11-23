import { useForm } from '@inertiajs/react';
import { ShieldAlert } from 'lucide-react';
import type { FormEvent } from 'react';
import React, { useId, useRef, useState } from 'react';
import { Button, InlineNotice, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { AssetStatusValue, AssetViewModel } from '@/types/workspace';

export interface FleetStatusFormProps {
    asset: AssetViewModel;
    canUpdate: boolean;
    onOpenStatusModal?: () => void;
    statusSuccessMessage?: string | null;
    hideTrigger?: boolean;
}

const ASSET_STATUS_OPTIONS: Array<{
    value: AssetStatusValue;
    label: string;
}> = [
    { value: 'available', label: 'Available' },
    { value: 'ready_for_service', label: 'Ready for Service' },
    { value: 'under_inspection', label: 'Under Inspection' },
    { value: 'under_maintenance', label: 'Under Maintenance' },
    { value: 'awaiting_parts', label: 'Awaiting Parts' },
    { value: 'unavailable', label: 'Unavailable' },
];

function formatStatusLabel(status: AssetStatusValue): string {
    return (
        ASSET_STATUS_OPTIONS.find((option) => option.value === status)?.label ??
        status
            .replaceAll('_', ' ')
            .replace(/\b\w/g, (character) => character.toUpperCase())
    );
}

export interface FleetStatusModalProps {
    asset: AssetViewModel;
    open: boolean;
    hasActiveSos?: boolean;
    onClose: () => void;
    onSuccessMessage?: (message: string) => void;
}

export function FleetStatusModal({
    asset,
    open,
    hasActiveSos,
    onClose,
    onSuccessMessage,
}: FleetStatusModalProps) {
    const [clientReasonError, setClientReasonError] = useState<string | null>(
        null,
    );
    const reasonRef = useRef<HTMLTextAreaElement | null>(null);
    const formId = useId();
    const statusSelectId = useId();
    const statusErrorId = useId();
    const reasonId = useId();
    const reasonErrorId = useId();
    const auditNoteId = useId();

    const form = useForm<{
        status: AssetStatusValue;
        reason: string;
    }>({
        status: asset.status.value,
        reason: '',
    });

    const reasonError = clientReasonError ?? form.errors.reason ?? null;

    const handleClose = () => {
        if (form.processing) {
            return;
        }

        setClientReasonError(null);
        form.clearErrors();
        form.reset();
        onClose();
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();

        if (!form.data.reason.trim()) {
            setClientReasonError(
                'Please enter a reason for changing the asset status.',
            );
            reasonRef.current?.focus();

            return;
        }

        setClientReasonError(null);
        form.post(`/operations/assets/${asset.id}/status`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                const nextStatusLabel = formatStatusLabel(form.data.status);

                form.setDefaults({ status: form.data.status, reason: '' });
                form.reset();
                setClientReasonError(null);
                onSuccessMessage?.(`Status updated to ${nextStatusLabel}.`);
                onClose();
            },
        });
    };

    return (
        <Modal
            open={open}
            onClose={handleClose}
            title="Change status"
            description={`${asset.code} · now ${asset.status.label}`}
            size="md"
            hasActiveSos={hasActiveSos}
            closeOnBackdrop={!form.processing}
            closeOnEscape={!form.processing}
            contentClassName="overscroll-contain space-y-4"
            footer={
                <div className="flex w-full items-center justify-end gap-3">
                    <Button
                        type="button"
                        variant="secondary"
                        autoFocus
                        onClick={handleClose}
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
                        {form.processing ? 'Updating…' : 'Change status'}
                    </Button>
                </div>
            }
        >
            <form
                id={formId}
                onSubmit={submit}
                className="space-y-4"
                noValidate
                aria-busy={form.processing}
            >
                <div>
                    <label
                        htmlFor={statusSelectId}
                        className="block text-sm font-medium text-ink"
                    >
                        New status{' '}
                        <span className="text-danger" aria-hidden="true">
                            *
                        </span>
                    </label>
                    <select
                        id={statusSelectId}
                        name="status"
                        required
                        value={form.data.status}
                        onChange={(e) => {
                            form.clearErrors('status');
                            form.setData(
                                'status',
                                e.target.value as AssetStatusValue,
                            );
                        }}
                        aria-invalid={form.errors.status ? 'true' : undefined}
                        aria-describedby={
                            form.errors.status ? statusErrorId : undefined
                        }
                        className={cn(
                            'mt-1.5 h-11 w-full rounded-lg border bg-surface px-3 text-sm text-ink transition-colors focus-visible:ring-2 focus-visible:outline-hidden',
                            form.errors.status
                                ? 'border-danger focus-visible:border-danger focus-visible:ring-danger'
                                : 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring',
                        )}
                    >
                        {ASSET_STATUS_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                    {form.errors.status && (
                        <p
                            id={statusErrorId}
                            role="alert"
                            className="mt-1.5 text-xs font-medium text-danger"
                        >
                            {form.errors.status}
                        </p>
                    )}
                </div>

                {form.data.status !== asset.status.value && (
                    <p className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-xs text-ink">
                        This will change the recorded status from{' '}
                        <span className="font-semibold">
                            {asset.status.label}
                        </span>{' '}
                        to{' '}
                        <span className="font-semibold">
                            {formatStatusLabel(form.data.status)}
                        </span>
                        .
                    </p>
                )}

                <div>
                    <label
                        htmlFor={reasonId}
                        className="block text-sm font-medium text-ink"
                    >
                        Reason{' '}
                        <span className="text-danger" aria-hidden="true">
                            *
                        </span>
                    </label>
                    <textarea
                        ref={reasonRef}
                        id={reasonId}
                        name="reason"
                        rows={3}
                        required
                        value={form.data.reason}
                        onChange={(e) => {
                            if (clientReasonError) {
                                setClientReasonError(null);
                            }

                            if (form.errors.reason) {
                                form.clearErrors('reason');
                            }

                            form.setData('reason', e.target.value);
                        }}
                        placeholder="Explain why the operational status is changing..."
                        aria-invalid={reasonError ? 'true' : undefined}
                        aria-describedby={
                            reasonError
                                ? `${reasonErrorId} ${auditNoteId}`
                                : auditNoteId
                        }
                        className={cn(
                            'mt-1.5 block w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:ring-2 focus-visible:outline-hidden',
                            reasonError
                                ? 'border-danger focus-visible:border-danger focus-visible:ring-danger'
                                : 'border-line-strong focus-visible:border-focus-ring focus-visible:ring-focus-ring',
                        )}
                    />
                    {reasonError && (
                        <p
                            id={reasonErrorId}
                            role="alert"
                            aria-live="assertive"
                            aria-atomic="true"
                            className="mt-1.5 text-xs font-medium text-danger"
                        >
                            {reasonError}
                        </p>
                    )}
                    <p
                        id={auditNoteId}
                        className="mt-1.5 text-xs text-ink-soft"
                    >
                        Saved in the audit trail
                    </p>
                </div>
            </form>
        </Modal>
    );
}

export function FleetStatusForm({
    asset,
    canUpdate,
    onOpenStatusModal,
    statusSuccessMessage = null,
    hideTrigger = false,
}: FleetStatusFormProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [localSuccessMessage, setLocalSuccessMessage] = useState<
        string | null
    >(null);
    const successMessage = statusSuccessMessage ?? localSuccessMessage;

    const openModal = () => {
        if (onOpenStatusModal) {
            onOpenStatusModal();

            return;
        }

        setLocalSuccessMessage(null);
        setIsOpen(true);
    };

    if (!canUpdate) {
        return (
            <section
                aria-labelledby={`asset-status-form-heading-${asset.id}`}
                className="border-t border-line pt-5 @lg:border-t-0 @lg:border-l @lg:pt-0 @lg:pl-8"
            >
                <h3
                    id={`asset-status-form-heading-${asset.id}`}
                    className="text-base font-semibold text-ink"
                >
                    Change operational status
                </h3>
                <p className="mt-1 text-sm text-ink-soft">
                    Your role does not have authorization to update status for
                    this asset kind.
                </p>
            </section>
        );
    }

    return (
        <section
            aria-labelledby={`asset-status-form-heading-${asset.id}`}
            className="border-t border-line pt-5 @lg:border-t-0 @lg:border-l @lg:pt-0 @lg:pl-8"
        >
            <div>
                <h3
                    id={`asset-status-form-heading-${asset.id}`}
                    className="text-base font-semibold text-ink"
                >
                    Change operational status
                </h3>
                <p className="mt-1 text-sm text-ink-soft">
                    Record a lifecycle change for this asset. A reason is
                    required for the audit trail.
                </p>
            </div>

            <div className="mt-4 space-y-4">
                {successMessage && (
                    <InlineNotice tone="success" title={successMessage} />
                )}

                <div
                    role="note"
                    className="flex items-start gap-3 rounded-xl bg-surface-subtle p-3.5 text-sm text-ink-soft"
                >
                    <ShieldAlert
                        className="mt-0.5 h-4 w-4 shrink-0 text-warning-strong"
                        aria-hidden="true"
                    />
                    <div>
                        <p className="font-semibold text-ink">
                            Status changes do not clear dispatch blockers
                        </p>
                        <p className="mt-0.5 text-xs leading-5">
                            Transitioning to{' '}
                            <span className="font-semibold text-ink">
                                Ready for Service
                            </span>{' '}
                            or{' '}
                            <span className="font-semibold text-ink">
                                Available
                            </span>{' '}
                            still requires a passing inspection and zero
                            unreleased dispatch-blocking work orders.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <p className="text-xs text-ink-soft">
                        Current status:{' '}
                        <span className="font-semibold text-ink">
                            {asset.status.label}
                        </span>
                    </p>
                    {!hideTrigger && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={openModal}
                        >
                            Change status…
                        </Button>
                    )}
                </div>
            </div>

            {!onOpenStatusModal && (
                <FleetStatusModal
                    key={asset.id}
                    asset={asset}
                    open={isOpen}
                    onClose={() => setIsOpen(false)}
                    onSuccessMessage={setLocalSuccessMessage}
                />
            )}
        </section>
    );
}
