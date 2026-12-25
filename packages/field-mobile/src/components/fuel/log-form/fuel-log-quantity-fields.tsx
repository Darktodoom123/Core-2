import { Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import { FuelUnitField, fuelStyles } from '../fuel-controls';
import { styles } from './fuel-log-form-parts';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogQuantityFields({ state }: { state: FuelLogFormState }) {
    const {
        request,
        theme,
        isPetron,
        isBowser,
        isOtherRetail,
        quantity,
        setQuantity,
        meter,
        setMeter,
        cost,
        setCost,
        errors,
        markDirty,
        hours,
        metered,
        locked,
        overPoCap,
        meterBelowLast,
    } = state;

    return (
        <>
            <Text
                accessibilityRole="header"
                style={[styles.group, { color: theme.textSecondary }]}
            >
                What you received
            </Text>
            <View style={{ gap: 6 }}>
                <FuelUnitField
                    label="Actual quantity"
                    unit="L"
                    testID="fuel-actual-quantity-input"
                    value={quantity}
                    onChangeText={(value) => {
                        markDirty();
                        setQuantity(value);
                    }}
                    keyboardType="decimal-pad"
                    editable={!locked}
                    error={errors.quantity}
                    helper={
                        isPetron
                            ? `PO cap: ${request.quantity_litres} L. Enter litres dispensed.`
                            : `Requested ${request.quantity_litres} L. Enter what was actually dispensed.`
                    }
                />
                {overPoCap ? (
                    <View
                        style={fuelStyles.inlineRow}
                        testID="fuel-quantity-over-cap-warning"
                    >
                        <Icon
                            name="alert"
                            size={16}
                            color={theme.warningOrangeText}
                        />
                        <Text
                            style={{
                                color: theme.warningOrangeText,
                                fontSize: 13,
                                flex: 1,
                            }}
                        >
                            Exceeds the {request.quantity_litres} L PO cap. You
                            can still save; the office will review the variance.
                        </Text>
                    </View>
                ) : null}
            </View>
            {metered && (
                <View style={{ gap: 6 }}>
                    <FuelUnitField
                        label={hours ? 'Engine hours' : 'Odometer (km)'}
                        unit={hours ? 'hr' : 'km'}
                        testID="fuel-meter-input"
                        value={meter}
                        onChangeText={(value) => {
                            markDirty();
                            setMeter(value);
                        }}
                        keyboardType={hours ? 'decimal-pad' : 'number-pad'}
                        editable={!locked}
                        error={errors.meter}
                        helper={
                            request.asset?.meter_value !== null &&
                            request.asset?.meter_value !== undefined
                                ? `Last recorded: ${request.asset.meter_value} ${hours ? 'hr' : 'km'}`
                                : undefined
                        }
                    />
                    {meterBelowLast ? (
                        <View
                            style={fuelStyles.inlineRow}
                            testID="fuel-meter-below-last-warning"
                        >
                            <Icon
                                name="alert"
                                size={16}
                                color={theme.warningOrangeText}
                            />
                            <Text
                                style={{
                                    color: theme.warningOrangeText,
                                    fontSize: 13,
                                    flex: 1,
                                }}
                            >
                                Lower than last recorded{' '}
                                {request.asset?.meter_value}{' '}
                                {hours ? 'hr' : 'km'}. Double-check the reading
                                — you can still save.
                            </Text>
                        </View>
                    ) : null}
                </View>
            )}
            {!isBowser && (
                <FuelUnitField
                    label={
                        isPetron
                            ? 'Charge slip total'
                            : isOtherRetail
                              ? 'Total cost (OR)'
                              : 'Total cost'
                    }
                    optional
                    unit="PHP"
                    testID="fuel-cost-input"
                    value={cost}
                    onChangeText={(value) => {
                        markDirty();
                        setCost(value);
                    }}
                    keyboardType="decimal-pad"
                    editable={!locked}
                    error={errors.cost}
                    helper={
                        isPetron
                            ? 'Leave blank if your Petron slip shows litres only.'
                            : undefined
                    }
                />
            )}
        </>
    );
}
