import { Text, View } from 'react-native';
import { Icon } from '../../common/Icon';
import { FuelBanner, FuelConnectionPill, fuelStyles } from '../fuel-controls';
import { ExpiredPoPill, FuelStatusPill } from '../fuel-request-detail';
import { styles } from './fuel-log-form-parts';
import type { FuelLogFormState } from './use-fuel-log-form';

export function FuelLogContextHeader({ state }: { state: FuelLogFormState }) {
    const { request, isOnline, theme, poExpired, contextHeader } = state;

    return (
        <>
            <Text
                style={[fuelStyles.title, { color: theme.textPrimary }]}
                accessibilityRole="header"
            >
                Record refueling
            </Text>
            <FuelConnectionPill online={isOnline} />
            {poExpired ? (
                <FuelBanner
                    tone="warning"
                    message="PO expired - recording will be flagged for office review unless dispensed before expiry."
                    testID="fuel-log-expired-po-warning"
                />
            ) : null}
            <View
                style={[
                    fuelStyles.card,
                    styles.context,
                    {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                    },
                ]}
            >
                <View style={{ flex: 1, gap: 6 }}>
                    {poExpired ? (
                        <ExpiredPoPill />
                    ) : (
                        <FuelStatusPill status="verified" />
                    )}
                    <Text
                        style={[styles.reference, { color: theme.textPrimary }]}
                        testID="fuel-log-context-header"
                    >
                        {contextHeader}
                    </Text>
                    <Text
                        style={{
                            color: theme.textPrimary,
                            fontSize: 14,
                            fontWeight: '600',
                        }}
                        testID="fuel-log-context-cap"
                    >
                        Up to {request.quantity_litres} L{' '}
                        {request.fuel_type === 'diesel' ? 'diesel' : 'gasoline'}
                        {request.asset ? ` · ${request.asset.code}` : ''}
                        {request.job ? ` · ${request.job.reference}` : ''}
                    </Text>
                    <Text
                        selectable
                        style={[
                            styles.referenceCode,
                            { color: theme.textSecondary },
                        ]}
                        testID="fuel-log-request-reference"
                    >
                        {request.reference}
                    </Text>
                </View>
                <Icon
                    name={request.asset ? 'crane' : 'fuel'}
                    size={40}
                    color={theme.textSecondary}
                />
            </View>
        </>
    );
}
