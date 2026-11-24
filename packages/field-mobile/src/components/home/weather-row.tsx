import React from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useTheme, useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type { WeatherTelemetry } from '../../types/index';
import { Icon } from '../common/Icon';
import type { IconName } from '../common/Icon';

export interface WeatherRowProps {
    weather?: WeatherTelemetry | null;
    isLoading?: boolean;
    error?: string | null;
    canUseCurrentLocation: boolean;
    /** No unit at all (frame 16): one quiet line instead of the guidance. */
    hasNoUnit?: boolean;
    onRefresh?: () => void;
}

interface FriendlyErrorInfo {
    title: string;
    message: string;
    icon: IconName;
}

function resolveFriendlyError(
    error: string | null | undefined,
    canUseCurrentLocation: boolean,
): FriendlyErrorInfo {
    if (!canUseCurrentLocation) {
        return {
            title: 'Weather after you start your unit',
            message:
                'Start your unit to see wind and lifting conditions where it is.',
            icon: 'location',
        };
    }

    if (!error) {
        return {
            title: 'Weather Unavailable',
            message:
                'Use your current location to check live wind and site conditions.',
            icon: 'alert',
        };
    }

    const lower = error.toLowerCase();

    if (
        lower.includes('permission') ||
        lower.includes('denied') ||
        lower.includes('allow') ||
        lower.includes('settings')
    ) {
        return {
            title: 'Location Access Needed',
            message:
                'Allow location in your phone settings to see site wind and safety.',
            icon: 'location',
        };
    }

    if (
        lower.includes('gps') ||
        lower.includes('signal') ||
        lower.includes('coordinates') ||
        lower.includes('location') ||
        lower.includes('searching')
    ) {
        return {
            title: 'Looking for GPS',
            message: 'Turn on GPS or step into an open area, then tap retry.',
            icon: 'location',
        };
    }

    if (
        lower.includes('connect') ||
        lower.includes('network') ||
        lower.includes('offline') ||
        lower.includes('internet') ||
        lower.includes('server') ||
        lower.includes('service')
    ) {
        return {
            title: 'Connection Needed',
            message: 'Check your Wi-Fi or cellular data, then tap retry.',
            icon: 'alert',
        };
    }

    return {
        title: 'Weather Unavailable',
        message: error.length > 70 ? `${error.slice(0, 67)}...` : error,
        icon: 'alert',
    };
}

interface SafetyLook {
    label: string;
    hint: string;
    icon: IconName;
    iconColor: string;
    surface: string;
    text: string;
    isStopWork: boolean;
}

// The same wind bands as the weather service: safe (<36), caution (36-44), stop work (>=45).
const safetyLook = (
    theme: ThemeColors,
    level: WeatherTelemetry['safety_level'],
): SafetyLook => {
    switch (level) {
        case 'critical_stop_work':
            return {
                label: 'Stop work',
                hint: 'Halt lifting',
                icon: 'alert-circle',
                iconColor: theme.hazardRedText,
                surface: theme.hazardRedLight,
                text: theme.hazardRedText,
                isStopWork: true,
            };
        case 'warning_caution':
            return {
                label: 'Caution',
                hint: 'Watch boom load',
                icon: 'alert',
                iconColor: theme.warningOrangeText,
                surface: theme.warningOrangeLight,
                text: theme.warningOrangeText,
                isStopWork: false,
            };
        case 'safe_normal':
        default:
            return {
                label: 'Safe lift',
                hint: 'Tap to refresh',
                icon: 'check',
                iconColor: theme.textPrimary,
                surface: theme.successEmeraldLight,
                text: theme.successEmeraldText,
                isStopWork: false,
            };
    }
};

/**
 * Compact site weather strip inside Home's Shift card:
 * - Pre-start placeholder: single 38dp line so Tools Row 1 stays above the fold.
 * - Live weather: 52dp two-line strip with wind/temp + safety pill on Line 1
 *   and location/gusts on Line 2 (never wraps to 3 lines).
 */
