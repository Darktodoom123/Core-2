import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import alibatonMark from '../../assets/alibaton-mark.png';
import { colors } from '../components/nativeStyles';

/** The Alibaton mark and wordmark, with the field operations descriptor. */
export const AlibatonLockup: React.FC = () => (
    <View
        accessible
        accessibilityLabel="Alibaton, field operations"
        accessibilityRole="header"
        testID="alibaton-lockup"
    >
        <View style={styles.row}>
            <Image
                accessible={false}
                resizeMode="contain"
                source={alibatonMark}
                style={styles.mark}
            />
            <Text style={styles.wordmark}>ALIBATON</Text>
        </View>
        <Text style={styles.descriptor}>Field operations</Text>
    </View>
);

const styles = StyleSheet.create({
    row: {
        alignItems: 'center',
        flexDirection: 'row',
        gap: 12,
    },
    mark: { height: 34, width: 40 },
    wordmark: {
        color: colors.text,
        fontSize: 30,
        fontWeight: '700',
        letterSpacing: 1.8,
        lineHeight: 42,
    },
    descriptor: {
        color: colors.secondary,
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.8,
        marginTop: 4,
        textTransform: 'uppercase',
    },
});
