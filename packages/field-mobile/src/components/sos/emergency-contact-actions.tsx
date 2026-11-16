import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { SosEmergencyAction } from '../../types/index';
import { Icon } from '../common/Icon';

function isAllowedEmergencyUri(action: SosEmergencyAction): boolean {
    const match = /^(tel|sms):((?:\+[1-9]\d{7,14})|(?:\d{3,6}))$/i.exec(
        action.uri,
    );

    if (!match) {
        return false;
    }

    return action.kind === 'call'
        ? match[1].toLowerCase() === 'tel'
        : action.kind === 'sms'
          ? match[1].toLowerCase() === 'sms'
          : true;
}

/**
 * Without a configured company number the operator still gets a call
 * button: the national emergency line, dialled only when they tap it.
 */
const FALLBACK_EMERGENCY_ACTIONS: SosEmergencyAction[] = [
    {
        kind: 'call',
        label: 'Call 911',
        uri: 'tel:911',
        hint: 'Opens your phone app. Alibaton never calls for you.',
    },
];

export function withEmergencyFallback(
    actions: SosEmergencyAction[],
): SosEmergencyAction[] {
    return actions.filter(isAllowedEmergencyUri).length > 0
        ? actions
        : FALLBACK_EMERGENCY_ACTIONS;
}

export interface EmergencyContactActionsProps {
    actions: SosEmergencyAction[];
    /** Once a manager is responding, calling is no longer the main action. */
    muted?: boolean;
}

/**
 * The call or text buttons pinned under the SOS screen. Each opens the
 * phone's own app; nothing is dialled for the operator.
 */
export const EmergencyContactActions: React.FC<
    EmergencyContactActionsProps
> = ({ actions, muted = false }) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [error, setError] = useState<string | null>(null);
    const visibleActions = actions.filter(isAllowedEmergencyUri);

    const openAction = async (action: SosEmergencyAction) => {
        setError(null);

        if (!isAllowedEmergencyUri(action)) {
            setError('This emergency action is not configured safely.');

            return;
        }

        try {
            const canOpen = await Linking.canOpenURL(action.uri);

            if (!canOpen) {
                setError(`${action.label} is not available on this device.`);

                return;
            }

            await Linking.openURL(action.uri);
        } catch {
            setError(
                `${action.label} could not be opened. Try the phone directly.`,
            );
        }
    };

    if (visibleActions.length === 0) {
        return null;
    }

    const caption =
        visibleActions[0].hint ??
        'Opens your phone app. Alibaton never calls for you.';

    return (
        <View style={styles.container} testID="emergency-contact-actions">
            {visibleActions.map((action) => {
                const isCall = action.kind === 'call';
                const outlined = muted || !isCall;

                return (
                    <Pressable
                        accessibilityHint={
                            action.hint ??
                            'Opens your phone or messaging app after confirmation.'
                        }
                        accessibilityLabel={action.label}
                        accessibilityRole="button"
                        key={`${action.kind}:${action.uri}`}
                        onPress={() => void openAction(action)}
                        style={({ pressed }) => [
                            styles.action,
                            outlined ? styles.outlined : styles.call,
                            pressed && styles.pressed,
                        ]}
                    >
                        <Icon
                            color={
                                outlined ? theme.textPrimary : theme.textInverse
                            }
                            name={isCall ? 'phone' : 'message'}
                            size={20}
                        />
                        <Text
                            pointerEvents="none"
                            style={[
                                styles.actionText,
                                outlined && styles.outlinedText,
                            ]}
                        >
                            {action.label}
                        </Text>
                    </Pressable>
                );
            })}
            <Text style={styles.caption}>{caption}</Text>
            {error ? (
                <Text
                    accessibilityLiveRegion="assertive"
                    accessibilityRole="alert"
                    selectable
                    style={styles.error}
                >
                    {error}
                </Text>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        container: {
            gap: 8,
        },
        action: {
            alignItems: 'center',
            borderRadius: 12,
            flexDirection: 'row',
            gap: 10,
            justifyContent: 'center',
            minHeight: 56,
            paddingHorizontal: 16,
        },
        call: {
            backgroundColor: theme.hazardRed,
        },
        outlined: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderWidth: 1,
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
        actionText: {
            color: theme.textInverse,
            flexShrink: 1,
            fontSize: 16,
            fontWeight: '700',
        },
        outlinedText: {
            color: theme.textPrimary,
            fontWeight: '500',
        },
        caption: {
            color: theme.textSecondary,
            fontSize: 12,
            textAlign: 'center',
        },
        error: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '500',
            lineHeight: 20,
        },
    });
