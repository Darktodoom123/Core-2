import { router, useForm } from '@inertiajs/react';
import { Check, TriangleAlert } from 'lucide-react';
import React, { useEffect, useId, useReducer, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BreakGlassDialog, Button, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { DispatchDetailPageProps } from '@/types/workspace';

/** v3 F07 reason chips; in the field (F07c) "Asset unavailable" gives way to "Other". */
const CANCEL_REASONS = [
    'Client cancelled',
    'Weather',
    'Asset unavailable',
    'Site not ready',
];
const FIELD_CANCEL_REASONS = [
    'Client cancelled',
    'Weather',
    'Site not ready',
    'Other',
];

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

export interface LifecycleControlsPanelProps {
    job: DispatchDetailPageProps['job'];
    capabilities: DispatchDetailPageProps['capabilities'];
    /** Increment to open the Reopen as Draft form from an external button (e.g. cancelled header banner). */
    reopenRequestKey?: number;
}

export function LifecycleControlsPanel({
    job,
    capabilities,
    reopenRequestKey = 0,
}: LifecycleControlsPanelProps) {
    const [activeAction, dispatchAction] = useReducer(
        lifecyclePanelReducer,
        null,
    );
    const adminDetailsRef = useRef<HTMLDetailsElement | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [abortDialogOpen, setAbortDialogOpen] = useState(false);
    const [abortProcessing, setAbortProcessing] = useState(false);
    const [abortError, setAbortError] = useState<string | null>(null);
    const [cancelReferenceInput, setCancelReferenceInput] = useState('');
    const [cancelChip, setCancelChip] = useState<string | null>(null);
    const [cancelNote, setCancelNote] = useState('');
    const [clientCancelReasonError, setClientCancelReasonError] = useState<
        string | null
    >(null);
    const [clientCancelReferenceError, setClientCancelReferenceError] =
        useState<string | null>(null);
    const cancelReasonRef = useRef<HTMLDivElement | null>(null);
    const cancelReferenceRef = useRef<HTMLInputElement | null>(null);
    const cancelFormId = useId();
    const cancelReasonId = useId();
    const cancelReasonErrorId = useId();
    const cancelReferenceId = useId();
    const cancelReferenceErrorId = useId();
    const cancelNoteId = useId();
    const cancelImpactId = useId();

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

    useEffect(() => {
        if (reopenRequestKey <= 0 || !canReopen) {
            return;
        }

        if (adminDetailsRef.current) {
            adminDetailsRef.current.open = true;
            adminDetailsRef.current.scrollIntoView?.({ block: 'start' });
        }

        dispatchAction({ type: 'OPEN', mode: 'reopen' });
    }, [canReopen, reopenRequestKey]);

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
        setCancelChip(null);
        setCancelNote('');
        cancelForm.clearErrors();
        cancelForm.reset();
        dispatchAction({ type: 'CLOSE' });
    };

    const handleCancel = (e: FormEvent) => {
        e.preventDefault();

        const note = cancelNote.trim();
        const reason = cancelChip
            ? note
                ? `${cancelChip} — ${note}`
                : cancelChip
            : note;
        const missingReason = reason === '';
        const mismatchedRef =
            isInField &&
            cancelReferenceInput.trim().toLowerCase() !==
                expectedCancelRef.toLowerCase();

        if (missingReason) {
            setClientCancelReasonError(
                'Choose a reason, or write one in the note.',
            );
        }

        if (mismatchedRef) {
            setClientCancelReferenceError(
                `Type "${expectedCancelRef}" to confirm.`,
            );
        }

        if (missingReason) {
            cancelReasonRef.current?.querySelector('button')?.focus();

            return;
        }

        if (mismatchedRef) {
            cancelReferenceRef.current?.focus();

            return;
        }

        setClientCancelReasonError(null);
        setClientCancelReferenceError(null);
        cancelForm.transform((data) => ({ ...data, reason }));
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
                            variant="dangerOutline"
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
                title={
                    isInField
                        ? `Cancel active dispatch ${expectedCancelRef}?`
                        : `Cancel ${expectedCancelRef}?`
                }
                description={
                    isInField
                        ? 'Break-glass action'
                        : 'All crew and equipment assignments end now.'
                }
                icon={<TriangleAlert className="h-4 w-4" aria-hidden="true" />}
                size="md"
                closeOnBackdrop={!cancelForm.processing}
                closeOnEscape={!cancelForm.processing}
                cardClassName={cn(
                    isInField ? 'max-w-[580px]' : 'max-w-[560px]',
                    // Break-glass (Class C) keeps the red top edge from the board.
                    isInField && 'border-t-4 border-t-danger-solid',
                )}
                contentClassName="overscroll-contain pt-4 pb-6"
                footer={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="lg"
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
                            size="lg"
                            disabled={cancelForm.processing}
                        >
                            {cancelForm.processing
                                ? 'Cancelling…'
                                : 'Cancel dispatch'}
                        </Button>
                    </>
                }
            >
                <form
                    id={cancelFormId}
                    onSubmit={handleCancel}
                    noValidate
                    aria-busy={cancelForm.processing}
                >
                    {cancelError && (
                        <div
                            className="mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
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

                    {isInField && (
                        <section
                            aria-labelledby={cancelImpactId}
                            className="mb-4"
                        >
                            <h3
                                id={cancelImpactId}
                                className="text-xs font-bold text-muted"
                            >
                                Impact on active field work
                            </h3>
                            <ul className="mt-[7px] space-y-[7px] text-sm text-ink">
                                {job.personnel_assignments.map((person) => (
                                    <li key={person.id}>
                                        → {person.name} (Operator) is currently{' '}
                                        {job.status.label}
                                    </li>
                                ))}
                                {job.asset_assignments.length > 0 && (
                                    <li>
                                        →{' '}
                                        {job.asset_assignments
                                            .map((asset) => asset.code)
                                            .join(' and ')}{' '}
                                        reservations will end immediately
                                    </li>
                                )}
                                <li>
                                    → Crew will be told now on the field app to
                                    stand down
                                </li>
                            </ul>
                        </section>
                    )}

                    <fieldset
                        aria-invalid={cancelReasonError ? 'true' : undefined}
                        aria-describedby={
                            cancelReasonError
                                ? `${cancelReasonErrorId} ${cancelNoteId}`
                                : cancelNoteId
                        }
                    >
                        <legend className="text-[13px] font-semibold text-ink">
                            Reason <span aria-hidden="true">*</span>
                        </legend>
                        <div
                            ref={cancelReasonRef}
                            className="mt-1.5 flex flex-wrap gap-2"
                        >
                            {(isInField
                                ? FIELD_CANCEL_REASONS
                                : CANCEL_REASONS
                            ).map((reason) => {
                                const active = cancelChip === reason;

                                return (
                                    <button
                                        key={reason}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => {
                                            setClientCancelReasonError(null);
                                            setCancelChip(
                                                active ? null : reason,
                                            );
                                        }}
                                        className={cn(
                                            'inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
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
                                        {reason}
                                    </button>
                                );
                            })}
                        </div>
                        {cancelReasonError && (
                            <p
                                id={cancelReasonErrorId}
                                className="mt-1.5 text-xs font-semibold text-danger"
                                role="alert"
                                aria-live="assertive"
                                aria-atomic="true"
                            >
                                {cancelReasonError}
                            </p>
                        )}
                    </fieldset>

                    <label
                        htmlFor={cancelReasonId}
                        className="mt-3 block text-[13px] font-semibold text-ink"
                    >
                        {isInField
                            ? 'Note (optional)'
                            : 'Additional note (optional)'}
                    </label>
                    <textarea
                        id={cancelReasonId}
                        name="reason"
                        rows={isInField ? 1 : 2}
                        className="mt-1.5 block w-full rounded-lg border border-border-control bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        value={cancelNote}
                        onChange={(e) => {
                            if (clientCancelReasonError) {
                                setClientCancelReasonError(null);
                            }

                            if (cancelForm.errors.reason) {
                                cancelForm.clearErrors('reason');
                            }

                            setCancelNote(e.target.value);
                        }}
                        placeholder="What should the team know?"
                    />

                    {isInField && (
                        <div className="mt-3">
                            <label
                                htmlFor={cancelReferenceId}
                                className="block text-[13px] font-semibold text-ink"
                            >
                                Type {expectedCancelRef} to confirm{' '}
                                <span aria-hidden="true">*</span>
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
                                autoComplete="off"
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
                                className="mt-1.5 block h-10 w-full rounded-lg border-2 border-ink bg-surface px-3 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            />
                            {clientCancelReferenceError && (
                                <p
                                    id={cancelReferenceErrorId}
                                    className="mt-1.5 text-xs font-semibold text-danger"
                                    role="alert"
                                    aria-live="assertive"
                                    aria-atomic="true"
                                >
                                    {clientCancelReferenceError}
                                </p>
                            )}
                        </div>
                    )}

                    <p id={cancelNoteId} className="mt-3 text-xs text-muted">
                        {isInField
                            ? 'This is audited. Your name, timestamp, and reason are recorded in the permanent audit trail.'
                            : 'You can reopen a cancelled dispatch as a new Draft later from History or Administrative actions.'}
                    </p>
                </form>
            </Modal>

            {hasSecondaryAdminControls && (
                <details
                    ref={adminDetailsRef}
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
                                    dispatch back into operational views with
                                    its pre-archive status.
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
                                        <p className="text-xs font-semibold text-danger">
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
                                        variant="dangerOutline"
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
                    consequence="Break-glass emergency override"
                    impactTitle="This stops active field execution"
                    impactItems={[
                        ...job.personnel_assignments.map(
                            (person) =>
                                `${person.name} (Operator) is currently ${job.status.label}${
                                    job.asset_assignments[0]
                                        ? ` on ${job.asset_assignments[0].code}`
                                        : ''
                                }`,
                        ),
                        'Field execution stops immediately and assignments are released',
                        'Available to System Administrators / emergency override only',
                    ]}
                    confirmIdentifier={expectedCancelRef}
                    identifierLabel={`Type ${expectedCancelRef} to confirm`}
                    reasonLabel="Reason"
                    confirmLabel={
                        abortProcessing ? 'Aborting…' : 'Abort dispatch'
                    }
                    safeLabel="Keep dispatch running"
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
