import { StaleScheduleAlert } from '@/components/dispatch-detail/stale-save-alert';
import {
    Button,
    DateTimePicker,
    DestructiveDialog,
    Modal,
} from '@/components/ui';
import { AvailabilityHint } from '@/components/workspace/direct-dispatch/availability/availability-hint';
import { useDispatchAvailability } from '@/components/workspace/direct-dispatch/availability/use-dispatch-availability';
import { pastWindowWarning } from '@/components/workspace/direct-dispatch/booking-validation';
import {
    AcceptGptModal,
    RejectGptModal,
} from '@/components/workspace/gpt-workspace-section';
import type { DispatchDetailPageState } from './use-dispatch-detail-page';

export function DispatchDetailDialogs({
    state,
}: {
    state: DispatchDetailPageState;
}) {
    // React Compiler cannot compile the dispatch detail page's conditional value blocks, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        job,
        capabilities,
        clearSelections,
        confirmAndLeave,
        leaveTarget,
        setLeaveTarget,
        leaveQuestion,
        rentalCancelOpen,
        setRentalCancelOpen,
        rentalCancelReason,
        setRentalCancelReason,
        rentalCancelError,
        setRentalCancelError,
        rentalCancelPending,
        rentalCancelReasonId,
        rentalCancelErrorId,
        rentalCancelTextareaRef,
        gptAcceptOpen,
        setGptAcceptOpen,
        gptRejectOpen,
        setGptRejectOpen,
        gptModalTrigger,
        rescheduleOpen,
        closeReschedule,
        loadLatestSchedule,
        rescheduleStart,
        setRescheduleStart,
        rescheduleEnd,
        setRescheduleEnd,
        rescheduleReason,
        setRescheduleReason,
        rescheduleError,
        setRescheduleError,
        rescheduleFieldErrors,
        reschedulePending,
        rescheduleReasonId,
        rescheduleStartId,
        rescheduleEndId,
        anotherDispatchOpen,
        setAnotherDispatchOpen,
        anotherStart,
        setAnotherStart,
        anotherEnd,
        setAnotherEnd,
        anotherError,
        setAnotherError,
        anotherFieldErrors,
        anotherPending,
        anotherStartId,
        anotherEndId,
        canCancelRental,
        canCreateAnotherDispatch,
        submitReschedule,
        submitCreateAnotherDispatch,
        submitRentalCancel,
        closeAssign,
        backToOrigin,
        isTerminal,
    } = state;
    const rescheduleAvailability = useDispatchAvailability({
        start: rescheduleStart,
        end: rescheduleEnd,
        enabled: rescheduleOpen && capabilities.view_assignment_candidates,
        excludeJobId: job.id,
    });

    const hasSchedule =
        job.scheduled_start !== null && job.scheduled_end !== null;

    return (
        <>
            <DestructiveDialog
                open={leaveTarget !== null || leaveQuestion.isAsking}
                onClose={() => {
                    setLeaveTarget(null);
                    leaveQuestion.stay();
                }}
                title="Leave without assigning?"
                consequence="You have unsaved resource selections. Leave without assigning them?"
                safeLabel="Stay on dispatch"
                confirmLabel="Leave dispatch"
                onConfirm={() => {
                    const target = leaveTarget;
                    setLeaveTarget(null);

                    if (leaveQuestion.isAsking) {
                        leaveQuestion.leave();
                    } else if (target === 'overview') {
                        clearSelections();
                        closeAssign();
                    } else {
                        confirmAndLeave(backToOrigin);
                    }
                }}
            />
            {canCancelRental && job.source?.id && (
                <Modal
                    open={rentalCancelOpen}
                    onClose={() => {
                        if (!rentalCancelPending) {
                            setRentalCancelOpen(false);
                        }
                    }}
                    title={`Cancel rental ${job.source.reference ?? `#${job.source.id}`}?`}
                    description="Cancels the underlying rental reservation and records your reason in the audit trail."
                    size="sm"
                    closeOnBackdrop={!rentalCancelPending}
                    closeOnEscape={!rentalCancelPending}
                    footer={
                        <div className="flex w-full justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={rentalCancelPending}
                                onClick={() => setRentalCancelOpen(false)}
                            >
                                Keep rental
                            </Button>
                            <Button
                                type="submit"
                                form={`dispatch-cancel-rental-${job.source.id}`}
                                variant="danger"
                                disabled={rentalCancelPending}
                            >
                                {rentalCancelPending
                                    ? 'Cancelling…'
                                    : 'Cancel rental'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id={`dispatch-cancel-rental-${job.source.id}`}
                        onSubmit={submitRentalCancel}
                        noValidate
                        className="space-y-2"
                    >
                        <label
                            htmlFor={rentalCancelReasonId}
                            className="block text-xs font-semibold text-ink"
                        >
                            Cancellation reason (required)
                        </label>
                        <textarea
                            ref={rentalCancelTextareaRef}
                            id={rentalCancelReasonId}
                            name="reason"
                            rows={3}
                            required
                            maxLength={2000}
                            value={rentalCancelReason}
                            aria-invalid={
                                rentalCancelError ? 'true' : undefined
                            }
                            aria-describedby={
                                rentalCancelError
                                    ? rentalCancelErrorId
                                    : undefined
                            }
                            onChange={(e) => {
                                setRentalCancelReason(e.target.value);

                                if (rentalCancelError) {
                                    setRentalCancelError(null);
                                }
                            }}
                            placeholder="State why this rental reservation is being cancelled…"
                            className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                        {rentalCancelError && (
                            <p
                                id={rentalCancelErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                {rentalCancelError}
                            </p>
                        )}
                    </form>
                </Modal>
            )}
            {capabilities.reschedule && !isTerminal && (
                <Modal
                    open={rescheduleOpen}
                    onClose={() => {
                        if (!reschedulePending) {
                            closeReschedule();
                        }
                    }}
                    title={
                        hasSchedule
                            ? `Change date and time for ${job.reference}`
                            : `Set schedule for ${job.reference}`
                    }
                    description="Crew and equipment are checked against this time."
                    size="sm"
                    closeOnBackdrop={!reschedulePending}
                    closeOnEscape={!reschedulePending}
                    footer={
                        <div className="flex w-full justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={reschedulePending}
                                onClick={closeReschedule}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form={`dispatch-reschedule-${job.id}`}
                                variant="primary"
                                disabled={reschedulePending}
                            >
                                {reschedulePending
                                    ? 'Saving…'
                                    : 'Save schedule'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id={`dispatch-reschedule-${job.id}`}
                        onSubmit={submitReschedule}
                        noValidate
                        className="space-y-3"
                    >
                        {rescheduleFieldErrors.version ? (
                            <StaleScheduleAlert
                                start={job.scheduled_start}
                                end={job.scheduled_end}
                                onLoad={loadLatestSchedule}
                            />
                        ) : rescheduleError ? (
                            <p
                                role="alert"
                                className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                            >
                                {rescheduleError}
                            </p>
                        ) : null}
                        <DateTimePicker
                            id={rescheduleStartId}
                            label="Schedule start"
                            value={rescheduleStart}
                            error={rescheduleFieldErrors.scheduled_start}
                            onChange={(value) => {
                                setRescheduleStart(value);
                                setRescheduleError(null);
                            }}
                            required
                        />
                        <DateTimePicker
                            id={rescheduleEndId}
                            label="Schedule end"
                            value={rescheduleEnd}
                            error={rescheduleFieldErrors.scheduled_end}
                            onChange={(value) => {
                                setRescheduleEnd(value);
                                setRescheduleError(null);
                            }}
                            required
                        />
                        {pastWindowWarning(rescheduleEnd) && (
                            <p
                                role="status"
                                className="text-xs font-semibold text-warning-strong"
                            >
                                {pastWindowWarning(rescheduleEnd)}
                            </p>
                        )}
                        {capabilities.view_assignment_candidates && (
                            <AvailabilityHint
                                state={rescheduleAvailability}
                                requested={
                                    job.resource_requirements ?? undefined
                                }
                            />
                        )}
                        <div>
                            <label
                                htmlFor={rescheduleReasonId}
                                className="block text-xs font-semibold text-ink"
                            >
                                Reason (optional)
                            </label>
                            <textarea
                                id={rescheduleReasonId}
                                name="reason"
                                rows={2}
                                maxLength={1000}
                                value={rescheduleReason}
                                onChange={(e) =>
                                    setRescheduleReason(e.target.value)
                                }
                                placeholder="Explain why the schedule window changed…"
                                className="mt-1 w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            />
                            {rescheduleFieldErrors.reason && (
                                <p
                                    role="alert"
                                    className="mt-1 text-xs font-medium text-danger"
                                >
                                    {rescheduleFieldErrors.reason}
                                </p>
                            )}
                        </div>
                    </form>
                </Modal>
            )}
            {canCreateAnotherDispatch && job.source?.id && (
                <Modal
                    open={anotherDispatchOpen}
                    onClose={() => {
                        if (!anotherPending) {
                            setAnotherDispatchOpen(false);
                        }
                    }}
                    title={`Create another dispatch for ${job.source.reference ?? `Order #${job.source.id}`}`}
                    description="Creates an additional draft dispatch linked to the same Core 1 job order."
                    size="sm"
                    closeOnBackdrop={!anotherPending}
                    closeOnEscape={!anotherPending}
                    footer={
                        <div className="flex w-full justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={anotherPending}
                                onClick={() => setAnotherDispatchOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form={`dispatch-create-another-${job.id}`}
                                variant="primary"
                                disabled={anotherPending}
                            >
                                {anotherPending
                                    ? 'Creating…'
                                    : 'Create draft dispatch'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id={`dispatch-create-another-${job.id}`}
                        onSubmit={submitCreateAnotherDispatch}
                        noValidate
                        className="space-y-3"
                    >
                        {anotherError && (
                            <p
                                role="alert"
                                className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                            >
                                {anotherError}
                            </p>
                        )}
                        <DateTimePicker
                            id={anotherStartId}
                            label="Schedule start"
                            value={anotherStart}
                            error={anotherFieldErrors.scheduled_start}
                            onChange={(value) => {
                                setAnotherStart(value);
                                setAnotherError(null);
                            }}
                            required
                        />
                        <DateTimePicker
                            id={anotherEndId}
                            label="Schedule end"
                            value={anotherEnd}
                            error={anotherFieldErrors.scheduled_end}
                            onChange={(value) => {
                                setAnotherEnd(value);
                                setAnotherError(null);
                            }}
                            required
                        />
                    </form>
                </Modal>
            )}
            {gptAcceptOpen && (
                <AcceptGptModal
                    rec={gptAcceptOpen}
                    job={job}
                    onClose={() => setGptAcceptOpen(null)}
                    returnFocusTo={gptModalTrigger}
                />
            )}
            {gptRejectOpen && (
                <RejectGptModal
                    rec={gptRejectOpen}
                    onClose={() => setGptRejectOpen(null)}
                    returnFocusTo={gptModalTrigger}
                />
            )}
        </>
    );
}
