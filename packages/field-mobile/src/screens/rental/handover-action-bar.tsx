import { Pressable, Text, View } from 'react-native';
import type { RentalHandoverScreenState } from './use-rental-handover-screen';

export function HandoverActionBar({
    state,
}: {
    state: RentalHandoverScreenState;
}) {
    const { styles, isSubmitting, isCheckout, handleConfirm } = state;

    return (
        <View style={styles.bar} testID="rental-action-bar">
            <Text style={styles.barNote}>
                Saved on this phone first, then sent to the office when online.
            </Text>
            <Pressable
                accessibilityLabel={
                    isCheckout
                        ? 'Save checkout evidence'
                        : 'Save return evidence'
                }
                accessibilityRole="button"
                accessibilityState={{
                    busy: isSubmitting,
                    disabled: isSubmitting,
                }}
                disabled={isSubmitting}
                onPress={handleConfirm}
                style={({ pressed }) => [
                    styles.save,
                    isSubmitting && styles.saveBusy,
                    pressed && !isSubmitting && styles.pressed,
                ]}
                testID="confirm-handover-button"
            >
                <Text style={styles.saveText}>
                    {isSubmitting
                        ? 'Saving…'
                        : isCheckout
                          ? 'Save checkout evidence'
                          : 'Save return evidence'}
                </Text>
            </Pressable>
        </View>
    );
}
