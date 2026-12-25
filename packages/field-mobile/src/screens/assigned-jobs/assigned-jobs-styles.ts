import { StyleSheet } from 'react-native';
import { colors, shadows } from '../../components/nativeStyles';

export const styles = StyleSheet.create({
    screenRoot: {
        backgroundColor: colors.background,
        flex: 1,
    },
    darkScreenRoot: {
        backgroundColor: '#090D16',
    },
    scrollView: {
        flex: 1,
    },
    content: {
        alignSelf: 'center',
        maxWidth: 720,
        padding: 16,
        paddingBottom: 20,
        width: '100%',
    },
    errorBox: {
        alignItems: 'center',
        backgroundColor: colors.redSoft,
        borderColor: colors.redBorder,
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 8,
        marginBottom: 16,
        padding: 12,
    },
    errorText: {
        color: colors.red,
        flex: 1,
        fontSize: 14,
        lineHeight: 20,
    },
    darkErrorBox: {
        backgroundColor: 'rgba(127, 29, 29, 0.28)',
        borderColor: '#7F1D1D',
    },
    darkErrorText: {
        color: '#FCA5A5',
    },
    pressed: {
        opacity: 0.78,
        transform: [{ scale: 0.985 }],
    },
    doleContinuousRestBanner: {
        backgroundColor: '#FEF3C7',
        borderColor: '#F59E0B',
        borderRadius: 12,
        borderWidth: 1.5,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 10,
        marginBottom: 12,
        gap: 10,
        ...shadows.sm,
    },
    doleContinuousRestRequiredBanner: {
        backgroundColor: '#FFFBEB',
        borderColor: '#D97706',
    },
    darkDoleContinuousRestBanner: {
        backgroundColor: '#1E293B',
        borderColor: '#F59E0B',
    },
    doleContinuousRestContent: {
        flex: 1,
        gap: 4,
    },
    doleContinuousRestHeader: {
        alignItems: 'center',
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
    },
    doleContinuousRestTitle: {
        color: '#92400E',
        fontSize: 12,
        fontWeight: '800',
        letterSpacing: 0.2,
    },
    darkDoleContinuousRestTitle: {
        color: '#FBBF24',
    },
    continuousPill: {
        backgroundColor: '#FDE68A',
        borderColor: '#F59E0B',
        borderRadius: 6,
        borderWidth: 1,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    darkContinuousPill: {
        backgroundColor: 'rgba(245, 158, 11, 0.2)',
        borderColor: '#F59E0B',
    },
    continuousPillText: {
        color: '#78350F',
        fontFamily: 'monospace',
        fontSize: 12,
        fontWeight: '800',
    },
    darkContinuousPillText: {
        color: '#FDE68A',
    },
    doleContinuousRestMessage: {
        color: '#92400E',
        fontSize: 12,
        fontWeight: '600',
        lineHeight: 16,
    },
    darkDoleContinuousRestMessage: {
        color: '#FCD34D',
    },
    doleContinuousRestBtn: {
        backgroundColor: '#D97706',
        borderRadius: 8,
        minHeight: 48,
        paddingHorizontal: 12,
        paddingVertical: 6,
        justifyContent: 'center',
        alignItems: 'center',
    },
    darkDoleContinuousRestBtn: {
        backgroundColor: '#F59E0B',
    },
    doleContinuousRestBtnText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '800',
    },
    darkDoleContinuousRestBtnText: {
        color: '#0F172A',
    },
    // State 2: DVIR Pending Banner
    // State 3: Operating Mode Container
    // State 4: Defect Lockout Banner
    defectLockoutBanner: {
        backgroundColor: '#FEF2F2',
        borderColor: '#EF4444',
        borderWidth: 1.5,
        borderRadius: 14,
        padding: 16,
        marginBottom: 14,
        marginTop: 6,
        ...shadows.sm,
    },
    darkDefectLockoutBanner: {
        backgroundColor: '#451A1A30',
        borderColor: '#DC2626',
    },
    defectLockoutHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    defectLockoutBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: '#DC2626',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 8,
    },
    defectLockoutBadgeText: {
        fontSize: 12,
        fontWeight: '800',
        color: '#FFFFFF',
        letterSpacing: 0.5,
    },
    defectUnitCode: {
        fontSize: 13,
        fontWeight: '800',
        color: '#991B1B',
    },
    darkDefectUnitCode: {
        color: '#F87171',
    },
    defectLockoutNotice: {
        fontSize: 13,
        lineHeight: 18,
        color: '#7F1D1D',
        marginBottom: 12,
    },
    darkDefectLockoutNotice: {
        color: '#FECACA',
    },
    fallbackActionsRow: {
        flexDirection: 'row',
        gap: 10,
    },
    fallbackSwapBtn: {
        flex: 1.2,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#2563EB',
        minHeight: 48,
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderRadius: 8,
        ...shadows.sm,
    },
    darkFallbackSwapBtn: {
        backgroundColor: '#3B82F6',
    },
    fallbackSwapBtnText: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '700',
    },
    fallbackStandbyBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        backgroundColor: '#FFF3C4',
        borderColor: '#FFBF00',
        borderWidth: 1,
        minHeight: 48,
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderRadius: 8,
    },
    darkFallbackStandbyBtn: {
        backgroundColor: '#33280025',
        borderColor: '#FFBF00',
    },
    fallbackStandbyBtnText: {
        color: '#806000',
        fontSize: 12,
        fontWeight: '700',
    },
    darkFallbackStandbyBtnText: {
        color: '#FFBF00',
    },
    accessibleOutbox: {
        height: 1,
        opacity: 0.01,
        overflow: 'hidden',
    },
});
