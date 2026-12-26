import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../theme';

export const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        screenRoot: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        scrollView: {
            flex: 1,
        },
        contentContainer: {
            padding: 16,
            paddingBottom: 24,
        },
        formContainer: {
            gap: 20,
        },
        freshInspectionBanner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: theme.successEmeraldLight,
            borderColor: theme.successEmerald,
            borderWidth: 1,
            borderRadius: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
            marginBottom: 14,
        },
        freshInspectionText: {
            color: theme.successEmeraldText,
            fontSize: 12,
            fontWeight: '700',
            flex: 1,
        },
    });
