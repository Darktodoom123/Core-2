import { CheckCircle2, Loader2, Lock } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import type { AccountSettingsState } from './use-account-settings';

export function AccountProfilePanel({
    state,
}: {
    state: AccountSettingsState;
}) {
    const {
        profile,
        setEditProfileModalOpen,
        phoneForm,
        setEmailModalOpen,
        setEmailStep,
        emailRequestForm,
        emailVerifyForm,
        handlePhoneSubmit,
    } = state;

    return (
        <div
            id="panel-profile"
            role="tabpanel"
            tabIndex={0}
            aria-labelledby="tab-profile"
            className="space-y-6 focus:outline-none"
        >
            <div className="border-b border-line pb-3">
                <h3 className="text-base font-semibold text-ink sm:text-lg">
                    Profile
                </h3>
                <p className="mt-0.5 text-xs text-ink-soft">
                    Personal information and contact methods.
                </p>
            </div>

            {/* Managed Account Notice */}
            <div className="flex items-start gap-3 rounded-lg border border-line bg-surface-subtle/40 p-3.5 text-xs text-ink-soft">
                <Lock
                    className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft"
                    aria-hidden="true"
                />
                <div className="leading-relaxed">
                    <p>
                        <strong className="font-semibold text-ink">
                            Managed account:
                        </strong>{' '}
                        Name and username are managed by your administrator.
                    </p>
                </div>
            </div>

            {/* Account Details */}
            <div className="rounded-xl border border-line bg-surface">
                <div className="border-b border-line px-5 py-4">
                    <h4 className="text-sm font-semibold text-ink">
                        Account Details
                    </h4>
                    <p className="mt-0.5 text-xs text-ink-soft">
                        Organization identity credentials.
                    </p>
                </div>
                <div className="divide-y divide-line text-xs sm:text-sm">
                    <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-xs font-medium text-ink-soft sm:w-1/3">
                            Full Name
                        </span>
                        <span className="font-medium text-ink sm:w-2/3">
                            {profile.name}
                        </span>
                    </div>

                    <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-xs font-medium text-ink-soft sm:w-1/3">
                            Username
                        </span>
                        <span className="text-ink sm:w-2/3">
                            {profile.username}
                        </span>
                    </div>

                    <div className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-xs font-medium text-ink-soft sm:w-1/3">
                            Account Status
                        </span>
                        <div className="flex items-center gap-2 sm:w-2/3">
                            <span className="font-medium text-ink capitalize">
                                {profile.account_status_label}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Contact Information */}
            <div className="rounded-xl border border-line bg-surface shadow-(--shadow-card)">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
                    <div>
                        <h4 className="text-sm font-semibold text-ink">
                            Contact Information
                        </h4>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Your phone number and verified email address.
                        </p>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditProfileModalOpen(true)}
                    >
                        Edit profile
                    </Button>
                </div>
                <div className="divide-y divide-line text-xs sm:text-sm">
                    {/* Email Row */}
                    <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1 sm:w-2/3">
                            <span className="block text-xs font-medium text-ink-soft">
                                Email Address
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-ink">
                                    {profile.email}
                                </span>
                                {profile.email_verified ? (
                                    <span className="inline-flex items-center gap-1 text-xs text-success">
                                        <CheckCircle2
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                        <span>Verified</span>
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 text-xs text-warning-strong">
                                        <span>Unverified</span>
                                    </span>
                                )}
                            </div>
                        </div>

                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setEmailStep('request');
                                emailRequestForm.reset();
                                emailRequestForm.clearErrors();
                                emailVerifyForm.reset();
                                emailVerifyForm.clearErrors();
                                setEmailModalOpen(true);
                            }}
                            className="self-start sm:self-auto"
                        >
                            Change email
                        </Button>
                    </div>

                    {/* Phone Form */}
                    <form
                        onSubmit={handlePhoneSubmit}
                        className="space-y-4 px-5 py-4"
                    >
                        <div className="space-y-1.5">
                            <Label htmlFor="account_phone">Phone Number</Label>
                            <div className="max-w-sm">
                                <Input
                                    id="account_phone"
                                    type="tel"
                                    placeholder="+1 (555) 000-0000"
                                    value={phoneForm.data.phone}
                                    onChange={(e) =>
                                        phoneForm.setData(
                                            'phone',
                                            e.target.value,
                                        )
                                    }
                                    maxLength={32}
                                    error={phoneForm.errors.phone}
                                />
                            </div>
                            {phoneForm.errors.phone ? (
                                <p
                                    className="text-xs font-medium text-danger"
                                    role="alert"
                                >
                                    {phoneForm.errors.phone}
                                </p>
                            ) : (
                                <p className="text-xs text-ink-soft">
                                    Used for dispatch updates and shift
                                    notifications.
                                </p>
                            )}
                        </div>

                        <div>
                            <Button
                                type="submit"
                                variant="secondary"
                                size="sm"
                                disabled={
                                    phoneForm.processing ||
                                    phoneForm.data.phone ===
                                        (profile.phone ?? '')
                                }
                            >
                                {phoneForm.processing ? (
                                    <>
                                        <Loader2
                                            className="mr-1.5 h-3.5 w-3.5 animate-spin"
                                            aria-hidden="true"
                                        />
                                        Saving…
                                    </>
                                ) : (
                                    'Save changes'
                                )}
                            </Button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
