import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { IconName } from '../../components/common/Icon';
import { ListRow, ListSurface } from '../../components/common/list-row';
import { useThemedStyles } from '../../theme';
import type { ThemeColors } from '../../theme';
import type {
    DispatchStatus,
    JobHistoryDelay,
    JobHistoryReport,
    JobHistoryStep,
} from '../../types/index';

export const historyTime = (iso: string) =>
    new Date(iso).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });

const STEP_ICONS: Partial<Record<DispatchStatus, IconName>> = {
    accepted: 'check',
    en_route: 'route',
    arrived: 'pin',
    working: 'crane',
    completed: 'check-circle',
    cancelled: 'close',
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
    title,
    children,
}) => {
    const styles = useThemedStyles(createStyles);

    return (
        <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
                {title}
            </Text>
            <ListSurface>{children}</ListSurface>
        </View>
    );
};

/** Said plainly inside the section when the server recorded nothing. */
const Empty: React.FC<{ children: string }> = ({ children }) => {
    const styles = useThemedStyles(createStyles);

    return <Text style={styles.empty}>{children}</Text>;
};

/** Status steps the server recorded, oldest first. */
export const HistoryTimeline: React.FC<{ steps: JobHistoryStep[] }> = ({
    steps,
}) => (
    <Section title="What happened">
        {steps.length === 0 ? (
            <Empty>No status steps recorded</Empty>
        ) : (
            steps.map((step) => (
                <ListRow
                    icon={STEP_ICONS[step.status] ?? 'clock'}
                    key={`${step.status}-${step.at}`}
                    subtitle={historyTime(step.at)}
                    title={step.label}
                />
            ))
        )}
    </Section>
);

export const HistoryDelays: React.FC<{ delays: JobHistoryDelay[] }> = ({
    delays,
}) => (
    <Section title="Delays">
        {delays.length === 0 ? (
            <Empty>No delays reported</Empty>
        ) : (
            delays.map((delay) => (
                <ListRow
                    icon="clock"
                    key={delay.id}
                    subtitle={[
                        delay.context_label,
                        delay.estimated_minutes !== null
                            ? `About ${delay.estimated_minutes} min`
                            : null,
                        historyTime(delay.reported_at),
                        delay.notes,
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                    title={delay.reason_label}
                />
            ))
        )}
    </Section>
);

const meterValue = (report: JobHistoryReport): string | null => {
    if (report.ending_meter_value === null) {
        return null;
    }

    const hours =
        report.meter_type === 'engine_hours' ||
        report.meter_type === 'hour_meter';

    return `${report.ending_meter_value.toLocaleString('en-US')} ${hours ? 'hrs' : 'km'}`;
};

export const HistoryReport: React.FC<{ report: JobHistoryReport | null }> = ({
    report,
}) => {
    if (!report) {
        return (
            <Section title="Your completion record">
                <Empty>You did not save a completion record for this job</Empty>
            </Section>
        );
    }

    const meter = meterValue(report);
    const signer = [report.signer_name, report.signer_role]
        .filter(Boolean)
        .join(', ');

    return (
        <Section title="Your completion record">
            <ListRow
                icon="file-text"
                subtitle={[report.work_summary, report.remarks]
                    .filter(Boolean)
                    .join('\n')}
                title={
                    report.submitted_at
                        ? `Saved · ${historyTime(report.submitted_at)}`
                        : 'Saved'
                }
            />
            {meter ? (
                <ListRow icon="crane" subtitle="Ending meter" title={meter} />
            ) : null}
            <ListRow
                icon={signer ? 'check' : 'close'}
                subtitle="Client sign-off"
                title={signer || 'No client sign-off'}
            />
        </Section>
    );
};

const createStyles = (theme: ThemeColors) =>
    StyleSheet.create({
        section: {
            gap: 8,
        },
        sectionTitle: {
            color: theme.textSecondary,
            fontSize: 14,
            fontWeight: '700',
        },
        empty: {
            color: theme.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            padding: 16,
        },
    });
