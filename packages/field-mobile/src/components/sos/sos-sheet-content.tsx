import { Text, View } from 'react-native';
import { ListRow, ListSurface } from '../common/list-row';
import { sosRepeatRow } from './sos-copy';
import { SosReadySummary } from './sos-ready-summary';
import { SosStatusBand } from './sos-status-band';
import type { EmergencySosSheetState } from './use-emergency-sos-sheet';

export function SosSheetContent({ state }: { state: EmergencySosSheetState }) {
    const {
        activeIncident,
        repeatPress,
        errorMessage,
        isOnline,
        styles,
        pulse,
        jobContextLabel,
        locationStatus,
        locationLabel,
        isSosDisabled,
        isFailedState,
        isPreparing,
        isTerminalState,
        beacon,
        steps,
        detailsRow,
        details,
    } = state;
    const repeatRow = repeatPress ? sosRepeatRow(repeatPress) : null;

    return (
        <>
            {beacon ? <SosStatusBand copy={beacon} pulse={pulse} /> : null}
            <View style={styles.content}>
                {isSosDisabled ? (
                    <View
                        accessibilityRole="alert"
                        style={styles.errorBanner}
                        testID="sos-disabled-banner"
                    >
                        <Text style={styles.errorBannerTitle}>
                            Emergency SOS is disabled
                        </Text>
                        <Text style={styles.errorBannerBody}>
                            Emergency SOS alerts are currently disabled by
                            operations. Use the direct emergency contacts below
                            if you need help.
                        </Text>
                    </View>
                ) : null}

                {isFailedState ? (
                    <View
                        accessibilityRole="alert"
                        style={styles.errorBanner}
                        testID="sos-failed-error"
                    >
                        <Text style={styles.errorBannerTitle}>
                            Delivery error
                        </Text>
                        <Text style={styles.errorBannerBody}>
                            {errorMessage ||
                                'The server rejected this emergency alert. Retry or contact emergency help directly.'}
                        </Text>
                    </View>
                ) : null}

                {isPreparing && !isSosDisabled ? (
                    <SosReadySummary
                        isOnline={isOnline}
                        jobContextLabel={jobContextLabel}
                        locationLabel={locationLabel}
                        locationStatus={locationStatus}
                    >
                        <ListSurface>{detailsRow}</ListSurface>
                        {details}
                    </SosReadySummary>
                ) : null}

                {!isPreparing && !isTerminalState && !isFailedState ? (
                    <>
                        {repeatRow ? (
                            <View
                                accessibilityLiveRegion="polite"
                                style={styles.repeat}
                            >
                                <ListSurface testID="sos-repeat-press">
                                    <ListRow
                                        icon={repeatRow.icon}
                                        subtitle={repeatRow.subtitle}
                                        title={repeatRow.title}
                                    />
                                </ListSurface>
                            </View>
                        ) : null}
                        {steps.length > 0 ? (
                            <>
                                <Text style={styles.section}>
                                    What happens next
                                </Text>
                                <ListSurface testID="sos-next-steps">
                                    {steps.map((step) => (
                                        <ListRow
                                            icon={step.icon}
                                            key={step.key}
                                            subtitle={step.subtitle}
                                            title={step.title}
                                        />
                                    ))}
                                </ListSurface>
                            </>
                        ) : null}

                        <Text style={styles.section}>Your alert</Text>
                        <ListSurface>
                            {locationStatus === 'ready' ? (
                                <ListRow
                                    icon="location"
                                    subtitle={jobContextLabel}
                                    title={locationLabel}
                                />
                            ) : null}
                            {detailsRow}
                        </ListSurface>
                        {details}
                    </>
                ) : null}

                {isTerminalState && activeIncident?.dispatch ? (
                    <Text selectable style={styles.note}>
                        Sent with: job {activeIncident.dispatch.reference}
                        {activeIncident.asset
                            ? ` · unit ${activeIncident.asset.code}`
                            : ''}
                    </Text>
                ) : null}
            </View>
        </>
    );
}
