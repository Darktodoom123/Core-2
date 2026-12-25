import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../theme';

export const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        screen: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        scrollContent: {
            paddingBottom: 32,
            paddingHorizontal: 16,
        },
        flex: {
            flex: 1,
        },
        helper: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        helperGap: {
            marginTop: 8,
        },
        readings: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            gap: 16,
            padding: 16,
        },
        assetList: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            marginTop: 8,
            overflow: 'hidden',
        },
        assetRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 64,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        assetDivider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        assetCode: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '700',
        },
        assetName: {
            color: theme.textSecondary,
            fontSize: 14,
        },
        notes: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 96,
            padding: 12,
            textAlignVertical: 'top',
        },
        problems: {
            gap: 4,
            marginTop: 16,
        },
        error: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '500',
            marginTop: 8,
        },
        bar: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            gap: 8,
            paddingBottom: 16,
            paddingHorizontal: 16,
            paddingTop: 12,
        },
        barNote: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        save: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        saveBusy: {
            opacity: 0.6,
        },
        saveText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.85,
        },
    });
