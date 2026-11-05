import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../../theme';

export const createReliefStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        body: {
            color: theme.textPrimary,
            fontSize: 16,
            lineHeight: 22,
        },
        muted: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        label: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        labelRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            justifyContent: 'space-between',
        },
        unitCode: {
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
            lineHeight: 50,
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 18,
            fontWeight: '700',
            minHeight: 52,
            paddingHorizontal: 14,
        },
        primary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 52,
            paddingHorizontal: 16,
        },
        primaryDisabled: {
            backgroundColor: theme.surfaceHighlight,
        },
        primaryText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        primaryTextDisabled: {
            color: theme.textSecondary,
        },
        secondary: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 14,
        },
        secondaryText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        notice: {
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 12,
            borderWidth: 1,
            gap: 8,
            padding: 12,
        },
        noticeText: {
            color: theme.warningOrangeText,
            fontSize: 14,
            fontWeight: '500',
            lineHeight: 20,
        },
        stack: {
            gap: 12,
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
