import { router, useForm } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { normalizeAccountTab } from './account-types';
import type {
    AccountPageProps,
    AccountTab,
    ActiveSession,
    TrustedDeviceItem,
} from './account-types';

export function useAccountSettings({
    profile,
    security,
    trusted_devices = [],
    sessions,
    recent_activity,
    current_tab = 'profile',
    can_view_tracking,
    status,
    navigation = [],
    badges,
}: AccountPageProps) {
    const [activeTab, setActiveTab] = useState<AccountTab>(() =>
        normalizeAccountTab(current_tab),
    );
    const allowTracking =
        can_view_tracking ??
        Boolean(profile.permissions?.includes('tracking.view_all'));

    // Trusted Devices Management
    const [deviceToRevoke, setDeviceToRevoke] =
        useState<TrustedDeviceItem | null>(null);
    const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(
        null,
    );
    const [deviceToReportLost, setDeviceToReportLost] =
        useState<TrustedDeviceItem | null>(null);
    const [reportingLostDeviceId, setReportingLostDeviceId] = useState<
        string | null
    >(null);
    const [revokeAllDevicesModalOpen, setRevokeAllDevicesModalOpen] =
        useState(false);
    const [isRevokingAllDevices, setIsRevokingAllDevices] = useState(false);

    // Profile Edit Modal (Penpot F21) & Phone Form with prop synchronization
    const [editProfileModalOpen, setEditProfileModalOpen] = useState(false);
    const phoneForm = useForm({
        phone: profile.phone ?? '',
    });
    const prevPhoneRef = useRef(profile.phone);

    useEffect(() => {
        if (prevPhoneRef.current !== profile.phone) {
            prevPhoneRef.current = profile.phone;
            phoneForm.setData('phone', profile.phone ?? '');
        }
    }, [profile.phone, phoneForm]);

    // Password Update Form
    const passwordForm = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    // Email Change Modal State
    const [emailModalOpen, setEmailModalOpen] = useState(false);
    const [emailStep, setEmailStep] = useState<'request' | 'verify'>('request');
    const [emailChallengeId, setEmailChallengeId] = useState('');
    const [emailCooldown, setEmailCooldown] = useState(0);
    const [emailResending, setEmailResending] = useState(false);
    const emailRequestForm = useForm({
        current_password: '',
        email: '',
    });
    const emailVerifyForm = useForm({
        challenge_id: '',
        code: '',
    });

    // OTP Enable / Disable Modal State
    const [otpModalOpen, setOtpModalOpen] = useState(false);
    const [otpAction, setOtpAction] = useState<'enable' | 'disable'>('enable');
    const [otpStep, setOtpStep] = useState<'password' | 'code'>('password');
    const [otpChallengeId, setOtpChallengeId] = useState('');
    const [otpCooldown, setOtpCooldown] = useState(0);
    const [otpResending, setOtpResending] = useState(false);
    const otpPasswordForm = useForm({
        current_password: '',
    });
    const otpCodeForm = useForm({
        challenge_id: '',
        code: '',
    });

    const closeEmailModal = () => {
        setEmailModalOpen(false);
        setEmailStep('request');
        setEmailChallengeId('');
        setEmailCooldown(0);
        emailRequestForm.reset();
        emailRequestForm.clearErrors();
        emailVerifyForm.reset();
        emailVerifyForm.clearErrors();
    };

    const closeOtpModal = () => {
        setOtpModalOpen(false);
        setOtpStep('password');
        setOtpChallengeId('');
        setOtpCooldown(0);
        otpPasswordForm.reset();
        otpPasswordForm.clearErrors();
        otpCodeForm.reset();
        otpCodeForm.clearErrors();
    };

    // Revoke Other Sessions Modal State
    const [revokeOthersModalOpen, setRevokeOthersModalOpen] = useState(false);
    const revokeOthersForm = useForm({
        current_password: '',
    });

    // Single Session Revocation State
    const [revokingSessionId, setRevokingSessionId] = useState<string | null>(
        null,
    );
    const [sessionToRevoke, setSessionToRevoke] =
        useState<ActiveSession | null>(null);

    // Feedback message management
    const [dismissedStatus, setDismissedStatus] = useState<string | null>(null);
    const [localFeedback, setLocalFeedback] = useState<string | null>(null);
    const feedbackMessage =
        localFeedback ?? (status && status !== dismissedStatus ? status : null);
    const setFeedbackMessage = (msg: string | null) => {
        setLocalFeedback(msg);

        if (!msg && status) {
            setDismissedStatus(status);
        }
    };

    // Cooldown timers
    useEffect(() => {
        if (emailCooldown <= 0) {
            return;
        }

        const timer = setInterval(
            () => setEmailCooldown((p) => Math.max(0, p - 1)),
            1000,
        );

        return () => clearInterval(timer);
    }, [emailCooldown]);

    useEffect(() => {
        if (otpCooldown <= 0) {
            return;
        }

        const timer = setInterval(
            () => setOtpCooldown((p) => Math.max(0, p - 1)),
            1000,
        );

        return () => clearInterval(timer);
    }, [otpCooldown]);

    // Synchronize active tab with URL search parameter
    const handleTabChange = (
        targetTab: 'profile' | 'security' | 'activity',
    ) => {
        setActiveTab(targetTab);

        if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.set('tab', targetTab);
            window.history.replaceState(null, '', url.toString());
        }
    };

    // Keyboard tab navigation (WAI-ARIA accessibility standard: ArrowDown/ArrowRight, ArrowUp/ArrowLeft, Home, End)
    const handleTabKeyDown = (
        e: KeyboardEvent<HTMLButtonElement>,
        targetTab: 'profile' | 'security' | 'activity',
    ) => {
        const tabs: Array<'profile' | 'security' | 'activity'> = [
            'profile',
            'security',
            'activity',
        ];
        const currentIndex = tabs.indexOf(targetTab);

        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            const nextTab = tabs[(currentIndex + 1) % tabs.length];
            handleTabChange(nextTab);
            document.getElementById(`tab-${nextTab}`)?.focus();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            const prevTab =
                tabs[(currentIndex - 1 + tabs.length) % tabs.length];
            handleTabChange(prevTab);
            document.getElementById(`tab-${prevTab}`)?.focus();
        } else if (e.key === 'Home') {
            e.preventDefault();
            const firstTab = tabs[0];
            handleTabChange(firstTab);
            document.getElementById(`tab-${firstTab}`)?.focus();
        } else if (e.key === 'End') {
            e.preventDefault();
            const lastTab = tabs[tabs.length - 1];
            handleTabChange(lastTab);
            document.getElementById(`tab-${lastTab}`)?.focus();
        }
    };

    // Handle Phone Update
    const handlePhoneSubmit = (e: FormEvent) => {
        e.preventDefault();
        phoneForm.patch('/account/profile', {
            preserveScroll: true,
            onSuccess: () => {
                setEditProfileModalOpen(false);
                setFeedbackMessage('Phone number updated.');
            },
        });
    };

    // Handle Password Update
    const handlePasswordSubmit = (e: FormEvent) => {
        e.preventDefault();

        if (passwordForm.processing) {
            return;
        }

        passwordForm.post('/account/password', {
            preserveScroll: true,
            onSuccess: () => {
                passwordForm.reset();
                setFeedbackMessage(
                    'Password updated. Other sessions have been signed out.',
                );
            },
            onError: (errors) => {
                if (errors.current_password) {
                    passwordForm.reset(
                        'current_password',
                        'password',
                        'password_confirmation',
                    );
                } else {
                    passwordForm.reset('password', 'password_confirmation');
                }
            },
        });
    };

    // Handle Email Change Step 1: Request
    const handleEmailRequest = (e: FormEvent) => {
        e.preventDefault();
        emailRequestForm.post('/account/email/request', {
            preserveScroll: true,
            onSuccess: (page) => {
                const challenge = (page.props as any).challenge_id;

                if (challenge) {
                    setEmailChallengeId(challenge);
                    emailVerifyForm.setData('challenge_id', challenge);
                }

                setEmailStep('verify');
                setEmailCooldown(45);
            },
        });
    };

    // Handle Resend Email Code
    const handleResendEmailOtp = () => {
        if (emailCooldown > 0 || !emailChallengeId || emailResending) {
            return;
        }

        router.post(
            '/account/security/otp/resend',
            {
                challenge_id: emailChallengeId,
                purpose: 'email_change',
            },
            {
                preserveScroll: true,
                onStart: () => {
                    emailVerifyForm.clearErrors();
                    setEmailResending(true);
                },
                onSuccess: (page) => {
                    const challenge = (page.props as any).challenge_id;

                    if (challenge) {
                        setEmailChallengeId(challenge);
                        emailVerifyForm.setData('challenge_id', challenge);
                    }

                    setEmailCooldown(45);
                },
                onError: (errors) => {
                    const message =
                        errors.code ||
                        errors.email ||
                        Object.values(errors).find(Boolean);

                    if (typeof message === 'string' && message.trim() !== '') {
                        emailVerifyForm.setError('code', message);
                    }
                },
                onFinish: () => setEmailResending(false),
            },
        );
    };

    // Handle Email Change Step 2: Verify Code
    const handleEmailVerify = (e: FormEvent) => {
        e.preventDefault();

        if (emailVerifyForm.data.code.length !== 6) {
            return;
        }

        emailVerifyForm.post('/account/email/verify', {
            preserveScroll: true,
            onSuccess: () => {
                setEmailModalOpen(false);
                setEmailStep('request');
                emailRequestForm.reset();
                emailVerifyForm.reset();
                setFeedbackMessage('Email address updated.');
            },
        });
    };

    // Handle OTP Flow Step 1: Password Confirmation
    const handleOtpPasswordSubmit = (e: FormEvent) => {
        e.preventDefault();
        const endpoint =
            otpAction === 'enable'
                ? '/account/security/otp/request-enable'
                : '/account/security/otp/request-disable';

        otpPasswordForm.post(endpoint, {
            preserveScroll: true,
            onSuccess: (page) => {
                const challenge = (page.props as any).otp_challenge_id;

                if (challenge) {
                    setOtpChallengeId(challenge);
                    otpCodeForm.setData('challenge_id', challenge);
                }

                setOtpStep('code');
                setOtpCooldown(45);
            },
        });
    };

    // Handle OTP Flow Step 2: Code Verification
    const handleOtpCodeSubmit = (e: FormEvent) => {
        e.preventDefault();

        if (otpCodeForm.data.code.length !== 6) {
            return;
        }

        const endpoint =
            otpAction === 'enable'
                ? '/account/security/otp/confirm-enable'
                : '/account/security/otp/confirm-disable';

        otpCodeForm.post(endpoint, {
            preserveScroll: true,
            onSuccess: () => {
                setOtpModalOpen(false);
                setOtpStep('password');
                otpPasswordForm.reset();
                otpCodeForm.reset();
                setFeedbackMessage(
                    otpAction === 'enable'
                        ? 'Two-factor authentication enabled.'
                        : 'Two-factor authentication disabled.',
                );
            },
        });
    };

    // Handle Resend OTP Code
    const handleResendOtp = () => {
        if (otpCooldown > 0 || otpResending) {
            return;
        }

        router.post(
            '/account/security/otp/resend',
            {
                challenge_id: otpChallengeId,
                purpose:
                    otpAction === 'enable'
                        ? 'enable_email_otp'
                        : 'disable_email_otp',
            },
            {
                preserveScroll: true,
                onStart: () => {
                    otpCodeForm.clearErrors();
                    setOtpResending(true);
                },
                onSuccess: (page) => {
                    const challenge = (page.props as any).otp_challenge_id;

                    if (challenge) {
                        setOtpChallengeId(challenge);
                        otpCodeForm.setData('challenge_id', challenge);
                    }

                    setOtpCooldown(45);
                },
                onError: (errors) => {
                    const message =
                        errors.code ||
                        errors.email ||
                        Object.values(errors).find(Boolean);

                    if (typeof message === 'string' && message.trim() !== '') {
                        otpCodeForm.setError('code', message);
                    }
                },
                onFinish: () => setOtpResending(false),
            },
        );
    };

    // Handle Revoking a Single Session via Confirmation Modal
    const confirmRevokeSession = () => {
        if (!sessionToRevoke) {
            return;
        }

        const sessionId = sessionToRevoke.id;
        setRevokingSessionId(sessionId);
        router.delete(`/account/sessions/${sessionId}`, {
            preserveScroll: true,
            onFinish: () => {
                setRevokingSessionId(null);
                setSessionToRevoke(null);
            },
            onSuccess: () => {
                setFeedbackMessage('Session signed out.');
            },
        });
    };

    // Handle Revoking a Single Trusted Device
    const confirmRevokeDevice = () => {
        if (!deviceToRevoke) {
            return;
        }

        const deviceId = deviceToRevoke.id;
        setRevokingDeviceId(deviceId);
        router.delete(`/account/trusted-devices/${deviceId}`, {
            preserveScroll: true,
            onFinish: () => {
                setRevokingDeviceId(null);
                setDeviceToRevoke(null);
            },
            onSuccess: () => {
                setFeedbackMessage(
                    'Trusted device revoked. An email verification code will be required on next sign-in.',
                );
            },
        });
    };

    // Handle Revoking All Trusted Devices
    const handleRevokeAllDevices = (e: FormEvent) => {
        e.preventDefault();
        setIsRevokingAllDevices(true);
        router.post(
            '/account/trusted-devices/revoke-all',
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setIsRevokingAllDevices(false);
                    setRevokeAllDevicesModalOpen(false);
                },
                onSuccess: () => {
                    setFeedbackMessage(
                        'All trusted devices revoked. An email verification code will be required on next sign-in.',
                    );
                },
            },
        );
    };

    // Handle Reporting a Device Lost
    const confirmReportLost = () => {
        if (!deviceToReportLost) {
            return;
        }

        const deviceId = deviceToReportLost.id;
        setReportingLostDeviceId(deviceId);
        router.post(
            `/account/trusted-devices/${deviceId}/lost`,
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setReportingLostDeviceId(null);
                    setDeviceToReportLost(null);
                },
                onSuccess: () => {
                    setFeedbackMessage(
                        'Device reported lost. Device trust and all associated active sessions and tokens have been revoked.',
                    );
                },
            },
        );
    };

    // Handle Revoking All Other Sessions
    const handleRevokeOtherSessions = (e: FormEvent) => {
        e.preventDefault();
        revokeOthersForm.post('/account/sessions/revoke-others', {
            preserveScroll: true,
            onSuccess: () => {
                setRevokeOthersModalOpen(false);
                revokeOthersForm.reset();
                setFeedbackMessage('All other browsers and phones signed out.');
            },
        });
    };

    // Helper to ensure pagination keeps tab=activity
    const getTabUrl = (url: string | null) => {
        if (!url) {
            return null;
        }

        return url.includes('tab=')
            ? url
            : url.includes('?')
              ? `${url}&tab=activity`
              : `${url}?tab=activity`;
    };

    // User Initials for Monogram Avatar
    const userInitials =
        profile.name
            ?.trim()
            .split(/\s+/)
            .map((p) => p[0])
            .filter(Boolean)
            .slice(0, 2)
            .join('')
            .toUpperCase() || 'U';

    const currentSession = sessions.find((s) => s.is_current) ?? sessions[0];
    const otherSessions = currentSession
        ? sessions.filter((s) => s.id !== currentSession.id)
        : [];

    return {
        profile,
        security,
        trusted_devices,
        sessions,
        recent_activity,
        current_tab,
        can_view_tracking,
        status,
        navigation,
        badges,
        activeTab,
        setActiveTab,
        allowTracking,
        deviceToRevoke,
        setDeviceToRevoke,
        revokingDeviceId,
        setRevokingDeviceId,
        deviceToReportLost,
        setDeviceToReportLost,
        reportingLostDeviceId,
        setReportingLostDeviceId,
        revokeAllDevicesModalOpen,
        setRevokeAllDevicesModalOpen,
        isRevokingAllDevices,
        setIsRevokingAllDevices,
        editProfileModalOpen,
        setEditProfileModalOpen,
        phoneForm,
        prevPhoneRef,
        passwordForm,
        showCurrentPassword,
        setShowCurrentPassword,
        showNewPassword,
        setShowNewPassword,
        showConfirmPassword,
        setShowConfirmPassword,
        emailModalOpen,
        setEmailModalOpen,
        emailStep,
        setEmailStep,
        emailChallengeId,
        setEmailChallengeId,
        emailCooldown,
        setEmailCooldown,
        emailResending,
        setEmailResending,
        emailRequestForm,
        emailVerifyForm,
        otpModalOpen,
        setOtpModalOpen,
        otpAction,
        setOtpAction,
        otpStep,
        setOtpStep,
        otpChallengeId,
        setOtpChallengeId,
        otpCooldown,
        setOtpCooldown,
        otpResending,
        setOtpResending,
        otpPasswordForm,
        otpCodeForm,
        closeEmailModal,
        closeOtpModal,
        revokeOthersModalOpen,
        setRevokeOthersModalOpen,
        revokeOthersForm,
        revokingSessionId,
        setRevokingSessionId,
        sessionToRevoke,
        setSessionToRevoke,
        dismissedStatus,
        setDismissedStatus,
        localFeedback,
        setLocalFeedback,
        feedbackMessage,
        setFeedbackMessage,
        handleTabChange,
        handleTabKeyDown,
        handlePhoneSubmit,
        handlePasswordSubmit,
        handleEmailRequest,
        handleResendEmailOtp,
        handleEmailVerify,
        handleOtpPasswordSubmit,
        handleOtpCodeSubmit,
        handleResendOtp,
        confirmRevokeSession,
        confirmRevokeDevice,
        handleRevokeAllDevices,
        confirmReportLost,
        handleRevokeOtherSessions,
        getTabUrl,
        userInitials,
        currentSession,
        otherSessions,
    };
}

export type AccountSettingsState = ReturnType<typeof useAccountSettings>;