export const WeatherRow: React.FC<WeatherRowProps> = ({
    weather,
    isLoading = false,
    error,
    canUseCurrentLocation,
    onRefresh,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    if (!canUseCurrentLocation) {
        return (
            <View style={styles.emptyRow} testID="home-weather-row">
                <Icon color={theme.textSecondary} name="location" size={16} />
                <Text numberOfLines={1} style={styles.emptyText}>
                    Site weather shows after you start your unit.
                </Text>
            </View>
        );
    }

    if (weather) {
        const look = safetyLook(theme, weather.safety_level);
        const place = weather.location_name ?? 'Address unavailable';
        const windText = `Wind ${Math.round(weather.wind_speed_kmh)} km/h`;
        const tempText = `· ${Math.round(weather.temperature_celsius)}°C`;
        const detail = `${place} · gusts ${Math.round(weather.wind_gusts_kmh)} km/h · ${look.hint}`;

        return (
            <Pressable
                accessibilityHint="Refreshes site weather"
                accessibilityLabel={`Site weather: ${windText} ${tempText}, ${detail}, ${look.label}`}
                accessibilityRole="button"
                disabled={!onRefresh || isLoading}
                onPress={onRefresh}
                style={({ pressed }) => [
                    styles.liveRow,
                    look.isStopWork && styles.stopWorkRow,
                    pressed && styles.pressed,
                ]}
                testID="home-weather-row"
            >
                <View style={styles.liveIconWrap}>
                    <Icon color={look.iconColor} name="wind" size={18} />
                </View>
                <View style={styles.liveCopy}>
                    <View style={styles.liveTopLine}>
                        <View style={styles.windLine}>
                            <Text style={styles.windSpeed}>{windText}</Text>
                            <Text style={styles.tempText}>{tempText}</Text>
                        </View>
                        <View
                            style={[
                                styles.chip,
                                { backgroundColor: look.surface },
                            ]}
                            testID="weather-safety-chip"
                        >
                            <Icon
                                color={look.text}
                                name={look.icon}
                                size={12}
                            />
                            <Text
                                style={[styles.chipText, { color: look.text }]}
                            >
                                {look.label}
                            </Text>
                        </View>
                    </View>
                    <Text
                        numberOfLines={1}
                        style={[
                            styles.detailText,
                            look.isStopWork && styles.stopWorkDetail,
                        ]}
                    >
                        {detail}
                    </Text>
                </View>
            </Pressable>
        );
    }

    if (isLoading) {
        return (
            <View
                accessibilityLiveRegion="polite"
                style={styles.emptyRow}
                testID="home-weather-row"
            >
                <Icon color={theme.textSecondary} name="location" size={16} />
                <Text style={[styles.emptyText, styles.grow]}>
                    Checking site weather…
                </Text>
                <ActivityIndicator color={theme.textSecondary} size="small" />
            </View>
        );
    }

    const info = resolveFriendlyError(error, canUseCurrentLocation);

    return (
        <View style={styles.errorRow} testID="home-weather-row">
            <View style={styles.liveIconWrap}>
                <Icon color={theme.textPrimary} name={info.icon} size={18} />
            </View>
            <View style={styles.liveCopy}>
                <Text style={styles.windSpeed}>{info.title}</Text>
                <Text style={styles.detailText}>{info.message}</Text>
            </View>
            {onRefresh ? (
                <Pressable
                    accessibilityLabel="Retry site weather"
                    accessibilityRole="button"
                    onPress={onRefresh}
                    style={({ pressed }) => [
                        styles.retry,
                        pressed && styles.pressed,
                    ]}
                    testID="weather-retry-btn"
                >
                    <Text style={styles.retryText}>Retry</Text>
                </Pressable>
            ) : null}
        </View>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        emptyRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 8,
            minHeight: 38,
            paddingHorizontal: 16,
            paddingVertical: 9,
        },
        emptyText: {
            color: theme.textSecondary,
            flexShrink: 1,
            fontSize: 12.5,
            lineHeight: 18,
        },
        grow: {
            flex: 1,
        },
        liveRow: {
            alignItems: 'flex-start',
            flexDirection: 'row',
            gap: 10,
            minHeight: 52,
            paddingHorizontal: 16,
            paddingVertical: 8,
        },
        stopWorkRow: {
            backgroundColor: theme.hazardRedLight,
        },
        errorRow: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 10,
            minHeight: 52,
            paddingHorizontal: 16,
            paddingVertical: 8,
        },
        liveIconWrap: {
            marginTop: 2,
            width: 20,
        },
        liveCopy: {
            flex: 1,
            gap: 2,
            minWidth: 0,
        },
        liveTopLine: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 8,
            justifyContent: 'space-between',
        },
        windLine: {
            alignItems: 'baseline',
            flexDirection: 'row',
            flexShrink: 1,
            gap: 5,
        },
        windSpeed: {
            color: theme.textPrimary,
            fontSize: 14,
            fontVariant: ['tabular-nums'],
            fontWeight: '700',
        },
        tempText: {
            color: theme.textSecondary,
            fontSize: 13,
            fontVariant: ['tabular-nums'],
            fontWeight: '500',
        },
        detailText: {
            color: theme.textSecondary,
            fontSize: 12,
            lineHeight: 17,
        },
        stopWorkDetail: {
            color: theme.hazardRedText,
            fontWeight: '500',
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            flexDirection: 'row',
            gap: 4,
            height: 22,
            justifyContent: 'center',
            paddingHorizontal: 8,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        retry: {
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: 8,
        },
        retryText: {
            color: theme.textPrimary,
            fontSize: 14,
            fontWeight: '700',
        },
        pressed: {
            opacity: 0.8,
        },
    });
