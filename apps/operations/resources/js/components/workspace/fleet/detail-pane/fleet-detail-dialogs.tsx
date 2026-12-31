import { Button, Modal } from '@/components/ui';
import { FleetStatusModal } from '@/components/workspace/fleet/fleet-status-form';
import { ReleaseToServiceDialog } from '@/components/workspace/fleet/maintenance/release-to-service-dialog';
import { SafetyLockdownDialog } from '@/components/workspace/fleet/safety-lockdown-dialog';
import {
    formatRecordedAt,
    isWorkOrderPostRepairVerified,
} from './fleet-detail-pane-helpers';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetDetailDialogs({ state }: { state: FleetDetailPaneState }) {
    const {
        asset,
        showStatusModal,
        setShowStatusModal,
        setStatusSuccessMessage,
        focusNextStep,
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
        hasActiveSos,
        handleCloseLockdownModal,
        handleCloseReleaseUnitLinkModal,
        handleReleaseUnitLinkSubmit,
        orderToRelease,
        canRelease,
        releaseDialogAssetId,
        setReleaseDialogAssetId,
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
            {releaseDialogAssetId === asset.id &&
                canRelease &&
                orderToRelease && (
                    <ReleaseToServiceDialog
                        assetCode={asset.code}
                        order={orderToRelease}
                        verified={isWorkOrderPostRepairVerified(
                            orderToRelease,
                            asset,
                        )}
                        canOverride={asset.lockout?.can_override !== false}
                        hasOverduePmBlocker={asset.dispatchability?.blockers?.some(
                            (blocker) =>
                                blocker.code === 'preventive_maintenance',
                        )}
                        onClose={() => setReleaseDialogAssetId(null)}
                        onReleased={focusNextStep}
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
        </>
    );
}
