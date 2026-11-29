import React from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FieldApiClient } from '../../services/apiClient';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { EquipmentHandoverClaimResponse } from '../../types/index';
import { TileScreenHeader } from '../layout/tile-screen-header';
import { IncomingClaim } from './relief-handover/incoming-claim';
import { OutgoingHandover } from './relief-handover/outgoing-handover';

export interface ReliefHandoverModalProps {
    visible: boolean;
    mode?: 'outgoing_offer' | 'incoming_claim';
    apiClient?: FieldApiClient;
    isOnline?: boolean | null;
    /** Outgoing: the job being handed over. */
    jobId?: number | null;
    /** Outgoing: the unit's code, shown until the server confirms it. */
    assetCode?: string;
    /** Outgoing: the job's reference, for the context strip. */
    jobReference?: string;
    /** Relief: called only after the server accepted the claim. */
    onClaimed?: (result: EquipmentHandoverClaimResponse) => void;
    onClose: () => void;
}

/**
 * Hot-seat handover between operators. The outgoing operator gets a PIN from
 * the server; the relief operator claims the unit with its code and that PIN.
 * Nothing here marks a unit as handed over until the server says so.
 */
export const ReliefHandoverModal: React.FC<ReliefHandoverModalProps> = ({
    visible,
    mode = 'outgoing_offer',
    apiClient,
    isOnline,
    jobId,
    assetCode,
    jobReference,
    onClaimed,
    onClose,
}) => {
    const styles = useThemedStyles(createStyles);
    const insets = useSafeAreaInsets();
    const topInset = insets.top;
    const bottomInset = insets.bottom;
    const isOutgoing = mode === 'outgoing_offer';

    if (!visible) {
        return null;
    }

    return (
        <Modal animationType="slide" onRequestClose={onClose} visible>
            <KeyboardAvoidingView
                behavior="padding"
                style={[styles.root, { paddingTop: topInset }]}
                testID="relief-handover-modal"
            >
                <TileScreenHeader
                    backAccessibilityLabel="Close handover"
                    backIcon="close"
                    backTestID="relief-handover-close"
                    context={
                        isOutgoing
                            ? [assetCode, jobReference]
                                  .filter(Boolean)
                                  .join(' · ') || undefined
                            : 'Relief handover'
                    }
                    onBack={onClose}
                    title={isOutgoing ? 'Hand over this unit' : 'Claim a unit'}
                />
                <ScrollView
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                >
                    {isOutgoing ? (
                        <OutgoingHandover
                            apiClient={apiClient}
                            assetCode={assetCode}
                            jobId={jobId}
                        />
                    ) : (
                        <IncomingClaim
                            apiClient={apiClient}
                            isOnline={isOnline}
                            onClaimed={(result) => {
                                onClaimed?.(result);
                                onClose();
                            }}
                        />
                    )}
                </ScrollView>
                {isOutgoing ? (
                    <View
                        style={[
                            styles.bar,
                            { paddingBottom: bottomInset + 16 },
                        ]}
                    >
                        <Pressable
                            accessibilityRole="button"
                            onPress={onClose}
                            style={({ pressed }) => [
                                styles.done,
                                pressed && styles.pressed,
                            ]}
                            testID="relief-handover-done"
                        >
                            <Text style={styles.doneText}>Done</Text>
                        </Pressable>
                    </View>
                ) : null}
            </KeyboardAvoidingView>
        </Modal>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        root: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        content: {
            gap: 16,
            padding: 16,
            paddingBottom: 32,
            paddingTop: 24,
        },
        bar: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            paddingHorizontal: 16,
            paddingTop: 16,
        },
        done: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 56,
        },
        doneText: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        pressed: {
            transform: [{ scale: 0.985 }],
        },
    });
