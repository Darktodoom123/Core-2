import { Text, View } from 'react-native';
import { FuelButton } from '../fuel-controls';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogSaveActions({ state }: { state: FuelLogFormState }) {
    const {
        busy,
        isOnline,
        outboxReady,
        onCancel,
        theme,
        receiptLocked: locked,
        save,
    } = state;

    return (
        <View style={{ gap: 10 }}>
            <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                {isOnline
                    ? 'Creates a permanent fuel log. The receipt is attached as evidence for the office.'
                    : 'Creates a permanent fuel log. Saved on this device with the receipt and uploaded when you reconnect.'}
            </Text>
            <FuelButton
                title={busy ? 'Saving refueling…' : 'Save refueling'}
                primary
                onPress={() => void save()}
                disabled={locked || !outboxReady}
                testID="fuel-save-log-button"
            />
            <FuelButton title="Cancel" onPress={onCancel} disabled={busy} />
        </View>
    );
}
