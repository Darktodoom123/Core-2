import {
    AlertTriangle,
    CheckCircle2,
    Eye,
    EyeOff,
    Laptop,
    Loader2,
    Smartphone,
} from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { LocationBadge } from './account-icons';
import type { AccountSettingsState } from './use-account-settings';

export function AccountSecurityPanel({
    state,
}: {
    state: AccountSettingsState;
}) {
    const {
        profile,
        security,
        trusted_devices,
        setDeviceToRevoke,
        revokingDeviceId,
        setDeviceToReportLost,
        reportingLostDeviceId,
        setRevokeAllDevicesModalOpen,
        passwordForm,
        showCurrentPassword,
        setShowCurrentPassword,
        showNewPassword,
        setShowNewPassword,
        showConfirmPassword,
        setShowConfirmPassword,
        setOtpModalOpen,
        setOtpAction,
        setOtpStep,
        otpPasswordForm,
        otpCodeForm,
        handlePasswordSubmit,
    } = state;

    return (
        <div
            id="panel-security"
            role="tabpanel"
            tabIndex={0}
            aria-labelledby="tab-security"
            className="space-y-6 focus:outline-none"
        >
            <div className="border-b border-line pb-3">
                <h3 className="text-base font-semibold text-ink sm:text-lg">
                    Security & Authentication
                </h3>
                <p className="mt-0.5 text-xs text-ink-soft">
                    Manage multi-factor authentication and credentials.
                </p>
            </div>

            {/* 2FA Card */}
            <div className="rounded-xl border border-line bg-surface">
                <div className="flex flex-col gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h4 className="text-sm font-semibold text-ink">
                            Two-Factor Authentication (2FA)
                        </h4>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Add an extra layer of security to your account with
                            email verification codes.
                        </p>
                    </div>
                    {security.email_otp_enabled ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
                            <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            <span>Enabled</span>
                        </span>
                    ) : (
                        <span className="text-xs text-ink-soft">Disabled</span>
                    )}
                </div>

                <div className="space-y-4 px-5 py-4">
                    {!security.has_verified_email ? (
                        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft p-3 text-xs text-warning-strong">
                            <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <p>
                                Verify your email address before enabling
                                two-factor authentication.
                            </p>
                        </div>
                    ) : (
                        <p className="text-xs text-ink-soft">
                            {security.email_otp_enabled
                                ? 'Verification codes are sent to your email at sign-in.'
                                : 'A single-use verification code will be required when signing in.'}{' '}
                            Delivered to{' '}
                            <span className="font-medium text-ink">
                                {profile.email}
                            </span>
                            .
                        </p>
                    )}

                    <div className="flex items-center gap-3">
                        {security.email_otp_enabled ? (
                            <>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    aria-disabled={
                                        profile.role === 'system_administrator'
                                            ? 'true'
                                            : undefined
                                    }
                                    aria-describedby={
                                        profile.role === 'system_administrator'
                                            ? 'admin-2fa-locked-reason'
                                            : undefined
                                    }
                                    onClick={() => {
                                        if (
                                            profile.role ===
                                            'system_administrator'
                                        ) {
                                            return;
                                        }

                                        setOtpAction('disable');
                                        setOtpStep('password');
                                        otpPasswordForm.reset();
                                        otpPasswordForm.clearErrors();
                                        otpCodeForm.reset();
                                        otpCodeForm.clearErrors();
                                        setOtpModalOpen(true);
                                    }}
                                >
                                    {profile.role === 'system_administrator'
                                        ? 'Enforced'
                                        : 'Disable 2FA'}
                                </Button>
                                {profile.role === 'system_administrator' && (
                                    <span
                                        id="admin-2fa-locked-reason"
                                        className="text-xs text-ink-soft"
                                    >
                                        System Administrators cannot turn this
                                        off.
                                    </span>
                                )}
                            </>
                        ) : (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={!security.has_verified_email}
                                onClick={() => {
                                    setOtpAction('enable');
                                    setOtpStep('password');
                                    otpPasswordForm.reset();
                                    otpPasswordForm.clearErrors();
                                    otpCodeForm.reset();
                                    otpCodeForm.clearErrors();
                                    setOtpModalOpen(true);
                                }}
                            >
                                Enable 2FA
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Trusted Devices Card (hidden for System Administrators per policy) */}
            {profile.role !== 'system_administrator' && (
                <div className="rounded-xl border border-line bg-surface">
                    <div className="flex flex-col gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h4 className="text-sm font-semibold text-ink">
                                Trusted Devices
                            </h4>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Browsers and mobile devices you trust bypass
                                email verification codes for 30 days. Revoking
                                trust requires an email code on your next
                                sign-in, but leaves active sessions open. To
                                immediately terminate access, use Sign-in
                                Activity or report a lost device.
                            </p>
                        </div>
                        {trusted_devices.length > 0 && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                    setRevokeAllDevicesModalOpen(true)
                                }
                                className="shrink-0 self-start sm:self-auto"
                            >
                                Revoke all trusted devices
                            </Button>
                        )}
                    </div>

                    <div className="divide-y divide-line">
                        {trusted_devices.length === 0 ? (
                            <div className="p-6 text-center text-xs text-ink-soft">
                                No trusted devices registered. You will be
                                prompted for an email verification code each
                                time you sign in from a new browser or device.
                            </div>
                        ) : (
                            trusted_devices.map((device) => {
                                const isMobilePlatform =
                                    device.platform
                                        .toLowerCase()
                                        .includes('ios') ||
                                    device.platform
                                        .toLowerCase()
                                        .includes('android');

                                return (
                                    <div
                                        key={device.id}
                                        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="flex items-start gap-3.5">
                                            <div className="mt-0.5 text-ink-soft">
                                                {isMobilePlatform ? (
                                                    <Smartphone
                                                        className="h-5 w-5"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Laptop
                                                        className="h-5 w-5"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </div>
                                            <div className="space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="text-sm font-medium text-ink">
                                                        {device.device_label}
                                                    </span>
                                                    {device.is_current && (
                                                        <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-soft">
                                                            This device
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                                                    <span className="font-mono text-xs">
                                                        {device.ip_address}
                                                    </span>
                                                    <span>·</span>
                                                    <LocationBadge
                                                        location={
                                                            device.location
                                                        }
                                                        ip={device.ip_address}
                                                    />
                                                    <span>·</span>
                                                    <span>
                                                        Trust expires{' '}
                                                        {device.expires_human}
                                                    </span>
                                                    {device.last_used_human && (
                                                        <>
                                                            <span>·</span>
                                                            <span>
                                                                Last active{' '}
                                                                {
                                                                    device.last_used_human
                                                                }
                                                            </span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2 self-end sm:self-center">
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                onClick={() =>
                                                    setDeviceToRevoke(device)
                                                }
                                                disabled={
                                                    revokingDeviceId ===
                                                    device.id
                                                }
                                            >
                                                {revokingDeviceId ===
                                                device.id ? (
                                                    <>
                                                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                                        Revoking…
                                                    </>
                                                ) : (
                                                    'Revoke trust'
                                                )}
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="quiet"
                                                size="sm"
                                                className="text-danger hover:bg-danger-soft hover:text-danger-strong"
                                                onClick={() =>
                                                    setDeviceToReportLost(
                                                        device,
                                                    )
                                                }
                                                disabled={
                                                    reportingLostDeviceId ===
                                                    device.id
                                                }
                                            >
                                                Report lost
                                            </Button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            )}

            {/* Change Password Card */}
            <div className="rounded-xl border border-line bg-surface">
                <div className="border-b border-line px-5 py-4">
                    <h4 className="text-sm font-semibold text-ink">
                        Change Password
                    </h4>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        Update your account password.
                    </p>
                </div>

                <form
                    onSubmit={handlePasswordSubmit}
                    className="max-w-md space-y-4 px-5 py-4"
                >
                    <p className="text-xs text-ink-soft">
                        Changing your password signs out all other browsers and
                        phones.
                    </p>

                    <div className="space-y-1.5">
                        <Label htmlFor="current_password" required>
                            Current Password
                        </Label>
                        <div className="relative">
                            <Input
                                id="current_password"
                                name="current_password"
                                type={showCurrentPassword ? 'text' : 'password'}
                                autoComplete="current-password"
                                disabled={passwordForm.processing}
                                value={passwordForm.data.current_password}
                                onChange={(e) =>
                                    passwordForm.setData(
                                        'current_password',
                                        e.target.value,
                                    )
                                }
                                error={passwordForm.errors.current_password}
                                className="pr-10"
                            />
                            <button
                                type="button"
                                disabled={passwordForm.processing}
                                onClick={() =>
                                    setShowCurrentPassword((p) => !p)
                                }
                                className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50"
                                aria-label={
                                    showCurrentPassword
                                        ? 'Hide current password'
                                        : 'Show current password'
                                }
                            >
                                {showCurrentPassword ? (
                                    <EyeOff
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <Eye
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                )}
                            </button>
                        </div>
                        {passwordForm.errors.current_password && (
                            <p
                                className="text-xs font-medium text-danger"
                                role="alert"
                            >
                                {passwordForm.errors.current_password}
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="new_password" required>
                            New Password
                        </Label>
                        <div className="relative">
                            <Input
                                id="new_password"
                                name="password"
                                type={showNewPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                disabled={passwordForm.processing}
                                value={passwordForm.data.password}
                                onChange={(e) =>
                                    passwordForm.setData(
                                        'password',
                                        e.target.value,
                                    )
                                }
                                error={passwordForm.errors.password}
                                className="pr-10"
                            />
                            <button
                                type="button"
                                disabled={passwordForm.processing}
                                onClick={() => setShowNewPassword((p) => !p)}
                                className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50"
                                aria-label={
                                    showNewPassword
                                        ? 'Hide new password'
                                        : 'Show new password'
                                }
                            >
                                {showNewPassword ? (
                                    <EyeOff
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <Eye
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                )}
                            </button>
                        </div>
                        {passwordForm.errors.password && (
                            <p
                                className="text-xs font-medium text-danger"
                                role="alert"
                            >
                                {passwordForm.errors.password}
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="password_confirmation" required>
                            Confirm New Password
                        </Label>
                        <div className="relative">
                            <Input
                                id="password_confirmation"
                                name="password_confirmation"
                                type={showConfirmPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                disabled={passwordForm.processing}
                                value={passwordForm.data.password_confirmation}
                                onChange={(e) =>
                                    passwordForm.setData(
                                        'password_confirmation',
                                        e.target.value,
                                    )
                                }
                                error={
                                    passwordForm.errors.password_confirmation
                                }
                                className="pr-10"
                            />
                            <button
                                type="button"
                                disabled={passwordForm.processing}
                                onClick={() =>
                                    setShowConfirmPassword((p) => !p)
                                }
                                className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50"
                                aria-label={
                                    showConfirmPassword
                                        ? 'Hide password confirmation'
                                        : 'Show password confirmation'
                                }
                            >
                                {showConfirmPassword ? (
                                    <EyeOff
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <Eye
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                )}
                            </button>
                        </div>
                        {passwordForm.errors.password_confirmation && (
                            <p
                                className="text-xs font-medium text-danger"
                                role="alert"
                            >
                                {passwordForm.errors.password_confirmation}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                        <Button
                            type="submit"
                            variant="secondary"
                            size="sm"
                            disabled={passwordForm.processing}
                        >
                            {passwordForm.processing ? (
                                <>
                                    <Loader2
                                        className="mr-1.5 h-3.5 w-3.5 animate-spin"
                                        aria-hidden="true"
                                    />
                                    Updating password…
                                </>
                            ) : (
                                'Update password'
                            )}
                        </Button>
                        {passwordForm.recentlySuccessful &&
                            !passwordForm.isDirty && (
                                <span
                                    role="status"
                                    className="flex items-center gap-1.5 text-xs font-medium text-success"
                                >
                                    <CheckCircle2
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                    />
                                    Password updated
                                </span>
                            )}
                    </div>
                </form>
            </div>
        </div>
    );
}
