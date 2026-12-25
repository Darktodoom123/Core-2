import { StyleSheet } from 'react-native';
import { colors } from '../components/nativeStyles';

export interface LoginScreenProps {
    onLoginSuccess?: () => void;
}

export const styles = StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: colors.background },
    scrollContent: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: 20,
        paddingVertical: 32,
    },
    // Pin to the top on phones so the hero meets the status bar instead of
    // floating in a centred column with empty bands above and below.
    mobileScrollContent: {
        justifyContent: 'flex-start',
        paddingHorizontal: 0,
        paddingTop: 0,
        paddingBottom: 0,
    },
    card: {
        width: '100%',
        maxWidth: 480,
        alignSelf: 'center',
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
    },
    mobileCard: {
        flexGrow: 1,
        maxWidth: '100%',
        backgroundColor: colors.background,
        borderRadius: 0,
        borderWidth: 0,
        overflow: 'visible',
    },
    // 390 x 330 on a phone, so the photo carries the brand above the sheet.
    hero: {
        aspectRatio: 39 / 33,
        width: '100%',
        backgroundColor: colors.surfaceMuted,
    },
    heroImage: { height: '100%', width: '100%' },
    content: { padding: 24 },
    // A rounded sheet that overlaps the hero softens the photo edge.
    mobileContent: {
        flexGrow: 1,
        backgroundColor: colors.background,
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        marginTop: -24,
        paddingTop: 28,
        paddingBottom: 20,
    },
    mobileChallengeContent: {
        borderTopLeftRadius: 0,
        borderTopRightRadius: 0,
        marginTop: 0,
        paddingTop: 24,
    },
    header: { marginBottom: 28 },
    title: {
        color: colors.text,
        fontSize: 25,
        fontWeight: '800',
        lineHeight: 32,
    },
    subtitle: {
        color: colors.secondary,
        fontSize: 15,
        lineHeight: 22,
        marginTop: 8,
    },
    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.redSoft,
        borderWidth: 1,
        borderColor: colors.redBorder,
        borderRadius: 12,
        padding: 12,
        marginBottom: 16,
    },
    errorIcon: {
        marginRight: 8,
    },
    errorText: {
        flex: 1,
        color: colors.redDark,
        fontSize: 14,
        lineHeight: 20,
    },
    iconButton: {
        minWidth: 48,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 4,
    },
    suspendedBanner: {
        backgroundColor: colors.redSoft,
        borderColor: colors.redBorder,
        borderRadius: 12,
        borderWidth: 1,
        padding: 14,
        marginBottom: 16,
    },
    suspendedTitle: {
        color: colors.redDark,
        fontWeight: '800',
        fontSize: 15,
    },
    suspendedText: {
        color: colors.redDark,
        fontSize: 14,
        lineHeight: 20,
        marginTop: 4,
    },
    revocationBanner: {
        backgroundColor: colors.warningSoft,
        borderWidth: 1,
        borderColor: colors.warningBorder,
        borderRadius: 12,
        padding: 14,
        marginBottom: 16,
    },
    revocationTitle: {
        color: colors.warningDark,
        fontWeight: '800',
        fontSize: 15,
    },
    revocationText: {
        color: colors.warningDark,
        fontSize: 14,
        lineHeight: 20,
        marginTop: 4,
    },
    retryButton: {
        minHeight: 48,
        borderRadius: 8,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 12,
    },
    retryButtonText: { color: colors.text, fontSize: 15, fontWeight: '700' },
    form: { gap: 18 },
    fieldGroup: { gap: 8 },
    label: { color: colors.text, fontSize: 14, fontWeight: '700' },
    input: {
        minHeight: 52,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        borderRadius: 12,
        backgroundColor: colors.surface,
        color: colors.text,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 16,
    },
    // Focus keeps a 1px border and swaps colour plus a soft ring, so the
    // text inside the field does not shift by a pixel on focus.
    inputFocused: {
        borderColor: colors.primaryBorder,
        boxShadow: '0 0 0 3px rgba(255, 191, 0, 0.25)',
    },
    inputDisabled: {
        backgroundColor: colors.surfaceMuted,
    },
    inputShell: {
        minHeight: 52,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        borderRadius: 12,
        backgroundColor: colors.surface,
        flexDirection: 'row',
        alignItems: 'center',
    },
    inputIcon: {
        paddingLeft: 14,
        paddingRight: 2,
    },
    inputInShell: {
        flex: 1,
        minHeight: 52,
        color: colors.text,
        paddingLeft: 10,
        paddingRight: 4,
        paddingVertical: 12,
        fontSize: 16,
    },
    passwordToggle: {
        minHeight: 52,
        minWidth: 52,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
    },
    submitButton: {
        minHeight: 54,
        borderRadius: 12,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 6,
    },
    // Still gold, but visibly waiting until both fields are filled.
    submitIdle: { opacity: 0.45 },
    submitButtonText: { color: colors.text, fontSize: 16, fontWeight: '800' },
    secureRow: {
        alignItems: 'center',
        alignSelf: 'center',
        flexDirection: 'row',
        gap: 6,
        marginTop: 'auto',
        paddingTop: 28,
    },
    secureText: {
        color: colors.muted,
        fontSize: 12,
        lineHeight: 17,
    },
    disabledButton: {
        backgroundColor: colors.surfaceMuted,
        borderColor: colors.border,
        borderWidth: 1,
        opacity: 1,
    },
    disabledButtonText: { color: colors.muted },
    pressed: { opacity: 0.8 },
    challengeHeader: {
        marginBottom: 8,
    },
    challengeTitle: {
        color: colors.text,
        fontSize: 18,
        fontWeight: '700',
    },
    challengeText: {
        color: colors.secondary,
        fontSize: 14,
        lineHeight: 20,
        marginTop: 6,
    },
    boldEmail: {
        fontWeight: '700',
        color: colors.text,
    },
    // A bordered row, so the whole 72dp card is the touch target.
    checkboxRow: {
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 72,
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    checkbox: {
        width: 24,
        height: 24,
        borderRadius: 6,
        borderWidth: 1.5,
        borderColor: colors.secondary,
        backgroundColor: colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Checked is an ink fill, the same as every other selection.
    checkboxChecked: {
        backgroundColor: colors.text,
        borderColor: colors.text,
    },
    checkboxLabelContainer: {
        flex: 1,
    },
    checkboxLabel: {
        color: colors.text,
        fontSize: 16,
        fontWeight: '500',
    },
    checkboxSubtext: {
        color: colors.secondary,
        fontSize: 14,
        marginTop: 2,
    },
    challengeActionsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 10,
    },
    textAction: {
        minHeight: 48,
        justifyContent: 'center',
    },
    textActionLabel: {
        color: colors.text,
        fontSize: 14,
        fontWeight: '700',
    },
    disabledText: {
        color: colors.muted,
    },
});
