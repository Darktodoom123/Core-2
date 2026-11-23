import { router, useForm } from '@inertiajs/react';
import React, { useId, useReducer, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BreakGlassDialog, Button, Modal } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import type { DispatchDetailPageProps } from '@/types/workspace';

type LifecycleActionMode = 'cancel' | 'reopen' | 'archive' | 'restore' | null;

type LifecyclePanelAction =
    | { type: 'OPEN'; mode: Exclude<LifecycleActionMode, null> }
    | { type: 'CLOSE' };

function lifecyclePanelReducer(
    _state: LifecycleActionMode,
    action: LifecyclePanelAction,
): LifecycleActionMode {
    switch (action.type) {
        case 'OPEN':
            return action.mode;
        case 'CLOSE':
            return null;
    }
}

export function LifecycleControlsPanel({
    job,
    capabilities,
}: {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
}) {
    const [activeAction, dispatchAction] = useReducer(
        lifecyclePanelReducer,
        null,
    );
    const [refreshing, setRefreshing] = useState(false);
    const [abortDialogOpen, setAbortDialogOpen] = useState(false);
    const [abortProcessing, setAbortProcessing] = useState(false);
    const [abortError, setAbortError] = useState<string | null>(null);
    const [cancelReferenceInput, setCancelReferenceInput] = useState('');
    const [clientCancelReasonError, setClientCancelReasonError] = useState<
        string | null
    >(null);
    const [clientCancelReferenceError, setClientCancelReferenceError] =
        useState<string | null>(null);
    const cancelReasonRef = useRef<HTMLTextAreaElement | null>(null);
    const cancelReferenceRef = useRef<HTMLInputElement | null>(null);
    const cancelFormId = useId();
    const cancelReasonId = useId();
    const cancelReasonErrorId = useId();
    const cancelReferenceId = useId();
    const cancelReferenceErrorId = useId();
    const cancelNoteId = useId();

    const cancelForm = useForm({
        reason: '',
        version: job.version,
    });

    const reopenForm = useForm({
        reason: '',
        version: job.version,
    });

    const archiveForm = useForm({
        reason: '',
    });

    const restoreForm = useForm({
        reason: '',
    });

    const cancelErrors = cancelForm.errors as Record<
        string,
        string | undefined
    >;
    const reopenErrors = reopenForm.errors as Record<
        string,
        string | undefined
    >;
    const archiveErrors = archiveForm.errors as Record<
        string,
        string | undefined
    >;
    const restoreErrors = restoreForm.errors as Record<
        string,
        string | undefined
    >;
    const cancelError = cancelErrors.version ?? cancelErrors.status ?? null;
    const cancelReasonError =
        clientCancelReasonError ?? cancelErrors.reason ?? null;
    const reopenError = reopenErrors.version ?? reopenErrors.status ?? null;
    const archiveError = archiveErrors.status ?? null;
    const restoreError = restoreErrors.status ?? null;
    const isInField = [
        'dispatched',
        'accepted',
        'en_route',
        'arrived',
        'working',
    ].includes(job.status.value);
    const archiveBlocked = isInField;

    const canCancel = Boolean(
        capabilities.cancel &&
        job.status.value !== 'completed' &&
        job.status.value !== 'cancelled',
    );
    const canReopen = Boolean(
        capabilities.reopen && job.status.value === 'cancelled',
    );
    const canArchive = Boolean(capabilities.archive);
    const canRestore = Boolean(capabilities.restore);
    const canEmergencyAbort = Boolean(capabilities.emergency_abort);
    const hasSecondaryAdminControls =
        canReopen ||
        canArchive ||
        canRestore ||
        (isInField && canEmergencyAbort);
    const expectedCancelRef = (job.reference ?? String(job.id)).trim();

    if (!canCancel && !hasSecondaryAdminControls) {
        return null;
    }

    const closeCancelModal = () => {
        if (cancelForm.processing) {
            return;
        }

        setClientCancelReasonError(null);
        setClientCancelReferenceError(null);
        setCancelReferenceInput('');
        cancelForm.clearErrors();
        cancelForm.reset();
        dispatchAction({ type: 'CLOSE' });
    };

    const handleCancel = (e: FormEvent) => {
        e.preventDefault();

        const missingReason = !cancelForm.data.reason.trim();
        const mismatchedRef =
            isInField &&
            cancelReferenceInput.trim().toLowerCase() !==
                expectedCancelRef.toLowerCase();

        if (missingReason) {
            setClientCancelReasonError(
                'Please enter a reason for cancelling this dispatch.',
            );
        }

        if (mismatchedRef) {
            setClientCancelReferenceError(
                `Type "${expectedCancelRef}" to confirm.`,
            );
        }

        if (missingReason) {
            cancelReasonRef.current?.focus();

            return;
        }

        if (mismatchedRef) {
            cancelReferenceRef.current?.focus();

            return;
        }

        setClientCancelReasonError(null);
        setClientCancelReferenceError(null);
        cancelForm.post(`/operations/dispatch-jobs/${job.id}/cancel`, {
            preserveScroll: true,
            onSuccess: () => closeCancelModal(),
        });
    };

    const handleReopen = (e: FormEvent) => {
        e.preventDefault();
        reopenForm.post(`/operations/dispatch-jobs/${job.id}/reopen`, {
            preserveScroll: true,
            onSuccess: () => dispatchAction({ type: 'CLOSE' }),
        });
    };

    const handleArchive = (e: FormEvent) => {
        e.preventDefault();
        archiveForm.post(`/operations/dispatch-jobs/${job.id}/archive`, {
            preserveScroll: true,
            onSuccess: () => dispatchAction({ type: 'CLOSE' }),
        });
    };

    const handleRestore = (e: FormEvent) => {
        e.preventDefault();
        restoreForm.post(`/operations/dispatch-jobs/${job.id}/restore`, {
            preserveScroll: true,
            onSuccess: () => dispatchAction({ type: 'CLOSE' }),
        });
    };

    const refresh = () => {
        setRefreshing(true);
        router.reload({
            onFinish: () => setRefreshing(false),
        });
    };

    const scheduledLabel = job.scheduled_start
        ? formatDateTime(job.scheduled_start)
        : 'Not scheduled';
    const cancelSubtitle = [job.title, job.status?.label, scheduledLabel]
        .filter(Boolean)
        .join(' · ');

    return (
        <div className="space-y-3">
            {canCancel && (
                <div className="rounded-xl border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink">
                                Cancel dispatch
                            </p>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                End active assignments and record a reason.
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant="secondary"
                            className="border-danger/30 text-danger hover:bg-danger-soft"
                            onClick={() => {
                                setClientCancelReasonError(null);
                                setClientCancelReferenceError(null);
                                setCancelReferenceInput('');
                                cancelForm.clearErrors();
                                dispatchAction({
                                    type: 'OPEN',
                                    mode: 'cancel',
                                });
                            }}
                        >
                            Cancel dispatch…
                        </Button>
                    </div>
                </div>
            )}

            <Modal
                open={canCancel && activeAction === 'cancel'}
                onClose={closeCancelModal}
                title={`Cancel ${job.reference ?? 'dispatch'}?`}
                description={cancelSubtitle || undefined}
                size="md"
                closeOnBackdrop={!cancelForm.processing}
                closeOnEscape={!cancelForm.processing}
                cardClassName={
                    isInField ? 'border-t-4 border-t-danger-solid' : undefined
                }
                contentClassName="overscroll-contain space-y-4"
                footer={
                    <div className="flex w-full flex-wrap items-center justify-between gap-3">
                        {isInField ? (
                            <p className="text-xs font-medium text-ink-soft">
                                This is audited.
                            </p>
                        ) : (
                            <span />
                        )}
                        <div className="flex items-center gap-3">
                            <Button
                                type="button"
                                variant="secondary"
                                autoFocus
                                onClick={closeCancelModal}
                                disabled={cancelForm.processing}
                            >
                                Keep dispatch
                            </Button>
                            <Button
                                type="submit"
                                form={cancelFormId}
                                variant="danger"
                                disabled={cancelForm.processing}
                            >
                                {cancelForm.processing
                                    ? 'Cancelling…'
                                    : 'Cancel dispatch'}
                            </Button>
                        </div>
                    </div>
                }
            >
                <form
                    id={cancelFormId}
                    onSubmit={handleCancel}
                    className="space-y-4"
                    noValidate
                    aria-busy={cancelForm.processing}
                >
                    {cancelError && (
                        <div
                            className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                            role="alert"
                            aria-live="assertive"
                            aria-atomic="true"
                        >
                            <p>{cancelError}</p>
                            {cancelErrors.version && (
                                <Button
                                    type="button"
                                    variant="quiet"
                                    className="mt-2 text-danger"
                                    onClick={refresh}
                                    disabled={refreshing}
                                >
                                    {refreshing
                                        ? 'Refreshing...'
                                        : 'Refresh current job'}
                                </Button>
                            )}
                        </div>
                    )}

                    <div className="rounded-xl border border-line bg-surface-subtle/60 p-3.5">
                        <p className="text-[11px] font-semibold tracking-wider text-ink-soft uppercase">
                            THIS WILL
                        </p>
                        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink">
                            <li>Set the status to Cancelled</li>
                            <li>End every crew and unit assignment on it</li>
                            {isInField && <li>Crew will be told now.</li>}
                            <li>
                                Record you and your reason in the audit trail
                            </li>
                        </ul>
                    </div>

                    <div>
                        <label
                            htmlFor={cancelReasonId}
                            className="block text-sm font-medium text-ink"
                        >
                            Reason{' '}
                            <span className="text-danger" aria-hidden="true">
                                *
                            </span>
                        </label>
                        <textarea
                            ref={cancelReasonRef}
                            id={cancelReasonId}
                            name="reason"
                            rows={3}
                            className="mt-1.5 block w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:border-danger focus-visible:ring-2 focus-visible:ring-danger focus-visible:outline-hidden"
                            value={cancelForm.data.reason}
                            onChange={(e) => {
                                if (clientCancelReasonError) {
                                    setClientCancelReasonError(null);
                                }

                                if (cancelForm.errors.reason) {
                                    cancelForm.clearErrors('reason');
                                }

                                cancelForm.setData('reason', e.target.value);
                            }}
                            placeholder="Explain why this dispatch is being cancelled..."
                            required
                            aria-invalid={
                                cancelReasonError ? 'true' : undefined
                            }
                            aria-describedby={
                                cancelReasonError
                                    ? `${cancelReasonErrorId} ${cancelNoteId}`
                                    : cancelNoteId
                            }
                        />
                        {cancelReasonError && (
                            <p
                                id={cancelReasonErrorId}
                                className="mt-1.5 text-xs font-medium text-danger"
                                role="alert"
                                aria-live="assertive"
                                aria-atomic="true"
                            >
                                {cancelReasonError}
                            </p>
                        )}
                        {isInField && (
                            <div className="mt-3">
                                <label
                                    htmlFor={cancelReferenceId}
                                    className="block text-sm font-medium text-ink"
                                >
                                    Type {expectedCancelRef} to confirm{' '}
                                    <span
                                        className="text-danger"
                                        aria-hidden="true"
                                    >
                                        *
                                    </span>
                                </label>
                                <input
                                    ref={cancelReferenceRef}
                                    id={cancelReferenceId}
                                    type="text"
                                    value={cancelReferenceInput}
                                    onChange={(e) => {
                                        if (clientCancelReferenceError) {
                                            setClientCancelReferenceError(null);
                                        }

                                        setCancelReferenceInput(e.target.value);
                                    }}
                                    placeholder={expectedCancelRef}
                                    required
                                    aria-invalid={
                                        clientCancelReferenceError
                                            ? 'true'
                                            : undefined
                                    }
                                    aria-describedby={
                                        clientCancelReferenceError
                                            ? cancelReferenceErrorId
                                            : undefined
                                    }
                                    className="mt-1.5 block min-h-10 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                />
                                {clientCancelReferenceError && (
                                    <p
                                        id={cancelReferenceErrorId}
                                        className="mt-1.5 text-xs font-medium text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        {clientCancelReferenceError}
                                    </p>
                                )}
                            </div>
                        )}
                        <p
                            id={cancelNoteId}
                            className="mt-2 text-xs text-ink-soft"
                        >
                            A cancelled job can be reopened as a Draft by a
                            manager.
                        </p>
                    </div>
                </form>
            </Modal>

            {hasSecondaryAdminControls && (
                <details
                    id="administrative-actions"
                    className="overflow-hidden rounded-xl border border-line bg-surface"
                    aria-busy={
                        reopenForm.processing ||
                        archiveForm.processing ||
                        restoreForm.processing ||
                        refreshing
                    }
                >
                    <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:px-5">
                        <span>
                            <span className="block font-semibold text-ink">
                                Administrative actions
                            </span>
                            <span className="mt-0.5 block text-xs text-ink-soft">
                                Reopening, archive, and restore controls.
                            </span>
                        </span>
                        <span className="text-sm text-ink-soft">Show</span>
                    </summary>
                    <div className="space-y-4 px-4 py-4 sm:px-5">
                        {activeAction === 'reopen' ? (
                            <form onSubmit={handleReopen} className="space-y-3">
                                <h3 className="text-sm font-semibold">
                                    Reopen dispatch job
                                </h3>
                                <p className="text-xs text-ink-soft">
                                    Reopening will return this job to draft
                                    status so resources can be re-assigned and
                                    re-activated.
                                </p>
                                {reopenError && (
                                    <div
                                        className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        <p>{reopenError}</p>
                                        {reopenErrors.version && (
                                            <Button
                                                type="button"
                                                variant="quiet"
                                                className="mt-2 text-danger"
                                                onClick={refresh}
                                                disabled={refreshing}
                                            >
                                                {refreshing
                                                    ? 'Refreshing...'
                                                    : 'Refresh current job'}
                                            </Button>
                                        )}
                                    </div>
                                )}
                                <div>
                                    <label
                                        htmlFor="reopen-reason"
                                        className="block text-xs font-medium text-ink"
                                    >
                                        Reopen reason (optional)
                                    </label>
                                    <textarea
                                        id="reopen-reason"
                                        rows={2}
                                        className="focus-visible:border-border-focus mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        value={reopenForm.data.reason}
                                        onChange={(e) =>
                                            reopenForm.setData(
                                                'reason',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Reason for reopening cancelled dispatch..."
                                        aria-invalid={
                                            reopenForm.errors.reason
                                                ? 'true'
                                                : undefined
                                        }
                                        aria-describedby={
                                            reopenForm.errors.reason
                                                ? 'reopen-reason-error'
                                                : undefined
                                        }
                                    />
                                    {reopenForm.errors.reason && (
                                        <p
                                            id="reopen-reason-error"
                                            className="mt-1 text-xs text-danger"
                                            role="alert"
                                            aria-live="assertive"
                                            aria-atomic="true"
                                        >
                                            {reopenForm.errors.reason}
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        disabled={reopenForm.processing}
                                    >
                                        {reopenForm.processing
                                            ? 'Reopening...'
                                            : 'Confirm reopen to draft'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        onClick={() =>
                                            dispatchAction({ type: 'CLOSE' })
                                        }
                                        disabled={reopenForm.processing}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </form>
                        ) : activeAction === 'archive' ? (
                            <form
                                onSubmit={handleArchive}
                                className="space-y-3"
                            >
                                <h3 className="text-sm font-semibold text-danger">
                                    Archive dispatch job
                                </h3>
                                <p className="text-xs text-ink-soft">
                                    Archiving soft-deletes this job and removes
                                    it from normal operational views.
                                </p>
                                {archiveError && (
                                    <div
                                        className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        {archiveError}
                                    </div>
                                )}
                                <div>
                                    <label
                                        htmlFor="archive-reason"
                                        className="block text-xs font-medium text-ink"
                                    >
                                        Archive reason (optional)
                                    </label>
                                    <textarea
                                        id="archive-reason"
                                        rows={2}
                                        className="mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:border-danger focus-visible:ring-1 focus-visible:ring-danger focus-visible:outline-hidden"
                                        value={archiveForm.data.reason}
                                        onChange={(e) =>
                                            archiveForm.setData(
                                                'reason',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Reason for archiving this dispatch..."
                                        aria-invalid={
                                            archiveErrors.reason
                                                ? 'true'
                                                : undefined
                                        }
                                        aria-describedby={
                                            archiveErrors.reason
                                                ? 'archive-reason-error'
                                                : undefined
                                        }
                                    />
                                    {archiveErrors.reason && (
                                        <p
                                            id="archive-reason-error"
                                            className="mt-1 text-xs text-danger"
                                            role="alert"
                                            aria-live="assertive"
                                            aria-atomic="true"
                                        >
                                            {archiveForm.errors.reason}
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        className="bg-danger text-white hover:bg-danger/90"
                                        disabled={archiveForm.processing}
                                    >
                                        {archiveForm.processing
                                            ? 'Archiving...'
                                            : 'Confirm archive'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        onClick={() =>
                                            dispatchAction({ type: 'CLOSE' })
                                        }
                                        disabled={archiveForm.processing}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </form>
                        ) : activeAction === 'restore' ? (
                            <form
                                onSubmit={handleRestore}
                                className="space-y-3"
                            >
                                <h3 className="text-sm font-semibold text-ink">
                                    Restore dispatch job
                                </h3>
                                <p className="text-xs text-ink-soft">
                                    Restoring will recover this archived
                                    dispatch back into active operational views
                                    as a draft.
                                </p>
                                {restoreError && (
                                    <div
                                        className="rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger"
                                        role="alert"
                                        aria-live="assertive"
                                        aria-atomic="true"
                                    >
                                        {restoreError}
                                    </div>
                                )}
                                <div>
                                    <label
                                        htmlFor="restore-reason"
                                        className="block text-xs font-medium text-ink"
                                    >
                                        Restore reason (optional)
                                    </label>
                                    <textarea
                                        id="restore-reason"
                                        rows={2}
                                        className="focus-visible:border-border-focus mt-1 block w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                        value={restoreForm.data.reason}
                                        onChange={(e) =>
                                            restoreForm.setData(
                                                'reason',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Reason for restoring this dispatch..."
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <Button
                                        type="submit"
                                        variant="primary"
                                        disabled={restoreForm.processing}
                                    >
                                        {restoreForm.processing
                                            ? 'Restoring…'
                                            : 'Confirm restore'}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        onClick={() =>
                                            dispatchAction({ type: 'CLOSE' })
                                        }
                                        disabled={restoreForm.processing}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {canReopen && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() =>
                                            dispatchAction({
                                                type: 'OPEN',
                                                mode: 'reopen',
                                            })
                                        }
                                    >
                                        Reopen job as draft
                                    </Button>
                                )}
                                {canArchive && !archiveBlocked && (
                                    <Button
                                        type="button"
                                        variant="quiet"
                                        className="text-ink-soft hover:text-danger"
                                        onClick={() =>
                                            dispatchAction({
                                                type: 'OPEN',
                                                mode: 'archive',
                                            })
                                        }
                                    >
                                        Archive job
                                    </Button>
                                )}
                                {canRestore && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        onClick={() =>
                                            dispatchAction({
                                                type: 'OPEN',
                                                mode: 'restore',
                                            })
                                        }
                                    >
                                        Restore archived job
                                    </Button>
                                )}
                                {canArchive && archiveBlocked && (
                                    <p className="self-center text-xs text-ink-soft">
                                        Archive is unavailable while field work
                                        is active. Cancel or complete the
                                        dispatch first.
                                    </p>
                                )}
                            </div>
                        )}
                        {isInField && canEmergencyAbort && (
                            <div className="border-t border-line pt-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold tracking-wide text-danger uppercase">
                                            Break-glass
                                        </p>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            Emergency admin override to stop a
                                            live dispatch and release all
                                            assigned crew and equipment.
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        className="border-danger/30 text-danger hover:bg-danger-soft"
                                        onClick={() => {
                                            setAbortError(null);
                                            setAbortDialogOpen(true);
                                        }}
                                    >
                                        Force-abort dispatch…
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </details>
            )}

            {isInField && canEmergencyAbort && (
                <BreakGlassDialog
                    open={abortDialogOpen}
                    onClose={() => {
                        if (!abortProcessing) {
                            setAbortDialogOpen(false);
                            setAbortError(null);
                        }
                    }}
                    title={`Force-abort ${job.reference ?? 'dispatch'}?`}
                    consequence="Emergency admin override for live dispatch work. Crew will be told now and active assignments will end immediately."
                    impactItems={[
                        'Immediately terminate active dispatch execution',
                        'End every crew and unit assignment on this job',
                        'Return assigned equipment to Available status',
                        'Write a permanent emergency override audit entry',
                    ]}
                    confirmIdentifier={expectedCancelRef}
                    identifierLabel={`Type ${expectedCancelRef} to confirm`}
                    reasonLabel="Emergency abort reason"
                    confirmLabel={
                        abortProcessing
                            ? 'Force-aborting…'
                            : 'Force-abort dispatch'
                    }
                    safeLabel="Keep active dispatch"
                    auditNote="This is audited."
                    busy={abortProcessing}
                    serverError={abortError}
                    onConfirm={({ reason }) => {
                        setAbortProcessing(true);
                        setAbortError(null);
                        router.post(
                            `/operations/admin/dispatch-jobs/${job.id}/emergency-abort`,
                            { reason },
                            {
                                preserveScroll: true,
                                onSuccess: () => {
                                    setAbortDialogOpen(false);
                                },
                                onError: (errors) => {
                                    const first = Object.values(errors)[0];
                                    setAbortError(
                                        typeof first === 'string'
                                            ? first
                                            : 'Failed to force-abort dispatch.',
                                    );
                                },
                                onFinish: () => {
                                    setAbortProcessing(false);
                                },
                            },
                        );
                    }}
                />
            )}
        </div>
    );
}
