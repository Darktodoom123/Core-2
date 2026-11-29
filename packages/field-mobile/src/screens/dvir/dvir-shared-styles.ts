import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../theme';

// Styles shared by more than one DvirScreen section. Use with
// `useThemedStyles(createDvirSharedStyles)`.
export const createDvirSharedStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        formSection: {
            marginBottom: 4,
        },
        formSectionTitle: {
            color: theme.textPrimary,
            fontSize: 17,
            fontWeight: '700',
            letterSpacing: 0.1,
        },
        historyList: {
            gap: 10,
        },
        historyMeta: {
            color: theme.textSecondary,
            fontSize: 12,
            marginTop: 2,
        },
        pressed: {
            opacity: 0.82,
            transform: [{ scale: 0.96 }],
        },
        // "Required" is guidance, not an error, so it is not red.
        requiredBadge: {
            color: theme.textSecondary,
            fontSize: 13,
            fontWeight: '700',
            marginBottom: 10,
            marginTop: 2,
        },
        telemetryCard: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            padding: 14,
        },
        telemetryHeading: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '700',
            letterSpacing: 0.5,
            marginBottom: 10,
        },
        timelineSection: {
            gap: 8,
        },
        // Frame 6: one segmented control, a 4dp inset ink fill on the choice.
        toggleCard: {
            alignItems: 'center',
            borderRadius: 9,
            flex: 1,
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 12,
        },
        // Selected choice: ink fill with a check, like every segment.
        toggleCardActive: {
            backgroundColor: theme.selectionFill,
        },
        toggleCardText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        toggleCardTextActive: {
            color: theme.selectionText,
            fontWeight: '700',
        },
        toggleRow: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
        },
    });
