import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../../theme';
import type { ThemeColors } from '../../../theme';
import { Icon } from '../../common/Icon';

export interface DvirDefectNoticeProps {
    onOpenDvir?: () => void;
}

/**
 * Shown when an equipment delay is chosen: a delay report explains a hold-up
 * to dispatch but is not a defect report and never triggers a safety lockout.
 */
export const DvirDefectNotice: React.FC<DvirDefectNoticeProps> = ({
    onOpenDvir,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.noticeBox} testID="dvir-cross-reference-notice">
            <Icon color={theme.warningOrangeText} name="alert" size={20} />
            <View style={styles.noticeText}>
                <Text style={styles.noticeTitle}>
                    A delay report is not a defect report
                </Text>
                <Text style={styles.noticeBody}>
                    It tells dispatch why you are late. It does not replace a
                    DVIR defect report and does not lock out the machine.
                </Text>
                {onOpenDvir ? (
                    <Pressable
                        accessibilityLabel="Open DVIR walkaround inspection"
                        accessibilityRole="button"
                        onPress={onOpenDvir}
                        style={({ pressed }) => [
                            styles.linkBtn,
                            pressed && styles.pressed,
                        ]}
                        testID="go-to-dvir-btn"
                    >
                        <Icon
                            color={theme.textPrimary}
                            name="shield-check"
                            size={20}
                        />
                        <Text style={styles.linkBtnText}>
                            Open DVIR inspection
                        </Text>
                    </Pressable>
                ) : null}
            </View>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        noticeBox: {
            alignItems: 'flex-start',
            backgroundColor: theme.warningOrangeLight,
            borderColor: theme.warningOrange,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 12,
            marginTop: 12,
            padding: 12,
        },
        noticeText: {
            flex: 1,
            gap: 4,
        },
        noticeTitle: {
            color: theme.warningOrangeText,
            fontSize: 14,
            fontWeight: '700',
        },
        noticeBody: {
            color: theme.textPrimary,
            fontSize: 14,
            lineHeight: 20,
        },
        // A text button: no fill of its own, still a 48dp target.
        linkBtn: {
            alignItems: 'center',
            alignSelf: 'flex-start',
            flexDirection: 'row',
            gap: 8,
            minHeight: 48,
        },
        linkBtnText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.7,
        },
    });
