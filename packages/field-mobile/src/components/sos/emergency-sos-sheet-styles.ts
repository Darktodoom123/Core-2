import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../theme';

export const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        root: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        appBar: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            borderBottomWidth: 1,
            flexDirection: 'row',
            minHeight: 56,
            paddingLeft: 16,
            paddingRight: 4,
        },
        title: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 18,
            fontWeight: '700',
        },
        close: {
            alignItems: 'center',
            borderRadius: 24,
            height: 48,
            justifyContent: 'center',
            width: 48,
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
        scroll: {
            paddingBottom: 24,
        },
        content: {
            paddingHorizontal: 16,
        },
        section: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
            marginTop: 24,
        },
        repeat: {
            marginTop: 24,
        },
        note: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            marginTop: 12,
        },
        footer: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 8,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        hint: {
            color: theme.textSecondary,
            fontSize: 12,
            textAlign: 'center',
        },
        hintAlert: {
            color: theme.hazardRedText,
            fontWeight: '700',
        },
        done: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        doneText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        errorBanner: {
            backgroundColor: theme.hazardRedLight,
            borderColor: theme.hazardRed,
            borderRadius: 12,
            borderWidth: 1,
            gap: 4,
            marginTop: 16,
            padding: 14,
        },
        errorBannerTitle: {
            color: theme.hazardRedText,
            fontSize: 15,
            fontWeight: '700',
        },
        errorBannerBody: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        failedActionsRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 4,
        },
        failedActionPrimary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        failedActionPrimaryText: {
            color: theme.surfaceDark,
            fontSize: 15,
            fontWeight: '700',
        },
        failedActionSecondary: {
            alignItems: 'center',
            backgroundColor: theme.surfaceHighlight,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
        },
        failedActionSecondaryText: {
            color: theme.textPrimary,
            fontSize: 15,
            fontWeight: '600',
        },
    });
