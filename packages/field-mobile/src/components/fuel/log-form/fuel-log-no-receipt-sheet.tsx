import { fuelNoReceiptReasons } from '../../../types/fuel';
import { FuelButton, FuelSheet, FuelSheetOption } from '../fuel-controls';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogNoReceiptSheet({ state }: { state: FuelLogFormState }) {
    const {
        reasonSheet,
        setReasonSheet,
        noReceiptReason,
        setNoReceiptReason,
        setNoReceiptNote,
        setErrors,
        markDirty,
    } = state;

    return (
        <FuelSheet
            visible={reasonSheet}
            title="Why is there no receipt?"
            onClose={() => setReasonSheet(false)}
            testID="fuel-no-receipt-sheet"
        >
            {fuelNoReceiptReasons.map((reason) => (
                <FuelSheetOption
                    key={reason.value}
                    title={reason.label}
                    hint={
                        reason.value === 'other'
                            ? 'You will be asked to explain.'
                            : undefined
                    }
                    selected={noReceiptReason === reason.value}
                    onPress={() => {
                        markDirty();
                        setNoReceiptReason(reason.value);
                        setErrors((current) => ({
                            ...current,
                            receipt: undefined,
                            note: undefined,
                        }));
                        setReasonSheet(false);
                    }}
                    testID={`fuel-no-receipt-${reason.value}`}
                />
            ))}
            {noReceiptReason && (
                <FuelButton
                    title="I have a receipt after all"
                    onPress={() => {
                        markDirty();
                        setNoReceiptReason(null);
                        setNoReceiptNote('');
                        setErrors((current) => ({
                            ...current,
                            note: undefined,
                        }));
                        setReasonSheet(false);
                    }}
                />
            )}
        </FuelSheet>
    );
}
