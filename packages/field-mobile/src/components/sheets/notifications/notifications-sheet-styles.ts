import { StyleSheet } from 'react-native';
import { colors, shadows } from '../../nativeStyles';

export const styles = StyleSheet.create({
    modalRoot: {
        backgroundColor: 'transparent',
        flex: 1,
        justifyContent: 'flex-end',
    },
    scrim: {
        ...StyleSheet.absoluteFill,
    },
    sheet: {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderWidth: 1,
        gap: 12,
        maxHeight: '85%',
        paddingBottom: 24,
        paddingHorizontal: 18,
        paddingTop: 10,
        ...shadows.lg,
    },
    darkSheet: {
        backgroundColor: '#0F172A',
        borderColor: '#334155',
    },
    dragZone: {
        gap: 10,
        paddingBottom: 2,
    },
    handle: {
        alignSelf: 'center',
        backgroundColor: colors.borderStrong,
        borderRadius: 3,
        height: 5,
        width: 44,
    },
    darkHandle: {
        backgroundColor: '#475569',
    },
    sheetHeader: {
        alignItems: 'center',
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 2,
    },
    titleRow: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
    },
    title: {
        color: colors.text,
        fontSize: 18,
        fontWeight: '800',
        letterSpacing: -0.2,
    },
    darkTitle: {
        color: '#F8FAFC',
    },
    badge: {
        backgroundColor: colors.warningSoft,
        borderColor: colors.warningBorder,
        borderRadius: 12,
        borderWidth: 1,
        paddingHorizontal: 8,
        paddingVertical: 2,
    },
    darkBadge: {
        backgroundColor: 'rgba(255, 191, 0, 0.16)',
        borderColor: 'rgba(255, 191, 0, 0.4)',
    },
    badgeText: {
        color: colors.warningDark,
        fontSize: 12,
        fontWeight: '800',
    },
    darkBadgeText: {
        color: '#FFBF00',
    },
    // Frame 17: a plain close icon in a 48dp target.
    closeButton: {
        alignItems: 'center',
        borderRadius: 24,
        height: 48,
        justifyContent: 'center',
        width: 48,
    },
    darkCloseButton: {},
    segmentedBar: {
        backgroundColor: '#F1F5F9',
        borderColor: colors.border,
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        padding: 3,
    },
    darkSegmentedBar: {
        backgroundColor: '#1E293B',
        borderColor: '#334155',
    },
    tabPill: {
        alignItems: 'center',
        borderRadius: 9,
        flex: 1,
        justifyContent: 'center',
        minHeight: 48,
        paddingHorizontal: 4,
        paddingVertical: 6,
    },
    tabPillActive: {
        backgroundColor: '#0F172A',
        ...shadows.sm,
    },
    darkTabPillActive: {
        backgroundColor: '#FFBF00',
        ...shadows.sm,
    },
    tabText: {
        color: colors.secondary,
        fontSize: 12,
        fontWeight: '700',
    },
    darkTabText: {
        color: '#94A3B8',
    },
    tabTextActive: {
        color: '#FFFFFF',
        fontWeight: '800',
    },
    darkTabTextActive: {
        color: '#0F172A',
        fontWeight: '900',
    },
    scrollArea: {
        flexGrow: 0,
    },
    section: {
        gap: 8,
        marginBottom: 16,
    },
    // Frame 17: a grey sentence-case heading, like every grouped list.
    sectionLabel: {
        color: colors.muted,
        fontSize: 14,
        fontWeight: '700',
    },
    darkSectionLabel: {
        color: '#94A3B8',
    },
    statusCard: {
        backgroundColor: '#F8FAFC',
        borderColor: colors.border,
        borderRadius: 14,
        borderWidth: 1,
        gap: 10,
        padding: 12,
        ...shadows.sm,
    },
    darkStatusCard: {
        backgroundColor: '#1E293B',
        borderColor: '#334155',
    },
    statusRow: {
        alignItems: 'center',
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    statusLeft: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 8,
    },
    statusDot: {
        borderRadius: 4,
        height: 8,
        width: 8,
    },
    statusDotOnline: {
        backgroundColor: colors.green,
    },
    statusDotOffline: {
        backgroundColor: colors.warning,
    },
    statusTitle: {
        color: colors.text,
        fontSize: 14,
        fontWeight: '700',
    },
    darkStatusTitle: {
        color: '#F8FAFC',
    },
    statusMeta: {
        color: colors.secondary,
        fontSize: 12,
        fontWeight: '600',
    },
    darkStatusMeta: {
        color: '#94A3B8',
    },
    outboxNotice: {
        alignItems: 'center',
        borderTopColor: colors.border,
        borderTopWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingTop: 8,
    },
    darkOutboxNotice: {
        borderTopColor: '#334155',
    },
    outboxNoticeText: {
        color: colors.secondary,
        fontSize: 13,
        fontWeight: '600',
    },
    darkOutboxNoticeText: {
        color: '#CBD5E1',
    },
    syncNowBtn: {
        backgroundColor: colors.primary,
        borderRadius: 8,
        minHeight: 48,
        justifyContent: 'center',
        paddingHorizontal: 12,
        paddingVertical: 6,
    },
    syncNowBtnText: {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '800',
    },
    richCard: {
        backgroundColor: '#FFFFFF',
        borderColor: colors.border,
        borderRadius: 14,
        borderWidth: 1,
        gap: 10,
        padding: 12,
        ...shadows.sm,
    },
    failedCard: {
        backgroundColor: '#FEF2F2',
        borderColor: colors.redBorder,
    },
    darkFailedCard: {
        backgroundColor: '#1E293B',
        borderColor: 'rgba(239, 68, 68, 0.45)',
    },
    cardHeaderRow: {
        alignItems: 'flex-start',
        flexDirection: 'row',
        gap: 10,
    },
    cardIconWrap: {
        alignItems: 'center',
        borderRadius: 10,
        height: 36,
        justifyContent: 'center',
        width: 36,
    },
    alertIconWrap: {
        backgroundColor: '#FEE2E2',
    },
    darkAlertIconWrap: {
        backgroundColor: 'rgba(239, 68, 68, 0.2)',
    },
    cardHeaderCopy: {
        flex: 1,
        gap: 3,
    },
    cardTitleTopRow: {
        alignItems: 'center',
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    failedTitle: {
        color: colors.red,
        fontSize: 13,
        fontWeight: '800',
        flex: 1,
        marginRight: 6,
        textTransform: 'capitalize',
    },
    darkFailedTitle: {
        color: '#F87171',
    },
    failedDesc: {
        color: colors.secondary,
        fontSize: 12,
        lineHeight: 16,
    },
    darkFailedDesc: {
        color: '#CBD5E1',
    },
    pillBadge: {
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    redPillBadge: {
        backgroundColor: '#FEE2E2',
    },
    darkRedPillBadge: {
        backgroundColor: 'rgba(239, 68, 68, 0.3)',
    },
    redPillBadgeText: {
        color: '#B91C1C',
        fontSize: 12,
        fontWeight: '800',
    },
    darkRedPillBadgeText: {
        color: '#FCA5A5',
        fontSize: 12,
        fontWeight: '800',
    },
    cardActionsRow: {
        flexDirection: 'row',
        gap: 8,
        marginTop: 2,
    },
    retryBtn: {
        alignItems: 'center',
        backgroundColor: colors.primary,
        borderRadius: 8,
        flex: 1,
        justifyContent: 'center',
        minHeight: 48,
        paddingHorizontal: 12,
    },
    retryBtnText: {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '800',
    },
    discardBtn: {
        alignItems: 'center',
        backgroundColor: '#FFF1F2',
        borderColor: '#FECDD3',
        borderRadius: 8,
        borderWidth: 1,
        flex: 1,
        justifyContent: 'center',
        minHeight: 48,
        paddingHorizontal: 12,
    },
    darkDiscardBtn: {
        backgroundColor: 'rgba(239, 68, 68, 0.12)',
        borderColor: 'rgba(248, 113, 113, 0.65)',
        borderWidth: 1.5,
    },
    discardBtnText: {
        color: '#E11D48',
        fontSize: 12,
        fontWeight: '800',
    },
    darkDiscardBtnText: {
        color: '#FCA5A5',
        fontSize: 12,
        fontWeight: '800',
    },
    emptyCard: {
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderColor: colors.border,
        borderRadius: 16,
        borderWidth: 1,
        gap: 8,
        marginVertical: 12,
        padding: 24,
        ...shadows.sm,
    },
    darkEmptyCard: {
        backgroundColor: '#1E293B',
        borderColor: '#334155',
    },
    emptyIconCircle: {
        alignItems: 'center',
        backgroundColor: '#ECFDF5',
        borderColor: '#A7F3D0',
        borderRadius: 24,
        borderWidth: 1,
        height: 48,
        justifyContent: 'center',
        marginBottom: 4,
        width: 48,
    },
    darkEmptyIconCircle: {
        backgroundColor: 'rgba(16, 185, 129, 0.16)',
        borderColor: 'rgba(16, 185, 129, 0.4)',
    },
    emptyTitle: {
        color: colors.text,
        fontSize: 16,
        fontWeight: '800',
    },
    darkEmptyTitle: {
        color: '#F8FAFC',
    },
    emptyBody: {
        color: colors.secondary,
        fontSize: 13,
        lineHeight: 18,
        textAlign: 'center',
    },
    darkEmptyBody: {
        color: '#94A3B8',
    },
    pressed: {
        opacity: 0.78,
    },
});
