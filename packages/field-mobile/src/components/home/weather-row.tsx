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
    surface: string;
    text: string;
}

// The same wind bands as the weather service: safe, caution, stop work.
const safetyLook = (
    theme: ThemeColors,
    level: WeatherTelemetry['safety_level'],
): SafetyLook => {
    switch (level) {
        case 'critical_stop_work':
            return {
                label: 'Stop work',
                surface: theme.hazardRedLight,
                text: theme.hazardRedText,
            };
        case 'warning_caution':
            return {
                label: 'Caution',
                surface: theme.warningOrangeLight,
                text: theme.warningOrangeText,
            };
        case 'safe_normal':
        default:
            return {
                label: 'Safe lift',
                surface: theme.successEmeraldLight,
                text: theme.successEmeraldText,
            };
    }
};

/** Site weather as one row inside Home's Shift card. */
export const WeatherRow: React.FC<WeatherRowProps> = ({
    weather,
    isLoading = false,
    error,
    canUseCurrentLocation,
    hasNoUnit = false,
    onRefresh,
}) => {
    const { theme } = useTheme();
    const styles = useThemedStyles(createStyles);

    if (hasNoUnit && !canUseCurrentLocation) {
        return (
            <Text style={styles.body} testID="home-weather-row">
                Weather shows after you start your unit.
            </Text>
        );
    }

    const iconCircle = (name: IconName) => (
        <View style={styles.iconCircle}>
            <Icon color={theme.textPrimary} name={name} size={20} />
        </View>
    );

    if (weather && canUseCurrentLocation) {
        const look = safetyLook(theme, weather.safety_level);
        const place = weather.location_name ?? 'Address unavailable';
        const detail = `${place} · gusts ${Math.round(weather.wind_gusts_kmh)} km/h · ${Math.round(weather.temperature_celsius)}°C`;

        return (
            <Pressable
                accessibilityHint="Refreshes site weather"
                accessibilityLabel={`Site weather: wind ${Math.round(weather.wind_speed_kmh)} km/h, ${detail}, ${look.label}`}
                accessibilityRole="button"
                disabled={!onRefresh || isLoading}
                onPress={onRefresh}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                testID="home-weather-row"
            >
                {iconCircle('flag')}
                <View style={styles.copy}>
                    <Text style={styles.title}>
                        {`Wind ${Math.round(weather.wind_speed_kmh)} km/h`}
                    </Text>
                    <Text style={styles.body}>{detail}</Text>
                </View>
                <View
                    style={[styles.chip, { backgroundColor: look.surface }]}
                    testID="weather-safety-chip"
                >
                    <Text style={[styles.chipText, { color: look.text }]}>
                        {look.label}
                    </Text>
                </View>
            </Pressable>
        );
    }

    if (isLoading && canUseCurrentLocation) {
        return (
            <View
                accessibilityLiveRegion="polite"
                style={styles.row}
                testID="home-weather-row"
            >
                {iconCircle('location')}
                <Text style={[styles.body, styles.copy]}>
                    Checking site weather…
                </Text>
                <ActivityIndicator color={theme.textSecondary} size="small" />
            </View>
        );
    }

    const info = resolveFriendlyError(error, canUseCurrentLocation);
    const title = canUseCurrentLocation
        ? info.title
        : 'Site weather after you start your unit';

    return (
        <View style={styles.row} testID="home-weather-row">
            {iconCircle(info.icon)}
            <View style={styles.copy}>
                <Text style={styles.title}>{title}</Text>
                <Text style={styles.body}>{info.message}</Text>
            </View>
            {canUseCurrentLocation && onRefresh ? (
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
        row: {
            alignItems: 'center',
            flexDirection: 'row',
            gap: 12,
            minHeight: 72,
            paddingHorizontal: 16,
            paddingVertical: 12,
        },
        iconCircle: {
            alignItems: 'center',
            backgroundColor: theme.canvas,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
        },
        copy: {
            flex: 1,
            gap: 2,
        },
        title: {
            color: theme.textPrimary,
            fontSize: 16,
            fontWeight: '500',
        },
        body: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 19,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 999,
            height: 28,
            justifyContent: 'center',
            paddingHorizontal: 10,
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
