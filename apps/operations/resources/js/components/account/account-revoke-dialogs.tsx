import { AlertTriangle } from 'lucide-react';
import { DestructiveDialog, Input, Label } from '@/components/ui';
import { LocationBadge } from './account-icons';
import type { AccountSettingsState } from './use-account-settings';

export function AccountRevokeDialogs({
    state,
}: {
    state: AccountSettingsState;
}) {
    const {
        deviceToRevoke,
        setDeviceToRevoke,
        revokingDeviceId,
        deviceToReportLost,
        setDeviceToReportLost,
        reportingLostDeviceId,
        revokeAllDevicesModalOpen,
        setRevokeAllDevicesModalOpen,
        isRevokingAllDevices,
        revokeOthersModalOpen,
        setRevokeOthersModalOpen,
        revokeOthersForm,
        revokingSessionId,
        sessionToRevoke,
        setSessionToRevoke,
        confirmRevokeSession,
        confirmRevokeDevice,
        handleRevokeAllDevices,
        confirmReportLost,
        handleRevokeOtherSessions,
    } = state;

    return (
        <>
            {/* MODAL: Revoke All Other Sessions */}
            <DestructiveDialog
                open={revokeOthersModalOpen}
                onClose={() => setRevokeOthersModalOpen(false)}
                title="Sign Out Other Sessions"
                consequence="Sign out of all other browsers and phones, including the field app. Enter your current password to confirm."
                confirmLabel={
                    revokeOthersForm.processing
                        ? 'Signing out…'
                        : 'Sign out other sessions'
                }
                safeLabel="Cancel"
                formId="revoke-other-sessions-form"
                busy={revokeOthersForm.processing}
                size="md"
            >
                <form
                    id="revoke-other-sessions-form"
                    onSubmit={handleRevokeOtherSessions}
                    className="space-y-4"
                >
                    <div className="space-y-1.5">
                        <Label htmlFor="revoke_others_password" required>
                            Current Password
                        </Label>
                        <Input
                            id="revoke_others_password"
                            type="password"
                            autoComplete="current-password"
                            value={revokeOthersForm.data.current_password}
                            onChange={(e) =>
                                revokeOthersForm.setData(
                                    'current_password',
                                    e.target.value,
                                )
                            }
                            error={revokeOthersForm.errors.current_password}
                        />
                        {revokeOthersForm.errors.current_password && (
                            <p
                                className="text-xs font-medium text-danger"
                                role="alert"
                            >
                                {revokeOthersForm.errors.current_password}
                            </p>
                        )}
                    </div>
                </form>
            </DestructiveDialog>
            {/* MODAL: Revoke Single Session Confirmation */}
            <DestructiveDialog
                open={sessionToRevoke !== null}
                onClose={() => setSessionToRevoke(null)}
                title="Revoke Session"
                consequence="Sign out this session and disconnect the device."
                confirmLabel={
                    sessionToRevoke !== null &&
                    revokingSessionId === sessionToRevoke.id
                        ? 'Revoking…'
                        : 'Revoke session'
                }
                safeLabel="Cancel"
                onConfirm={confirmRevokeSession}
                busy={
                    sessionToRevoke !== null &&
                    revokingSessionId === sessionToRevoke.id
                }
                size="md"
            >
                {sessionToRevoke && (
                    <div className="space-y-2.5 rounded-xl border border-line bg-surface-subtle p-4 text-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-ink-soft">Device:</span>
                            <span className="font-semibold text-ink">
                                {sessionToRevoke.device_label}
                            </span>
                        </div>
                        {!sessionToRevoke.is_phone && (
                            <>
                                <div className="flex items-center justify-between">
                                    <span className="text-ink-soft">
                                        IP Address:
                                    </span>
                                    <span className="font-mono text-ink">
                                        {sessionToRevoke.ip_address}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-ink-soft">
                                        Approximate Location:
                                    </span>
                                    <LocationBadge
                                        location={sessionToRevoke.location}
                                        ip={sessionToRevoke.ip_address}
                                    />
                                </div>
                            </>
                        )}
                        <div className="flex items-center justify-between">
                            <span className="text-ink-soft">Last Active:</span>
                            <span className="text-ink">
                                {sessionToRevoke.last_active_human}
                            </span>
                        </div>
                    </div>
                )}
            </DestructiveDialog>
            {/* MODAL: Revoke Single Device */}
            <DestructiveDialog
                open={deviceToRevoke !== null}
                onClose={() => setDeviceToRevoke(null)}
                title="Revoke Device Trust"
                consequence="Revoke trust for this browser or device. An email verification code will be required on its next sign-in."
                confirmLabel={
                    revokingDeviceId !== null ? 'Revoking…' : 'Revoke trust'
                }
                safeLabel="Cancel"
                onConfirm={confirmRevokeDevice}
                busy={revokingDeviceId !== null}
                size="md"
            >
                {deviceToRevoke && (
                    <div className="space-y-4">
                        <div className="space-y-2.5 rounded-xl border border-line bg-surface-subtle p-4 text-xs">
                            <div className="flex items-center justify-between">
                                <span className="text-ink-soft">Device:</span>
                                <span className="font-semibold text-ink">
                                    {deviceToRevoke.device_label}
                                </span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-ink-soft">
                                    IP Address:
                                </span>
                                <span className="font-mono text-ink">
                                    {deviceToRevoke.ip_address}
                                </span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-ink-soft">
                                    Trust Expiration:
                                </span>
                                <span className="text-ink">
                                    {deviceToRevoke.expires_human}
                                </span>
                            </div>
                        </div>
                        <p className="text-xs text-ink-soft">
                            Note: Revoking trust does not immediately sign out
                            existing active sessions on this device. If you
                            believe this device is compromised, use &quot;Report
                            lost&quot; instead.
                        </p>
                    </div>
                )}
            </DestructiveDialog>
            {/* MODAL: Revoke All Trusted Devices */}
            <DestructiveDialog
                open={revokeAllDevicesModalOpen}
                onClose={() => setRevokeAllDevicesModalOpen(false)}
                title="Revoke All Trusted Devices"
                consequence="Remove trusted device status from all browsers and mobile devices. All future sign-ins will require an email verification code."
                confirmLabel={
                    isRevokingAllDevices
                        ? 'Revoking all…'
                        : 'Revoke all devices'
                }
                safeLabel="Cancel"
                formId="revoke-all-devices-form"
                busy={isRevokingAllDevices}
                size="md"
            >
                <form
                    id="revoke-all-devices-form"
                    onSubmit={handleRevokeAllDevices}
                    className="space-y-4"
                >
                    <p className="text-xs text-ink-soft">
                        This will invalidate trust tokens across all your
                        devices, including this one. You will need to complete
                        email verification the next time you sign in anywhere.
                        Active sessions will remain connected until their normal
                        expiration or until revoked from Sign-in Activity.
                    </p>
                </form>
            </DestructiveDialog>
            {/* MODAL: Report Device Lost or Stolen */}
            <DestructiveDialog
                open={deviceToReportLost !== null}
                onClose={() => setDeviceToReportLost(null)}
                title="Report Device Lost or Stolen"
                consequence="Immediately revoke trust and terminate all active sessions and mobile tokens for this device."
                confirmLabel={
                    reportingLostDeviceId !== null
                        ? 'Revoking access…'
                        : 'Confirm report lost'
                }
                safeLabel="Cancel"
                onConfirm={confirmReportLost}
                busy={reportingLostDeviceId !== null}
                size="md"
            >
                {deviceToReportLost && (
                    <div className="space-y-4">
                        <div className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger-strong">
                            <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <p>
                                This will immediately disconnect this device,
                                revoke its active sessions and mobile API
                                tokens, and require full credentials and email
                                verification for any future sign-in attempt.
                            </p>
                        </div>
                        <div className="space-y-2.5 rounded-xl border border-line bg-surface-subtle p-4 text-xs">
                            <div className="flex items-center justify-between">
                                <span className="text-ink-soft">Device:</span>
                                <span className="font-semibold text-ink">
                                    {deviceToReportLost.device_label}
                                </span>
                            </div>
                            <div className="flex items-center justify-between">
                                <span className="text-ink-soft">
                                    IP Address:
                                </span>
                                <span className="font-mono text-ink">
                                    {deviceToReportLost.ip_address}
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </DestructiveDialog>
        </>
    );
}
