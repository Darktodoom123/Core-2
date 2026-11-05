import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import { ListRow, ListSurface } from '../common/list-row';
import { ESCALATION_RULE } from './sos-copy';

type ChipTone = 'ok' | 'warn' | 'bad' | 'neutral';

export interface SosReadySummaryProps {
    isOnline: boolean | null;
    locationStatus: 'ready' | 'locating' | 'unavailable';
    locationLabel: string;
    jobContextLabel: string | null;
    /** The "Add details" row and, when open, the details themselves. */
    children: React.ReactNode;
}

/**
 * Before sending: what the alert carries, who is told and when it
 * escalates, so nothing about the alert is a surprise.
 */
export const SosReadySummary: React.FC<SosReadySummaryProps> = ({
    isOnline,
    locationStatus,
    locationLabel,
    jobContextLabel,
    children,
}) => {
    const styles = useThemedStyles(createStyles);
    const signal: { chip: string; tone: ChipTone; detail: string } =
        isOnline === false
            ? {
                  chip: 'Offline',
                  tone: 'bad',
                  detail: 'Saved on this phone, sends when you reconnect',
              }
            : isOnline
              ? { chip: 'Online', tone: 'ok', detail: 'Sends right away' }
              : {
                    chip: 'Checking',
                    tone: 'neutral',
                    detail: 'Checking signal',
                };
    const location: { label: string; tone: ChipTone } =
        locationStatus === 'ready'
            ? { label: 'GPS fixed', tone: 'ok' }
            : locationStatus === 'locating'
              ? { label: 'Locating', tone: 'neutral' }
              : { label: 'No fix', tone: 'warn' };

    const chip = (label: string, tone: ChipTone, testID: string) => (
        <View style={[styles.chip, styles[`${tone}Chip`]]} testID={testID}>
            <Text style={[styles.chipText, styles[`${tone}Text`]]}>
                {label}
            </Text>
        </View>
    );

    return (
        <>
            <Text style={styles.section}>Sent with your alert</Text>
            <View
                accessibilityLabel={`Alert readiness: ${signal.detail}, ${locationLabel}${
                    jobContextLabel ? `, ${jobContextLabel}` : ''
                }`}
                testID="sos-readiness-strip"
            >
                <ListSurface>
                    <ListRow
                        icon={isOnline === false ? 'cloud' : 'sync'}
                        subtitle={signal.detail}
                        title="Signal"
                        trailing={chip(
                            signal.chip,
                            signal.tone,
                            'sos-pill-connection',
                        )}
                    />
                    <ListRow
                        icon="location"
                        subtitle={locationLabel}
                        title="Location"
                        trailing={chip(
                            location.label,
                            location.tone,
                            'sos-pill-location',
                        )}
                    />
                    {jobContextLabel ? (
                        <ListRow
                            icon="crane"
                            subtitle={jobContextLabel}
                            testID="sos-pill-job"
                            title="Job and unit"
                        />
                    ) : null}
                </ListSurface>
            </View>

            <Text style={styles.section}>Who gets told</Text>
            <ListSurface>
                <ListRow
                    icon="shield-check"
                    subtitle={
                        isOnline === false
                            ? 'Once your phone has signal'
                            : 'Straight away'
                    }
                    title="Operations managers on shift"
                />
                <ListRow
                    icon="clock"
                    subtitle={ESCALATION_RULE}
                    title="Escalation"
                />
            </ListSurface>
            <Text style={styles.note}>
                Alibaton never calls police, fire or ambulance. Call 911
                yourself if you need them.
            </Text>

            <View style={styles.gap}>{children}</View>
        </>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
            marginBottom: 8,
            marginTop: 24,
        },
        note: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            marginTop: 12,
        },
        gap: {
            gap: 16,
            marginTop: 24,
        },
        chip: {
            alignItems: 'center',
            borderRadius: 14,
            justifyContent: 'center',
            minHeight: 28,
            paddingHorizontal: 10,
        },
        chipText: {
            fontSize: 12,
            fontWeight: '700',
        },
        okChip: { backgroundColor: theme.successEmeraldLight },
        okText: { color: theme.successEmeraldText },
        warnChip: { backgroundColor: theme.warningOrangeLight },
        warnText: { color: theme.warningOrangeText },
        badChip: { backgroundColor: theme.hazardRedLight },
        badText: { color: theme.hazardRedText },
        neutralChip: { backgroundColor: theme.surfaceHighlight },
        neutralText: { color: theme.textSecondary },
    });
