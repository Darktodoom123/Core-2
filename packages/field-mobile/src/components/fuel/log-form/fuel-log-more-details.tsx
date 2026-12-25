import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import { FuelField, FuelUnitField } from '../fuel-controls';
import { styles } from './fuel-log-form-parts';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogMoreDetails({ state }: { state: FuelLogFormState }) {
    const {
        theme,
        fuelSource,
        isBowser,
        cost,
        setCost,
        station,
        setStation,
        receiptNumber,
        setReceiptNumber,
        remarks,
        setRemarks,
        moreOpen,
        setMoreOpen,
        errors,
        markDirty,
        locked,
        stationInline,
        showStationSummary,
    } = state;

    return (
        <>
            <Pressable
                accessibilityLabel="More details"
                accessibilityRole="button"
                accessibilityState={{ expanded: moreOpen }}
                onPress={() => setMoreOpen((open) => !open)}
                style={[styles.moreRow, { borderColor: theme.border }]}
                testID="fuel-log-more-details"
            >
                <View style={{ flex: 1, gap: 2, paddingVertical: 8 }}>
                    <Text
                        style={[styles.moreText, { color: theme.textPrimary }]}
                    >
                        More details
                    </Text>
                    {showStationSummary ? (
                        <Text
                            numberOfLines={1}
                            style={{
                                color: theme.textSecondary,
                                fontSize: 13,
                            }}
                            testID="fuel-more-details-station-summary"
                        >
                            Station: {station.trim()}
                        </Text>
                    ) : null}
                </View>
                <Icon
                    color={theme.textSecondary}
                    name={moreOpen ? 'chevron-up' : 'chevron-down'}
                    size={20}
                />
            </Pressable>
            {moreOpen ? (
                <>
                    {isBowser ? (
                        <FuelUnitField
                            label="Total cost"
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
                        />
                    ) : null}
                    {!stationInline ? (
                        <FuelField
                            label={
                                fuelSource === null
                                    ? 'Fuel source'
                                    : 'Fuel station'
                            }
                            testID="fuel-station-more-input"
                            value={station}
                            onChangeText={(value) => {
                                markDirty();
                                setStation(value);
                            }}
                            maxLength={255}
                            editable={!locked}
                            placeholder="e.g. On-site bowser 04"
                        />
                    ) : null}
                    {fuelSource === null ? (
                        <FuelField
                            label="Receipt number"
                            value={receiptNumber}
                            onChangeText={(value) => {
                                markDirty();
                                setReceiptNumber(value);
                            }}
                            maxLength={64}
                            autoCapitalize="characters"
                            editable={!locked}
                            placeholder="e.g. OR-01482"
                        />
                    ) : null}
                    <FuelField
                        label="Remarks"
                        value={remarks}
                        onChangeText={(value) => {
                            markDirty();
                            setRemarks(value);
                        }}
                        maxLength={2000}
                        multiline
                        editable={!locked}
                        placeholder="Anything the office should know"
                    />
                </>
            ) : null}
        </>
    );
}
