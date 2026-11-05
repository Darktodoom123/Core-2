import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components/common/Icon';
import { ListRow, ListSurface } from '../components/common/list-row';
import { TileScreenHeader } from '../components/layout/tile-screen-header';
import { useTheme, useThemedStyles } from '../theme';
import type { ThemeColors } from '../theme';
import type { AssetAssignment } from '../types/index';
import { kindLabel, MachineDetails } from './machine-profile/machine-details';
import { MachineReadiness } from './machine-profile/machine-readiness';
import type { MachineDvirStatus } from './machine-profile/machine-readiness';

export interface MachineProfileScreenProps {
    assets: AssetAssignment[];
    dvirStatus: MachineDvirStatus;
    selectedAssetId?: number | null;
    onSelectAsset?: (assetId: number) => void;
    onBack?: () => void;
    onOpenDvir?: () => void;
    onOpenDocuments?: () => void;
}

/**
 * The operator's view of the machine on this shift: what it is, whether it is
 * cleared to operate, and where to report a defect or find its documents.
 * Maintenance work orders and post-repair release are technician work and
 * are not part of the field app.
 */
export const MachineProfileScreen: React.FC<MachineProfileScreenProps> = ({
    assets,
    dvirStatus,
    selectedAssetId,
    onSelectAsset,
    onBack,
    onOpenDvir,
    onOpenDocuments,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const [localSelection, setLocalSelection] = useState<number | null>(null);
    const selection = selectedAssetId ?? localSelection;
    const asset =
        assets.find((a) => a.operational_asset_id === selection) ??
        assets[0] ??
        null;

    return (
        <View style={styles.root} testID="machine-profile-screen">
            <TileScreenHeader
                backAccessibilityLabel="Back to dashboard"
                backTestID="equipment-back-button"
                category="Machine"
                onBack={onBack}
                subtitle={
                    asset
                        ? `${asset.asset_code} · ${kindLabel(asset.asset_kind)}`
                        : 'No machine on this shift'
                }
                title="Machine profile"
            />

            <ScrollView contentContainerStyle={styles.content}>
                {assets.length > 1 ? (
                    <View
                        accessibilityLabel="Select assigned machine"
                        accessibilityRole="radiogroup"
                        style={styles.selector}
                    >
                        {assets.map((item) => {
                            const isSelected =
                                item.operational_asset_id ===
                                asset?.operational_asset_id;

                            return (
                                <Pressable
                                    accessibilityLabel={`${item.asset_code}, ${item.asset_name}`}
                                    accessibilityRole="radio"
                                    accessibilityState={{
                                        selected: isSelected,
                                    }}
                                    key={item.operational_asset_id}
                                    onPress={() => {
                                        setLocalSelection(
                                            item.operational_asset_id,
                                        );
                                        onSelectAsset?.(
                                            item.operational_asset_id,
                                        );
                                    }}
                                    style={[
                                        styles.chip,
                                        isSelected && styles.chipSelected,
                                    ]}
                                    testID={`machine-select-${item.operational_asset_id}`}
                                >
                                    <Text
                                        style={[
                                            styles.chipText,
                                            isSelected &&
                                                styles.chipTextSelected,
                                        ]}
                                    >
                                        {item.asset_code}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>
                ) : null}

                {asset ? (
                    <>
                        <MachineReadiness status={dvirStatus} />
                        <MachineDetails asset={asset} />

                        {onOpenDvir || onOpenDocuments ? (
                            <>
                                <Text
                                    accessibilityRole="header"
                                    style={styles.sectionTitle}
                                >
                                    More
                                </Text>
                                <ListSurface>
                                    {onOpenDvir ? (
                                        <ListRow
                                            accessibilityHint="Opens the vehicle inspection to record the defect"
                                            icon="alert"
                                            onPress={onOpenDvir}
                                            subtitle="Opens the inspection to record it"
                                            testID="machine-report-defect-btn"
                                            title="Report a defect"
                                        />
                                    ) : null}
                                    {onOpenDocuments ? (
                                        <ListRow
                                            accessibilityHint="Opens documents and permits for this machine"
                                            icon="document"
                                            onPress={onOpenDocuments}
                                            testID="machine-documents-btn"
                                            title="Documents & permits"
                                        />
                                    ) : null}
                                </ListSurface>
                            </>
                        ) : null}
                    </>
                ) : (
                    <View style={styles.empty} testID="machine-empty">
                        <Icon
                            color={theme.textSecondary}
                            name="crane"
                            size={32}
                        />
                        <Text style={styles.emptyTitle}>
                            No machine assigned
                        </Text>
                        <Text style={styles.emptyBody}>
                            Dispatch has not assigned a machine to this shift.
                            Its details appear here once they do.
                        </Text>
                    </View>
                )}
            </ScrollView>

            {asset && dvirStatus === 'pending' && onOpenDvir ? (
                <View style={styles.bar} testID="machine-action-bar">
                    <Pressable
                        accessibilityLabel="Start pre-trip inspection"
                        accessibilityRole="button"
                        onPress={onOpenDvir}
                        style={({ pressed }) => [
                            styles.primary,
                            pressed && styles.pressed,
                        ]}
                        testID="machine-start-dvir-btn"
                    >
                        <Text style={styles.primaryText}>
                            Start pre-trip inspection
                        </Text>
                    </Pressable>
                </View>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        root: {
            backgroundColor: theme.canvas,
            flex: 1,
        },
        content: {
            padding: 16,
            paddingBottom: 40,
        },
        selector: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 14,
        },
        chip: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 24,
            borderWidth: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 16,
        },
        chipSelected: {
            backgroundColor: theme.selectionFill,
            borderColor: theme.selectionFill,
        },
        chipText: {
            color: theme.textSecondary,
            fontFamily: 'monospace',
            fontSize: 14,
            fontWeight: '500',
        },
        chipTextSelected: {
            color: theme.selectionText,
            fontWeight: '700',
        },
        sectionTitle: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
        },
        bar: {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            borderTopWidth: 1,
            padding: 16,
        },
        primary: {
            alignItems: 'center',
            backgroundColor: theme.brandAmber,
            borderRadius: 12,
            justifyContent: 'center',
            minHeight: 56,
        },
        primaryText: {
            color: theme.surfaceDark,
            fontSize: 16,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.85,
        },
        empty: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 16,
            borderWidth: 1,
            gap: 8,
            padding: 28,
        },
        emptyTitle: {
            color: theme.textPrimary,
            fontSize: 17,
            fontWeight: '700',
        },
        emptyBody: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
        },
    });
