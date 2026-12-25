import { Pressable, Text, View } from 'react-native';
import { SectionHeading, Segments, UnitClientRow } from './handover-sections';
import type { RentalHandoverScreenState } from './use-rental-handover-screen';

export function HandoverUnitFields({
    state,
}: {
    state: RentalHandoverScreenState;
}) {
    const {
        styles,
        selection,
        mode,
        effectiveAssignedAssets,
        selectedAssetId,
        setSelectedAssetId,
        assetSelectionError,
        setAssetSelectionError,
        effectiveClientName,
        displayedAssetName,
        handleModeChange,
    } = state;

    return (
        <>
            <SectionHeading title="Handover" />
            <Segments
                onChange={handleModeChange}
                options={[
                    {
                        value: 'checkout',
                        label: 'Checkout',
                        testID: 'tab-checkout',
                        accessibilityLabel: 'Checkout Handover Tab',
                    },
                    {
                        value: 'return',
                        label: 'Return',
                        testID: 'tab-return',
                        accessibilityLabel: 'Return Check-in Tab',
                    },
                ]}
                role="tab"
                value={mode}
            />
            <SectionHeading title="Unit and client" />
            <UnitClientRow
                client={effectiveClientName}
                name={displayedAssetName}
            />
            {effectiveAssignedAssets.length > 1 ? (
                <View testID="rental-asset-selector">
                    <SectionHeading note="Required" title="Which unit?" />
                    <Text style={styles.helper}>
                        Choose which assigned machine this handover covers.
                    </Text>
                    <View
                        accessibilityRole="radiogroup"
                        style={styles.assetList}
                    >
                        {effectiveAssignedAssets.map((asset, index) => {
                            const isSelected =
                                selectedAssetId === asset.operational_asset_id;

                            return (
                                <Pressable
                                    accessibilityLabel={`Select ${asset.asset_code}, ${asset.asset_name}`}
                                    accessibilityRole="radio"
                                    accessibilityState={{
                                        selected: isSelected,
                                    }}
                                    key={asset.operational_asset_id}
                                    onPress={() => {
                                        setSelectedAssetId(
                                            asset.operational_asset_id,
                                        );
                                        setAssetSelectionError(null);
                                    }}
                                    style={[
                                        styles.assetRow,
                                        index > 0 && styles.assetDivider,
                                        isSelected &&
                                            selection.radioRowSelected,
                                    ]}
                                    testID={`rental-asset-${asset.operational_asset_id}`}
                                >
                                    <View style={styles.flex}>
                                        <Text style={styles.assetCode}>
                                            {asset.asset_code}
                                        </Text>
                                        <Text
                                            numberOfLines={2}
                                            style={styles.assetName}
                                        >
                                            {asset.asset_name}
                                        </Text>
                                    </View>
                                    <View
                                        style={[
                                            selection.radioRing,
                                            isSelected &&
                                                selection.radioRingSelected,
                                        ]}
                                    >
                                        {isSelected ? (
                                            <View style={selection.radioDot} />
                                        ) : null}
                                    </View>
                                </Pressable>
                            );
                        })}
                    </View>
                    {assetSelectionError ? (
                        <Text accessibilityRole="alert" style={styles.error}>
                            {assetSelectionError}
                        </Text>
                    ) : null}
                </View>
            ) : null}
        </>
    );
}
