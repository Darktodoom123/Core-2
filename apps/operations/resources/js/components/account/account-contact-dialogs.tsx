import { Loader2 } from 'lucide-react';
import { Button, Input, Label, Modal } from '@/components/ui';
import type { AccountSettingsState } from './use-account-settings';

export function AccountContactDialogs({
    state,
}: {
    state: AccountSettingsState;
}) {
    const {
        profile,
        editProfileModalOpen,
        setEditProfileModalOpen,
        phoneForm,
        emailModalOpen,
        emailStep,
        setEmailStep,
        emailCooldown,
        emailResending,
        emailRequestForm,
        emailVerifyForm,
        otpModalOpen,
        otpAction,
        otpStep,
        otpCooldown,
        otpResending,
        otpPasswordForm,
        otpCodeForm,
        closeEmailModal,
        closeOtpModal,
        handlePhoneSubmit,
        handleEmailRequest,
        handleResendEmailOtp,
        handleEmailVerify,
        handleOtpPasswordSubmit,
        handleOtpCodeSubmit,
        handleResendOtp,
    } = state;

    return (
        <>
            {/* MODAL: F21 Edit Profile (520px) */}
            <Modal
                open={editProfileModalOpen}
                onClose={() => setEditProfileModalOpen(false)}
                title="Edit profile"
                description="Update your contact number for dispatch updates and shift notifications."
                size="sm"
                footer={
                    <div className="flex w-full justify-end gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setEditProfileModalOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            form="edit-profile-modal-form"
                            variant="primary"
                            disabled={phoneForm.processing}
                        >
                            {phoneForm.processing ? 'Saving…' : 'Save profile'}
                        </Button>
                    </div>
                }
            >
                <form
                    id="edit-profile-modal-form"
                    onSubmit={handlePhoneSubmit}
                    className="space-y-4"
                >
                    <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink-soft">
                        Signed in as{' '}
                        <span className="font-semibold text-ink">
                            {profile.name}
                        </span>{' '}
                        (@{profile.username}). Name and username are managed by
                        your administrator.
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="edit_profile_modal_phone">
                            Phone Number
                        </Label>
                        <Input
                            id="edit_profile_modal_phone"
                            type="tel"
                            autoFocus
                            placeholder="+1 (555) 000-0000"
                            value={phoneForm.data.phone}
                            onChange={(e) =>
                                phoneForm.setData('phone', e.target.value)
                            }
                            maxLength={32}
                            error={phoneForm.errors.phone}
                        />
                        {phoneForm.errors.phone && (
                            <p
                                className="text-xs font-medium text-danger"
                                role="alert"
                            >
                                {phoneForm.errors.phone}
                            </p>
                        )}
                    </div>
                </form>
            </Modal>
            {/* MODAL: F25 Email Change (520px) */}
            <Modal
                open={emailModalOpen}
                onClose={closeEmailModal}
                size="sm"
                title="Change Email Address"
                description={
                    emailStep === 'request'
                        ? 'Enter your current password and new email address. A 6-digit code will be sent to verify it.'
                        : 'Enter the 6-digit code sent to your new email.'
                }
            >
                {emailStep === 'request' ? (
                    <form onSubmit={handleEmailRequest} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="email_modal_password" required>
                                Current Password
                            </Label>
                            <Input
                                id="email_modal_password"
                                type="password"
                                autoComplete="current-password"
                                autoFocus
                                value={emailRequestForm.data.current_password}
                                onChange={(e) =>
                                    emailRequestForm.setData(
                                        'current_password',
                                        e.target.value,
                                    )
                                }
                                error={emailRequestForm.errors.current_password}
                            />
                            {emailRequestForm.errors.current_password && (
                                <p
                                    className="text-xs font-medium text-danger"
                                    role="alert"
                                >
                                    {emailRequestForm.errors.current_password}
                                </p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="email_modal_email" required>
                                New Email Address
                            </Label>
                            <Input
                                id="email_modal_email"
                                type="email"
                                placeholder="new.email@example.com"
                                value={emailRequestForm.data.email}
                                onChange={(e) =>
                                    emailRequestForm.setData(
                                        'email',
                                        e.target.value,
                                    )
                                }
                                error={emailRequestForm.errors.email}
                            />
                            {emailRequestForm.errors.email && (
                                <p
                                    className="text-xs font-medium text-danger"
                                    role="alert"
                                >
                                    {emailRequestForm.errors.email}
                                </p>
                            )}
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeEmailModal}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                variant="primary"
                                disabled={emailRequestForm.processing}
                            >
                                {emailRequestForm.processing ? (
                                    <>
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                        Sending code…
                                    </>
                                ) : (
                                    'Send code'
                                )}
                            </Button>
                        </div>
                    </form>
                ) : (
                    <form onSubmit={handleEmailVerify} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="email_verify_code" required>
                                6-Digit Verification Code
                            </Label>
                            <Input
                                id="email_verify_code"
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={6}
                                placeholder="000000"
                                autoComplete="one-time-code"
                                autoFocus
                                value={emailVerifyForm.data.code}
                                onChange={(e) =>
                                    emailVerifyForm.setData(
                                        'code',
                                        e.target.value
                                            .replace(/\D/g, '')
                                            .slice(0, 6),
                                    )
                                }
                                className="text-center font-mono text-2xl tracking-[0.3em]"
                                error={emailVerifyForm.errors.code}
                            />
                            {(emailVerifyForm.errors.code ||
                                (
                                    emailVerifyForm.errors as Record<
                                        string,
                                        string | undefined
                                    >
                                ).email ||
                                emailVerifyForm.errors.challenge_id) && (
                                <p
                                    className="text-xs font-medium text-danger"
                                    role="alert"
                                >
                                    {emailVerifyForm.errors.code ||
                                        (
                                            emailVerifyForm.errors as Record<
                                                string,
                                                string | undefined
                                            >
                                        ).email ||
                                        emailVerifyForm.errors.challenge_id}
                                </p>
                            )}
                        </div>

                        <div className="flex items-center justify-between pt-2">
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setEmailStep('request')}
                                    className="text-xs text-ink-soft hover:underline focus-visible:outline-1"
                                >
                                    ← Back
                                </button>
                                <button
                                    type="button"
                                    onClick={handleResendEmailOtp}
                                    disabled={
                                        emailCooldown > 0 || emailResending
                                    }
                                    className="rounded-sm text-xs font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:text-ink-soft/50"
                                >
                                    {emailCooldown > 0
                                        ? `Resend in ${emailCooldown}s`
                                        : emailResending
                                          ? 'Sending…'
                                          : 'Resend code'}
                                </button>
                            </div>

                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={closeEmailModal}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    variant="primary"
                                    disabled={
                                        emailVerifyForm.processing ||
                                        emailVerifyForm.data.code.length !== 6
                                    }
                                >
                                    {emailVerifyForm.processing ? (
                                        <>
                                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                            Verifying…
                                        </>
                                    ) : (
                                        'Update email'
                                    )}
                                </Button>
                            </div>
                        </div>
                    </form>
                )}
            </Modal>
            {/* MODAL: F24 OTP Enable / Disable (520px) */}
            <Modal
                open={otpModalOpen}
                onClose={closeOtpModal}
                size="sm"
                title={
                    otpAction === 'enable'
                        ? 'Enable Two-Factor Authentication (2FA)'
                        : 'Disable Two-Factor Authentication (2FA)'
                }
                description={
                    otpStep === 'password'
                        ? 'Enter your current password to continue.'
                        : `Enter the 6-digit code sent to ${profile.email}.`
                }
            >
                {otpStep === 'password' ? (
                    <form
                        onSubmit={handleOtpPasswordSubmit}
                        className="space-y-4"
                    >
                        {(() => {
                            const nonPasswordError = Object.entries(
                                otpPasswordForm.errors as Record<
                                    string,
                                    string | undefined
                                >,
                            ).find(
                                ([key, value]) =>
                                    key !== 'current_password' &&
                                    Boolean(value),
                            )?.[1];

                            return nonPasswordError ? (
                                <div
                                    role="alert"
                                    className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                                >
                                    {nonPasswordError}
                                </div>
                            ) : null;
                        })()}
                        <div className="space-y-1.5">
                            <Label htmlFor="otp_modal_password" required>
                                Current Password
                            </Label>
                            <Input
                                id="otp_modal_password"
                                type="password"
                                autoComplete="current-password"
                                autoFocus
                                value={otpPasswordForm.data.current_password}
                                onChange={(e) =>
                                    otpPasswordForm.setData(
                                        'current_password',
                                        e.target.value,
                                    )
                                }
                                error={otpPasswordForm.errors.current_password}
                            />
                            {otpPasswordForm.errors.current_password && (
                                <p
                                    className="text-xs font-medium text-danger"
                                    role="alert"
                                >
                                    {otpPasswordForm.errors.current_password}
                                </p>
                            )}
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                onClick={closeOtpModal}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                variant="primary"
                                disabled={otpPasswordForm.processing}
                            >
                                {otpPasswordForm.processing ? (
                                    <>
                                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                        Sending code…
                                    </>
                                ) : (
                                    'Send code'
                                )}
                            </Button>
                        </div>
                    </form>
                ) : (
                    <form onSubmit={handleOtpCodeSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="otp_verify_code" required>
                                6-Digit Verification Code
                            </Label>
                            <Input
                                id="otp_verify_code"
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={6}
                                placeholder="000000"
                                autoComplete="one-time-code"
                                autoFocus
                                value={otpCodeForm.data.code}
                                onChange={(e) =>
                                    otpCodeForm.setData(
                                        'code',
                                        e.target.value
                                            .replace(/\D/g, '')
                                            .slice(0, 6),
                                    )
                                }
                                className="text-center font-mono text-2xl tracking-[0.3em]"
                                error={otpCodeForm.errors.code}
                            />
                            {otpCodeForm.errors.code && (
                                <p
                                    className="text-xs font-medium text-danger"
                                    role="alert"
                                >
                                    {otpCodeForm.errors.code}
                                </p>
                            )}
                        </div>

                        <div className="flex items-center justify-between pt-2">
                            <button
                                type="button"
                                onClick={handleResendOtp}
                                disabled={otpCooldown > 0 || otpResending}
                                className="rounded-sm text-xs font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:text-ink-soft/50"
                            >
                                {otpCooldown > 0
                                    ? `Resend in ${otpCooldown}s`
                                    : otpResending
                                      ? 'Sending…'
                                      : 'Resend code'}
                            </button>

                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={closeOtpModal}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    variant={
                                        otpAction === 'disable'
                                            ? 'danger'
                                            : 'primary'
                                    }
                                    disabled={
                                        otpCodeForm.processing ||
                                        otpCodeForm.data.code.length !== 6
                                    }
                                >
                                    {otpCodeForm.processing ? (
                                        <>
                                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                                            Verifying…
                                        </>
                                    ) : otpAction === 'enable' ? (
                                        'Enable 2FA'
                                    ) : (
                                        'Disable 2FA'
                                    )}
                                </Button>
                            </div>
                        </div>
                    </form>
                )}
            </Modal>
        </>
    );
}
