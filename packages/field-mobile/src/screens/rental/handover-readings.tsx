import { Text, View } from 'react-native';
import { ReadingField, SectionHeading, Segments } from './handover-sections';
import type { RentalHandoverScreenState } from './use-rental-handover-screen';

export function HandoverReadings({
    state,
}: {
    state: RentalHandoverScreenState;
}) {
    const {
        styles,
        hourMeter,
        setHourMeter,
        fuelLevel,
        setFuelLevel,
        damageNoted,
        setDamageNoted,
        isCheckout,
    } = state;

    return (
        <>
            <SectionHeading note="Required" title="Readings from the machine" />
            <View style={styles.readings}>
                <ReadingField
                    accessibilityLabel="Hour Meter in hours"
                    label="Hour meter"
                    onChange={setHourMeter}
                    placeholder="0.0"
                    testID="input-hour-meter"
                    unit="hrs"
                    value={hourMeter}
                />
                <ReadingField
                    accessibilityLabel="Fuel Level percentage"
                    label="Fuel level"
                    onChange={setFuelLevel}
                    placeholder="0"
                    testID="input-fuel-level"
                    unit="%"
                    value={fuelLevel}
                />
                <Text style={styles.helper}>
                    Read both off the machine. Fuel is a whole number from 0 to
                    100.
                </Text>
            </View>
            {!isCheckout ? (
                <>
                    <SectionHeading title="Condition on return" />
                    <Segments
                        onChange={(value) => setDamageNoted(value === 'damage')}
                        options={[
                            {
                                value: 'clean',
                                label: 'No new damage',
                                testID: 'toggle-damage-clean',
                            },
                            {
                                value: 'damage',
                                label: 'Damage or wear',
                                testID: 'toggle-damage-diff',
                            },
                        ]}
                        value={damageNoted ? 'damage' : 'clean'}
                    />
                    {damageNoted ? (
                        <Text style={[styles.helper, styles.helperGap]}>
                            Photograph the damage and describe it in the notes.
                            The client signs off below.
                        </Text>
                    ) : null}
                </>
            ) : null}
        </>
    );
}
