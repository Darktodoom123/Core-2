import { View } from 'react-native';
import { fuelStyles } from './fuel-controls';
import { FuelLogContextHeader } from './log-form/fuel-log-context-header';
import type { FuelLogFormProps } from './log-form/fuel-log-form-props';
import { FuelLogMoreDetails } from './log-form/fuel-log-more-details';
import { FuelLogNoReceiptSheet } from './log-form/fuel-log-no-receipt-sheet';
import { FuelLogQuantityFields } from './log-form/fuel-log-quantity-fields';
import { FuelLogReceiptField } from './log-form/fuel-log-receipt-field';
import { FuelLogRetailFields } from './log-form/fuel-log-retail-fields';
import { FuelLogSaveActions } from './log-form/fuel-log-save-actions';
import { useFuelLogForm } from './log-form/use-fuel-log-form';

export type { FuelLogFormProps } from './log-form/fuel-log-form-props';

export function FuelLogForm(props: FuelLogFormProps) {
    const state = useFuelLogForm(props);

    return (
        <View style={fuelStyles.section} testID="fuel-log-form">
            <FuelLogContextHeader state={state} />

            <FuelLogQuantityFields state={state} />

            <FuelLogReceiptField state={state} />

            <FuelLogRetailFields state={state} />

            <FuelLogMoreDetails state={state} />

            <FuelLogSaveActions state={state} />

            <FuelLogNoReceiptSheet state={state} />
        </View>
    );
}
