import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../../components/common/Icon';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { createDvirSharedStyles } from './dvir-shared-styles';

export interface DvirFooterActionProps {
    handleNextOrSubmit: () => void;
    hasUnselectedMultiAsset: boolean;
    isSaved: boolean;
    isUnassigned: boolean;
    /** What still has to be filled in; Submit stays disabled until it's empty. */
    missing?: string[];
    /** Where Back goes after saving, e.g. "home" or "Hours of Service". */
    returnLabel?: string;
    /** After saving, until the server has it (frame 86). */
    savedNote?: string | null;
    /** The saved inspection was refused by the server and needs action. */
    needsAttention?: boolean;
    /** The inspection is being stored; Submit waits for it. */
    isSaving?: boolean;
    /** Why the last submit stored nothing. */
    saveError?: string | null;
}

export const DvirFooterAction: React.FC<DvirFooterActionProps> = ({
    handleNextOrSubmit,
    hasUnselectedMultiAsset,
    isSaved,
    isUnassigned,
    missing = [],
    returnLabel = 'home',
    savedNote = null,
    needsAttention = false,
    isSaving = false,
    saveError = null,
}) => {
    const isIncomplete = missing.length > 0;
    const isBlocked =
        isSaving ||
        (!isSaved && (isUnassigned || hasUnselectedMultiAsset || isIncomplete));

    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const dvirSharedStyles = useThemedStyles(createDvirSharedStyles);

    return (
        <View style={[styles.footerContainer]}>
            {!isSaved && saveError ? (
                <View
                    accessibilityLiveRegion="assertive"
                    accessibilityRole="alert"
                    style={styles.missing}
                    testID="dvir-save-error"
                >
                    <Icon color={theme.hazardRedText} name="alert" size={16} />
                    <Text style={[styles.missingText, styles.errorText]}>
                        {saveError}
                    </Text>
                </View>
            ) : null}
            {!isSaved && isIncomplete ? (
                <View
                    accessibilityLiveRegion="polite"
                    style={styles.missing}
                    testID="dvir-missing"
                >
                    <Icon
                        color={theme.textSecondary}
                        name="alert-circle"
                        size={14}
                    />
                    <Text style={styles.missingText}>
                        {`Still needed: ${missing.join(', ')}`}
                    </Text>
                </View>
            ) : null}
            {isSaved && savedNote ? (
                <View
                    accessibilityLiveRegion="polite"
                    style={styles.missing}
                    testID="dvir-saved-note"
                >
                    <Icon
                        color={
                            needsAttention
                                ? theme.hazardRedText
                                : theme.textSecondary
                        }
                        name={needsAttention ? 'alert' : 'sync'}
                        size={16}
                    />
                    <Text
                        style={[
                            styles.missingText,
                            styles.savedText,
                            needsAttention && styles.errorText,
                        ]}
                    >
                        {savedNote}
                    </Text>
                </View>
            ) : null}
            <Pressable
                accessibilityLabel={
                    isSaved
                        ? `Saved, back to ${returnLabel}`
                        : 'Submit inspection'
                }
                accessibilityRole="button"
                accessibilityState={{ busy: isSaving, disabled: isBlocked }}
                disabled={isBlocked}
                onPress={handleNextOrSubmit}
                style={({ pressed }) => [
                    styles.nextButton,
                    isBlocked && styles.nextButtonDisabled,
                    pressed && !isBlocked && dvirSharedStyles.pressed,
                ]}
                testID="complete-dvir-button"
            >
                <Text style={[styles.nextButtonText]}>
                    {isSaved
                        ? `Saved · Back to ${returnLabel}`
                        : isSaving
                          ? 'Saving inspection…'
                          : 'Submit inspection'}
                </Text>
            </Pressable>
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        footerContainer: {
            backgroundColor: theme.surfaceDock,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            elevation: 6,
            gap: 10,
            padding: 16,
            shadowColor: theme.surfaceShadow,
            shadowOffset: { width: 0, height: -2 },
            shadowOpacity: 0.08,
            shadowRadius: 6,
        },
        missing: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 6,
        },
        missingText: {
            color: theme.textSecondary,
            flex: 1,
            fontSize: 13,
            lineHeight: 18,
        },
        errorText: {
            color: theme.hazardRedText,
            fontWeight: '600',
        },
        savedText: {
            fontSize: 14,
            fontWeight: '500',
            lineHeight: 19,
        },
        nextButton: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderBottomColor: theme.brandAmberLip,
            borderBottomWidth: 3,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 52,
            width: '100%',
        },
        nextButtonDisabled: {
            opacity: 0.45,
        },
        nextButtonText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
    });
