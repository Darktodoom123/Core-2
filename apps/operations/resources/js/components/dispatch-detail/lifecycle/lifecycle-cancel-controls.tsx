import { Check, TriangleAlert } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';
import {
    CANCEL_REASONS,
    FIELD_CANCEL_REASONS,
} from './lifecycle-controls-types';
import type { LifecycleControlsState } from './use-lifecycle-controls';

export function LifecycleCancelControls({
    lifecycle,
}: {
    lifecycle: LifecycleControlsState;
}) {
    const {
        job,
        activeAction,
        dispatchAction,
        refreshing,
        cancelReferenceInput,
        setCancelReferenceInput,
        cancelChip,
        setCancelChip,
        cancelNote,
        setCancelNote,
        clientCancelReasonError,
        setClientCancelReasonError,
        clientCancelReferenceError,
        setClientCancelReferenceError,
        cancelReasonRef,
        cancelReferenceRef,
        cancelFormId,
        cancelReasonId,
        cancelReasonErrorId,
        cancelReferenceId,
        cancelReferenceErrorId,
        cancelNoteId,
        cancelImpactId,
        cancelForm,
        cancelErrors,
        cancelError,
        cancelReasonError,
        isInField,
        canCancel,
        hideCancelCard,
        expectedCancelRef,
        closeCancelModal,
        handleCancel,
        refresh,
    } = lifecycle;

    return (
        <>
            {canCancel && !hideCancelCard && (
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
                                                ? 'border-ink bg-ink text-surface'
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
        </>
    );
}
