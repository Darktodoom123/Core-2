import React from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { SosIncidentCategory } from '../../types/index';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';
import { createSelectionStyles, SelectionCheck } from '../common/selection';

const NOTE_MAX_LENGTH = 200;

export interface EmergencyCategoryConfig {
    value: SosIncidentCategory;
    /** The category's name in the alert record. */
    label: string;
    title: string;
    subtitle: string;
    icon: IconName;
}

export const EMERGENCY_CATEGORIES: EmergencyCategoryConfig[] = [
    {
        value: 'vehicular_accident',
        label: 'Vehicular accident',
        title: 'Vehicular accident',
        subtitle: 'Road crash, rollover, crew impact',
        icon: 'truck',
    },
    {
        value: 'critical_asset_malfunction',
        label: 'Critical asset malfunction',
        title: 'Equipment failure',
        subtitle: 'Boom, hydraulics, brakes, load',
        icon: 'crane',
    },
    {
        value: 'site_accident',
        label: 'Site accident',
        title: 'Site incident or injury',
        subtitle: 'Collapse, fallen load, someone hurt',
        icon: 'alert-circle',
    },
    {
        value: 'other_immediate_danger',
        label: 'Other immediate danger',
        title: 'Other site hazard',
        subtitle: 'Power line, gas, fire, sinkhole',
        icon: 'flash',
    },
];

export interface SituationChipItem {
    id: string;
    /** Shown on the chip. */
    label: string;
    /** Written into the note as [tag]; kept stable for the alert record. */
    tag: string;
}

export const SITUATION_CHIPS: SituationChipItem[] = [
    { id: 'worker_injured', label: 'Worker injured', tag: 'Worker Injured' },
    {
        id: 'power_line',
        label: 'Power line contact',
        tag: 'Power Line Contact',
    },
    { id: 'tipping_risk', label: 'Tipping risk', tag: 'Tipping Risk' },
    {
        id: 'hydraulic_spill',
        label: 'Hydraulic spill',
        tag: 'Hydraulic Spill',
    },
    { id: 'asset_immobile', label: 'Asset stuck', tag: 'Asset Stuck' },
    // A tag for the responders; Alibaton never calls an ambulance itself.
    {
        id: 'ambulance_needed',
        label: 'Needs ambulance',
        tag: 'Needs ambulance',
    },
];

export interface SosCategorySelectorProps {
    value: SosIncidentCategory;
    onChange: (category: SosIncidentCategory) => void;
    disabled?: boolean;
    note: string;
    onNoteChange: (note: string) => void;
    selectedChips: string[];
    onToggleChip: (chipId: string) => void;
    onTransmitNotes?: () => void;
    isUpdatingNote?: boolean;
    errorMessage?: string | null;
    /** The alert has gone out: details now travel as an update. */
    alertSent?: boolean;
}

