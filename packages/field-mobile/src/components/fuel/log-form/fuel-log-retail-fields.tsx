import { FuelField } from '../fuel-controls';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogRetailFields({ state }: { state: FuelLogFormState }) {
    const {
        isPetron,
        isOtherRetail,
        station,
        setStation,
        receiptNumber,
        setReceiptNumber,
        markDirty,
        locked,
        stationInline,
    } = state;

    return (
        <>
            {isPetron ? (
                <FuelField
                    label="Charge slip / Invoice # (optional)"
                    value={receiptNumber}
                    onChangeText={(value) => {
                        markDirty();
                        setReceiptNumber(value);
                    }}
                    maxLength={64}
                    autoCapitalize="characters"
                    editable={!locked}
                    placeholder="e.g. CS-01482"
                    testID="fuel-receipt-number-input"
                />
            ) : null}
            {isOtherRetail ? (
                <>
                    <FuelField
                        label="OR number (optional)"
                        value={receiptNumber}
                        onChangeText={(value) => {
                            markDirty();
                            setReceiptNumber(value);
                        }}
                        maxLength={64}
                        autoCapitalize="characters"
                        editable={!locked}
                        placeholder="e.g. OR-01482"
                        testID="fuel-receipt-number-input"
                    />
                    {stationInline ? (
                        <FuelField
                            label="Station name (optional)"
                            value={station}
                            onChangeText={(value) => {
                                markDirty();
                                setStation(value);
                            }}
                            maxLength={255}
                            editable={!locked}
                            placeholder="e.g. Shell C-5 Taguig"
                            testID="fuel-station-inline-input"
                        />
                    ) : null}
                </>
            ) : null}
        </>
    );
}
