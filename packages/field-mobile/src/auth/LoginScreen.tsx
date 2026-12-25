import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Pressable,
    ScrollView,
    StatusBar,
    Text,
    TextInput,
    useWindowDimensions,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import loginHero from '../../assets/login-hero.png';
import { Icon } from '../components/common/Icon';
import { colors } from '../components/nativeStyles';
import { AlibatonLockup } from './alibaton-lockup';
import { useAuth } from './AuthContext';
import { CodeBoxes } from './code-boxes';
import { styles } from './LoginScreen.helpers';
import type { LoginScreenProps } from './LoginScreen.helpers';
export type { LoginScreenProps } from './LoginScreen.helpers';

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
    const {
        login,
        verifyChallenge,
        resendChallenge,
        cancelChallenge,
        logout,
        error,
        clearError,
        status,
        hasPendingRevocation,
        isChallenging,
        challengeData,
    } = useAuth();
    const { width } = useWindowDimensions();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isRetryingRevocation, setIsRetryingRevocation] = useState(false);
    const [isPasswordVisible, setIsPasswordVisible] = useState(false);
    const passwordRef = useRef<TextInput>(null);
    const [focusedField, setFocusedField] = useState<
        'username' | 'password' | null
    >(null);

    // Verification Challenge State
    const [challengeCode, setChallengeCode] = useState('');
    const [trustDevice, setTrustDevice] = useState(false);
    const [isVerifyingChallenge, setIsVerifyingChallenge] = useState(false);
    const [isResendingChallenge, setIsResendingChallenge] = useState(false);
    const [challengeCooldown, setChallengeCooldown] = useState(45);
    const prevChallengeIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (!isChallenging || !challengeData) {
            prevChallengeIdRef.current = null;

            return;
        }

        if (challengeData.challenge_id !== prevChallengeIdRef.current) {
            prevChallengeIdRef.current = challengeData.challenge_id;
            setChallengeCooldown(challengeData.cooldown_seconds ?? 45);
            setChallengeCode('');
            setTrustDevice(false);
        }
    }, [isChallenging, challengeData]);

    const hasCooldown = challengeCooldown > 0;

    useEffect(() => {
        if (!hasCooldown || !isChallenging) {
            return;
        }

        const timer = setInterval(() => {
            setChallengeCooldown((prev) => Math.max(0, prev - 1));
        }, 1000);

        return () => clearInterval(timer);
    }, [hasCooldown, isChallenging]);

    const handleVerifyChallenge = async () => {
        if (challengeCode.length !== 6 || isVerifyingChallenge) {
            return;
        }

        setIsVerifyingChallenge(true);

        try {
            await verifyChallenge(challengeCode, trustDevice);

            if (onLoginSuccess) {
                onLoginSuccess();
            }
        } finally {
            setIsVerifyingChallenge(false);
        }
    };

    const handleResend = async () => {
        if (challengeCooldown > 0 || isResendingChallenge) {
            return;
        }

        setIsResendingChallenge(true);

        try {
            await resendChallenge();
        } finally {
            setIsResendingChallenge(false);
        }
    };

    const handleSubmit = async () => {
        if (!username.trim() || !password.trim() || isSubmitting) {
            return;
        }

        setIsSubmitting(true);

        try {
            await login(username.trim(), password);

            if (onLoginSuccess) {
                onLoginSuccess();
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleRetryRevocation = async () => {
        if (isRetryingRevocation) {
            return;
        }

        setIsRetryingRevocation(true);

        try {
            await logout();
        } finally {
            setIsRetryingRevocation(false);
        }
    };

    const formDisabled =
        isSubmitting || isRetryingRevocation || hasPendingRevocation;
    const submitDisabled = formDisabled || !username.trim() || !password.trim();
    const isMobile = width < 768;

    return (
        <SafeAreaView
            style={styles.safeArea}
            edges={
                isChallenging
                    ? ['top', 'left', 'right', 'bottom']
                    : ['left', 'right', 'bottom']
            }
            testID="login-safe-area"
        >
            <StatusBar
                barStyle="dark-content"
                backgroundColor="transparent"
                translucent
            />
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={process.env.EXPO_OS === 'ios' ? 'padding' : 'height'}
                keyboardVerticalOffset={0}
            >
                <ScrollView
                    contentInsetAdjustmentBehavior="never"
                    contentContainerStyle={[
                        styles.scrollContent,
                        isMobile && styles.mobileScrollContent,
                    ]}
                    keyboardDismissMode="on-drag"
                    keyboardShouldPersistTaps="handled"
                    testID="login-screen"
                >
                    <View
                        style={[styles.card, isMobile && styles.mobileCard]}
                        testID="login-card"
                    >
                        {!isChallenging ? (
                            <View
                                style={styles.hero}
                                accessible={false}
                                accessibilityElementsHidden
                                importantForAccessibility="no-hide-descendants"
                            >
                                <Image
                                    source={loginHero}
                                    style={styles.heroImage}
                                    resizeMode="cover"
                                    accessible={false}
                                />
                            </View>
                        ) : null}

                        <View
                            style={[
                                styles.content,
                                isMobile && styles.mobileContent,
                                isMobile &&
                                    isChallenging &&
                                    styles.mobileChallengeContent,
                            ]}
                        >
                            <View style={styles.header}>
                                <AlibatonLockup />
                            </View>

                            {error ? (
                                <View
                                    accessible
                                    style={styles.errorBanner}
                                    accessibilityRole="alert"
                                    accessibilityLiveRegion="assertive"
                                >
                                    <View
                                        style={styles.errorIcon}
                                        accessibilityLabel="Warning"
                                    >
                                        <Icon
                                            name="alert-circle"
                                            size={20}
                                            color={colors.redDark}
                                        />
                                    </View>
                                    <Text selectable style={styles.errorText}>
                                        {error}
                                    </Text>
                                    <Pressable
                                        onPress={clearError}
                                        style={styles.iconButton}
                                        accessibilityRole="button"
                                        accessibilityLabel="Dismiss error"
                                        accessibilityHint="Removes the sign-in error message"
                                    >
                                        <Icon
                                            name="close"
                                            size={20}
                                            color={colors.redDark}
                                        />
                                    </Pressable>
                                </View>
                            ) : null}

                            {status === 'suspended' ? (
                                <View
                                    accessible
                                    style={styles.suspendedBanner}
                                    accessibilityRole="alert"
                                >
                                    <Text style={styles.suspendedTitle}>
                                        Account suspended
                                    </Text>
                                    <Text style={styles.suspendedText}>
                                        Contact a system administrator to
                                        restore field access.
                                    </Text>
                                </View>
                            ) : null}

                            {hasPendingRevocation ? (
                                <View
                                    accessible
                                    style={styles.revocationBanner}
                                    accessibilityRole="alert"
                                    accessibilityLiveRegion="assertive"
                                >
                                    <Text style={styles.revocationTitle}>
                                        Secure sign-out pending
                                    </Text>
                                    <Text
                                        selectable
                                        style={styles.revocationText}
                                    >
                                        This device is locked out until the
                                        server confirms that the previous token
                                        cannot be reused.
                                    </Text>
                                    <Pressable
                                        onPress={() =>
                                            void handleRetryRevocation()
                                        }
                                        disabled={isRetryingRevocation}
                                        style={({ pressed }) => [
                                            styles.retryButton,
                                            pressed && styles.pressed,
                                            isRetryingRevocation &&
                                                styles.disabledButton,
                                        ]}
                                        accessibilityRole="button"
                                        accessibilityLabel="Retry secure sign out"
                                        accessibilityState={{
                                            busy: isRetryingRevocation,
                                            disabled: isRetryingRevocation,
                                        }}
                                        testID="retry-logout-button"
                                    >
                                        {isRetryingRevocation ? (
                                            <ActivityIndicator
                                                color={colors.text}
                                            />
                                        ) : (
                                            <Text
                                                style={styles.retryButtonText}
                                            >
                                                Retry secure sign out
                                            </Text>
                                        )}
                                    </Pressable>
                                </View>
                            ) : null}

                            {isChallenging && challengeData ? (
                                <View
                                    style={styles.form}
                                    testID="verification-challenge-form"
                                >
                                    <View style={styles.challengeHeader}>
                                        <Text style={styles.challengeTitle}>
                                            Enter the code we emailed you
                                        </Text>
                                        <Text style={styles.challengeText}>
                                            We sent a 6-digit code to{' '}
                                            <Text style={styles.boldEmail}>
                                                {challengeData.email_obfuscated}
                                            </Text>
                                            . It confirms this phone is yours.
                                        </Text>
                                    </View>

                                    <View style={styles.fieldGroup}>
                                        <Text style={styles.label}>
                                            Verification code
                                        </Text>
                                        <CodeBoxes
                                            editable={!isVerifyingChallenge}
                                            onChange={setChallengeCode}
                                            value={challengeCode}
                                        />
                                    </View>

                                    {/* Trust Device Checkbox */}
                                    <Pressable
                                        onPress={() =>
                                            setTrustDevice((prev) => !prev)
                                        }
                                        style={styles.checkboxRow}
                                        accessibilityRole="checkbox"
                                        accessibilityState={{
                                            checked: trustDevice,
                                        }}
                                        accessibilityLabel="Trust this phone for 30 days. Only on a phone you control."
                                        testID="trust-device-checkbox"
                                    >
                                        <View
                                            style={[
                                                styles.checkbox,
                                                trustDevice &&
                                                    styles.checkboxChecked,
                                            ]}
                                        >
                                            {trustDevice ? (
                                                <Icon
                                                    color={colors.surface}
                                                    name="check"
                                                    size={16}
                                                />
                                            ) : null}
                                        </View>
                                        <View
                                            style={
                                                styles.checkboxLabelContainer
                                            }
                                        >
                                            <Text style={styles.checkboxLabel}>
                                                Trust this phone for 30 days
                                            </Text>
                                            <Text
                                                style={styles.checkboxSubtext}
                                            >
                                                Only on a phone you control.
                                            </Text>
                                        </View>
                                    </Pressable>

                                    {/* Submit button */}
                                    <Pressable
                                        onPress={() =>
                                            void handleVerifyChallenge()
                                        }
                                        disabled={
                                            challengeCode.length !== 6 ||
                                            isVerifyingChallenge
                                        }
                                        style={({ pressed }) => [
                                            styles.submitButton,
                                            pressed && styles.pressed,
                                            (challengeCode.length !== 6 ||
                                                isVerifyingChallenge) &&
                                                styles.disabledButton,
                                        ]}
                                        accessibilityRole="button"
                                        accessibilityLabel="Verify and sign in"
                                        testID="verify-code-button"
                                    >
                                        {isVerifyingChallenge ? (
                                            <ActivityIndicator
                                                color={colors.text}
                                            />
                                        ) : (
                                            <Text
                                                style={styles.submitButtonText}
                                            >
                                                Verify and sign in
                                            </Text>
                                        )}
                                    </Pressable>

                                    {/* Resend & Cancel actions */}
                                    <View style={styles.challengeActionsRow}>
                                        <Pressable
                                            onPress={() => void handleResend()}
                                            disabled={
                                                challengeCooldown > 0 ||
                                                isResendingChallenge
                                            }
                                            style={styles.textAction}
                                            accessibilityRole="button"
                                            accessibilityLabel={
                                                challengeCooldown > 0
                                                    ? `Resend code available in ${challengeCooldown}s`
                                                    : 'Resend verification code'
                                            }
                                            testID="resend-code-button"
                                        >
                                            <Text
                                                style={[
                                                    styles.textActionLabel,
                                                    challengeCooldown > 0 &&
                                                        styles.disabledText,
                                                ]}
                                            >
                                                {challengeCooldown > 0
                                                    ? `Resend code (${challengeCooldown}s)`
                                                    : 'Resend code'}
                                            </Text>
                                        </Pressable>

                                        <Pressable
                                            onPress={cancelChallenge}
                                            style={styles.textAction}
                                            accessibilityRole="button"
                                            accessibilityLabel="Back to sign in"
                                            testID="cancel-challenge-button"
                                        >
                                            <Text
                                                style={styles.textActionLabel}
                                            >
                                                Back to sign in
                                            </Text>
                                        </Pressable>
                                    </View>
                                </View>
                            ) : (
                                <View style={styles.form}>
                                    <View style={styles.fieldGroup}>
                                        <Text style={styles.label}>
                                            Username
                                        </Text>
                                        <View
                                            style={[
                                                styles.inputShell,
                                                focusedField === 'username' &&
                                                    styles.inputFocused,
                                                formDisabled &&
                                                    styles.inputDisabled,
                                            ]}
                                        >
                                            <View style={styles.inputIcon}>
                                                <Icon
                                                    name="profile"
                                                    size={20}
                                                    color={
                                                        focusedField ===
                                                        'username'
                                                            ? colors.amber
                                                            : colors.muted
                                                    }
                                                />
                                            </View>
                                            <TextInput
                                                value={username}
                                                onChangeText={setUsername}
                                                keyboardType="default"
                                                autoCapitalize="none"
                                                autoCorrect={false}
                                                autoComplete="username"
                                                textContentType="username"
                                                editable={!formDisabled}
                                                style={styles.inputInShell}
                                                onFocus={() =>
                                                    setFocusedField('username')
                                                }
                                                onBlur={() =>
                                                    setFocusedField(null)
                                                }
                                                accessibilityLabel="Username"
                                                accessibilityHint="Enter your work username"
                                                returnKeyType="next"
                                                submitBehavior="submit"
                                                onSubmitEditing={() =>
                                                    passwordRef.current?.focus()
                                                }
                                                testID="login-username-input"
                                            />
                                        </View>
                                    </View>

                                    <View style={styles.fieldGroup}>
                                        <Text style={styles.label}>
                                            Password
                                        </Text>
                                        <View
                                            style={[
                                                styles.inputShell,
                                                focusedField === 'password' &&
                                                    styles.inputFocused,
                                                formDisabled &&
                                                    styles.inputDisabled,
                                            ]}
                                        >
                                            <View style={styles.inputIcon}>
                                                <Icon
                                                    name="lock"
                                                    size={20}
                                                    color={
                                                        focusedField ===
                                                        'password'
                                                            ? colors.amber
                                                            : colors.muted
                                                    }
                                                />
                                            </View>
                                            <TextInput
                                                ref={passwordRef}
                                                value={password}
                                                onChangeText={setPassword}
                                                secureTextEntry={
                                                    !isPasswordVisible
                                                }
                                                autoCapitalize="none"
                                                autoCorrect={false}
                                                autoComplete="current-password"
                                                textContentType="password"
                                                editable={!formDisabled}
                                                style={styles.inputInShell}
                                                onFocus={() =>
                                                    setFocusedField('password')
                                                }
                                                onBlur={() =>
                                                    setFocusedField(null)
                                                }
                                                accessibilityLabel="Password"
                                                returnKeyType="go"
                                                onSubmitEditing={() =>
                                                    void handleSubmit()
                                                }
                                                testID="login-password-input"
                                            />
                                            <Pressable
                                                onPress={() =>
                                                    setIsPasswordVisible(
                                                        (visible) => !visible,
                                                    )
                                                }
                                                style={styles.passwordToggle}
                                                accessibilityRole="button"
                                                accessibilityLabel={
                                                    isPasswordVisible
                                                        ? 'Hide password'
                                                        : 'Show password'
                                                }
                                                accessibilityState={{
                                                    disabled: formDisabled,
                                                }}
                                                disabled={formDisabled}
                                                testID="password-visibility-button"
                                            >
                                                <Icon
                                                    name={
                                                        isPasswordVisible
                                                            ? 'eye-off'
                                                            : 'eye'
                                                    }
                                                    size={22}
                                                    color={colors.muted}
                                                />
                                            </Pressable>
                                        </View>
                                    </View>

                                    <Pressable
                                        onPress={() => void handleSubmit()}
                                        disabled={submitDisabled}
                                        style={({ pressed }) => [
                                            styles.submitButton,
                                            pressed && styles.pressed,
                                            submitDisabled &&
                                                !formDisabled &&
                                                styles.submitIdle,
                                            formDisabled &&
                                                styles.disabledButton,
                                        ]}
                                        accessibilityRole="button"
                                        accessibilityLabel="Sign in to field app"
                                        accessibilityState={{
                                            disabled: submitDisabled,
                                            busy: isSubmitting,
                                        }}
                                        testID="login-submit-button"
                                    >
                                        {isSubmitting ? (
                                            <ActivityIndicator
                                                color={colors.text}
                                            />
                                        ) : (
                                            <Text
                                                style={[
                                                    styles.submitButtonText,
                                                    formDisabled &&
                                                        styles.disabledButtonText,
                                                ]}
                                            >
                                                Sign in
                                            </Text>
                                        )}
                                    </Pressable>
                                </View>
                            )}

                            <View style={styles.secureRow}>
                                <Icon
                                    name="lock"
                                    size={16}
                                    color={colors.muted}
                                />
                                {/* Field accounts are reset by a supervisor, not by email. */}
                                <Text style={styles.secureText}>
                                    Forgot your password? Ask your supervisor to
                                    reset it.
                                </Text>
                            </View>
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};