/** The optional details: what happened, hazard tags and a short note. */
export const SosCategorySelector: React.FC<SosCategorySelectorProps> = ({
    value,
    onChange,
    disabled = false,
    note,
    onNoteChange,
    selectedChips,
    onToggleChip,
    onTransmitNotes,
    isUpdatingNote = false,
    errorMessage = null,
    alertSent = false,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);
    const selection = useThemedStyles(createSelectionStyles);
    const canSend = !isUpdatingNote && note.trim().length > 0;

    return (
        <View style={styles.container} testID="sos-details">
            <View style={styles.headerRow}>
                <Text accessibilityRole="header" style={styles.title}>
                    Add details
                </Text>
                <Text style={styles.note}>Optional</Text>
            </View>
            <Text style={styles.helper}>
                {alertSent
                    ? 'Sent to the operations desk as an update.'
                    : 'Sent with your alert.'}
            </Text>

            {errorMessage ? (
                <View
                    accessibilityLiveRegion="assertive"
                    accessibilityRole="alert"
                    style={styles.errorBanner}
                    testID="sos-details-error"
                >
                    <Text style={styles.errorBannerText}>{errorMessage}</Text>
                </View>
            ) : null}

            <Text style={styles.heading}>What happened?</Text>
            <View accessibilityRole="radiogroup" style={styles.surface}>
                {EMERGENCY_CATEGORIES.map((category, index) => {
                    const selected = value === category.value;

                    return (
                        <Pressable
                            accessibilityLabel={`${category.title}: ${category.subtitle}`}
                            accessibilityRole="radio"
                            accessibilityState={{ disabled, selected }}
                            disabled={disabled}
                            key={category.value}
                            onPress={() => onChange(category.value)}
                            style={({ pressed }) => [
                                styles.row,
                                index > 0 && styles.divider,
                                selected && selection.radioRowSelected,
                                pressed && styles.rowPressed,
                            ]}
                            testID={`sos-category-${category.value}`}
                        >
                            <View
                                pointerEvents="none"
                                style={styles.iconCircle}
                            >
                                <Icon
                                    color={theme.textPrimary}
                                    name={category.icon}
                                    size={20}
                                />
                            </View>
                            <View pointerEvents="none" style={styles.rowCopy}>
                                <Text
                                    style={[
                                        styles.rowTitle,
                                        selected && styles.rowTitleSelected,
                                    ]}
                                >
                                    {category.title}
                                </Text>
                                <Text style={styles.rowSubtitle}>
                                    {category.subtitle}
                                </Text>
                            </View>
                            <View
                                pointerEvents="none"
                                style={[
                                    selection.radioRing,
                                    selected && selection.radioRingSelected,
                                ]}
                                testID={`sos-category-radio-${category.value}`}
                            >
                                {selected ? (
                                    <View style={selection.radioDot} />
                                ) : null}
                            </View>
                        </Pressable>
                    );
                })}
            </View>

            <Text style={styles.heading}>Tag hazards</Text>
            <View style={styles.chips}>
                {SITUATION_CHIPS.map((chip) => {
                    const active = selectedChips.includes(chip.id);

                    return (
                        <Pressable
                            accessibilityLabel={`Situation hazard: ${chip.label}`}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: active, disabled }}
                            disabled={disabled}
                            key={chip.id}
                            onPress={() => onToggleChip(chip.id)}
                            style={({ pressed }) => [
                                styles.chip,
                                active && selection.segmentSelected,
                                pressed && styles.rowPressed,
                            ]}
                            testID={`sos-chip-${chip.id}`}
                        >
                            {active ? <SelectionCheck /> : null}
                            <Text
                                style={[
                                    styles.chipText,
                                    active && selection.segmentTextSelected,
                                ]}
                            >
                                {chip.label}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>
            <Text style={styles.small}>
                Tags tell responders what they face. Alibaton never calls an
                ambulance for you.
            </Text>

            <View style={styles.headerRow}>
                <Text style={styles.heading}>Note</Text>
                <Text
                    style={[
                        styles.small,
                        note.length >= NOTE_MAX_LENGTH - 20 &&
                            styles.counterWarn,
                    ]}
                >
                    {`${note.length}/${NOTE_MAX_LENGTH}`}
                </Text>
            </View>
            <TextInput
                accessibilityLabel="Emergency situation notes"
                editable={!isUpdatingNote}
                maxLength={NOTE_MAX_LENGTH}
                multiline
                onChangeText={onNoteChange}
                placeholder="e.g. Outrigger sank, operator trapped in cab"
                placeholderTextColor={theme.textSecondary}
                style={styles.input}
                testID="sos-notes-input"
                value={note}
            />

            {onTransmitNotes ? (
                <Pressable
                    accessibilityLabel="Send update to the operations desk"
                    accessibilityRole="button"
                    accessibilityState={{
                        busy: isUpdatingNote,
                        disabled: !canSend,
                    }}
                    disabled={!canSend}
                    onPress={onTransmitNotes}
                    style={({ pressed }) => [
                        styles.send,
                        !canSend && styles.disabled,
                        pressed && styles.rowPressed,
                    ]}
                    testID="sos-send-notes-btn"
                >
                    {isUpdatingNote ? (
                        <ActivityIndicator
                            color={theme.selectionText}
                            size="small"
                        />
                    ) : (
                        <Text style={styles.sendText}>Send update</Text>
                    )}
                </Pressable>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        container: {
            gap: 8,
        },
        headerRow: {
            alignItems: 'baseline',
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'space-between',
        },
        title: {
            color: theme.textPrimary,
            flex: 1,
            fontSize: 18,
            fontWeight: '700',
        },
        note: {
            color: theme.textSecondary,
            fontSize: 12,
            fontWeight: '500',
        },
        helper: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
        },
        errorBanner: {
            backgroundColor: theme.hazardRedLight,
            borderColor: theme.hazardRed,
            borderRadius: 10,
            borderWidth: 1,
            paddingHorizontal: 12,
            paddingVertical: 10,
        },
        errorBannerText: {
            color: theme.hazardRedText,
            fontSize: 14,
            fontWeight: '600',
            lineHeight: 19,
        },
        heading: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginTop: 16,
        },
        surface: {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: 12,
            borderWidth: 1,
            overflow: 'hidden',
        },
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 16,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        divider: {
            borderTopColor: theme.border,
            borderTopWidth: 1,
        },
        rowPressed: {
            opacity: 0.85,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.borderSubtle,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        rowCopy: {
            flex: 1,
            gap: 2,
        },
        rowTitle: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        rowTitleSelected: {
            fontWeight: '700',
        },
        rowSubtitle: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        chips: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
        },
        chip: {
            alignItems: 'center',
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 24,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            minHeight: 48,
            paddingHorizontal: 16,
        },
        chipText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '500',
        },
        small: {
            color: theme.textSecondary,
            fontSize: 12,
        },
        counterWarn: {
            color: theme.warningOrangeText,
            fontWeight: '700',
        },
        input: {
            backgroundColor: theme.surface,
            borderColor: theme.borderStrong,
            borderRadius: 12,
            borderWidth: 1,
            color: theme.textPrimary,
            fontSize: 16,
            minHeight: 96,
            padding: 12,
            textAlignVertical: 'top',
        },
        send: {
            alignItems: 'center',
            backgroundColor: theme.selectionFill,
            borderRadius: 12,
            justifyContent: 'center',
            marginTop: 4,
            minHeight: 48,
        },
        sendText: {
            color: theme.selectionText,
            fontSize: 16,
            fontWeight: '700',
        },
        disabled: {
            opacity: 0.45,
        },
    });
