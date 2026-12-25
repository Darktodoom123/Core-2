import { router } from '@inertiajs/react';
import { BreakGlassDialog, Button, Modal } from '@/components/ui';
import { FleetStatusModal } from '@/components/workspace/fleet/fleet-status-form';
import { SafetyLockdownDialog } from '@/components/workspace/fleet/safety-lockdown-dialog';
import { formatRecordedAt } from './fleet-detail-pane-helpers';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetDetailDialogs({ state }: { state: FleetDetailPaneState }) {
    const {
        asset,
        showStatusModal,
        setShowStatusModal,
        setStatusSuccessMessage,
        showLockdownModal,
        showReleaseUnitLinkModal,
        releaseLinkReason,
        setReleaseLinkReason,
        releaseLinkError,
        setReleaseLinkError,
        releaseLinkBusy,
        releaseLinkReasonId,
        releaseLinkErrorId,
        releaseLinkTextareaRef,
        showOverrideReleaseModal,
        setShowOverrideReleaseModal,
        overrideReleaseBusy,
        setOverrideReleaseBusy,
        overrideReleaseError,
        setOverrideReleaseError,
        hasActiveSos,
        blockingWorkOrderId,
        handleCloseLockdownModal,
        handleCloseReleaseUnitLinkModal,
        handleReleaseUnitLinkSubmit,
    } = state;

    return (
        <>
            {showLockdownModal && (
                <SafetyLockdownDialog
                    asset={asset}
                    hasActiveSos={hasActiveSos}
                    onClose={handleCloseLockdownModal}
                />
            )}
            <Modal
                open={showReleaseUnitLinkModal}
                onClose={handleCloseReleaseUnitLinkModal}
                title={`Force-release unit link for ${asset.code}?`}
                description="Releases the operator's active physical unit link without modifying asset status or ending active dispatches. Recorded in the audit trail."
                size="sm"
                closeOnBackdrop={!releaseLinkBusy}
                closeOnEscape={!releaseLinkBusy}
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={releaseLinkBusy}
                            onClick={handleCloseReleaseUnitLinkModal}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            form={`release-unit-link-form-${asset.id}`}
                            variant="primary"
                            disabled={releaseLinkBusy}
                        >
                            {releaseLinkBusy
                                ? 'Releasing…'
                                : 'Force-release unit link'}
                        </Button>
                    </div>
                }
            >
                <form
                    id={`release-unit-link-form-${asset.id}`}
                    onSubmit={handleReleaseUnitLinkSubmit}
                    noValidate
                    className="space-y-3"
                >
                    {asset.open_unit_link && (
                        <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
                            <p className="font-semibold text-ink">
                                Linked operator:{' '}
                                {asset.open_unit_link.operator_name ??
                                    `Operator #${asset.open_unit_link.user_id}`}
                            </p>
                            <p className="mt-1">
                                Linked{' '}
                                {formatRecordedAt(
                                    asset.open_unit_link.linked_at,
                                )}
                                {asset.open_unit_link.dispatch_job_id !== null
                                    ? ` · Dispatch #${asset.open_unit_link.dispatch_job_id}`
                                    : ''}
                            </p>
                        </div>
                    )}
                    <div className="space-y-1.5">
                        <label
                            htmlFor={releaseLinkReasonId}
                            className="block text-xs font-semibold text-ink"
                        >
                            Reason (required, min 6 characters)
                        </label>
                        <textarea
                            ref={releaseLinkTextareaRef}
                            id={releaseLinkReasonId}
                            name="reason"
                            rows={3}
                            required
                            minLength={6}
                            maxLength={500}
                            value={releaseLinkReason}
                            aria-invalid={releaseLinkError ? 'true' : undefined}
                            aria-describedby={
                                releaseLinkError
                                    ? releaseLinkErrorId
                                    : undefined
                            }
                            onChange={(event) => {
                                setReleaseLinkReason(event.target.value);

                                if (releaseLinkError) {
                                    setReleaseLinkError(null);
                                }
                            }}
                            placeholder="Explain why this operator unit link is being released from the office…"
                            className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                        {releaseLinkError && (
                            <p
                                id={releaseLinkErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                {releaseLinkError}
                            </p>
                        )}
                    </div>
                </form>
            </Modal>
            <FleetStatusModal
                key={`status-modal-${asset.id}`}
                asset={asset}
                open={showStatusModal}
                hasActiveSos={hasActiveSos}
                onClose={() => setShowStatusModal(false)}
                onSuccessMessage={setStatusSuccessMessage}
            />
            {showOverrideReleaseModal && blockingWorkOrderId !== null && (
                <BreakGlassDialog
                    open
                    onClose={() => {
                        if (!overrideReleaseBusy) {
                            setShowOverrideReleaseModal(false);
                        }
                    }}
                    title={`Release ${asset.code} without post-repair inspection?`}
                    consequence="This clears the dispatch lockout without a recorded passing post-repair inspection. Your user ID and justification are written to the audit log."
                    impactItems={[
                        `Releases blocking work order #${blockingWorkOrderId} with managerial override.`,
                        `Transitions ${asset.code} toward Ready for Service if no other blocking work orders remain.`,
                        'Audit trail records managerial_override and your reason.',
                    ]}
                    confirmIdentifier={asset.code}
                    identifierLabel={`Type ${asset.code} to confirm`}
                    reasonLabel="Override justification (required)"
                    safeLabel="Keep lockout active"
                    confirmLabel={
                        overrideReleaseBusy
                            ? 'Releasing…'
                            : `Release ${asset.code}`
                    }
                    auditNote="This is audited."
                    busy={overrideReleaseBusy}
                    serverError={overrideReleaseError}
                    hasActiveSos={hasActiveSos}
                    onConfirm={({ reason }) => {
                        if (overrideReleaseBusy) {
                            return;
                        }

                        setOverrideReleaseBusy(true);
                        setOverrideReleaseError(null);
                        router.post(
                            `/operations/maintenance/${blockingWorkOrderId}/release`,
                            {
                                work_performed: [
                                    'Managerial override release without post-repair inspection',
                                ],
                                parts: [],
                                managerial_override: true,
                                override_reason: reason,
                            },
                            {
                                preserveScroll: true,
                                preserveState: true,
                                onSuccess: () =>
                                    setShowOverrideReleaseModal(false),
                                onError: (errors) => {
                                    const record = errors as Record<
                                        string,
                                        string | undefined
                                    >;
                                    setOverrideReleaseError(
                                        record.override_reason ??
                                            record.maintenance ??
                                            record.message ??
                                            Object.values(record).find(
                                                Boolean,
                                            ) ??
                                            'Could not override post-repair release.',
                                    );
                                },
                                onFinish: () => setOverrideReleaseBusy(false),
                            },
                        );
                    }}
                />
            )}
        </>
    );
}
